// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

/** A 4 × 3 picture, orange. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEklEQVR4nGP4n2+GiRiGlSgAuhVLwZu3UNMAAAAASUVORK5CYII=';

const clinic = fileURLToPath(new URL('./fixtures/liens-personas.mapline', import.meta.url));

/**
 * The Clinique du Parc (two maps, a flow, three sheets, persona links), its
 * flow made longer and detailing the second step of the first map.
 */
async function clinicFile(path: string) {
  const project = JSON.parse(await readFile(clinic, 'utf8'));
  const flow = project.docs.find((d: { kind: string }) => d.kind === 'flow').flow;
  flow.source = { docId: 'map1', kind: 'step', id: 's1' };
  flow.nodes.push({ id: 'n3', kind: 'decision', col: 2, row: 0, text: 'Créneau libre ?', img: `data:image/png;base64,${PNG}` }, { id: 'n4', kind: 'end', col: 3, row: 0, text: 'RDV confirmé' });
  flow.links.push({ id: 'l2', from: 'n2', to: 'n3' }, { id: 'l3', from: 'n3', to: 'n4', label: 'Oui' });
  // Two arrows on the first map, and a picture in its storyboard.
  const map = project.docs[0].map;
  map.links = [
    { id: 'a1', from: 'ines1', to: 'paul1', label: 'Rappel' },
    { id: 'a2', from: 'paul0', to: 'paul1' },
  ];
  map.storyboard = true;
  map.scenes = { s1: { img: `data:image/png;base64,${PNG}`, text: 'Le SMS de rappel' } };
  await writeFile(path, JSON.stringify(project));
}

async function exportHtml(page: Page, file: string, to: string): Promise<string> {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ouvrir un projet…' }).click();
  await (await chooser).setFiles(file);
  await expect(page.locator('.board')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+e');
  await page.locator('input[name=export-format][value=html]').check({ force: true });
  await expect(page.locator('dialog[open]')).toContainText('sans l’app ni connexion');
  await expect(page.locator('dialog[open]').getByRole('button', { name: 'Copier' })).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.locator('dialog[open] .btn-primary').click();
  expect((await download).suggestedFilename()).toBe('Clinique du Parc.html');
  await copyFile(await (await download).path(), to);
  return to;
}

test('exports the presentation as one HTML page that presents without the app or a network', async ({ page, context }, info) => {
  test.setTimeout(90_000);
  const project = info.outputPath('clinique.mapline');
  await clinicFile(project);
  const html = await exportHtml(page, project, info.outputPath('Clinique du Parc.html'));
  // Back where it was: the first map, every document still there.
  await expect(page.locator('.doc-tab, [role=tab]').first()).toBeVisible();

  const text = await readFile(html, 'utf8');
  expect(text).not.toMatch(/(src|href)=["']?https?:/i);

  // Opened from the disk, with every request outside the page refused and counted.
  const outside: string[] = [];
  await context.route(/^(?!data:|blob:|file:)/, (route) => {
    outside.push(route.request().url());
    return route.abort();
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`file://${encodeURI(html)}`);
  const kicker = page.locator('.present-kicker');
  const name = page.locator('.present-name');
  await expect(kicker).toHaveText('Parcours de soin · 1/7 · Vue d’ensemble');
  await expect(name).toHaveText('Clinique du Parc');
  await expect(page.getByRole('button', { name: 'Précédent' })).toBeDisabled();
  await expect(page.locator('.doc img').first()).toHaveJSProperty('complete', true);

  const arrows = page.locator('.doc .arrow');
  await expect(arrows).toHaveCount(2);
  await expect(page.locator('.doc .label')).toHaveText('Rappel');
  await expect(page.locator('.doc .arrow.is-off')).toHaveCount(0);

  // A map, step by step: the step shown whole, the others dimmed, its arrows only.
  await page.keyboard.press('ArrowRight');
  await expect(kicker).toContainText('Parcours de soin · Étape 1 / 7');
  await expect(arrows.nth(0)).toHaveClass(/is-off/);
  await expect(arrows.nth(1)).not.toHaveClass(/is-off/);
  await expect(page.locator('.doc .label')).toHaveClass(/is-off/);
  await page.keyboard.press('ArrowRight');
  await expect(kicker).toContainText('Étape 2 / 7');
  await expect(page.locator('.doc .arrow.is-off')).toHaveCount(0);
  await expect(page.locator('.doc .label')).not.toHaveClass(/is-off/);
  const shownPieces = page.locator('.doc .piece:not(.is-off)');
  expect(await shownPieces.count()).toBeGreaterThan(0);
  for (const i of await shownPieces.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.i))) expect(i).toBe('1');
  // The flow detailing the step: one click opens it.
  await page.getByRole('button', { name: 'Voir le flow Prise de RDV en ligne' }).click();
  await expect(kicker).toContainText('Prise de RDV en ligne · 3/7 · Vue d’ensemble');

  // A flow, column by column: the next ones not shown yet, nor their arrows.
  await page.keyboard.press('ArrowRight');
  await expect(kicker).toContainText('Étape 1 / 4');
  await expect(name).toHaveText('Début');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(name).toHaveText('Créneau libre ?');
  await expect(page.locator('.doc .label')).toHaveClass(/is-off/);
  // The column's capture, large, beside the flow.
  await expect(page.locator('.present-shots')).toBeVisible();
  await expect(page.locator('.present-shots figcaption')).toHaveText('Créneau libre ?');
  await expect(page.locator('.present-shots img')).toHaveJSProperty('complete', true);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.present-shots')).toBeHidden();
  await expect(page.locator('.doc .label')).not.toHaveClass(/is-off/);
  await expect(page.locator('.doc .label')).toHaveText('Oui');

  // Back from the flow: the last step of the map before it.
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  await expect(kicker).toContainText('Remboursement · Étape 2 / 2');

  // To the end: sheets and persona links, one page each.
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
  await expect(kicker).toContainText('· 7/7');
  await expect(page.getByRole('button', { name: 'Suivant' })).toBeDisabled();

  // A reload keeps the place.
  await page.reload();
  await expect(kicker).toContainText('· 7/7');
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('exports only the tabs ticked', async ({ page }, info) => {
  test.setTimeout(90_000);
  const project = info.outputPath('clinique.mapline');
  await clinicFile(project);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ouvrir un projet…' }).click();
  await (await chooser).setFiles(project);
  await expect(page.locator('.board')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+e');
  const dialog = page.locator('dialog[open]');
  await dialog.locator('input[name=export-format][value=html]').check({ force: true });
  await dialog.getByRole('button', { name: 'Certains onglets' }).click();
  const boxes = dialog.locator('.export-doc-list input[type=checkbox]');
  await expect(boxes).toHaveCount(7);
  // None ticked: nothing to export.
  for (let i = 0; i < 7; i++) await boxes.nth(i).uncheck();
  await expect(dialog.locator('.btn-primary')).toBeDisabled();
  // The first map and the persona links: the flow it opens is left out, so is its button.
  await boxes.nth(0).check();
  await boxes.nth(6).check();
  const download = page.waitForEvent('download');
  await dialog.locator('.btn-primary').click();
  const html = info.outputPath('deux onglets.html');
  await copyFile(await (await download).path(), html);

  await page.goto(`file://${encodeURI(html)}`);
  const kicker = page.locator('.present-kicker');
  await expect(kicker).toHaveText('Parcours de soin · 1/2 · Vue d’ensemble');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(kicker).toContainText('Étape 2 / 7');
  await expect(page.locator('.present-flow')).toHaveCount(0);
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
  await expect(kicker).toContainText('· 2/2');
  await expect(page.getByRole('button', { name: 'Suivant' })).toBeDisabled();
});

test('lists what a presentation would miss before the export, and opens it', async ({ page }, info) => {
  const file = info.outputPath('clinique.mapline');
  const project = JSON.parse(await readFile(clinic, 'utf8'));
  const flow = project.docs.find((d: { kind: string }) => d.kind === 'flow').flow;
  flow.nodes = [
    { id: 'q', kind: 'choice', col: 0, row: 0, text: 'Déjà un compte ?' },
    { id: 'a', kind: 'activity', col: 1, row: 0, text: 'Se connecte' },
    { id: 'b', kind: 'activity', col: 1, row: 1, text: 'Crée son compte' },
  ];
  flow.links = [{ id: 'l1', from: 'q', to: 'a', label: 'Oui' }, { id: 'l2', from: 'q', to: 'b' }];
  await writeFile(file, JSON.stringify(project));
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ouvrir un projet…' }).click();
  await (await chooser).setFiles(file);
  await expect(page.locator('.board')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+e');
  const items = page.locator('.export-check-item');
  await expect(items).toHaveCount(0);
  await page.locator('input[name=export-format][value=html]').check({ force: true });
  await expect(items.filter({ hasText: 'Branche sans réponse : Déjà un compte ? → Crée son compte' })).toHaveCount(1);
  const sheet = items.filter({ hasText: 'Fiche reliée à aucun persona' });
  await expect(sheet).toHaveCount(1);
  // The branch opens where it is answered.
  await items.first().click();
  await page.locator('.flow-answer .btn').filter({ hasText: 'Non' }).click();
  await page.keyboard.press('ControlOrMeta+e');
  await expect(items).toHaveCount(1);
  // The sheet is linked from its toolbar.
  await sheet.click();
  await page.getByRole('combobox', { name: 'Relier à un persona…' }).selectOption({ index: 1 });
  await expect(page.locator('.sheet-link')).toContainText('Liée à');
  await page.keyboard.press('ControlOrMeta+e');
  await expect(items).toHaveCount(0);
  await expect(page.locator('.export-check.is-ok')).toBeVisible();
});
