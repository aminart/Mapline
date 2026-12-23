// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { arrowsOverCards } from './helpers';

const CARDS = '.flow [data-node]';
const NAMES = ['Choisir un créneau', 'Déjà un compte ?', 'Se connecter', 'Créer un compte', 'Confirmer le RDV'];

/** A new project with the user flow template, its cards named as a booking flow. */
async function bookingFlow(page: Page) {
  await page.goto('/');
  await page.locator('.start').getByRole('button', { name: 'Flow', exact: true }).click();
  await page.locator('.start .tpl-card').filter({ hasText: 'Flow utilisateur' }).click();
  await expect(page.locator('.flow')).toBeVisible();
  const texts = page.getByRole('textbox', { name: 'Texte de la carte' });
  for (let i = 0; i < NAMES.length; i++) await texts.nth(i + 1).fill(NAMES[i]);
  await page.locator('.canvas').click({ position: { x: 5, y: 5 } });
}

/** A phone-sized wireframe as a PNG file, drawn by the browser, named like a frame exported from a design tool. */
async function wireframe(page: Page, name: string, title: string, color: string) {
  const base64 = await page.evaluate(
    ([title, color]) => {
      const c = document.createElement('canvas');
      c.width = 390;
      c.height = 844;
      const g = c.getContext('2d')!;
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 390, 844);
      g.fillStyle = color;
      g.fillRect(0, 0, 390, 120);
      g.fillStyle = '#ffffff';
      g.font = 'bold 28px sans-serif';
      g.fillText(title, 24, 90);
      g.fillStyle = '#e6e9ee';
      for (let i = 0; i < 4; i++) g.fillRect(24, 160 + i * 110, 342, 90);
      g.fillStyle = color;
      g.fillRect(24, 740, 342, 60);
      return c.toDataURL('image/png').split(',')[1];
    },
    [title, color],
  );
  return { name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}

/** Imports pictures through the Screens menu. */
async function importScreens(page: Page, files: Awaited<ReturnType<typeof wireframe>>[]) {
  await page.getByRole('button', { name: 'Écrans' }).click();
  await page.locator('.shot-menu input[type="file"]').setInputFiles(files);
  await expect(page.locator('.shot-import')).toBeVisible();
}

test('imports exported frames onto the cards with the same name, a new card for the others', async ({ page }) => {
  await bookingFlow(page);
  const files = [
    await wireframe(page, '01 Choisir un creneau.png', 'Créneaux', '#0e7c86'),
    await wireframe(page, '02_se-connecter.png', 'Connexion', '#2f55d4'),
    await wireframe(page, '03 Créer un compte.png', 'Créer un compte', '#2f55d4'),
    await wireframe(page, '04 Paiement.png', 'Paiement', '#6b4fbb'),
  ];
  await importScreens(page, files);
  const dialog = page.locator('.shot-import');
  await expect(dialog.locator('.shot-note')).toHaveText(['Même nom que la carte', 'Même nom que la carte', 'Même nom que la carte', 'Aucune carte de ce nom : une carte sera créée']);
  // Phone screens: a tall format is offered.
  await expect(dialog.getByRole('radio', { name: '9:16 · détecté' })).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: 'test-results/flow-shots/1-import.png' });
  await dialog.getByRole('button', { name: 'Importer (4)' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.locator(CARDS)).toHaveCount(8);
  await expect(page.locator(`${CARDS} .flow-shot`)).toHaveCount(4);
  for (const name of ['Choisir un créneau', 'Se connecter', 'Créer un compte', 'Paiement']) await expect(page.locator(CARDS).getByRole('img', { name: `Capture de l’écran « ${name} »` })).toHaveCount(1);
  // Rows grow to the captures: no arrow runs over a card.
  expect(await arrowsOverCards(page, CARDS)).toEqual([]);
  await page.screenshot({ path: 'test-results/flow-shots/2-flow.png' });

  // A capture opens large; the arrows go through the flow's captures.
  await page.getByRole('button', { name: 'Voir en grand la capture de « Choisir un créneau »' }).click();
  const viewer = page.locator('.shot-viewer');
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('.present-name')).toHaveText('Choisir un créneau');
  // Column by column, top to bottom: the new card sits under the first activity.
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('.present-name')).toHaveText('Paiement');
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('.present-name')).toHaveText('Se connecter');
  await page.screenshot({ path: 'test-results/flow-shots/3-viewer.png' });
  await viewer.getByRole('button', { name: 'Fermer' }).click();
  await expect(viewer).toBeHidden();

  // Hidden on the cards, they are kept: a small button still opens each.
  await page.getByRole('button', { name: 'Écrans' }).click();
  await page.getByRole('button', { name: 'Afficher les captures sur les cartes' }).click();
  await expect(page.locator(`${CARDS} .flow-shot`)).toHaveCount(0);
  await expect(page.locator(`${CARDS} .flow-shot-chip`)).toHaveCount(4);
  await page.getByRole('button', { name: 'Afficher les captures sur les cartes' }).click();
  await expect(page.locator(`${CARDS} .flow-shot`)).toHaveCount(4);
});

test('presents a column with its captures large beside the flow', async ({ page }) => {
  await bookingFlow(page);
  await importScreens(page, [await wireframe(page, 'Se connecter.png', 'Connexion', '#2f55d4'), await wireframe(page, 'Créer un compte.png', 'Créer un compte', '#2f55d4')]);
  await page.locator('.shot-import').getByRole('button', { name: 'Importer (2)' }).click();
  await page.getByRole('button', { name: 'Présenter' }).click();
  const next = page.getByRole('button', { name: 'Suivant' });
  // Overview, then the start, the first activity and the choice: no capture yet.
  for (let i = 0; i < 3; i++) await next.click();
  await expect(page.locator('.present-shots')).toHaveCount(0);
  await next.click();
  const panel = page.locator('.present-shots');
  await expect(panel).toBeVisible();
  await expect(panel.locator('figcaption')).toHaveText(['Se connecter', 'Créer un compte']);
  // On the cards, the captures make way for the large ones.
  await expect(page.locator(`${CARDS} .flow-shot`)).toHaveCount(0);
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/flow-shots/4-presentation.png' });
  await next.click();
  await expect(panel).toHaveCount(0);
});

test('a picture dropped on a card goes on that card; several go to the import dialog', async ({ page }) => {
  await bookingFlow(page);
  const drop = async (selector: string, names: string[]) => {
    const data = await page.evaluateHandle((names) => {
      const dt = new DataTransfer();
      for (const name of names) {
        const c = document.createElement('canvas');
        c.width = 1440;
        c.height = 1024;
        const bin = atob(c.toDataURL('image/png').split(',')[1]);
        const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
        dt.items.add(new File([bytes], name, { type: 'image/png' }));
      }
      return dt;
    }, names);
    await page.locator(selector).first().dispatchEvent('dragover', { dataTransfer: data });
    await page.locator(selector).first().dispatchEvent('drop', { dataTransfer: data });
  };
  const target = page.locator(CARDS).filter({ has: page.locator('textarea') }).nth(3);
  await expect(target.locator('textarea')).toHaveValue('Se connecter');
  await target.dispatchEvent('drop', {
    dataTransfer: await page.evaluateHandle(() => {
      const dt = new DataTransfer();
      const c = document.createElement('canvas');
      c.width = 390;
      c.height = 844;
      const bin = atob(c.toDataURL('image/png').split(',')[1]);
      dt.items.add(new File([Uint8Array.from(bin, (ch) => ch.charCodeAt(0))], 'x.png', { type: 'image/png' }));
      return dt;
    }),
  });
  await expect(target.locator('.flow-shot')).toHaveCount(1);
  await expect(page.locator('.shot-import')).toBeHidden();

  // Two pictures on the flow: they are matched in the dialog.
  await drop('.flow-doc', ['Accueil.png', 'Créer un compte.png']);
  await expect(page.locator('.shot-import')).toBeVisible();
  await expect(page.locator('.shot-import .shot-note')).toHaveText(['Aucune carte de ce nom : une carte sera créée', 'Même nom que la carte']);
  await page.locator('.shot-import').getByRole('button', { name: 'Annuler' }).click();
  await expect(page.locator('.shot-import')).toBeHidden();
});

test('the PDF of a flow gives each capture a page of its own, unless unticked', async ({ page }) => {
  await bookingFlow(page);
  await importScreens(page, [await wireframe(page, '01 Choisir un creneau.png', 'Créneaux', '#0e7c86'), await wireframe(page, '02 Se connecter.png', 'Connexion', '#2f55d4')]);
  await page.locator('.shot-import').getByRole('button', { name: 'Importer (2)' }).click();
  await expect(page.locator(`${CARDS} .flow-shot`)).toHaveCount(2);

  const exportPdf = async (shotPages: boolean) => {
    await page.keyboard.press('ControlOrMeta+e');
    await page.locator('input[name=export-format][value=pdf]').check({ force: true });
    const box = page.getByRole('checkbox', { name: 'Une page par capture, en grand (2)' });
    await box.setChecked(shotPages, { force: true });
    const download = page.waitForEvent('download');
    await page.locator('dialog[open] .btn-primary').click();
    const pdf = (await readFile(await (await download).path())).toString('latin1');
    return pdf.match(/\/MediaBox \[[^\]]*\]/g) ?? [];
  };
  // The flow, then « Choisir un créneau » and « Se connecter », in reading order.
  expect(await exportPdf(true)).toHaveLength(3);
  expect(await exportPdf(false)).toHaveLength(1);
});
