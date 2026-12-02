// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { expect, test } from '@playwright/test';
import { addActivity, startProject } from './helpers';

// In a browser there is no desktop app to call DeepL: a fake engine stands in,
// writing each text as "[en] text" or "[fr] text" and counting the texts sent.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __maplineTranslate: (t: string[], f: string, to: string) => Promise<string[]>; __sent: number };
    w.__sent = 0;
    w.__maplineTranslate = async (texts, _from, to) => {
      w.__sent += texts.length;
      return texts.map((s) => `[${to}] ${s}`);
    };
  });
});

async function switchTo(page: import('@playwright/test').Page, label: string, code: 'FR' | 'EN') {
  const menu = page.locator('details.help');
  if (!(await menu.evaluate((d: HTMLDetailsElement) => d.open))) await page.getByLabel(label).click();
  await page.getByRole('button', { name: code, exact: true }).click();
}

test('translates the texts with the language, and gives them back', async ({ page }) => {
  await startProject(page);
  const objective = page.locator('.objective textarea');
  await objective.fill('Réserver en 3 minutes');
  await addActivity(page, 0, 0, 'Choisit un créneau');
  await page.keyboard.press('Escape');

  await switchTo(page, 'Thème, langue et raccourcis clavier', 'EN');
  await expect(objective).toHaveValue('[en] Réserver en 3 minutes');
  await expect(page.locator('.persona-grid [data-act] textarea').first()).toHaveValue('[en] Choisit un créneau');
  await expect(page.getByLabel('Phase name').first()).toHaveValue(/^\[en\] /);

  // Back in French: the texts as they were typed, without asking the engine.
  const sent = await page.evaluate(() => (window as unknown as { __sent: number }).__sent);
  await switchTo(page, 'Theme, language and keyboard shortcuts', 'FR');
  await expect(objective).toHaveValue('Réserver en 3 minutes');
  expect(await page.evaluate(() => (window as unknown as { __sent: number }).__sent)).toBe(sent);

  // One undo step puts the English texts back.
  await page.locator('details.help').evaluate((d: HTMLDetailsElement) => (d.open = false));
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(objective).toHaveValue('[en] Réserver en 3 minutes');
});

test('switching it off changes only the interface', async ({ page }) => {
  await startProject(page);
  const objective = page.locator('.objective textarea');
  await objective.fill('Réserver en 3 minutes');
  await page.getByLabel('Thème, langue et raccourcis clavier').click();
  await page.getByLabel('Traduire aussi le contenu des documents').uncheck();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
  await expect(objective).toHaveValue('Réserver en 3 minutes');
});
