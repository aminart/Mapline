// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { copyFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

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

test('writes a note on the whole sitemap, shown under the counts', async ({ page }) => {
  await startSitemap(page);
  await buildTree(page);
  await expect(page.locator('.sitemap-docnote')).toHaveCount(0);
  // Offered with no screen selected.
  await page.locator('.sitemap-globals-head').click();
  await toolbar(page).getByRole('button', { name: 'Note globale' }).click();
  await page.keyboard.type('Périmètre : site public.\nÀ valider avec le métier.');
  await page.keyboard.press('Escape');
  const note = page.locator('.sitemap-docnote');
  await expect(note).toContainText('Périmètre : site public.');
  await expect(note).toContainText('À valider avec le métier.');
  // A screen selected: its own tools, the note's menu out of the way.
  await pick(page, 'Commandes');
  await expect(toolbar(page).getByRole('button', { name: 'Note globale' })).toHaveCount(0);
});
