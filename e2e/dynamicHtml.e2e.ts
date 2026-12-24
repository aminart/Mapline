// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const clinic = fileURLToPath(new URL('./fixtures/liens-personas.mapline', import.meta.url));

/** The Clinique du Parc, its flow with a choice and detailing the second step of the first map. */
async function clinicFile(path: string) {
  const project = JSON.parse(await readFile(clinic, 'utf8'));
  const flow = project.docs.find((d: { kind: string }) => d.kind === 'flow').flow;
  flow.source = { docId: 'map1', kind: 'step', id: 's1' };
  flow.nodes = [
    { id: 'a', kind: 'start', col: 0, row: 0, text: 'Besoin de soin' },
    { id: 'q', kind: 'choice', col: 1, row: 0, text: 'Déjà un compte ?' },
    { id: 'b', kind: 'activity', col: 2, row: 0, text: 'Se connecte' },
    { id: 'c', kind: 'activity', col: 2, row: 1, text: 'Crée son compte' },
    { id: 'z', kind: 'end', col: 3, row: 0, text: 'RDV confirmé' },
  ];
  flow.links = [
    { id: 'l1', from: 'a', to: 'q' },
    { id: 'l2', from: 'q', to: 'b', label: 'Oui' },
    { id: 'l3', from: 'q', to: 'c', label: 'Non' },
    { id: 'l4', from: 'b', to: 'z' },
    { id: 'l5', from: 'c', to: 'z' },
  ];
  project.docs[0].map.personas.find((p: { name: string }) => p.name === 'Paul Garnier').system = true;
  project.docs[0].map.links = [{ id: 'a1', from: 'ines1', to: 'paul1', label: 'Rappel' }];
  await writeFile(path, JSON.stringify(project));
}

async function exportDynamic(page: Page, file: string, to: string) {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ouvrir un projet…' }).click();
  await (await chooser).setFiles(file);
  await expect(page.locator('.board, .flow').first()).toBeVisible();
  await page.keyboard.press('ControlOrMeta+e');
  const dialog = page.locator('dialog[open]');
  await dialog.locator('input[name=export-format][value=html]').check({ force: true });
  await dialog.getByRole('button', { name: 'Dynamique' }).click();
  await expect(dialog).toContainText('La map en parcours guidé');
  // What it will weigh is known before it is made.
  await expect(dialog).toContainText(/Poids du fichier : \d+ Ko/);
  await dialog.getByRole('textbox', { name: 'Sur-titre' }).fill('Restitution de recherche');
  await expect(dialog.getByText('Résolution')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await dialog.locator('.btn-primary').click();
  await copyFile(await (await download).path(), to);
}

/** Opens the page with no way out, and keeps what it gets wrong. */
async function openAlone(page: Page, html: string, hash = '') {
  const wrong: string[] = [];
  await page.context().route(/^(?!data:|blob:|file:)/, (route) => {
    wrong.push(route.request().url());
    return route.abort();
  });
  page.on('pageerror', (e) => wrong.push(e.message));
  await page.goto(`file://${encodeURI(html)}${hash}`);
  return wrong;
}

test('exports a journey through the map, without the app or a network', async ({ page }, info) => {
  const project = info.outputPath('clinique.mapline');
  await clinicFile(project);
  const html = info.outputPath('Clinique du Parc.html');
  await exportDynamic(page, project, html);
  const wrong = await openAlone(page, html);

  await expect(page.getByRole('heading', { name: 'Avec qui partez-vous ?' })).toBeVisible();
  await expect(page.locator('#over')).toContainText('Restitution de recherche');
  // Two maps: the other one has its own personas.
  await page.locator('#maps').getByRole('button', { name: 'Remboursement' }).click();
  await expect(page.locator('#over')).toContainText('Remboursement');
  await page.locator('#maps').getByRole('button').first().click();

  // Software or a system has a rounded square, a person a circle.
  await expect(page.locator('#crew .face.sys')).toHaveCount(1);
  // One persona's path, step by step, then whole. Words are real ones, over the canvas.
  await page.locator('#crew').getByRole('button', { name: /^Paul Garnier/ }).click();
  await page.locator('#go').click();
  const said = page.locator('#say');
  await expect(said).toContainText('Paul Garnier : ');
  const first = await said.textContent();
  await page.keyboard.press('ArrowRight');
  await expect(said).not.toHaveText(first!);
  await page.locator('#all').click();
  await expect(page.locator('#ink')).toContainText('Le chemin de Paul Garnier');
  await expect(page.locator('#cs')).toContainText('étape');

  // The address keeps the place.
  await expect(page).toHaveURL(/avec=paul-garnier.*vue=entiere/);
  await page.reload();
  await expect(page.locator('#ink')).toContainText('Le chemin de Paul Garnier');
  // The browser keeps the place by numbers, under a key without names: other local pages may read it.
  const kept = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  expect(kept).toMatch(/mapline:/);
  expect(kept).not.toMatch(/paul|garnier|clinique|voyage:/i);
  // And the home page offers to go back there.
  await page.locator('#home').click();
  await page.locator('#again').click();
  await expect(page.locator('#ink')).toContainText('Le chemin de Paul Garnier');

  // A persona's sheet, from their face on the ribbon.
  await page.locator('#spots').getByRole('button', { name: 'Fiche de Paul Garnier' }).press('Enter');
  await expect(page.locator('#who')).toContainText('Paul Garnier');
  await page.keyboard.press('Escape');
  await expect(page.locator('#who')).toBeHidden();

  // Any word leads to its place.
  await page.locator('#home').click();
  await page.keyboard.press('/');
  await page.locator('#q').fill('cree son COMPTE');
  await page.locator('#res .hit').first().click();
  await expect(page.locator('#track .col.now')).toContainText('Crée son compte');
  expect(wrong).toEqual([]);
});

test('goes through a flow, its choices made by the viewer', async ({ page }, info) => {
  const project = info.outputPath('clinique.mapline');
  await clinicFile(project);
  const html = info.outputPath('flow.html');
  await exportDynamic(page, project, html);
  const wrong = await openAlone(page, html);
  await page.locator('#flist button').first().click();
  const now = page.locator('#track .col.now');
  await expect(now).toContainText('Besoin de soin');
  await page.keyboard.press('ArrowRight');
  await expect(now).toContainText('Déjà un compte ?');
  await page.keyboard.press('2');
  await expect(now).toContainText('Crée son compte');
  // ↑ ↓: the same place on the other answer.
  await page.keyboard.press('ArrowUp');
  await expect(now).toContainText('Se connecte');
  await page.keyboard.press('ArrowRight');
  await expect(now).toContainText('RDV confirmé');
  await expect(now).toContainText('les chemins Oui / Non se rejoignent ici');
  // Both answers seen: only the way back is left.
  await expect(page.locator('#fm')).toBeHidden();
  await page.locator('.dot').first().click();
  await expect(now).toContainText('Besoin de soin');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Avec qui partez-vous ?' })).toBeVisible();
  expect(wrong).toEqual([]);
});

test('shows and counts every pain and need of a step, not only the first', async ({ page }, info) => {
  const file = info.outputPath('irritants.mapline');
  await clinicFile(file);
  const project = JSON.parse(await readFile(file, 'utf8'));
  const { map } = project.docs[0];
  const paulRow = map.personas.find((p: { name: string }) => p.name === 'Paul Garnier');
  const paul = paulRow.id;
  // Shown on the map: a hidden row stays in the app.
  paulRow.showNeeds = true;
  // The last step: Paul does nothing there, but something hurts.
  const [first, last] = [map.steps[0].id, map.steps.at(-1).id];
  map.needs = { [`${paul}:${first}`]: { needs: 'Besoin un\nBesoin deux', pains: 'Trop long\nTrop cher\nTrop loin\nTrop tard' }, [`${paul}:${last}`]: { needs: '', pains: 'Aucune nouvelle' } };
  await writeFile(file, JSON.stringify(project));
  const html = info.outputPath('irritants.html');
  await exportDynamic(page, file, html);
  const wrong = await openAlone(page, html, '#avec=paul-garnier&vue=entiere');
  await expect(page.locator('#cp')).toHaveText('5 irritants');
  await expect(page.locator('#cn')).toHaveText('2 besoins');
  await page.keyboard.press('1');
  // Those that don't fit take turns.
  for (const text of ['Trop long', 'Trop cher', 'Trop loin', 'Trop tard']) {
    await expect(page.locator('#say')).toContainText(text);
    await expect(page.locator('#ink')).toContainText(text, { timeout: 16_000 });
  }
  // A bubble says what it is; pains and needs are shown or hidden apart.
  const ink = page.locator('#ink');
  await expect(ink).toContainText('Irritant');
  await page.keyboard.press('b');
  await expect(ink).toContainText('Besoin un', { timeout: 20_000 });
  await page.keyboard.press('i');
  await expect(ink).not.toContainText('Irritant');
  await expect(page.locator('#say')).not.toContainText('Trop long');
  await expect(ink).toContainText('Besoin un');
  await expect(page).toHaveURL(/besoins=oui&irritants=non/);
  await page.reload();
  await expect(page.locator('#aches')).toHaveAttribute('aria-pressed', 'false');
  expect(wrong).toEqual([]);
});

test('leaves nothing of the project out: objective, briefs, tags, rows, arrow words, facts, links', async ({ page }, info) => {
  const file = info.outputPath('tout.mapline');
  await clinicFile(file);
  const project = JSON.parse(await readFile(file, 'utf8'));
  const { map } = project.docs[0];
  map.activities['paul:s0-0'].tags = ['urgent'];
  map.textRows = Array.from({ length: 8 }, (_, i) => ({ id: `row${i}`, title: `Ligne ${i + 1}`, cells: { s0: `Contenu ${i + 1}` } }));
  map.links.push({ id: 'a2', from: 'paul0', to: 'ines1', label: 'le lendemain' }, { id: 'a3', from: 'paul0', to: 'paul1', label: 'après deux semaines' });
  const { flow } = project.docs.find((d: { kind: string }) => d.kind === 'flow');
  flow.brief = 'Du besoin au rendez-vous confirmé.';
  flow.nodes[0].tags = ['à tester'];
  project.docs.find((d: { id: string }) => d.id === 'sheet-paul').sheet.fields = [{ id: 'f1', label: 'Âge', value: '72 ans' }];
  await writeFile(file, JSON.stringify(project));
  const html = info.outputPath('tout.html');
  await exportDynamic(page, file, html);
  const wrong = await openAlone(page, html);

  await expect(page.locator('#aim')).toContainText('Objectif : Soigner Paul au quotidien');
  // Short enough: nothing to unfold.
  await expect(page.locator('#aim button')).toBeHidden();
  await page.locator('#flist button').first().click();
  await expect(page.locator('#track .col.now')).toContainText('Du besoin au rendez-vous confirmé.');
  await expect(page.locator('#track .col.now .tags')).toHaveText('à tester');
  await page.keyboard.press('Escape');

  await page.locator('#crew').getByRole('button', { name: /^Paul Garnier/ }).click();
  await page.locator('#crew').getByRole('button', { name: /^Inès Bakri/ }).click();
  await page.locator('#go').click();
  const ink = page.locator('#ink');
  for (const text of ['urgent', 'le lendemain', 'après deux semaines', 'Contenu 1', 'Contenu 6']) await expect(ink).toContainText(text);
  // Eight rows: the last two take their turn.
  await expect(ink).toContainText('Contenu 8', { timeout: 10_000 });
  await page.locator('#all').click();
  await expect(ink).toContainText('Ligne 8');

  // The rows can be put away, and the address remembers it.
  await page.getByRole('button', { name: 'Lignes', exact: true }).click();
  await expect(ink).not.toContainText('Ligne 8');
  await expect(page).toHaveURL(/lignes=non/);

  await page.locator('#spots').getByRole('button', { name: 'Fiche de Paul Garnier' }).press('Enter');
  const sheet = page.locator('#who');
  await expect(sheet).toContainText('Âge : 72 ans');
  await expect(sheet).toContainText('Paul Garnier → Inès Bakri');
  await expect(sheet.getByRole('img', { name: 'Lien moyen' }).first()).toBeVisible();
  expect(wrong).toEqual([]);
});

test('draws nothing while nothing moves', async ({ page }, info) => {
  const project = info.outputPath('clinique.mapline');
  await clinicFile(project);
  const html = info.outputPath('calme.html');
  await exportDynamic(page, project, html);
  await page.addInitScript(() => {
    const ask = window.requestAnimationFrame.bind(window);
    Object.assign(window, { asked: 0 });
    window.requestAnimationFrame = (run) => {
      (window as unknown as { asked: number }).asked++;
      return ask(run);
    };
  });
  await openAlone(page, html, '#avec=tous&vue=entiere');
  const asked = () => page.evaluate(() => (window as unknown as { asked: number }).asked);
  const during = async () => {
    const before = await asked();
    await page.waitForTimeout(500);
    return (await asked()) - before;
  };
  await expect.poll(during, { timeout: 15_000 }).toBe(0);
});

test('opens on what is there when a project has no map nor persona', async ({ page }, info) => {
  const file = info.outputPath('flow.mapline');
  const project = JSON.parse(await readFile(clinic, 'utf8'));
  project.docs = project.docs.filter((d: { kind: string }) => d.kind === 'flow').map((d: { flow: { nodes: { personaIds?: string[] }[] } }) => ({ ...d, flow: { ...d.flow, personaId: undefined, nodes: d.flow.nodes.map((n) => ({ ...n, personaIds: undefined })) } }));
  await writeFile(file, JSON.stringify(project));
  const html = info.outputPath('flow.html');
  await exportDynamic(page, file, html);
  const wrong = await openAlone(page, html);
  await expect(page.getByRole('heading', { name: 'Que voulez-vous voir ?' })).toBeVisible();
  await expect(page.locator('#go')).toBeHidden();
  await page.locator('#flist button').click();
  await expect(page.locator('#track .col.now')).toHaveCount(1);
  expect(wrong).toEqual([]);
});
