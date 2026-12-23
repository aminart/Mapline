// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import * as fs from './flowShots';
import * as fo from './flow';
import { parse, serialize } from './serialize';
import { createFlowProject } from './templates';
import type { Flow, FlowDoc } from './types';

const labels = { start: 'Début', end: 'Fin', yes: 'Oui', no: 'Non' };
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

/** The user flow template, its cards named as a booking flow. */
function booking(): Flow {
  const flow = fo.templateFlow('user', labels);
  const names = ['Choisir un créneau', 'Déjà un compte ?', 'Se connecter', 'Créer un compte', 'Confirmer le RDV'];
  return { ...flow, nodes: flow.nodes.map((n, i) => (i >= 1 && i <= 5 ? { ...n, text: names[i - 1] } : n)) };
}
const idOf = (flow: Flow, text: string) => flow.nodes.find((n) => n.text === text)!.id;

describe('shotName', () => {
  it.each([
    ['01 Choisir un créneau.png', 'Choisir un créneau'],
    ['03 - Login.PNG', 'Login'],
    ['02_se-connecter.png', 'se-connecter'],
    ['1.2 Panier.jpg', 'Panier'],
    ['2FA code.png', '2FA code'],
    ['Accueil.webp', 'Accueil'],
    ['04.png', '04'],
  ])('%s → %s', (file, name) => expect(fs.shotName(file)).toBe(name));
});

describe('matchShots', () => {
  it('finds the card with the same name, numbers, case, accents and punctuation aside', () => {
    const flow = booking();
    const m = fs.matchShots(flow, ['01 choisir un creneau.png', '02_SE-CONNECTER.png', 'Créer un compte.png']);
    expect(m.map((x) => x.how)).toEqual(['same', 'same', 'same']);
    expect(m.map((x) => (x.target.kind === 'node' ? x.target.id : null))).toEqual([idOf(flow, 'Choisir un créneau'), idOf(flow, 'Se connecter'), idOf(flow, 'Créer un compte')]);
  });

  it('offers a close name to check, and a new card when none is close', () => {
    const flow = booking();
    const m = fs.matchShots(flow, ['Confirmer RDV.png', 'Paiement.png']);
    expect(m[0]).toEqual({ target: { kind: 'node', id: idOf(flow, 'Confirmer le RDV') }, how: 'near' });
    expect(m[1]).toEqual({ target: { kind: 'new' }, how: 'none' });
  });

  it('gives each card one file at most, the exact name first', () => {
    const flow = booking();
    const m = fs.matchShots(flow, ['Se connecter bis.png', 'Se connecter.png']);
    expect(m[1]).toEqual({ target: { kind: 'node', id: idOf(flow, 'Se connecter') }, how: 'same' });
    expect(m[0].target.kind).toBe('new');
  });

  it('never offers the start and end pills', () => {
    expect(fs.matchShots(booking(), ['Début.png', 'Fin.png']).map((x) => x.target.kind)).toEqual(['new', 'new']);
  });
});

describe('applyShots', () => {
  it('puts each picture on its card, and the others on new cards in a row under the flow', () => {
    const flow = booking();
    const { flow: next, created } = fs.applyShots(flow, [
      { name: '01 Se connecter.png', img: PNG, target: { kind: 'node', id: idOf(flow, 'Se connecter') } },
      { name: '05 Paiement.png', img: PNG, target: { kind: 'new' } },
      { name: '06 Merci.png', img: PNG, target: { kind: 'new' } },
      { name: 'Brouillon.png', img: PNG, target: { kind: 'skip' } },
    ]);
    expect(next.nodes.find((n) => n.text === 'Se connecter')!.img).toBe(PNG);
    expect(created).toHaveLength(2);
    const added = created.map((id) => next.nodes.find((n) => n.id === id)!);
    expect(added.map((n) => [n.text, n.col, n.row, n.kind])).toEqual([
      ['Paiement', 1, 3, 'activity'],
      ['Merci', 2, 3, 'activity'],
    ]);
    expect(next.nodes).toHaveLength(flow.nodes.length + 2);
  });

  it('lists the captures in reading order, and by column', () => {
    let flow = booking();
    for (const name of ['Créer un compte', 'Se connecter', 'Choisir un créneau']) flow = fs.setNodeShot(flow, idOf(flow, name), PNG);
    expect(fs.cardsWithShots(flow).map((n) => n.text)).toEqual(['Choisir un créneau', 'Se connecter', 'Créer un compte']);
    expect(fs.columnShots(flow, 3).map((n) => n.text)).toEqual(['Se connecter', 'Créer un compte']);
    expect(fs.columnShots(flow, 2)).toEqual([]);
  });
});

describe('capture settings', () => {
  it('starts a new picture whole, and forgets the fit with the picture', () => {
    const flow = booking();
    const id = idOf(flow, 'Se connecter');
    let next = fs.setNodeShotFit(fs.setNodeShot(flow, id, PNG), id, 'cover');
    expect(fo.findNode(next, id)!.imgFit).toBe('cover');
    next = fs.setNodeShot(next, id, PNG);
    expect(fo.findNode(next, id)!.imgFit).toBeUndefined();
    next = fs.setNodeShot(next, id, null);
    expect('img' in fo.findNode(next, id)!).toBe(false);
  });

  it('picks the format closest to the pictures', () => {
    expect(fs.nearestShotFormat(390, 844)).toBe('9:16');
    expect(fs.nearestShotFormat(1440, 1024)).toBe('4:3');
    expect(fs.nearestShotFormat(1920, 1080)).toBe('16:9');
    expect(fs.nearestShotFormat(768, 1024)).toBe('3:4');
    expect(fs.nearestShotFormat(0, 0)).toBe(fs.FLOW_SHOT_FORMAT);
  });

  it('keeps the captures, their format and whether they show, in the project file', () => {
    const project = createFlowProject('user', 'fr');
    const doc = project.docs[0] as FlowDoc;
    const card = doc.flow.nodes.find((n) => n.kind === 'activity')!;
    let flow = fs.setNodeShotFit(fs.setNodeShot(doc.flow, card.id, PNG), card.id, 'cover');
    flow = fs.setShotsShown(fs.setShotFormat(flow, '9:16'), false);
    const back = parse(serialize({ ...project, docs: [{ ...doc, flow }] })).docs[0] as FlowDoc;
    expect(fo.findNode(back.flow, card.id)).toMatchObject({ img: PNG, imgFit: 'cover' });
    expect(back.flow.shotFormat).toBe('9:16');
    expect(back.flow.hideShots).toBe(true);
    expect(fs.setShotsShown(back.flow, true).hideShots).toBeUndefined();
  });

  it('starts new flows in 16:9, and keeps 3:4 for captures made when it was the default', () => {
    const project = createFlowProject('user', 'fr');
    const doc = project.docs[0] as FlowDoc;
    expect(fs.flowShotFormat(doc.flow)).toBe('16:9');
    const card = doc.flow.nodes.find((n) => n.kind === 'activity')!;
    const back = parse(serialize({ ...project, docs: [{ ...doc, flow: fs.setNodeShot(doc.flow, card.id, PNG) }] })).docs[0] as FlowDoc;
    expect(fs.flowShotFormat(back.flow)).toBe('3:4');
  });

  it('reads no picture a page could fetch', () => {
    const project = createFlowProject('user', 'fr');
    const doc = project.docs[0] as FlowDoc;
    const card = doc.flow.nodes.find((n) => n.kind === 'activity')!;
    const flow = { ...doc.flow, shotFormat: '5:4', nodes: doc.flow.nodes.map((n) => (n.id === card.id ? { ...n, img: 'https://example.com/x.png' } : n)) };
    const back = parse(serialize({ ...project, docs: [{ ...doc, flow } as FlowDoc] })).docs[0] as FlowDoc;
    expect(fo.findNode(back.flow, card.id)!.img).toBeUndefined();
    expect(back.flow.shotFormat).toBeUndefined();
  });
});
