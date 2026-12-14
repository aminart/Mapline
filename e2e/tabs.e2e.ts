// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { copyFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';

const clinic = fileURLToPath(new URL('./fixtures/liens-personas.mapline', import.meta.url));

async function open(page: Page) {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ouvrir un projet…' }).click();
  await (await chooser).setFiles(clinic);
  await expect(page.locator('.board')).toBeVisible();
}

/** The tabs' names, without their Current / Target badge. */
const names = (page: Page) =>
  page.locator('.docbar > .doc-tab').evaluateAll((els) => els.map((e) => (e.textContent ?? '').replace(e.querySelector('.state-badge')?.textContent ?? '', '').trim()));

/** Drags a tab by its button and drops it at `x`/`y` of another tab's box (0 to 1). */
async function drag(page: Page, tab: Locator, onto: Locator, side: 'left' | 'right') {
  const from = (await tab.locator('.doc-tab-btn').boundingBox())!;
  const to = (await onto.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2, { steps: 3 });
  await page.mouse.move(to.x + to.width * (side === 'left' ? 0.2 : 0.8), to.y + to.height / 2, { steps: 8 });
}

test('moves the tabs of a project by dragging them or with the keyboard; exports follow their order', async ({ page }, info) => {
  await open(page);
  const tabs = page.locator('.docbar > .doc-tab');
  const before = await names(page);
  expect(before.length).toBeGreaterThan(3);
  const active = await page.locator('.docbar > .doc-tab.is-active').textContent();

  // The last tab, dragged before the first: a bar shows where it lands.
  await drag(page, tabs.last(), tabs.first(), 'left');
  await expect(tabs.first()).toHaveClass(/drop-before/);
  await expect(page.locator('.drag-ghost')).toBeVisible();
  if (info.project.name === 'chromium') {
    const bar = (await page.locator('.docbar').boundingBox())!;
    await page.screenshot({ path: info.outputPath('1-glisser.png'), clip: { x: 0, y: bar.y - 10, width: bar.width, height: bar.height + 40 } });
  }
  await page.mouse.up();
  const moved = [before.at(-1)!, ...before.slice(0, -1)];
  await expect.poll(() => names(page)).toEqual(moved);
  // Moving a tab does not open it.
  await expect(page.locator('.docbar > .doc-tab.is-active')).toHaveText(active!);
  if (info.project.name === 'chromium') await page.locator('.docbar').screenshot({ path: info.outputPath('2-apres.png') });

  // Dropped on the right half of the last tab: it goes last.
  await drag(page, tabs.first(), tabs.last(), 'right');
  await expect(tabs.last()).toHaveClass(/drop-after/);
  await page.mouse.up();
  await expect.poll(() => names(page)).toEqual(before);

  // Escape cancels a drag.
  await drag(page, tabs.nth(1), tabs.first(), 'left');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(() => names(page)).toEqual(before);

  // A click still opens a tab, a double click still renames it.
  await tabs.nth(1).locator('.doc-tab-btn').click();
  await expect(tabs.nth(1)).toHaveClass(/is-active/);

  // Keyboard: Alt+Shift+← / → on the focused tab, which keeps the focus.
  await tabs.nth(1).locator('.doc-tab-btn').focus();
  await page.keyboard.press('Alt+Shift+ArrowLeft');
  await expect.poll(() => names(page)).toEqual([before[1], before[0], ...before.slice(2)]);
  await expect(tabs.first().locator('.doc-tab-btn')).toBeFocused();
  await page.keyboard.press('Alt+Shift+ArrowLeft');
  await expect.poll(() => names(page)).toEqual([before[1], before[0], ...before.slice(2)]);
  await page.keyboard.press('Alt+Shift+ArrowRight');
  await page.keyboard.press('Alt+Shift+ArrowRight');
  await expect.poll(() => names(page)).toEqual([before[0], before[2], before[1], ...before.slice(3)]);
  await expect(tabs.nth(2).locator('.doc-tab-btn')).toBeFocused();

  // Undo puts it back, one move at a time.
  await page.locator('.board, .flow, .canvas').first().click({ position: { x: 5, y: 5 }, force: true }).catch(() => {});
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => names(page)).toEqual(before);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => names(page)).toEqual([before[1], before[0], ...before.slice(2)]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => names(page)).toEqual(before);

  // Last tab first again, then the export: its list and the HTML follow the tabs.
  await drag(page, tabs.last(), tabs.first(), 'left');
  await page.mouse.up();
  await expect.poll(() => names(page)).toEqual(moved);
  await page.keyboard.press('ControlOrMeta+e');
  await page.locator('input[name=export-format][value=html]').check({ force: true });
  const dialog = page.locator('dialog[open]');
  await dialog.getByRole('button', { name: 'Certains onglets' }).click();
  await expect(dialog.locator('.export-doc-list label')).toHaveText(moved);
  if (info.project.name === 'chromium') await dialog.screenshot({ path: info.outputPath('3-export.png') });
  await dialog.getByRole('button', { name: 'Tout le projet' }).click();
  const download = page.waitForEvent('download');
  await dialog.locator('.btn-primary').click();
  const html = info.outputPath('clinique.html');
  await copyFile(await (await download).path(), html);
  expect((await readFile(html, 'utf8')).length).toBeGreaterThan(1000);
  await page.goto(`file://${encodeURI(html)}`);
  await expect(page.locator('.present-kicker')).toContainText(`· 1/${moved.length}`);
  await expect(page.locator('.present-kicker')).toContainText(moved[0]);
});

test('copies a tab and pastes it in the same project or in another one', async ({ page }, info) => {
  await open(page);
  const tabs = page.locator('.docbar > .doc-tab');
  const before = await names(page);
  const shot = async (name: string, target: Locator = page.locator('.app')) => {
    if (info.project.name === 'chromium') await target.screenshot({ path: info.outputPath(name) });
  };
  const mapName = before[0];

  // Right-click on a tab: its menu.
  await tabs.first().locator('.doc-tab-btn').click({ button: 'right' });
  const menu = page.getByRole('menu', { name: `Onglet ${mapName}` });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveText([/Copier l’onglet/, /Dupliquer l’onglet/]);
  await shot('1-menu-onglet.png');
  await menu.getByRole('menuitem', { name: /Copier l’onglet/ }).click();
  await expect(menu).toHaveCount(0);

  // Pasted in the same project: a copy right after the tab shown, and shown.
  await tabs.first().locator('.doc-tab-btn').click({ button: 'right' });
  await expect(menu.getByRole('menuitem')).toHaveText([/Copier/, /Dupliquer/, new RegExp(`Coller « ${mapName} »`)]);
  await menu.getByRole('menuitem', { name: /Coller/ }).click();
  await expect.poll(() => names(page)).toEqual([mapName, `${mapName} (copie)`, ...before.slice(1)]);
  await expect(tabs.nth(1)).toHaveClass(/is-active/);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => names(page)).toEqual(before);

  // Ctrl+D on a focused tab duplicates it.
  await tabs.last().locator('.doc-tab-btn').focus();
  await page.keyboard.press('ControlOrMeta+d');
  await expect.poll(() => names(page)).toEqual([...before, `${before.at(-1)} · copie`]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => names(page)).toEqual(before);

  // In a new project, the Ajouter menu pastes it, and asks about the sheets.
  await page.locator('.topbar').getByRole('button', { name: 'Nouveau projet' }).click();
  await page.locator('dialog[open] .tpl-card').first().click();
  await expect.poll(() => names(page)).toHaveLength(1);
  await page.locator('.docbar').getByRole('button', { name: 'Ajouter', exact: true }).click();
  const paste = page.getByRole('menuitem', { name: new RegExp(`Coller « ${mapName} » \\(de `) });
  await expect(paste).toBeVisible();
  await shot('2-menu-ajouter.png');
  await paste.click();
  const ask = page.locator('dialog[open]');
  await expect(ask).toContainText('fiche(s) persona');
  await expect(ask.getByRole('button')).toHaveText(['Annuler', 'Map seule', 'Avec les fiches']);
  await shot('3-question-fiches.png');
  await ask.getByRole('button', { name: 'Avec les fiches' }).click();
  const pasted = await names(page);
  expect(pasted[1]).toBe(mapName);
  expect(pasted.length).toBeGreaterThan(2);
  expect(pasted.slice(2).every((n) => before.includes(n))).toBe(true);
  await expect(tabs.nth(1)).toHaveClass(/is-active/);
  await shot('4-colle-autre-projet.png');

  // Map seule: only the map.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => names(page)).toHaveLength(1);
  await page.locator('.docbar').getByRole('button', { name: 'Ajouter', exact: true }).click();
  await paste.click();
  await ask.getByRole('button', { name: 'Map seule' }).click();
  await expect.poll(() => names(page)).toEqual([pasted[0], mapName]);
});
