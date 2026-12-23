// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { expect, test, type Page } from '@playwright/test';
import { startProject } from './helpers';

/** Picks a persona's type in the open toolbar: "Personne" or "Logiciel ou système". */
async function pickNature(page: Page, nature: 'Personne' | 'Logiciel ou système') {
  await page.getByRole('button', { name: /^Type de persona/ }).click();
  await page.getByRole('button', { name: nature, exact: true }).click();
}

test('turns a map persona into software: a rounded square on the map and on its sheet', async ({ page }) => {
  await startProject(page);
  const row = page.locator('.persona-row').nth(1);
  await row.getByRole('textbox', { name: 'Nom du persona' }).fill('Logiciel');
  await expect(row.locator('.avatar')).not.toHaveClass(/avatar-system/);
  await pickNature(page, 'Logiciel ou système');
  await expect(row.locator('.avatar')).toHaveClass(/avatar-system/);
  expect(await row.locator('.avatar').evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('28%');
  // The others stay round.
  await expect(page.locator('.persona-row').first().locator('.avatar')).not.toHaveClass(/avatar-system/);

  // Its sheet follows, and turns it back into a person.
  await row.locator('.persona').hover();
  await row.getByRole('button', { name: 'Créer sa fiche' }).click();
  await page.locator('dialog[open] .tpl-card').filter({ hasText: 'Persona classique' }).click();
  await expect(page.locator('.sheet-avatar')).toHaveClass(/avatar-system/);
  await page.locator('.sheet').getByRole('textbox', { name: 'Nom du persona' }).click();
  await pickNature(page, 'Personne');
  await expect(page.locator('.sheet-avatar')).not.toHaveClass(/avatar-system/);
  await page.locator('.doc-tab').filter({ hasText: 'Map' }).locator('.doc-tab-btn').click();
  await expect(page.locator('.persona-row').nth(1).locator('.avatar')).not.toHaveClass(/avatar-system/);
});
