// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it, vi } from 'vitest';
import { exampleProject } from './fixtures';
import { addDoc, missionMapOf, updateMap } from './project';
import { createSheet, sheetDoc } from './templates';
import { parse, serialize } from './serialize';
import { projectTexts, translateProject, type TranslateEngine } from './translate';
import type { Project } from './types';

/** A fake engine: wraps each text in the target language's code. */
const fake: TranslateEngine = async (texts, _from, to) => texts.map((s) => `${to}(${s})`);

function project(): Project {
  let p = exampleProject();
  const map = missionMapOf(p, p.docs[0].id)!;
  p = updateMap(p, map.id, (m) => {
    const key = Object.keys(m.activities)[0];
    return { ...m, activities: { ...m.activities, [key]: { ...m.activities[key], tags: ['Irritant'], note: 'À revoir' } }, tagColors: { irritant: 3 } };
  });
  return addDoc(p, sheetDoc(createSheet('classic', 'fr', { persona: map.map.personas[0], mapDocId: map.id })));
}

describe('content translation', () => {
  it('collects the typed texts once each, leaving out empty ones and numbers', () => {
    const p = project();
    const texts = projectTexts(p);
    expect(texts).toContain('Réservation en ligne');
    expect(texts).toContain('Choisit un créneau');
    expect(texts).toContain('Irritant');
    expect(texts).toContain('À revoir');
    expect(texts).not.toContain('');
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('translates every text and keeps the tag colours', async () => {
    const p = project();
    const en = await translateProject(p, 'fr', 'en', fake);
    expect(en.contentLang).toBe('en');
    expect(en.title).toBe('en(Réservation en ligne)');
    const map = missionMapOf(en, en.docs[0].id)!.map;
    expect(map.phases.every((ph) => !ph.title || ph.title.startsWith('en('))).toBe(true);
    const act = Object.values(map.activities)[0];
    expect(act.tags).toEqual(['en(Irritant)']);
    expect(act.note).toBe('en(À revoir)');
    expect(map.tagColors['en(irritant)']).toBe(3);
    expect(projectTexts(en).every((s) => s.startsWith('en('))).toBe(true);
  });

  it('restores the original texts exactly, without calling the engine', async () => {
    const p = project();
    const en = await translateProject(p, 'fr', 'en', fake);
    const engine = vi.fn(fake);
    const back = await translateProject(en, 'en', 'fr', engine);
    expect(engine).not.toHaveBeenCalled();
    const { contentLang: _l, translations: _t, ...rest } = back;
    expect({ ...rest, docs: rest.docs.map((d) => (d.kind === 'mission-map' ? { ...d, map: { ...d.map, tagColors: { irritant: 3 } } } : d)) }).toEqual(p);
  });

  it('sends only the texts changed since to the engine', async () => {
    const en = await translateProject(project(), 'fr', 'en', fake);
    const edited: Project = { ...en, title: 'Online booking' };
    const engine = vi.fn(fake);
    const fr = await translateProject(edited, 'en', 'fr', engine);
    expect(engine).toHaveBeenCalledWith(['Online booking'], 'en', 'fr');
    expect(fr.title).toBe('fr(Online booking)');
    // Going to English again gives back what was typed there.
    const again = await translateProject(fr, 'fr', 'en', engine);
    expect(engine).toHaveBeenCalledTimes(1);
    expect(again.title).toBe('Online booking');
  });

  it('keeps the memory in the file', async () => {
    const en = await translateProject(project(), 'fr', 'en', fake);
    const read = parse(serialize(en));
    expect(read.contentLang).toBe('en');
    expect(read.translations).toEqual(en.translations);
  });

  it('leaves the project as it is when the engine fails', async () => {
    const p = project();
    await expect(translateProject(p, 'fr', 'en', async () => { throw new Error('offline'); })).rejects.toThrow('offline');
  });
});
