// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { copyFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';

async function startSitemap(page: Page) {
  await page.goto('/');
  await page.locator('.kind-switch').getByRole('button', { name: 'Arborescence' }).click();
  await page.locator('.start .tpl-card').first().click();
  await expect(page.locator('.sitemap-card')).toHaveCount(1);
}

const toolbar = (page: Page) => page.locator('.toolbar').first();
const card = (page: Page, name: string) => page.locator('.sitemap-card').filter({ has: page.locator(`textarea:text-is("${name}")`) });
const pick = (page: Page, name: string) => card(page, name).click({ position: { x: 8, y: 60 } });

async function add(page: Page, how: 'child' | 'sibling', name: string) {
  await toolbar(page).getByRole('button', { name: how === 'child' ? 'Ajouter un sous-écran' : 'Ajouter un écran au même niveau' }).click();
  await page.keyboard.type(name);
}

/** Accueil > (Catalogue > (Liste, Fiche produit), Mon compte > Commandes). */
async function buildTree(page: Page) {
  await page.keyboard.type('Accueil');
  await add(page, 'child', 'Catalogue');
  await add(page, 'child', 'Liste');
  await add(page, 'sibling', 'Fiche produit');
  await pick(page, 'Catalogue');
  await add(page, 'sibling', 'Mon compte');
  await add(page, 'child', 'Commandes');
}

test('copies, pastes and duplicates boxes, alone or picked together', async ({ page }) => {
  await startSitemap(page);
  await buildTree(page);
  await expect(page.locator('.sitemap-card')).toHaveCount(6);
  // A box comes with the boxes under it, pasted after the selected one.
  await pick(page, 'Catalogue');
  await page.keyboard.press('ControlOrMeta+c');
  await pick(page, 'Mon compte');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.sitemap-card')).toHaveCount(9);
  await expect(page.locator('.sitemap-card textarea:text-is("Catalogue")')).toHaveCount(2);
  await expect(page.locator('.sitemap-summary')).toContainText('Niveau 2 · 3');
  // The pasted box is ready to be renamed.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Promotions');
  await expect(card(page, 'Promotions')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.sitemap-card')).toHaveCount(6);

  await pick(page, 'Commandes');
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('.sitemap-card textarea:text-is("Commandes")')).toHaveCount(2);

  // Shift + click picks several; Delete removes them together.
  await pick(page, 'Liste');
  await card(page, 'Fiche produit').click({ position: { x: 8, y: 60 }, modifiers: ['Shift'] });
  await expect(page.locator('.sitemap-card.is-selected')).toHaveCount(2);
  await expect(toolbar(page)).toContainText('2 boîtes');
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('.sitemap-card')).toHaveCount(9);
  await expect(page.locator('.sitemap-card.is-selected')).toHaveCount(2);
  await page.keyboard.press('Delete');
  await expect(page.locator('.sitemap-card')).toHaveCount(7);
});

test('notes what a screen shows, tags a modal, draws a second way in', async ({ page }) => {
  await startSitemap(page);
  await buildTree(page);
  await pick(page, 'Fiche produit');
  await toolbar(page).getByRole('button', { name: 'Contenu attendu' }).click();
  await page.keyboard.type('Photos, prix, avis');
  await page.keyboard.press('Escape');
  await expect(card(page, 'Fiche produit').locator('.sitemap-note')).toHaveText('Photos, prix, avis');

  await pick(page, 'Liste');
  await toolbar(page).getByRole('button', { name: 'Type de boîte' }).click();
  await page.locator('.tool-menu-panel').getByRole('button', { name: /^Modale/ }).click();
  await expect(card(page, 'Liste')).toHaveClass(/is-modal/);
  // Counted with the modals, no longer among the views to plan.
  await expect(page.locator('.sitemap-total')).toContainText('5');
  await expect(page.locator('.sitemap-summary')).toContainText('Modales et messages · 1');

  await pick(page, 'Commandes');
  await toolbar(page).getByRole('button', { name: 'Accès aussi depuis' }).click();
  const options = page.locator('.tool-menu-panel select option');
  // Neither itself nor the screen above it.
  await expect(options.filter({ hasText: 'Commandes' })).toHaveCount(0);
  await expect(options.filter({ hasText: 'Mon compte' })).toHaveCount(0);
  await page.locator('.tool-menu-panel select').selectOption({ label: '    Fiche produit' });
  await expect(page.locator('.sitemap-also-line')).toHaveCount(1);
  await expect(card(page, 'Commandes').locator('.sitemap-also')).toContainText('1');
  await page.keyboard.press('Escape');

  // The list view shows them too.
  await toolbar(page).getByRole('button', { name: 'Liste', exact: true }).click();
  await expect(page.locator('.sitemap-list')).toContainText('Photos, prix, avis');
  await expect(page.locator('.sitemap-list')).toContainText('aussi depuis Fiche produit');
});

test('keeps the tags at the foot of every box, however long the text of its neighbours', async ({ page }) => {
  await startSitemap(page);
  await buildTree(page);
  await pick(page, 'Fiche produit');
  await toolbar(page).getByRole('button', { name: 'Contenu attendu' }).click();
  await page.keyboard.type('Photos, prix, avis, caractéristiques, livraison, retours, produits liés');
  await page.keyboard.press('Escape');
  // Liste and Fiche produit share a level: the taller note makes both boxes taller.
  // The level grows once the note is measured: a frame or two later in WebKit.
  for (const name of ['Liste', 'Fiche produit']) {
    await expect
      .poll(async () => {
        const box = (await card(page, name).boundingBox())!;
        const tags = (await card(page, name).locator('.sitemap-meta').boundingBox())!;
        return Math.abs(box.y + box.height - (tags.y + tags.height));
      }, { message: name })
      .toBeLessThan(2);
  }
  const liste = (await card(page, 'Liste').boundingBox())!;
  const listeTags = (await card(page, 'Liste').locator('.sitemap-meta').boundingBox())!;
  expect(listeTags.y - liste.y).toBeGreaterThan(60);
});

test('presents a sitemap branch by branch, in the app and in the HTML export', async ({ page }, info) => {
  test.setTimeout(90_000);
  await startSitemap(page);
  await buildTree(page);
  await pick(page, 'Commandes');
  await toolbar(page).getByRole('button', { name: 'Écran global' }).click();
  await page.locator('.sitemap-globals-head').click();
  await page.keyboard.press('F5');
  const kicker = page.locator('.present-kicker');
  const name = page.locator('.present-name');
  await expect(kicker).toContainText('Vue d’ensemble');
  await page.keyboard.press('ArrowRight');
  await expect(kicker).toContainText('Branche 1 / 2');
  await expect(name).toHaveText('Catalogue');
  await expect(card(page, 'Liste')).not.toHaveClass(/is-out/);
  await expect(card(page, 'Mon compte')).toHaveClass(/is-out/);
  await page.keyboard.press('ArrowRight');
  await expect(name).toHaveText('Mon compte');
  await page.keyboard.press('ArrowRight');
  await expect(name).toHaveText('Écrans globaux');
  await expect(page.locator('.sitemap-doc')).toHaveClass(/focus-globals/);
  await expect(page.getByRole('button', { name: 'Suivant' })).toBeDisabled();
  // WebKit keeps Esc for leaving full screen: the bar's own button ends the presentation.
  await page.getByRole('button', { name: 'Quitter la présentation' }).click();
  await expect(page.locator('.present-bar')).toHaveCount(0);

  await page.keyboard.press('ControlOrMeta+e');
  await page.locator('input[name=export-format][value=html]').check({ force: true });
  const download = page.waitForEvent('download');
  await page.locator('dialog[open] .btn-primary').click();
  const html = info.outputPath('arborescence.html');
  await copyFile(await (await download).path(), html);
  await page.goto(`file://${encodeURI(html)}`);
  await expect(kicker).toContainText('Vue d’ensemble');
  await page.keyboard.press('ArrowRight');
  await expect(kicker).toContainText('Branche 1 / 2');
  await expect(name).toHaveText('Catalogue');
  const shown = page.locator('.doc .piece:not(.is-off)');
  await expect(shown).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(name).toHaveText('Écrans globaux');
  await expect(page.getByRole('button', { name: 'Suivant' })).toBeDisabled();
});

test('keeps a draft in the panel beside the sitemap, out of the exports', async ({ page }) => {
  await startSitemap(page);
  await buildTree(page);
  // Offered with no screen selected.
  await page.locator('.sitemap-globals-head').click();
  await toolbar(page).getByRole('button', { name: 'Brouillon' }).click();
  const panel = page.locator('.sitemap-draft-panel');
  await expect(panel).toBeVisible();
  await page.keyboard.type('À intégrer : FAQ, suivi de commande.\nÀ modifier : le panier.');
  // The tree stays in view, and can still be worked on.
  await expect(page.locator('.sitemap-card')).toHaveCount(6);
  await pick(page, 'Commandes');
  await expect(panel).toBeVisible();
  await expect(toolbar(page).getByRole('button', { name: 'Brouillon' })).toHaveCount(0);
  // Not on the sitemap itself: nothing of it in its exports.
  await expect(page.locator('.sitemap-doc')).not.toContainText('À intégrer');
  await panel.getByRole('button', { name: 'Fermer le brouillon' }).click();
  await expect(panel).toHaveCount(0);
  await page.locator('.sitemap-globals-head').click();
  await toolbar(page).getByRole('button', { name: 'Brouillon' }).click();
  await expect(page.locator('.sitemap-draft-panel textarea')).toHaveValue('À intégrer : FAQ, suivi de commande.\nÀ modifier : le panier.');
});

/** The point halfway along a path, on the page: where the pointer reaches it. */
async function middleOf(path: Locator): Promise<[number, number]> {
  return path.evaluate((el) => {
    const p = el as SVGPathElement;
    const pt = p.getPointAtLength(p.getTotalLength() / 2);
    const m = p.getScreenCTM()!;
    return [pt.x * m.a + pt.y * m.c + m.e, pt.x * m.b + pt.y * m.d + m.f] as [number, number];
  });
}

test('highlights a dashed arrow under the pointer, picks it with a click and deletes it', async ({ page }) => {
  await startSitemap(page);
  await buildTree(page);
  // The options are indented by depth, with no-break spaces.
  const drawFrom = async (to: string, from: string, depth: number) => {
    await pick(page, to);
    await toolbar(page).getByRole('button', { name: 'Accès aussi depuis' }).click();
    await page.locator('.tool-menu-panel select').selectOption({ label: '\u00a0\u00a0'.repeat(depth) + from });
    await page.keyboard.press('Escape');
  };
  await drawFrom('Commandes', 'Fiche produit', 2);
  await drawFrom('Liste', 'Mon compte', 1);
  const arrows = page.locator('.sitemap-also-arrow');
  await expect(arrows).toHaveCount(2);

  // Under the pointer: a halo and a thicker line.
  const arrow = arrows.filter({ has: page.locator('title', { hasText: '« Fiche produit » vers « Commandes »' }) });
  const hit = arrow.locator('.sitemap-also-hit');
  await page.mouse.move(...(await middleOf(hit)));
  await expect(arrow.locator('.sitemap-also-line')).toHaveCSS('stroke-width', '2.5px');
  await expect(arrow.locator('.sitemap-also-halo')).not.toHaveCSS('stroke', 'rgba(0, 0, 0, 0)');

  // A click picks it: the toolbar names its ends and deletes it.
  await page.mouse.down();
  await page.mouse.up();
  await expect(arrow).toHaveClass(/is-selected/);
  await expect(toolbar(page).locator('.sitemap-also-ends')).toContainText('Fiche produit→Commandes');
  await toolbar(page).getByRole('button', { name: 'Supprimer la flèche (Suppr)' }).click();
  await expect(arrows).toHaveCount(1);
  await expect(card(page, 'Commandes').locator('.sitemap-also')).toHaveCount(0);
  await expect(page.locator('.sitemap-card')).toHaveCount(6);

  // Delete does the same, and undo brings it back.
  await page.mouse.click(...(await middleOf(arrows.first().locator('.sitemap-also-hit'))));
  await page.keyboard.press('Delete');
  await expect(arrows).toHaveCount(0);
  await expect(page.locator('.sitemap-card')).toHaveCount(6);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(arrows).toHaveCount(1);

  // Picked, then exported: neither the halo nor the hit area are in the picture.
  await page.mouse.click(...(await middleOf(arrows.first().locator('.sitemap-also-hit'))));
  await expect(arrows.first()).toHaveClass(/is-selected/);
  await page.locator('.sitemap-doc').evaluate((el) => el.classList.add('is-exporting'));
  await expect(page.locator('.sitemap-also-hit')).toBeHidden();
  await expect(page.locator('.sitemap-also-halo')).toBeHidden();
  await expect(page.locator('.sitemap-also-line')).toBeVisible();
});
