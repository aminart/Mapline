// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const file = fileURLToPath(new URL('./fixtures/suivre-persona.mapline', import.meta.url));

/** Six personas over seven steps; the patient isn't in the last one, and arrows tie her to four of the others. */
async function openMap(page: Page) {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ouvrir un projet…' }).click();
  await (await chooser).setFiles(file);
  await expect(page.locator('.persona-row')).toHaveCount(6);
}

const toolbar = (page: Page) => page.locator('.toolbar').first();
const card = (page: Page, id: string) => page.locator(`[data-act="${id}"]`);
const bar = (page: Page) => page.getByRole('region', { name: 'Persona suivi' });
const menu = async (page: Page) => {
  await toolbar(page).locator('.sitemap-as-menu .tool-pill').click();
  return page.locator('.sitemap-as-panel');
};
/** Follows the patient from her eye button. */
async function follow(page: Page) {
  await page.locator('.persona').first().hover();
  await page.getByRole('button', { name: 'Voir comme Patiente' }).click();
}
async function hideOthers(page: Page) {
  await (await menu(page)).getByRole('button', { name: 'Masquer', exact: true }).click();
  await page.keyboard.press('Escape');
}
async function pickPresented(page: Page, ...names: string[]) {
  const panel = await menu(page);
  for (const name of names) await panel.locator('.sitemap-as-present').getByText(name).click();
  await page.keyboard.press('Escape');
}

test('follows a persona on the map: the others dimmed but editable, then hidden', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openMap(page);
  await follow(page);
  await expect(bar(page)).toContainText('Vous suivez Patiente');
  await expect(bar(page)).toContainText('6 activités · 6 étapes · 5 relais · 3 frustrations');
  // Her cards and those tied to them by an arrow stay; the rest steps back.
  await expect(page.locator('.card')).toHaveCount(18);
  await expect(page.locator('.card.is-other')).toHaveCount(7);
  await expect(card(page, 'sec1')).toContainText('Relais');
  await expect(card(page, 'log1')).toHaveClass(/is-other/);
  await expect(page.locator('.links g.is-followed')).toHaveCount(5);
  // A dimmed card is edited like any other.
  await card(page, 'log1').locator('textarea').fill('Envoie un SMS');
  await expect(card(page, 'log1')).toHaveCSS('opacity', '1');

  await hideOthers(page);
  await expect(page.locator('.persona-row')).toHaveCount(5);
  await expect(page.locator('.card')).toHaveCount(11);
  await expect(page.locator('.links g')).toHaveCount(5);
  // The step she isn't in is folded, and its phase with it; a click unfolds it.
  await expect(page.locator('.step.is-folded')).toHaveCount(1);
  expect((await page.locator('.step.is-folded').boundingBox())!.width).toBeLessThan(40);
  await expect(page.locator('.phase.is-folded')).toHaveCount(1);
  await page.locator('.step.is-folded').click();
  await expect(page.locator('.step.is-folded')).toHaveCount(0);

  // Without relays, her row alone.
  await (await menu(page)).getByText('Garder ses relais').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.persona-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Persona suivant' }).click();
  await expect(bar(page)).toContainText('Vous suivez Secrétariat');
  await page.getByRole('button', { name: 'Voir tout le monde' }).click();
  await expect(page.locator('.persona-row')).toHaveCount(6);
  await expect(bar(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('brings back what is asked for while hidden, and keeps the tools on one line', async ({ page }) => {
  await openMap(page);
  await follow(page);
  await hideOthers(page);
  // A step just added isn't folded away under the pointer.
  await page.getByRole('button', { name: 'Étape', exact: true }).click();
  await expect(page.locator('.step')).toHaveCount(8);
  await expect(page.locator('.step.is-folded')).toHaveCount(0);
  await expect(page.locator('.step').last().locator('textarea')).toBeFocused();
  // A comment on a hidden card.
  await page.getByRole('button', { name: /Commentaires/ }).first().click();
  await page.locator('.comment-go', { hasText: 'Voir avec le cabinet' }).click();
  await expect(card(page, 'cpt6').locator('textarea')).toBeFocused();
  await expect(bar(page)).toHaveCount(0);

  await page.setViewportSize({ width: 1024, height: 768 });
  await follow(page);
  await card(page, 'pat0').locator('textarea').click();
  expect((await toolbar(page).boundingBox())!.height).toBe(48);
});

test('presents the persona followed, or one persona after the other', async ({ page }) => {
  await openMap(page);
  await follow(page);
  const name = page.locator('.present-title');
  await page.getByRole('button', { name: 'Présenter', exact: true }).click();
  await expect(page.locator('.persona-row')).toHaveCount(5);
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await expect(name).toContainText('Va à la pharmacie');
  // Billing, where she isn't, is not a stop.
  await page.keyboard.press('ArrowRight');
  await expect(name).toContainText('Va à la pharmacie');
  await page.keyboard.press('Escape');
  await expect(page.locator('.persona-row')).toHaveCount(6);

  await pickPresented(page, 'Patiente', 'Comptabilité');
  await page.getByRole('button', { name: 'Présenter', exact: true }).click();
  await expect(page.locator('.persona-row')).toHaveCount(6);
  await page.keyboard.press('ArrowRight');
  await expect(name).toContainText('Parcours : Patiente');
  await expect(page.locator('.persona-row')).toHaveCount(5);
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
  await expect(name).toContainText('Parcours : Comptabilité');
  await page.keyboard.press('ArrowRight');
  await expect(name).toContainText('Comptabilité · Étape 7 / 7', { ignoreCase: true });
  await expect(name).toContainText('Facturation');
});

test('exports what the persona followed sees, and an HTML presentation persona by persona', async ({ page }) => {
  await openMap(page);
  await follow(page);
  await page.keyboard.press('ControlOrMeta+e');
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toContainText('Vous suivez Patiente');
  await page.locator('input[name=export-format][value=pdf]').check({ force: true });
  const pdf = page.waitForEvent('download');
  await dialog.locator('.btn-primary').click();
  expect((await pdf).suggestedFilename()).toContain('Patiente');
  // Back to dimmed once exported.
  await expect(page.locator('.card')).toHaveCount(18);

  await pickPresented(page, 'Patiente', 'Comptabilité');
  await page.keyboard.press('ControlOrMeta+e');
  await page.locator('input[name=export-format][value=html]').check({ force: true });
  const html = page.waitForEvent('download');
  await dialog.locator('.btn-primary').click();
  const text = await readFile(await (await html).path(), 'utf8');
  expect(text).toContain('Parcours : Patiente');
  expect(text).toContain('Parcours : Comptabilité');
  await expect(bar(page)).toContainText('Vous suivez Patiente');
});
