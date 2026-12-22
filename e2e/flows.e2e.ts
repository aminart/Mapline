// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { arrowsOverCards, clippedFields, fillWithLongText, startProject, openProjects, addDocument } from './helpers';

const CARDS = '.flow [data-node]';

/** Opens the app on a new flow project made from a flow template. */
async function startFlow(page: Page, template: 'Flow utilisateur' | 'Flow vide') {
  await page.goto('/');
  await page.locator('.start').getByRole('button', { name: 'Flow', exact: true }).click();
  await page.locator('.start .tpl-card').filter({ hasText: template }).click();
  await expect(page.locator('.flow')).toBeVisible();
}

const cards = (page: Page) => page.locator(CARDS);
const texts = (page: Page) => page.getByRole('textbox', { name: 'Texte de la carte' });
const arrows = (page: Page) => page.locator('.flow svg.links .link-line');

/** The card whose text is `text`. */
async function card(page: Page, text: string): Promise<Locator> {
  const all = cards(page);
  for (let i = 0; i < (await all.count()); i++) {
    if ((await all.nth(i).locator('textarea, input').first().inputValue()) === text) return all.nth(i);
  }
  throw new Error(`no card "${text}"`);
}

const left = async (l: Locator) => parseFloat((await l.getAttribute('style'))!.match(/left: ([\d.]+)px/)![1]);
const top = async (l: Locator) => parseFloat((await l.getAttribute('style'))!.match(/top: ([\d.]+)px/)![1]);

test('creates a flow from its template, arrows clear of every card', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  await expect(cards(page)).toHaveCount(7);
  await expect(arrows(page)).toHaveCount(7);
  await expect(page.locator('.flow .link-label')).toHaveText(['Oui', 'Non']);
  expect(await arrowsOverCards(page, CARDS)).toEqual([]);
});

test('adds cards on all four sides, moving the rest of the flow along', async ({ page }) => {
  await startFlow(page, 'Flow vide');
  const start = await card(page, 'Début');
  const end = await card(page, 'Fin');
  const endLeft = await left(end);
  const endTop = await top(end);
  await start.locator('textarea').click();
  // Right of the start is the end, which already follows it: the new card branches off, under the end.
  await start.getByRole('button', { name: 'Ajouter une carte à droite' }).click();
  await page.keyboard.type('Ouvre l’app');
  await expect(cards(page)).toHaveCount(3);
  expect(await left(end)).toBe(endLeft);
  const app = await card(page, 'Ouvre l’app');
  // Same column as the end: the two cards share a centre line (the end is a narrower pill).
  const centre = async (l: Locator) => {
    const b = (await l.boundingBox())!;
    return Math.round(b.x + b.width / 2);
  };
  expect(await centre(app)).toBe(await centre(end));
  expect(await top(app)).toBeGreaterThan(endTop);
  const appTop = await top(app);
  await app.getByRole('button', { name: 'Ajouter une carte au-dessus' }).click();
  await page.keyboard.type('En haut');
  // Above the first row: a row is inserted, the rest moves down.
  expect(await top(app)).toBeGreaterThan(appTop);
  expect(await top(await card(page, 'En haut'))).toBeLessThan(await top(app));
  await app.locator('textarea').click();
  await app.getByRole('button', { name: 'Ajouter une carte en dessous' }).click();
  await page.keyboard.type('En bas');
  await app.locator('textarea').click();
  await app.getByRole('button', { name: 'Ajouter une carte à gauche' }).click();
  await page.keyboard.type('À gauche');
  await expect(cards(page)).toHaveCount(6);
  await expect(arrows(page)).toHaveCount(5);
  expect(await arrowsOverCards(page, CARDS)).toEqual([]);
});

test('drags a card to an empty cell, the card following the pointer', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  const activity = cards(page).nth(1);
  await activity.hover();
  const grip = (await activity.locator('.flow-grip').boundingBox())!;
  const target = page.locator('.flow-drop[style*="left: 292px"][style*="top: 48px"]');
  const drop = (await target.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  const x = drop.x + drop.width / 2;
  const y = drop.y + drop.height / 2;
  await page.mouse.move(x, y, { steps: 8 });
  // The dragged copy sits under the pointer, as the card did when picked up.
  const ghost = (await page.locator('.drag-ghost').boundingBox())!;
  expect(x).toBeGreaterThan(ghost.x);
  expect(x).toBeLessThan(ghost.x + ghost.width);
  expect(y).toBeGreaterThan(ghost.y);
  expect(y).toBeLessThan(ghost.y + ghost.height);
  await page.mouse.up();
  await expect(page.locator('.drag-ghost')).toHaveCount(0);
  expect(await top(cards(page).nth(1))).toBe(48);
  expect(await arrowsOverCards(page, CARDS)).toEqual([]);
});

test('drags the end pill to another cell, its arrows following it', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  const end = await card(page, 'Fin');
  const before = await arrows(page).count();
  const endTop = await top(end);
  await end.hover();
  const grip = end.locator('.flow-grip');
  await expect(grip).toBeVisible();
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  // The empty cell under the end.
  const d = (await page.locator('.flow-drop[style*="left: 1268px"][style*="top: 368px"]').boundingBox())!;
  await page.mouse.move(d.x + d.width / 2, d.y + d.height / 2, { steps: 8 });
  await expect(page.locator('.drag-ghost')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator('.drag-ghost')).toHaveCount(0);
  const moved = await card(page, 'Fin');
  expect(await top(moved)).not.toBe(endTop);
  await expect(arrows(page)).toHaveCount(before);
  expect(await arrowsOverCards(page, CARDS)).toEqual([]);
});

test('links back with the Connect tool, the loop going round the cards', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  await texts(page).nth(1).fill('Saisit son e-mail');
  await texts(page).nth(5).fill('Accède à son espace');
  await page.getByRole('button', { name: 'Relier', exact: true }).click();
  await (await card(page, 'Accède à son espace')).locator('.link-target').click();
  await (await card(page, 'Saisit son e-mail')).locator('.link-target').click();
  await page.getByRole('button', { name: 'Sélection', exact: true }).click();
  await expect(arrows(page)).toHaveCount(8);
  expect(await arrowsOverCards(page, CARDS)).toEqual([]);
});

test('inserts on an arrow, then deletes the card and keeps the run joined', async ({ page }) => {
  await startFlow(page, 'Flow vide');
  await page.locator('.flow').hover();
  await page.getByRole('button', { name: /Insérer une carte ici/ }).click();
  await page.locator('.flow-insert-menu').getByRole('button', { name: 'Choix' }).click();
  await page.keyboard.type('Connecté ?');
  await expect(cards(page)).toHaveCount(3);
  await expect(arrows(page)).toHaveCount(2);
  const choice = await card(page, 'Connecté ?');
  await choice.hover();
  await choice.getByRole('button', { name: 'Supprimer la carte' }).click();
  await expect(cards(page)).toHaveCount(2);
  await expect(arrows(page)).toHaveCount(1);
});

test('selects an arrow, labels it and deletes it with the Delete key', async ({ page }) => {
  await startFlow(page, 'Flow vide');
  await page.locator('.flow .link-hit').first().dispatchEvent('click');
  await page.getByRole('toolbar').getByPlaceholder(/Texte sur la flèche/).fill('Valide');
  await expect(page.locator('.flow .link-label')).toHaveText(['Valide']);
  await page.locator('.flow .link-label').click();
  await page.keyboard.press('Delete');
  await expect(arrows(page)).toHaveCount(0);
});

test('chooses the sides an arrow leaves and enters by, then back to automatic', async ({ page }) => {
  await startFlow(page, 'Flow vide');
  const line = arrows(page).first();
  const straight = await line.getAttribute('d');
  await page.locator('.flow .link-hit').first().dispatchEvent('click');
  const toolbar = page.getByRole('toolbar');
  await toolbar.getByRole('button', { name: 'Côtés' }).click();
  await toolbar.getByRole('group', { name: 'Départ' }).getByRole('button', { name: 'Bas' }).click();
  await toolbar.getByRole('group', { name: 'Arrivée' }).getByRole('button', { name: 'Bas' }).click();
  await expect(toolbar.getByRole('group', { name: 'Départ' }).getByRole('button', { name: 'Bas' })).toHaveAttribute('aria-pressed', 'true');
  // Out of the bottom of the start, under the row, up into the bottom of the end.
  const [start, end] = await Promise.all([cards(page).nth(0).boundingBox(), cards(page).nth(1).boundingBox()]);
  const box = await line.boundingBox();
  expect(box!.y + box!.height).toBeGreaterThan(Math.max(start!.y + start!.height, end!.y + end!.height) + 5);
  expect(await arrowsOverCards(page, CARDS)).toEqual([]);
  await toolbar.getByRole('group', { name: 'Départ' }).getByRole('button', { name: 'Auto' }).click();
  await toolbar.getByRole('group', { name: 'Arrivée' }).getByRole('button', { name: 'Auto' }).click();
  await expect(line).toHaveAttribute('d', straight!);
});

test('a flow inside a map project, saved and opened again', async ({ page }, info) => {
  await startProject(page);
  await addDocument(page, 'Nouveau flow');
  await page.locator('dialog[open] .tpl-card').filter({ hasText: 'Flow vide' }).click();
  await expect(page.locator('.flow')).toBeVisible();
  // Renamed from its tab: the name is no longer on the toolbar.
  await page.getByRole('button', { name: /^Renommer Flow/ }).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Connexion');
  await page.keyboard.press('Enter');
  await expect(page.locator('.doc-tab')).toHaveText(['Map', 'Flow · Connexion']);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  const file = info.outputPath('avec-flow.mapline');
  await (await download).saveAs(file);
  const saved = JSON.parse(await readFile(file, 'utf8'));
  expect(saved.docs.map((d: { kind: string }) => d.kind)).toEqual(['mission-map', 'flow']);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ouvrir', exact: true }).click();
  await (await chooser).setFiles(file);
  await expect(await openProjects(page)).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.locator('.doc-tab')).toHaveText(['Map', 'Flow · Connexion']);
});

test('exports a flow as PNG and PDF', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  for (const [format, magic] of [
    ['png', 'PNG'],
    ['pdf', '%PDF'],
  ] as const) {
    await page.keyboard.press('ControlOrMeta+e');
    await expect(page.locator('input[name=export-format][value=csv]')).toHaveCount(0);
    await page.locator(`input[name=export-format][value=${format}]`).check({ force: true });
    const download = page.waitForEvent('download');
    await page.locator('dialog[open] .btn-primary').click();
    const bytes = await readFile(await (await download).path());
    expect(bytes.subarray(format === 'png' ? 1 : 0, 4).toString()).toBe(magic);
  }
});

test('a card grows with its text: its row follows, arrows stay clear of every card', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  const activity = cards(page).nth(1);
  const choice = cards(page).nth(2);
  await texts(page).nth(1).fill('Une activité avec beaucoup de texte, pour voir la carte grandir quand on écrit plusieurs lignes de description.');
  await expect.poll(async () => (await activity.boundingBox())!.height).toBeGreaterThan(130);
  const a = (await activity.boundingBox())!;
  const c = (await choice.boundingBox())!;
  // Centred in the same row: the arrow between them stays straight.
  expect(Math.abs(a.y + a.height / 2 - (c.y + c.height / 2))).toBeLessThan(1.5);
  expect(c.height).toBeLessThan(a.height);
  expect(await arrowsOverCards(page, CARDS)).toEqual([]);
});

test('adds tags and a note on a flow card, as on map activities', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  const card = cards(page).nth(1);
  await card.hover();
  await card.getByRole('button', { name: 'Ajouter un tag' }).click();
  await page.keyboard.type('irritant');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(card.locator('.tag')).toHaveText(['irritant']);
  await card.hover();
  await card.getByRole('button', { name: 'Ajouter un commentaire' }).click();
  await page.getByRole('dialog', { name: 'Commentaire' }).locator('textarea').fill('À valider avec le support');
  await page.mouse.click(5, 300);
  await expect(card.locator('.note')).toHaveClass(/has-note/);
  await page.locator('.toolbar summary').filter({ hasText: 'Tags' }).click();
  await expect(page.locator('.tag-list li')).toHaveCount(1);
});

test('changes a card border and its top line, as on map cards', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  const card = cards(page).nth(1);
  await texts(page).nth(1).click();
  const bar = page.getByRole('toolbar');
  const css = (prop: string) => card.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
  await bar.getByRole('button', { name: 'Bordure', exact: true }).click();
  await bar.getByRole('button', { name: 'Bordure #C2410C' }).click();
  expect(await css('border-left-color')).toBe('rgb(194, 65, 12)');
  // The border colours the top line too, until it gets its own.
  expect(await css('border-top-color')).toBe('rgb(194, 65, 12)');
  await bar.getByRole('button', { name: 'Trait du haut', exact: true }).click();
  await bar.getByRole('button', { name: 'Trait du haut #0F766E' }).click();
  expect(await css('border-top-color')).toBe('rgb(15, 118, 110)');
  expect(await css('border-left-color')).toBe('rgb(194, 65, 12)');
  await bar.getByRole('button', { name: 'Réinitialiser' }).click();
  expect(await css('border-top-color')).toBe('rgb(47, 85, 212)');
});

test('shows every text of a flow in full, start and end pills widening with theirs', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  const start = await card(page, 'Début');
  const width = (await start.boundingBox())!.width;
  await fillWithLongText(page, '.flow');
  expect(await clippedFields(page, '.flow')).toEqual([]);
  expect((await start.boundingBox())!.width).toBeGreaterThan(width);
  expect(await arrowsOverCards(page, CARDS)).toEqual([]);
});

test('exports a flow with its arrows on their cards and every text whole', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  // Left out of the picture, the empty brief takes no room in it either: the arrows stay on the cards.
  const flowTop = () => page.locator('.flow').evaluate((el) => el.getBoundingClientRect().top);
  const before = await flowTop();
  await page.locator('.flow-doc').evaluate((el) => el.classList.add('is-exporting'));
  expect(await page.locator('.flow-brief').isHidden()).toBe(true);
  expect(await flowTop()).toBeLessThan(before);
  await page.locator('.flow-doc').evaluate((el) => el.classList.remove('is-exporting'));

  await fillWithLongText(page, '.flow');
  await page.keyboard.press('ControlOrMeta+e');
  await page.locator('input[name=export-format][value=pdf]').check({ force: true });
  // While the picture is taken, each text is laid still over its field, broken into the same lines.
  const frozen = page.evaluate(
    () =>
      new Promise<{ lines: number; rows: number }[]>((resolve) => {
        const seen = new MutationObserver(() => {
          const copies = Array.from(document.querySelectorAll<HTMLElement>('.flow-doc .export-text'));
          if (copies.length === 0) return;
          seen.disconnect();
          resolve(
            copies.map((c) => {
              const field = c.previousElementSibling as HTMLTextAreaElement;
              const css = getComputedStyle(field);
              const inner = field.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
              return { lines: c.textContent!.split('\n').length, rows: Math.round(inner / parseFloat(css.lineHeight)) };
            }),
          );
        });
        seen.observe(document.body, { childList: true, subtree: true });
      }),
  );
  const download = page.waitForEvent('download');
  await page.locator('dialog[open] .btn-primary').click();
  await download;
  const copies = await frozen;
  expect(copies.length).toBeGreaterThan(5);
  for (const c of copies) expect(c.lines).toBe(c.rows);
  // Put back afterwards.
  await expect(page.locator('.export-text')).toHaveCount(0);
  expect(await texts(page).first().evaluate((el) => el.style.color)).not.toBe('transparent');
});

test('puts back a deleted end box from the card type', async ({ page }) => {
  await startFlow(page, 'Flow vide');
  const start = await card(page, 'Début');
  const end = await card(page, 'Fin');
  await end.locator('input, textarea').first().click();
  await end.getByRole('button', { name: 'Supprimer la carte' }).click();
  await expect(cards(page)).toHaveCount(1);
  await start.locator('input, textarea').first().click();
  await start.getByRole('button', { name: 'Ajouter une carte à droite' }).click();
  await page.keyboard.type('Merci');
  const added = await card(page, 'Merci');
  const type = page.getByRole('toolbar').getByRole('button', { name: 'Type' });
  await type.click();
  await page.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'Fin' }).click();
  await expect(added).toHaveClass(/flow-end/);
  await expect(type).toHaveText('Fin');
  await type.click();
  await page.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'Activité' }).click();
  await expect(added).toHaveClass(/flow-activity/);
});

test('centres the persona initials on flow cards, on screen and in exports', async ({ page }) => {
  await startProject(page);
  await addDocument(page, 'Nouveau flow');
  await page.locator('dialog[open] .tpl-card').filter({ hasText: 'Flow utilisateur' }).click();
  await page.locator('.flow [data-node]').nth(1).locator('textarea').click();
  const chips = page.locator('.flow-persona-picks .persona-chip');
  for (let i = 0; i < (await chips.count()); i++) await chips.nth(i).click();
  await expect(page.locator('.flow-persona')).toHaveCount(await chips.count());
  // Centred by line height rather than by flex, which WebKit shifts in the exported picture.
  const offsets = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.flow-persona, .flow-main-avatar')).map((el) => {
        const box = el.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        return {
          display: getComputedStyle(el).display,
          dx: Math.abs(text.x + text.width / 2 - (box.x + box.width / 2)),
          dy: Math.abs(text.y + text.height / 2 - (box.y + box.height / 2)),
        };
      }),
    );
  for (const exporting of [false, true]) {
    await page.locator('.flow-doc').evaluate((el, on) => el.classList.toggle('is-exporting', on), exporting);
    for (const o of await offsets()) {
      expect(o.display).toBe('block');
      expect(o.dx).toBeLessThan(1);
      expect(o.dy).toBeLessThan(1);
    }
  }
});

test('colours the start and end boxes, their text reading on the colour', async ({ page }) => {
  await startFlow(page, 'Flow vide');
  const start = await card(page, 'Début');
  const end = await card(page, 'Fin');
  const bg = (box: Locator) => box.evaluate((el) => getComputedStyle(el).backgroundColor);
  const ink = (box: Locator) => box.locator('.flow-pill-text').evaluate((el) => getComputedStyle(el).color);
  const fill = page.getByRole('toolbar').getByRole('button', { name: 'Fond', exact: true });
  const dark = await bg(start);

  await start.locator('textarea').click();
  await fill.click();
  await page.getByRole('button', { name: 'Fond #0F766E' }).click();
  await expect.poll(() => bg(start)).toBe('rgb(15, 118, 110)');
  expect(await ink(start)).toBe('rgb(255, 255, 255)');
  // The end box keeps its own colour.
  expect(await bg(end)).toBe(dark);

  // A light colour of one's own: the text turns dark to stay readable.
  await end.locator('textarea').click();
  await fill.click();
  await page.getByLabel('Fond : Couleur personnalisée').fill('#ffd6e8');
  await expect.poll(() => bg(end)).toBe('rgb(255, 214, 232)');
  expect(await ink(end)).toBe('rgb(25, 27, 32)');
  await page.keyboard.press('Escape');

  // Back to the default dark.
  await start.locator('textarea').click();
  await fill.click();
  await page.getByRole('button', { name: 'Fond #191B20' }).click();
  await expect.poll(() => bg(start)).toBe(dark);
});

test('draws choices as diamonds, their arrows on the edges, their text inside', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  const choice = page.locator('.flow [data-node].flow-choice');
  await choice.locator('textarea').fill('Le patient a-t-il déjà un compte sur le portail de la clinique ?');
  // The corners of the text stay near the diamond, once it has grown with it (a frame later).
  const reach = () =>
    choice.evaluate((el) => {
      const [box, text] = [el.getBoundingClientRect(), el.querySelector('textarea')!.getBoundingClientRect()];
      return text.width / box.width + text.height / box.height;
    });
  await expect.poll(reach).toBeLessThan(1.08);
  const box = (await choice.boundingBox())!;
  const other = (await page.locator('.flow [data-node].flow-activity').first().boundingBox())!;
  expect(box.width).toBeCloseTo(other.width, 0);
  expect(box.height).toBeGreaterThan(other.height);
  expect(await choice.locator('textarea').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  // Every arrow of the choice starts or ends on an edge of the diamond.
  const off = await page.evaluate(() => {
    const el = document.querySelector('.flow .flow-choice')!;
    const r = el.querySelector('.flow-diamond')!.getBoundingClientRect();
    const near = (p: DOMPoint) => Math.abs(Math.abs(p.x - r.x - r.width / 2) / (r.width / 2) + Math.abs(p.y - r.y - r.height / 2) / (r.height / 2) - 1) < 0.2;
    return Array.from(document.querySelectorAll<SVGPathElement>('.flow .link-line')).filter((path) => {
      const at = (l: number) => {
        const p = path.getPointAtLength(l);
        return new DOMPoint(p.x, p.y).matrixTransform(path.getScreenCTM()!);
      };
      return near(at(0)) || near(at(path.getTotalLength()));
    }).length;
  });
  expect(off).toBe(3);
});

test('asks for the answer of each branch of a choice', async ({ page }) => {
  await startFlow(page, 'Flow utilisateur');
  const marks = page.locator('.flow-answer-mark');
  await expect(marks).toHaveCount(0);
  await page.locator('.flow [data-node].flow-choice textarea').click();
  await page.getByRole('button', { name: 'Ajouter une carte à droite' }).click();
  await expect(marks).toHaveCount(1);
  // Yes and no are taken: another answer is typed.
  await marks.click();
  await expect(page.locator('.flow-answer .btn')).toHaveCount(0);
  await page.getByLabel('Autre réponse').fill('Plus tard');
  await page.keyboard.press('Enter');
  await expect(marks).toHaveCount(0);
  await expect(page.locator('.flow .link-label')).toHaveText(['Oui', 'Non', 'Plus tard']);
  // An answer taken off is asked again, and offered.
  await page.locator('.flow .link-label').filter({ hasText: 'Non' }).click();
  await page.getByRole('textbox', { name: 'Libellé' }).fill('');
  await page.locator('.flow-answer .btn').filter({ hasText: 'Non' }).click();
  await expect(marks).toHaveCount(0);
  await expect(page.locator('.flow .link-label').filter({ hasText: 'Non' })).toHaveCount(1);
});
