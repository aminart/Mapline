// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { contrast } from './color';
import { DYNAMIC_BG, dynamicData, initials, lightened, toldApart, type DynFlow, type DynLinks, type DynMap, type DynSheet, type DynSite } from './dynamicData';
import { createSheet, sheetDoc } from './templates';
import { PERSONA_PALETTE } from './theme';
import type { Blueprint, Flow, Project } from './types';

const PNG = 'data:image/png;base64,AAAA';

const map: Blueprint = {
  objective: '',
  phases: [
    { id: 'ph1', title: 'Avant', span: 1 },
    { id: 'ph2', title: 'Pendant', span: 1 },
  ],
  steps: [
    { id: 's1', title: 'Réserver', slots: ['a', 'b'] },
    { id: 's2', title: 'Venir', slots: ['c'] },
  ],
  personas: [
    { id: 'lea', name: 'Léa', role: 'Patiente', color: 0, showNeeds: true },
    { id: 'paul', name: 'Paul', role: 'Secrétaire', color: 1 },
  ],
  activities: {
    'lea:a': { id: 'x1', text: 'Réserve' },
    'lea:a:b': { id: 'x2', text: 'Appelle' },
    'lea:b': { id: 'x3', text: ' ' },
    'paul:c': { id: 'x4', text: 'Accueille', kind: 'choice' },
  },
  scenes: { s1: { img: PNG, text: 'En ligne' }, s2: { img: 'https://ailleurs.test/a.png', text: '' } },
  links: [
    { id: 'l1', from: 'x1', to: 'x4', label: 'SMS' },
    { id: 'l2', from: 'x3', to: 'x4' },
  ],
  dividers: [],
  tagColors: {},
  styles: {},
  storyboard: true,
  textRows: [{ id: 'r', title: 'Outils', cells: { s2: 'Badge' } }],
  needs: { 'lea:s1': { needs: '- Aller vite\n\n• Être sûre', pains: '' } },
};

const flow: Flow = {
  nodes: [
    { id: 'n1', kind: 'start', col: 0, row: 0, text: '' },
    { id: 'n2', kind: 'activity', col: 1, row: 0, text: 'Se connecte', img: PNG },
    { id: 'n3', kind: 'activity', col: 2, row: 0, text: 'Confirme', personaIds: ['paul'] },
  ],
  links: [{ id: 'k1', from: 'n1', to: 'n2' }],
  styles: {},
  source: { docId: 'm', kind: 'step', id: 's1' },
  personaId: 'lea',
  otherPersonaIds: ['paul'],
};

function project(): Project {
  const sheet = sheetDoc(createSheet('blank', 'fr', { persona: map.personas[0], mapDocId: 'm' }));
  sheet.sheet.quote = '« Vite ! »';
  const alone = sheetDoc(createSheet('blank', 'fr'));
  alone.sheet.name = 'Inès Bakri';
  return {
    version: 2,
    title: 'Clinique',
    docs: [
      { id: 'm', kind: 'mission-map', name: 'Map', map },
      { id: 'f', kind: 'flow', name: 'RDV', flow },
      {
        id: 'si',
        kind: 'sitemap',
        name: 'Site',
        sitemap: {
          roots: [{ id: 'home', name: 'Accueil', status: 'existing', personaIds: ['lea'], children: [{ id: 'rdv', name: 'RDV', status: 'new', children: [], noteBy: { paul: 'Agenda', gone: 'x' }, links: [{ kind: 'node', docId: 'f', id: 'n2' }] }] }],
          globals: [{ id: 'help', name: 'Aide', status: 'existing', children: [], also: ['home'] }],
          draft: 'brouillon privé',
        },
      },
      sheet,
      alone,
      {
        id: 'li',
        kind: 'persona-links',
        name: '',
        links: {
          nodes: [
            { id: 'a', ref: { kind: 'persona', id: 'lea' }, x: 0, y: 0 },
            { id: 'b', ref: { kind: 'local', id: 'own' }, x: 300, y: 0 },
            { id: 'c', ref: { kind: 'persona', id: 'gone' }, x: 0, y: 200 },
          ],
          zones: [],
          types: [{ id: 't', name: 'Tension', color: '#C2410C', dash: 'solid', dir: 'none' }],
          relations: [
            { id: 'r1', from: 'a', to: 'b', type: 't', dir: 'none' },
            { id: 'r2', from: 'a', to: 'c', type: 't', dir: 'none' },
          ],
          locals: [{ id: 'own', name: 'Mutuelle', role: '', color: '#224466' }],
        },
      },
    ],
  };
}

const data = (p = project(), ids = p.docs.map((d) => d.id), extra = {}) => dynamicData(p, ids, { title: p.title, label: (d) => d.name || d.kind, unnamed: 'Sans nom', ...extra });

describe('dynamicData', () => {
  it('names everyone once: map personas, sheets of nobody, personas of a links page', () => {
    expect(data().people.map((p) => p.name)).toEqual(['Léa', 'Paul', 'Inès Bakri', 'Mutuelle']);
  });

  it('tells software and systems apart from people', () => {
    const p = project();
    const m = p.docs[0];
    if (m.kind !== 'mission-map') throw new Error('map');
    const sys = { ...p, docs: p.docs.map((d) => (d === m ? { ...m, map: { ...m.map, personas: m.map.personas.map((x) => (x.id === 'paul' ? { ...x, system: true } : x)) } } : d)) };
    expect(data(sys).people.map((x) => x.system ?? false)).toEqual([false, true, false, false]);
  });

  it('keeps what a map says: its cards, their links, needs, texts and pictures of the file', () => {
    const m = data().docs[0] as DynMap;
    expect(m.cards.map((c) => [c.text, c.person, c.step, c.slot, c.alt])).toEqual([
      ['Réserve', 0, 0, 0, 0],
      ['Appelle', 0, 0, 0, 1],
      ['Accueille', 1, 1, 0, 0],
    ]);
    expect(m.cards[2].choice).toBe(true);
    // An empty card is left out, and the arrow leaving it.
    expect(m.links).toEqual([{ from: 'x1', to: 'x4', label: 'SMS' }]);
    expect(m.needs).toEqual({ 0: { 0: { needs: ['Aller vite', 'Être sûre'], pains: [] } } });
    expect(m.phases.map((p) => [p.title, p.from, p.to])).toEqual([
      ['Avant', 0, 0],
      ['Pendant', 1, 1],
    ]);
    expect(m.steps[0]).toMatchObject({ flows: [1], scene: { img: PNG, text: 'En ligne' } });
    // Never a picture from elsewhere.
    expect(m.steps[1].scene).toBeUndefined();
    expect(m.rows).toEqual([{ title: 'Outils', cells: { 1: 'Badge' } }]);
  });

  it('keeps how a step is pictured, and a caption without a picture', () => {
    const p = project();
    const m = p.docs[0];
    if (m.kind !== 'mission-map') throw new Error();
    m.map = { ...m.map, scenes: { s1: { img: PNG, text: '', fit: 'contain', view: { x: 10, y: 20, zoom: 2 } }, s2: { img: null, text: ' Seule ' } } };
    const steps = (data(p).docs[0] as DynMap).steps;
    expect(steps[0].scene).toEqual({ img: PNG, text: '', whole: true, view: { x: 10, y: 20, zoom: 2 } });
    expect(steps[1].scene).toEqual({ text: 'Seule' });
  });

  it('tells personas of the same colour apart', () => {
    const color = lightened(PERSONA_PALETTE[0].color);
    expect(toldApart(color, [])).toBe(color);
    const other = toldApart(color, [color]);
    expect(other).not.toBe(color);
    expect(contrast(other, DYNAMIC_BG)).toBeGreaterThanOrEqual(7);
    expect([color, other]).not.toContain(toldApart(color, [color, other]));
    // A grey too.
    expect(toldApart('#A0A0A0', ['#A0A0A0'])).not.toBe('#A0A0A0');
  });

  it('leaves out the storyboard and the text rows when asked', () => {
    const m = data(project(), ['m'], { storyboard: false, info: false }).docs[0] as DynMap;
    expect(m.steps.some((s) => s.scene)).toBe(false);
    expect(m.rows).toEqual([]);
    // The flow detailing the step isn't exported: nothing to open.
    expect(m.steps[0].flows).toEqual([]);
  });

  it('gives a flow card its personas, else those the flow is for', () => {
    const f = data().docs[1] as DynFlow;
    expect(f.people).toEqual([0, 1]);
    expect(f.cards.map((c) => c.people)).toEqual([[], [0, 1], [1]]);
    expect(f.source).toEqual({ doc: 0, title: 'Réserver' });
    expect(f.ratio).toBeCloseTo(16 / 9);
    expect((data(project(), ['f']).docs[0] as DynFlow).source).toEqual({ doc: null, title: 'Réserver' });
  });

  it('says who reaches each screen, and never takes the private draft', () => {
    const s = data().docs[2] as DynSite;
    expect(s.roots[0].seen).toEqual([0]);
    // Inherited from the screen above.
    expect(s.roots[0].children[0]).toMatchObject({ seen: [0], noteBy: { 1: 'Agenda' }, flows: [1] });
    expect(s.globals[0].seen).toEqual([]);
    expect(s.also).toEqual([{ from: 'home', to: 'help' }]);
    expect(JSON.stringify(data())).not.toContain('brouillon');
  });

  it('ties sheets to their persona, and links to people still there', () => {
    const d = data();
    expect(d.docs[3]).toMatchObject({ person: 0, quote: 'Vite !' } satisfies Partial<DynSheet>);
    expect((d.docs[4] as DynSheet).person).toBe(2);
    const l = d.docs[5] as DynLinks;
    expect(l.people.map((p) => p.person)).toEqual([0, 3]);
    expect(l.ties).toHaveLength(1);
    expect(l.ties[0]).toMatchObject({ a: 0, b: 3, type: 'Tension', strength: 2 });
  });
});

describe('lightened', () => {
  it('leaves out the needs and pains of a row hidden on the map', () => {
    const p = project();
    const m = p.docs[0];
    if (m.kind !== 'mission-map') throw new Error('map');
    m.map.personas = m.map.personas.map((x) => ({ ...x, showNeeds: false }));
    expect((data(p).docs[0] as DynMap).needs).toEqual({});
  });

  it('holds only the personas of the documents exported', () => {
    const p = project();
    const secret: Blueprint = { ...map, personas: [{ id: 'sec', name: 'Secret', role: 'Confidentiel', color: 2 }], activities: {}, scenes: {}, links: [], textRows: [], needs: {} };
    p.docs.push({ id: 'm2', kind: 'mission-map', name: 'Autre', map: secret });
    expect(data(p, ['m', 'f']).people.map((x) => x.name)).toEqual(['Léa', 'Paul']);
    expect(data(p, ['si']).people.map((x) => x.name)).toEqual(['Léa', 'Paul']);
    expect(JSON.stringify(data(p, ['m', 'f', 'si']))).not.toContain('Secret');
    expect(data(p, ['m2']).people.map((x) => x.name)).toEqual(['Secret']);
  });

  it('makes every persona colour readable on the dark page', () => {
    for (const { color } of [...PERSONA_PALETTE, { color: '#000000' }, { color: '#191B20' }]) expect(contrast(lightened(color), DYNAMIC_BG)).toBeGreaterThanOrEqual(7);
    expect(lightened('#FFE08A')).toBe('#FFE08A');
  });
});

describe('initials', () => {
  it('takes the first and last names', () => {
    expect(['Dr Claire Morel', 'Paul', 'élise', '  ', 'L’accueil'].map(initials)).toEqual(['DM', 'PA', 'ÉL', '?', 'LA']);
  });
});
