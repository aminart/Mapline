// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { exportCheck } from './exportCheck';
import * as fo from './flow';
import * as ops from './ops';
import * as so from './sheet';
import { addDoc, linkSheet, linkedPersona, mapNeeds, missionMapOf, personasWithoutSheet, sheetIdentity, sheetOf, updateMap } from './project';
import { createFromTemplate, createSheet, sheetDoc } from './templates';
import type { FlowDoc, Project } from './types';

const labels = { start: 'Début', end: 'Fin', yes: 'Oui', no: 'Non' };

function project(): { project: Project; mapId: string; sheetId: string; flowId: string } {
  const map = createFromTemplate('mission-map', 'fr');
  const sheet = sheetDoc({ ...createSheet('classic', 'fr'), name: 'Léa' });
  let flow = fo.templateFlow('user', labels);
  flow = fo.addNode(flow, flow.nodes[2].id, 'right').flow;
  const doc: FlowDoc = { id: 'flow', kind: 'flow', name: '', flow };
  return { project: addDoc(addDoc(map, sheet), doc), mapId: map.docs[0].id, sheetId: sheet.id, flowId: doc.id };
}

describe('check before exporting a presentation', () => {
  it('lists the branches without an answer and the sheets of no persona, in the documents exported', () => {
    const { project: p, mapId, sheetId, flowId } = project();
    const all = p.docs.map((d) => d.id);
    expect(exportCheck(p, all).map((i) => [i.kind, i.docId])).toEqual([['sheet', sheetId], ['branch', flowId]]);
    expect(exportCheck(p, [mapId, flowId]).map((i) => i.kind)).toEqual(['branch']);
    // Without a map, a sheet has no persona to be linked to.
    expect(exportCheck({ ...p, docs: p.docs.filter((d) => d.id === sheetId) }, all)).toEqual([]);
  });

  it('goes away once the sheet is linked to a persona', () => {
    const { project: p, mapId, sheetId } = project();
    const [free] = personasWithoutSheet(p);
    const linked = linkSheet(p, sheetId, { docId: free.docId, personaId: free.persona.id });
    expect(linkedPersona(linked, sheetOf(linked, sheetId)!.sheet)!.mapDocId).toBe(mapId);
    expect(sheetIdentity(linked, sheetOf(linked, sheetId)!.sheet).name).toBe(free.persona.name);
    expect(personasWithoutSheet(linked).some((f) => f.persona.id === free.persona.id)).toBe(false);
    expect(exportCheck(linked, [sheetId])).toEqual([]);
    expect(linkSheet(p, sheetId, { docId: mapId, personaId: 'unknown' })).toBe(p);
  });
});

describe('needs and frustrations brought from the map', () => {
  const { project: p, mapId } = project();
  const { personas, steps } = missionMapOf(p, mapId)!.map;
  const persona = personas[0].id;
  const map = missionMapOf(
    updateMap(p, mapId, (m) => {
      let next = ops.setNeeds(m, persona, steps[1].id, 'needs', 'Savoir où aller\n- Être rassuré');
      next = ops.setNeeds(next, persona, steps[0].id, 'needs', 'être rassuré\n\n');
      return ops.setNeeds(next, persona, steps[0].id, 'pains', 'Attendre');
    }),
    mapId,
  )!.map;
  const groups = (needs: string[], pains: string[]): so.BroughtNeeds[] => [
    { titles: ['Besoins', 'Needs'], lines: needs, accent: '#0F766E' },
    { titles: ['Frustrations'], lines: pains, accent: '#C2410C' },
  ];

  it('reads them step after step, each once', () => {
    expect(mapNeeds(map, persona)).toEqual({ needs: ['être rassuré', 'Savoir où aller'], pains: ['Attendre'] });
  });

  it('fills the blocks of the sheet, keeps what it says, and adds nothing twice', () => {
    let sheet = createSheet('classic', 'fr');
    const pains = sheet.blocks.find((b) => b.title === 'Frustrations')!;
    sheet = so.addItem(sheet, pains.id, null, 'Répéter son histoire').sheet;
    const brought = so.bringLines(sheet, groups(['A', 'B'], ['Attendre']));
    // The new block comes right before the frustrations.
    expect(brought.blocks.map((b) => b.title).slice(0, 3)).toEqual(['Objectifs', 'Besoins', 'Frustrations']);
    expect(brought.blocks[1].items.map((i) => i.text)).toEqual(['A', 'B']);
    expect(brought.blocks[2].items.map((i) => i.text)).toEqual(['Répéter son histoire', 'Attendre']);
    expect(so.bringLines(brought, groups(['a', 'B'], ['attendre']))).toBe(brought);
  });

  it('writes in a text block as text', () => {
    const block = { ...so.newBlock('needs', 'text', '#0F766E'), text: 'Déjà là' };
    const sheet = so.addBlock(createSheet('blank', 'fr'), block);
    expect(so.bringLines(sheet, groups(['Nouveau'], [])).blocks[0].text).toBe('Déjà là\nNouveau');
  });
});
