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
  await expect(dialog).toContainText('On choisit un persona à suivre');
  await expect(dialog.getByText('Résolution')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await dialog.locator('.btn-primary').click();
  await copyFile(await (await download).path(), to);
}

test('exports a presentation that follows a persona, without the app or a network', async ({ page, context }, info) => {
  const project = info.outputPath('clinique.mapline');
  await clinicFile(project);
  const html = info.outputPath('Clinique du Parc.html');
  await exportDynamic(page, project, html);

  const outside: string[] = [];
  await context.route(/^(?!data:|blob:|file:)/, (route) => {
    outside.push(route.request().url());
    return route.abort();
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`file://${encodeURI(html)}`);
  await expect(page.getByRole('heading', { name: 'Qui voulez-vous suivre ?' })).toBeVisible();

  // One persona's path: seen whole, then stop by stop.
  await page.locator('#who').getByRole('button', { name: 'Paul Garnier' }).click();
  const title = page.locator('#cap h2');
  await expect(title).toHaveText('Par les yeux de Paul Garnier');
  const next = page.locator('#next');
  await next.click();
  await expect(page.locator('#cap small')).toContainText('Paul Garnier, 1 sur');
  await expect(page.locator('.card.is-main')).not.toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#cap small')).toContainText('Paul Garnier, 2 sur');
  // Whoever is linked there: their side of the same step.
  await page.locator('.hops').getByRole('button', { name: 'Voir côté Inès Bakri' }).click();
  await expect(page.locator('#faces [aria-pressed=true]')).toHaveAttribute('aria-label', 'Inès Bakri');

  // The flow detailing the step: the choice is the viewer's.
  await page.locator('.hops').getByRole('button', { name: /^Ouvrir .*Prise de RDV en ligne/ }).click();
  await next.click();
  await expect(title).toHaveText('Besoin de soin');
  await next.click();
  await expect(title).toHaveText('Déjà un compte ?');
  // ↑ ↓ stand on an answer (the first to begin with), → follows it.
  await expect(page.locator('#cap p')).toContainText('↑ ↓ pour choisir la réponse');
  await expect(page.locator('.card.is-picked')).toHaveText(/Se connecte/);
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.card.is-picked')).toHaveText(/Crée son compte/);
  await page.keyboard.press('ArrowRight');
  await expect(title).toHaveText('Crée son compte');
  // The card stacked above, on the other answer, and back.
  await page.keyboard.press('ArrowUp');
  await expect(title).toHaveText('Se connecte');
  await page.keyboard.press('ArrowDown');
  await expect(title).toHaveText('Crée son compte');
  // Zoomed by hand, then framed again.
  const world = page.locator('#world');
  const framed = await world.getAttribute('style');
  await page.keyboard.press('+');
  await expect(world).not.toHaveAttribute('style', framed!);
  await page.keyboard.press('0');
  await expect(title).toHaveText('Crée son compte');
  // An answer on the flow is clicked like its card.
  await page.keyboard.press('ArrowLeft');
  await expect(title).toHaveText('Déjà un compte ?');
  await page.locator('.tag.is-answer').filter({ hasText: 'Oui' }).click();
  await expect(title).toHaveText('Se connecte');
  await page.keyboard.press('ArrowDown');
  await expect(title).toHaveText('Crée son compte');
  // A reload keeps the place, and the way taken.
  await page.reload();
  await expect(title).toHaveText('Crée son compte');
  await next.click();
  await next.click();
  await expect(page.locator('#cap small')).toHaveText('Votre chemin');
  await page.locator('.hops').getByRole('button', { name: 'Et si : Déjà un compte ? Oui' }).click();
  await expect(title).toHaveText('Se connecte');

  // The other tabs open on the persona followed, when they are there.
  await page.locator('#tabs').getByRole('button', { name: 'Fiches' }).click();
  await expect(page.locator('.portrait')).toBeVisible();
  await page.locator('#tabs').getByRole('button', { name: 'Liens personas' }).click();
  await page.locator('#faces').getByRole('button', { name: 'Paul Garnier' }).click();
  await expect(title).toHaveText('Autour de Paul Garnier');
  await page.keyboard.press('Escape');
  await expect(page.locator('#intro')).toBeVisible();
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('opens on what is there when a project has no persona', async ({ page }, info) => {
  const file = info.outputPath('flow.mapline');
  const project = JSON.parse(await readFile(clinic, 'utf8'));
  project.docs = project.docs.filter((d: { kind: string }) => d.kind === 'flow').map((d: { flow: { nodes: { personaIds?: string[] }[] } }) => ({ ...d, flow: { ...d.flow, personaId: undefined, nodes: d.flow.nodes.map((n) => ({ ...n, personaIds: undefined })) } }));
  await writeFile(file, JSON.stringify(project));
  const html = info.outputPath('flow.html');
  await exportDynamic(page, file, html);
  await page.goto(`file://${encodeURI(html)}`);
  await expect(page.getByRole('heading', { name: 'Que voulez-vous voir ?' })).toBeVisible();
  await page.locator('#also button').click();
  await expect(page.locator('#next')).toHaveText('Commencer');
  await page.locator('#next').click();
  await expect(page.locator('.is-main')).toHaveCount(1);
});
