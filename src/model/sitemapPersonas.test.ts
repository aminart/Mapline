// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import * as sm from './sitemap';
import { parse, serialize } from './serialize';
import { createPersonaLinksDoc, createSitemapProject } from './templates';
import { addDoc, sitemapOf, updatePersonaLinks, updateSitemap } from './project';
import { addLocal } from './personaLinks';
import { knownAs, presentPersonas, shownAs, sitemapPersonas, sitemapPlan } from './sitemapPersonas';
import type { Screen, Sitemap } from './types';

const screen = (id: string, children: Screen[] = [], extra: Partial<Screen> = {}): Screen => ({ id, name: id, status: 'new', children, ...extra });

/**
 * Home (everyone) > Book (patient) > Slot ; Agenda (staff) > Notes (doctor) ;
 * Records (doctor) > Shared (carer) ; Help (no persona). Globals: Login (everyone), Admin (staff).
 */
function clinic(): Sitemap {
  return {
    roots: [
      screen('home', [
        screen('book', [screen('slot')], { personaIds: ['patient'] }),
        screen('agenda', [screen('notes', [], { personaIds: ['doctor'] })], { personaIds: ['staff', 'doctor'] }),
        screen('records', [screen('shared', [], { personaIds: ['carer'] })], { personaIds: ['doctor'] }),
        screen('help'),
      ]),
    ],
    globals: [screen('login'), screen('admin', [], { personaIds: ['staff'] })],
  };
}

const ids = (list: Screen[]): unknown[] => list.map((s) => (s.children.length ? [s.id, ids(s.children)] : s.id));

describe('sitemap seen as a persona', () => {
  it('keeps what the persona reaches, and the screens it only passes through', () => {
    const v = sm.viewAs(clinic(), 'carer');
    expect(ids(v.sitemap.roots)).toEqual([['home', [['records', ['shared']], 'help']]]);
    expect([...v.ghosts]).toEqual(['records']);
    expect(v.sitemap.globals.map((s) => s.id)).toEqual(['login']);
    // Counted: what it reaches, not the screens passed through.
    expect(sm.sitemapStats(v.sitemap, v.ghosts).total).toBe(4);
    expect(sm.sitemapStats(v.sitemap, v.ghosts).levels).toEqual([1, 1, 1]);
  });

  it('inherits the personas of the screen above, and a screen with none is for everyone', () => {
    const m = clinic();
    expect(sm.seenBy(m, 'slot', 'patient')).toBe(true);
    expect(sm.seenBy(m, 'slot', 'staff')).toBe(false);
    expect(sm.seenBy(m, 'help', 'staff')).toBe(true);
    expect(sm.seenBy(m, 'notes', 'staff')).toBe(false);
    expect(sm.seenBy(m, 'notes', null)).toBe(true);
    expect(ids(sm.viewAs(m, 'staff').sitemap.roots)).toEqual([['home', ['agenda', 'help']]]);
  });

  it('reads the expected content of a persona, else the common one', () => {
    let m = sm.setScreenNote(clinic(), 'records', 'Documents');
    m = sm.setScreenNoteFor(m, 'records', 'patient', 'My documents only');
    const s = sm.findScreen(m, 'records')!.screen;
    expect(sm.screenNote(s, 'patient')).toEqual({ text: 'My documents only', own: true });
    expect(sm.screenNote(s, 'doctor')).toEqual({ text: 'Documents', own: false });
    expect(sm.screenNote(s, null)).toEqual({ text: 'Documents', own: false });
    expect(sm.usedPersonas(m)).toContain('patient');
    // Emptied: back to the common content, nothing left behind.
    m = sm.setScreenNoteFor(m, 'records', 'patient', '  ');
    expect(sm.findScreen(m, 'records')!.screen.noteBy).toBeUndefined();
  });

  it('presents persona by persona: each one’s tree, branches and global screens', () => {
    const m = clinic();
    const none = () => false;
    expect(sm.presentParts(m, none, { as: 'carer' })).toEqual([
      { kind: 'branch', id: 'records', as: 'carer' },
      { kind: 'branch', id: 'help', as: 'carer' },
      { kind: 'globals', as: 'carer' },
    ]);
    const parts = sm.presentParts(m, none, { personas: ['patient', 'staff'] });
    expect(parts.filter((p) => p.kind === 'overview')).toEqual([
      { kind: 'overview', as: 'patient' },
      { kind: 'overview', as: 'staff' },
    ]);
    expect(parts.filter((p) => p.as === 'staff').map((p) => (p.kind === 'branch' ? p.id : p.kind))).toEqual(['overview', 'agenda', 'help', 'globals']);
    // Without personas, as before.
    expect(sm.presentParts(m, none)).toHaveLength(5);
  });

  it('copies the versions of known personas only', () => {
    let m = sm.setScreenNoteFor(clinic(), 'book', 'patient', 'Pick a reason');
    m = sm.setScreenNoteFor(m, 'book', 'gone', 'x');
    const r = sm.pasteScreens(m, sm.copyScreens(m, ['book']), 'help', { persona: (id) => id !== 'gone', doc: () => true });
    const copy = sm.findScreen(r.sitemap, r.ids[0])!.screen;
    expect(copy.noteBy).toEqual({ patient: 'Pick a reason' });
  });

  it('keeps the versions and the personas presented through a save', () => {
    let project = createSitemapProject('fr');
    const id = project.docs[0].id;
    project = updateSitemap(project, id, (m) => sm.setPresentAs(sm.setScreenNoteFor(m, m.roots[0].id, 'p1', 'Pour P1'), ['p1', 'p2']));
    const back = sitemapOf(parse(serialize(project)), id)!.sitemap;
    expect(back.presentAs).toEqual(['p1', 'p2']);
    expect(back.roots[0].noteBy).toEqual({ p1: 'Pour P1' });
    // An edit of the tree keeps them.
    expect(sm.addScreenAfter(back, null).sitemap.presentAs).toEqual(['p1', 'p2']);
    expect(sm.setPresentAs(back, []).presentAs).toBeUndefined();
  });

  it('offers the personas of persona links pages, which have no sheet', () => {
    let project = createSitemapProject('fr');
    const sitemapId = project.docs[0].id;
    const links = createPersonaLinksDoc('fr', []);
    project = addDoc(project, links);
    let local = '';
    project = updatePersonaLinks(project, links.id, (l) => {
      const r = addLocal(l, 'Paul', '#BE185D', 'Aidant');
      local = r.links.locals![0].id;
      return r.links;
    });
    const personas = sitemapPersonas(project);
    expect(personas.find((p) => p.id === local)).toMatchObject({ name: 'Paul', color: '#BE185D', free: true });
    expect(knownAs(project, local)).toBe(local);
    expect(knownAs(project, 'gone')).toBeNull();
    project = updateSitemap(project, sitemapId, (m) => sm.setPresentAs(m, [local, 'gone']));
    const m = sitemapOf(project, sitemapId)!.sitemap;
    expect(presentPersonas(project, m)).toEqual([local]);
    // Presenting: the overview shows everyone, then the persona's own tree.
    const st = { folded: {}, sitemapAs: null, sitemapAsMode: 'dim' as const, sitemapExporting: false };
    expect(shownAs(project, m, { ...st, presentStep: -1 })).toEqual({ as: null, hide: true });
    expect(shownAs(project, m, { ...st, presentStep: 0 })).toEqual({ as: local, hide: true });
    expect(sitemapPlan(project, m, {}, null)[0]).toEqual({ kind: 'overview', as: local });
    // Editing, dimmed unless asked to hide; exports hide.
    expect(shownAs(project, m, { ...st, presentStep: null, sitemapAs: local })).toEqual({ as: local, hide: false });
    expect(shownAs(project, m, { ...st, presentStep: null, sitemapAs: local, sitemapExporting: true })).toEqual({ as: local, hide: true });
  });
});
