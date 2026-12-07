// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const portal = fileURLToPath(new URL('./fixtures/arborescence-personas.mapline', import.meta.url));

/**
 * The Clinique du Parc with its patient portal: personas on the screens
 * (Yanis Ferrand only on the persona links page), versions of the expected
 * content for some of them.
 */
async function openPortal(page: Page) {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ouvrir un projet…' }).click();
  await (await chooser).setFiles(portal);
  await page.getByRole('tab', { name: 'Portail' }).click();
  await expect(page.locator('.sitemap-card')).toHaveCount(19);
}

const toolbar = (page: Page) => page.locator('.toolbar').first();
const card = (page: Page, name: string) => page.locator('.sitemap-card').filter({ has: page.locator(`textarea:text-is("${name}")`) });
const asMenu = async (page: Page) => {
  await toolbar(page).locator('.sitemap-as-menu .tool-pill').click();
  return page.locator('.sitemap-as-panel');
};

test('sees the sitemap as a persona: dimmed, then hidden with the screens it passes through', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openPortal(page);
  expect((await toolbar(page).boundingBox())!.height).toBe(48);
  const counts = page.locator('.sitemap-persona-counts');
  await expect(counts).toContainText('Léa Garnier · 11');
  // A persona of the persona links page only: offered, ringed.
  await expect(counts.locator('.sitemap-persona-count', { hasText: 'Yanis Ferrand · 4' }).locator('.sitemap-avatar.is-free')).toHaveCount(1);

  const menu = await asMenu(page);
  await menu.getByRole('button', { name: 'Léa Garnier' }).click();
  await page.keyboard.press('Escape');
  await expect(toolbar(page).locator('.sitemap-as-menu')).toContainText('Léa Garnier');
  await expect(page.locator('.sitemap-total')).toContainText('11 vues à prévoir');
  await expect(page.locator('.sitemap-total')).toContainText('pour Léa Garnier');
  // Dimmed: every screen still there.
  await expect(page.locator('.sitemap-card')).toHaveCount(19);
  await expect(card(page, 'Agenda')).toHaveClass(/is-dimmed/);
  await expect(card(page, 'Mes rendez-vous')).not.toHaveClass(/is-dimmed/);

  await (await asMenu(page)).getByRole('button', { name: 'Masquer' }).click();
  await page.keyboard.press('Escape');
  await expect(card(page, 'Agenda')).toHaveCount(0);
  await expect(card(page, 'Transport')).toHaveCount(0);
  // Documents partagés is hers, under a screen she can't open: kept, dashed.
  await expect(card(page, 'Documents partagés')).toHaveCount(1);
  await expect(card(page, 'Dossier médical')).toHaveClass(/is-ghost/);
  await expect(card(page, 'Dossier médical')).toContainText('Pas d’accès direct');
  await expect(page.locator('.sitemap-summary')).toContainText('Niveau 2 · 2');

  // Back to everyone from the counts.
  await counts.locator('.sitemap-persona-count', { hasText: 'Léa Garnier' }).click();
  await expect(page.locator('.sitemap-card')).toHaveCount(19);
  await expect(page.locator('.sitemap-total')).toContainText('19 vues à prévoir');
  // One line of tools, even with a screen picked, at 1024 px.
  await page.setViewportSize({ width: 1024, height: 768 });
  await counts.locator('.sitemap-persona-count', { hasText: 'Paul Garnier' }).click();
  await card(page, 'Dossier médical').click({ position: { x: 8, y: 60 } });
  expect((await toolbar(page).boundingBox())!.height).toBe(48);
  expect(errors).toEqual([]);
});

test('writes the expected content of one persona; the box and the list show it', async ({ page }) => {
  await openPortal(page);
  await page.locator('.sitemap-persona-count', { hasText: 'Dr Claire Morel' }).click();
  await expect(card(page, 'Dossier médical').locator('.sitemap-note.is-own')).toHaveText('Antécédents, traitements en cours, historique des consultations.');
  await expect(card(page, 'Ordonnances').locator('.sitemap-note')).not.toHaveClass(/is-own/);

  await card(page, 'Ordonnances').click({ position: { x: 8, y: 60 } });
  await toolbar(page).getByRole('button', { name: 'Contenu attendu' }).click();
  // Opens on the persona seen as; empty, the common version applies.
  await expect(page.getByRole('tab', { name: 'Dr Claire Morel', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Paul Garnier', exact: true })).toBeVisible();
  await page.locator('.sitemap-note-field').fill('Ordonnances à renouveler en premier');
  await page.keyboard.press('Escape');
  await expect(card(page, 'Ordonnances').locator('.sitemap-note.is-own')).toHaveText('Ordonnances à renouveler en premier');
  await expect(card(page, 'Ordonnances').locator('.sitemap-variants i')).toHaveCount(1);
  // Everyone else still reads the common version.
  await page.locator('.sitemap-persona-count', { hasText: 'Dr Claire Morel' }).click();
  await expect(card(page, 'Ordonnances').locator('.sitemap-note')).toHaveText('Ordonnances en PDF.');

  await toolbar(page).getByRole('button', { name: 'Liste' }).click();
  await expect(page.locator('.sitemap-list th', { hasText: 'Contenu · Dr Claire Morel' })).toHaveCount(1);
  await expect(page.locator('.sitemap-list tr', { hasText: 'Ordonnances' })).toContainText('Ordonnances à renouveler en premier');

  // Undone in one go.
  await page.keyboard.press('ControlOrMeta+z');
  await toolbar(page).getByRole('button', { name: 'Arbre' }).click();
  await expect(card(page, 'Ordonnances').locator('.sitemap-variants')).toHaveCount(0);
});

test('presents persona by persona: everyone, then each one’s tree and branches', async ({ page }) => {
  await openPortal(page);
  const menu = await asMenu(page);
  await menu.locator('.sitemap-as-check', { hasText: 'Paul Garnier' }).locator('input').check();
  await menu.locator('.sitemap-as-check', { hasText: 'Yanis Ferrand' }).locator('input').check();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Présenter' }).click();
  const kicker = page.locator('.present-kicker');
  const name = page.locator('.present-name');
  await expect(kicker).toContainText('Vue d’ensemble');
  await expect(page.locator('.sitemap-card')).toHaveCount(19);
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(name).toHaveText('Ce que voit Paul Garnier');
  // Hidden, whatever the setting while editing.
  await expect(card(page, 'Agenda')).toHaveCount(0);
  await expect(card(page, 'Dossier médical').locator('.sitemap-note.is-own')).toContainText('Mes documents seulement');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(kicker).toContainText('Paul Garnier · Branche 1 / 3');
  await expect(name).toHaveText('Prendre rendez-vous');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(name).toHaveText('Ce que voit Yanis Ferrand');
  await expect(page.locator('.sitemap-tree .sitemap-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(kicker).toContainText('Yanis Ferrand · Branche 1 / 1');
  await expect(name).toHaveText('Transport');
  await page.getByRole('button', { name: 'Quitter la présentation' }).click();
  await expect(page.locator('.sitemap-card')).toHaveCount(19);
});

test('exports what the persona reaches, and the HTML presentation persona by persona', async ({ page }, info) => {
  test.setTimeout(90_000);
  await openPortal(page);
  const menu = await asMenu(page);
  await menu.locator('.sitemap-as-check', { hasText: 'Léa Garnier' }).locator('input').check();
  await menu.getByRole('button', { name: 'Paul Garnier' }).click();
  await page.keyboard.press('Escape');

  await page.keyboard.press('ControlOrMeta+e');
  await page.locator('input[name=export-format][value=png]').check({ force: true });
  let download = page.waitForEvent('download');
  await page.locator('dialog[open] .btn-primary').click();
  await download;
  await expect(page.locator('.busy')).toHaveCount(0);
  // Back as it was: dimmed, every screen.
  await expect(page.locator('.sitemap-card')).toHaveCount(19);

  await page.keyboard.press('ControlOrMeta+e');
  await page.locator('input[name=export-format][value=html]').check({ force: true });
  download = page.waitForEvent('download');
  await page.locator('dialog[open] .btn-primary').click();
  const html = info.outputPath('portail.html');
  await (await download).saveAs(html);
  const text = await readFile(html, 'utf8');
  expect(text).toContain('Ce que voit Léa Garnier');
  expect(text).not.toContain('Ce que voit Paul Garnier');
  await expect(page.locator('.sitemap-card')).toHaveCount(19);
  await expect(toolbar(page).locator('.sitemap-as-menu')).toContainText('Paul Garnier');
});
