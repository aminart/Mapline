// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { collectNotes } from './ops';
import { followedMap, followView, foldedSteps, mapPersonas, mapPlan, mapPresentPersonas, shownMapAs, type FollowState } from './mapPersonas';
import { missionMapOf } from './project';
import { parse } from './serialize';

const project = parse(readFileSync(new URL('../../e2e/fixtures/suivre-persona.mapline', import.meta.url), 'utf8'));
const map = missionMapOf(project, 'map1')!.map;
const state = (patch: Partial<FollowState> = {}): FollowState => ({
  docId: 'map1', presentStep: null, mapAs: 'pat', mapAsMode: 'dim', mapAsRelays: true, mapAsFold: false, mapPresentAs: {}, exporting: false, ...patch,
});

describe('following a persona on a map', () => {
  it('keeps their cards and those an arrow ties to them, not the arrows beyond', () => {
    const v = followView(map, 'pat');
    expect(v.own.size).toBe(6);
    expect([...v.relays].sort()).toEqual(['log0', 'med4', 'pha5', 'sec1', 'sec2']);
    expect([...v.others].sort()).toEqual(['log', 'med', 'pha', 'sec']);
    expect(foldedSteps(map, v)).toEqual(['s6']);
  });

  it('keeps only their row without relays', () => {
    const v = followView(map, 'pha', false);
    expect(v.relays.size).toBe(0);
    expect([...v.steps]).toEqual(['s5']);
  });

  it('folds nothing for a persona who is nowhere yet, and counts their needs as being there', () => {
    const empty = { ...map, personas: [...map.personas, { id: 'new', name: 'Neuf', role: '', color: 0 }] };
    expect(foldedSteps(empty, followView(empty, 'new'))).toEqual([]);
    const needing = { ...map, needs: { ...map.needs, 'pat:s6': { pains: 'Facture tardive' } } };
    expect(foldedSteps(needing, followView(needing, 'pat'))).toEqual([]);
  });

  it('dims while editing, hides and folds when presenting or exporting', () => {
    expect(shownMapAs(map, state())).toEqual({ as: 'pat', hide: false, folded: [] });
    expect(shownMapAs(map, state({ exporting: true }))).toEqual({ as: 'pat', hide: true, folded: ['s6'] });
    // « Masquer » with the steps left unfolded: exported so too.
    expect(shownMapAs(map, state({ mapAsMode: 'hide', exporting: true })).folded).toEqual([]);
    expect(shownMapAs(map, state({ mapAs: 'gone' })).as).toBeNull();
  });

  it('presents everyone, the persona followed, or each persona picked in turn', () => {
    expect(mapPlan(map, state({ mapAs: null }))).toHaveLength(7);
    expect(mapPlan(map, state())).toHaveLength(6);
    const picked = state({ mapPresentAs: { map1: ['cpt', 'gone', 'pat'] } });
    expect(mapPresentPersonas(map, 'map1', picked)).toEqual(['pat', 'cpt']);
    const plan = mapPlan(map, picked);
    expect(plan.map((p) => (p.kind === 'overview' ? `[${p.as}]` : p.step))).toEqual(['[pat]', 's0', 's1', 's2', 's3', 's4', 's5', '[cpt]', 's6']);
    expect(shownMapAs(map, { ...picked, presentStep: -1 }).as).toBeNull();
    expect(shownMapAs(map, { ...picked, presentStep: 7 })).toMatchObject({ as: 'cpt', hide: true });
  });

  it('leaves the notes of hidden cards out, and lists personas in the order of the rows', () => {
    expect(collectNotes(followedMap(map, 'pat')).map((n) => n.note)).toEqual(['Sous 24 h']);
    expect(mapPersonas(project, map).map((p) => p.id)).toEqual(['pat', 'sec', 'log', 'med', 'pha', 'cpt']);
  });
});
