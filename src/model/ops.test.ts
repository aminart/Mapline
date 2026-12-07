// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import * as ops from './ops';
import { exampleBlueprint } from './fixtures';
import { TEMPLATES, createMap } from './templates';
import { ProjectFileError, parse, serialize } from './serialize';
import { projectFromMap } from './project';
import type { Blueprint, MissionMapDoc } from './types';

/** A mission map saved in a project file and read back. */
function roundTrip(map: Blueprint): Blueprint {
  return (parse(serialize(projectFromMap('Test', map))).docs[0] as MissionMapDoc).map;
}

function spans(doc: Blueprint) {
  return ops.normalizePhases(doc.phases, doc.steps.length).map((p) => p.span);
}

describe('steps', () => {
  it('inserting a step in the middle keeps activities attached to their step', () => {
    const doc = exampleBlueprint();
    const before = doc.steps.map((s) => s.id);
    const acts = { ...doc.activities };
    const { doc: next, stepId } = ops.insertStep(doc, 2);
    expect(next.steps.map((s) => s.id)).toEqual([...before.slice(0, 2), stepId, ...before.slice(2)]);
    expect(next.activities).toEqual(acts);
    expect(next.links).toEqual(doc.links);
  });

  it('a new step joins the phase it is inserted into', () => {
    const doc = exampleBlueprint(); // spans 3, 1, 1
    expect(spans(ops.insertStep(doc, 1).doc)).toEqual([4, 1, 1]);
    expect(spans(ops.insertStep(doc, 3).doc)).toEqual([3, 2, 1]);
    expect(spans(ops.insertStep(doc, doc.steps.length).doc)).toEqual([3, 1, 2]);
  });

  it('removing the only step of a phase removes the phase and orphaned data', () => {
    const doc = exampleBlueprint();
    const next = ops.removeStep(doc, 4); // "Suivi", alone in "Après"
    expect(spans(next)).toEqual([3, 1]);
    expect(next.phases).toHaveLength(2);
    const slot = doc.steps[4].slots[0];
    expect(Object.keys(next.activities).some((k) => k.endsWith(`:${slot}`))).toBe(false);
    // The arrow into "Reçoit son compte-rendu" went with it.
    expect(next.links).toHaveLength(doc.links.length - 1);
  });
});

describe('slots (activities side by side)', () => {
  it('adds a column right after the given one, with an activity for the persona', () => {
    const doc = exampleBlueprint();
    const step = doc.steps[0];
    const persona = doc.personas[1];
    const { doc: next, activityId } = ops.addSlot(doc, step.id, step.slots[0], persona.id);
    const slots = next.steps[0].slots;
    expect(slots).toHaveLength(2);
    expect(slots[0]).toBe(step.slots[0]);
    expect(next.activities[ops.activityKey(persona.id, slots[1])].id).toBe(activityId);
    expect(ops.columns(next)).toHaveLength(ops.columns(doc).length + 1);
  });

  it('never removes the last column of a step', () => {
    const doc = exampleBlueprint();
    expect(ops.removeLastSlot(doc, doc.steps[0].id).steps[0].slots).toHaveLength(1);
    const two = ops.removeLastSlot(doc, doc.steps[1].id);
    expect(two.steps[1].slots).toHaveLength(1);
  });
});

describe('phases', () => {
  it('moves a phase edge and keeps spans summing to the step count', () => {
    const doc = exampleBlueprint();
    expect(spans(ops.movePhaseEdge(doc, 0, -1))).toEqual([2, 2, 1]);
    expect(spans(ops.movePhaseEdge(doc, 0, 1))).toEqual([4, 1]);
    expect(spans(ops.movePhaseEdge(doc, 2, 1))).toEqual([3, 1, 1]);
  });

  it('adds a phase by splitting the last one, or with a new step', () => {
    const doc = exampleBlueprint();
    const added = ops.addPhase(doc);
    expect(added.steps).toHaveLength(6);
    expect(spans(added)).toEqual([3, 1, 1, 1]);
    const merged = ops.removePhase(doc, 1);
    expect(spans(merged)).toEqual([4, 1]);
    expect(spans(ops.addPhase(merged))).toEqual([4, 1, 1]);
  });

  it('inserts a phase between two phases, with its own new step', () => {
    const doc = exampleBlueprint(); // spans 3, 1, 1
    const { doc: next, phaseId, stepId } = ops.insertPhase(doc, 1);
    expect(spans(next)).toEqual([3, 1, 1, 1]);
    expect(next.phases[1].id).toBe(phaseId);
    expect(next.steps).toHaveLength(6);
    expect(next.steps[3].id).toBe(stepId);
    // The steps of the phases around it don't move between phases.
    expect(next.steps.map((s) => s.id).filter((id) => id !== stepId)).toEqual(doc.steps.map((s) => s.id));
    expect(next.activities).toEqual(doc.activities);
    expect(spans(ops.insertPhase(doc, 0).doc)).toEqual([1, 3, 1, 1]);
    expect(ops.insertPhase(doc, 0).doc.steps[0].id).not.toBe(doc.steps[0].id);
  });

  it('normalizes broken spans', () => {
    expect(ops.normalizePhases([{ id: 'a', title: '', span: 10 }], 3).map((p) => p.span)).toEqual([3]);
    expect(
      ops.normalizePhases(
        [
          { id: 'a', title: '', span: 1 },
          { id: 'b', title: '', span: 1 },
        ],
        5,
      ).map((p) => p.span),
    ).toEqual([1, 4]);
  });
});

describe('links', () => {
  it('toggles an arrow and drops arrows of deleted activities', () => {
    const doc = exampleBlueprint();
    const [a, b] = Object.values(doc.activities);
    const on = ops.toggleLink(doc, b.id, a.id);
    expect(on.links).toHaveLength(doc.links.length + 1);
    expect(ops.toggleLink(on, b.id, a.id).links).toHaveLength(doc.links.length);
    const key = Object.keys(doc.activities).find((k) => doc.activities[k].id === a.id)!;
    const removed = ops.removeActivity(on, key);
    expect(removed.links.some((l) => l.from === a.id || l.to === a.id)).toBe(false);
  });

  it('sets the sides an arrow leaves and enters by, and back to automatic', () => {
    const doc = exampleBlueprint();
    const id = doc.links[0].id;
    const set = ops.updateLink(doc, id, { fromSide: 'bottom', toSide: 'left' });
    expect(set.links[0]).toMatchObject({ fromSide: 'bottom', toSide: 'left' });
    const auto = ops.updateLink(set, id, { fromSide: undefined });
    expect('fromSide' in auto.links[0]).toBe(false);
    expect(auto.links[0].toSide).toBe('left');
    // Saved and opened again; a side this version doesn't know counts as automatic.
    const odd = { ...set, links: [{ ...set.links[0], toSide: 'middle' }, ...set.links.slice(1)] } as unknown as Blueprint;
    const back = (parse(serialize(projectFromMap('Test', odd))).docs[0] as MissionMapDoc).map;
    expect(back.links[0].fromSide).toBe('bottom');
    expect('toSide' in back.links[0]).toBe(false);
  });

  it('removing a persona removes its activities and arrows', () => {
    const doc = exampleBlueprint();
    const next = ops.removePersona(doc, doc.personas[1].id);
    expect(Object.keys(next.activities).some((k) => k.startsWith(doc.personas[1].id))).toBe(false);
    expect(next.links.length).toBeLessThan(doc.links.length);
  });
});

describe('tags', () => {
  it('adds trimmed tags once and removes them', () => {
    const doc = exampleBlueprint();
    const key = Object.keys(doc.activities)[0];
    let next = ops.addTag(doc, key, '  irritant  ');
    next = ops.addTag(next, key, 'Irritant');
    next = ops.addTag(next, key, '   ');
    next = ops.addTag(next, key, 'email');
    expect(next.activities[key].tags).toEqual(['irritant', 'email']);
    expect(ops.allTags(next)).toEqual(['email', 'irritant']);
    expect(ops.removeTag(next, key, 'irritant').activities[key].tags).toEqual(['email']);
    expect(roundTrip(next).activities[key].tags).toEqual(['irritant', 'email']);
  });
});

describe('drag and drop', () => {
  it('moves an activity to an empty cell, or swaps with an occupied one', () => {
    const doc = exampleBlueprint();
    const [patient, secretary] = doc.personas;
    const from = ops.activityKey(patient.id, doc.steps[0].slots[0]);
    const empty = ops.activityKey(secretary.id, doc.steps[0].slots[0]);
    const moved = ops.moveActivity(doc, from, empty);
    expect(moved.activities[from]).toBeUndefined();
    expect(moved.activities[empty].id).toBe(doc.activities[from].id);

    const occupied = ops.activityKey(patient.id, doc.steps[2].slots[0]);
    const swapped = ops.moveActivity(doc, from, occupied);
    expect(swapped.activities[occupied].id).toBe(doc.activities[from].id);
    expect(swapped.activities[from].id).toBe(doc.activities[occupied].id);
    expect(swapped.links).toEqual(doc.links);
  });

  it('reorders steps and personas, keeping phase sizes and separator places', () => {
    let doc = exampleBlueprint();
    doc = ops.addDivider(doc, doc.personas[1].id, 'Ligne');
    const ids = doc.steps.map((s) => s.id);
    const moved = ops.moveStep(doc, 4, 0);
    expect(moved.steps.map((s) => s.id)).toEqual([ids[4], ...ids.slice(0, 4)]);
    expect(spans(moved)).toEqual(spans(doc));
    const people = ops.movePersona(doc, 0, 2);
    expect(people.personas.map((p) => p.name)).toEqual(['Secrétaire', 'Praticien', 'Patient']);
    // The separator stays under the second row, whoever is there now.
    expect(people.dividers[0].after).toBe(people.personas[1].id);
    expect(ops.moveStep(doc, 0, 9)).toBe(doc);
  });

  it('moves a phase with its steps, activities and scenes', () => {
    let doc = exampleBlueprint();
    doc = ops.setScene(doc, doc.steps[4].id, { text: 'Scène' });
    const ids = doc.steps.map((s) => s.id);
    const phaseIds = doc.phases.map((p) => p.id);
    const before = spans(doc);
    // The last phase goes first, then back.
    const moved = ops.movePhase(doc, doc.phases.length - 1, 0);
    expect(moved.phases.map((p) => p.id)).toEqual([phaseIds[phaseIds.length - 1], ...phaseIds.slice(0, -1)]);
    expect(spans(moved)).toEqual([before[before.length - 1], ...before.slice(0, -1)]);
    const lastSpan = before[before.length - 1];
    expect(moved.steps.map((s) => s.id)).toEqual([...ids.slice(ids.length - lastSpan), ...ids.slice(0, ids.length - lastSpan)]);
    // Activities, arrows and scenes hang on the steps: they come along untouched.
    expect(moved.activities).toBe(doc.activities);
    expect(moved.links).toBe(doc.links);
    expect(moved.scenes).toBe(doc.scenes);
    expect(ops.movePhase(moved, 0, doc.phases.length - 1).steps.map((s) => s.id)).toEqual(ids);
    // A three-step phase moved to the end keeps its steps in order.
    expect(ops.movePhase(doc, 0, 2).steps.map((s) => s.id)).toEqual([ids[3], ids[4], ids[0], ids[1], ids[2]]);
    expect(ops.movePhase(doc, 0, 0)).toBe(doc);
    expect(ops.movePhase(doc, 0, 9)).toBe(doc);
  });
});

describe('separators', () => {
  it('adds one per persona and drops it with its persona', () => {
    let doc = exampleBlueprint();
    const front = doc.personas[1].id;
    doc = ops.addDivider(doc, front, 'Ligne de visibilité');
    doc = ops.addDivider(doc, front, 'doublon');
    expect(doc.dividers).toHaveLength(1);
    doc = ops.setDividerLabel(doc, doc.dividers[0].id, 'Visibilité');
    expect(doc.dividers[0].label).toBe('Visibilité');
    expect(ops.removePersona(doc, front).dividers).toHaveLength(0);
    expect(roundTrip(doc).dividers).toEqual(doc.dividers);
  });
  it('can sit above the first persona and stays there when personas move', () => {
    let doc = ops.addDivider(exampleBlueprint(), ops.DIVIDER_TOP, 'Ligne de visibilité');
    doc = ops.movePersona(doc, 0, 2);
    doc = ops.removePersona(doc, doc.personas[0].id);
    expect(doc.dividers).toEqual([expect.objectContaining({ after: ops.DIVIDER_TOP, label: 'Ligne de visibilité' })]);
    expect(roundTrip(doc).dividers).toEqual(doc.dividers);
  });
});

describe('moving separators', () => {
  it('moves a separator to another place between rows, never onto another one', () => {
    let doc = exampleBlueprint();
    doc = ops.addDivider(doc, doc.personas[0].id, 'Visibilité');
    doc = ops.addDivider(doc, doc.personas[1].id, 'Interne');
    const [visibility, internal] = doc.dividers;
    const top = ops.moveDivider(doc, visibility.id, 0);
    expect(top.dividers[0].after).toBe(ops.DIVIDER_TOP);
    const last = ops.moveDivider(doc, visibility.id, 3);
    expect(ops.dividerGap(last, last.dividers[0])).toBe(3);
    expect(ops.moveDivider(doc, visibility.id, 2)).toBe(doc);
    expect(ops.moveDivider(doc, internal.id, 9)).toBe(doc);
  });
});

describe('arrows and tags across the project', () => {
  it('updates arrow label and style', () => {
    const doc = exampleBlueprint();
    const id = doc.links[0].id;
    const next = ops.updateLink(doc, id, { label: 'valide', style: 'dashed', color: '#C2410C' });
    expect(next.links[0]).toMatchObject({ label: 'valide', style: 'dashed', color: '#C2410C' });
    expect(next.links[1]).toEqual(doc.links[1]);
  });

  it('counts, recolours and deletes tags everywhere', () => {
    let doc = exampleBlueprint();
    const keys = Object.keys(doc.activities);
    doc = ops.addTag(doc, keys[0], 'Irritant');
    doc = ops.addTag(doc, keys[1], 'irritant');
    doc = ops.addTag(doc, keys[1], 'mobile');
    expect(ops.tagCounts(doc)).toEqual([
      { tag: 'Irritant', count: 2 },
      { tag: 'mobile', count: 1 },
    ]);
    doc = ops.setTagColor(doc, 'IRRITANT', 3);
    expect(doc.tagColors.irritant).toBe(3);
    doc = ops.deleteTagEverywhere(doc, 'irritant');
    expect(ops.tagCounts(doc)).toEqual([{ tag: 'mobile', count: 1 }]);
    expect(doc.tagColors.irritant).toBeUndefined();
  });
});

describe('notes', () => {
  it('sets, clears and lists notes in board order', () => {
    let doc = exampleBlueprint();
    const [patient, secretary] = doc.personas;
    const late = ops.activityKey(patient.id, doc.steps[3].slots[0]);
    const early = ops.activityKey(secretary.id, doc.steps[1].slots[1]);
    doc = ops.setActivityNote(doc, late, 'Souvent en retard');
    doc = ops.setActivityNote(doc, early, ' À vérifier avec le cabinet ');
    expect(ops.collectNotes(doc).map((n) => [n.stepIndex, n.persona, n.note])).toEqual([
      [1, 'Secrétaire', 'À vérifier avec le cabinet'],
      [3, 'Patient', 'Souvent en retard'],
    ]);
    doc = ops.setActivityNote(doc, late, '   ');
    expect(doc.activities[late].note).toBeUndefined();
    expect(roundTrip(doc).activities[early].note).toBe(' À vérifier avec le cabinet ');
  });
});

describe('scene framing', () => {
  const withImage = () => ops.setScene(exampleBlueprint(), 's1', { img: 'data:image/png;base64,AA', text: '' });

  it('is centred and unzoomed by default', () => {
    expect(ops.sceneView(withImage().scenes.s1)).toEqual(ops.DEFAULT_SCENE_VIEW);
    expect(ops.sceneView(undefined)).toEqual(ops.DEFAULT_SCENE_VIEW);
  });

  it('keeps the chosen view, brought back in range, and saves it', () => {
    const doc = ops.setSceneView(withImage(), 's1', { x: 130, y: 20, zoom: 9 });
    expect(doc.scenes.s1.view).toEqual({ x: 100, y: 20, zoom: ops.SCENE_MAX_ZOOM });
    expect(roundTrip(doc).scenes.s1.view).toEqual({ x: 100, y: 20, zoom: ops.SCENE_MAX_ZOOM });
  });

  it('stores nothing for the default view', () => {
    let doc = ops.setSceneView(withImage(), 's1', { x: 10, y: 10, zoom: 2 });
    doc = ops.setSceneView(doc, 's1', ops.DEFAULT_SCENE_VIEW);
    expect('view' in doc.scenes.s1).toBe(false);
  });

  it('ignores a framing that makes no sense in a file', () => {
    const scene = { img: 'x', text: '', view: { x: 'left', y: Number.NaN, zoom: 0.2 } } as never;
    expect(ops.sceneView(scene)).toEqual({ x: 50, y: 50, zoom: 1 });
  });
});

describe('storyboard format and fit', () => {
  const withImage = () => ops.setScene(exampleBlueprint(), 's1', { img: 'data:image/png;base64,AA', text: '' });

  it('keeps frames as wide as their step until a format is chosen', () => {
    expect(exampleBlueprint().sceneFormat).toBeUndefined();
    const doc = ops.setSceneFormat(exampleBlueprint(), '4:3');
    expect(roundTrip(doc).sceneFormat).toBe('4:3');
    expect('sceneFormat' in ops.setSceneFormat(doc, null)).toBe(false);
  });

  it('ignores an unknown format in a file', () => {
    expect(roundTrip({ ...exampleBlueprint(), sceneFormat: '2:1' as never }).sceneFormat).toBeUndefined();
  });

  it('stores only the whole-image fit, and saves it', () => {
    let doc = ops.setSceneFit(withImage(), 's1', 'contain');
    expect(roundTrip(doc).scenes.s1.fit).toBe('contain');
    doc = ops.setSceneFit(doc, 's1', 'cover');
    expect('fit' in doc.scenes.s1).toBe(false);
  });

  it('shows a picture whole when its shape is far from the frame', () => {
    // A phone screenshot, a panorama, then a photo close to the frame's shape.
    expect(ops.autoSceneFit('4:3', 390, 845)).toBe('contain');
    expect(ops.autoSceneFit('3:4', 2100, 900)).toBe('contain');
    expect(ops.autoSceneFit('16:9', 1600, 1200)).toBe('cover');
    expect(ops.autoSceneFit('1:1', 800, 800)).toBe('cover');
    // Without a format, frames follow their step: filling stays the rule.
    expect(ops.autoSceneFit(undefined, 390, 845)).toBe('cover');
  });
});

describe('files', () => {
  it('round-trips through serialize/parse', () => {
    const doc = ops.setScene(exampleBlueprint(), 'x', { text: 'ignored' });
    const back = roundTrip(doc);
    expect(back.steps).toEqual(doc.steps);
    expect(back.activities).toEqual(doc.activities);
    expect(back.links).toEqual(doc.links);
  });

  it('rejects files that are not projects', () => {
    expect(() => parse('{"hello":1}')).toThrow(ProjectFileError);
    expect(() => parse('not json')).toThrow(ProjectFileError);
  });
});

describe('templates', () => {
  it('builds every template with consistent phases, in both languages', () => {
    for (const id of TEMPLATES) {
      for (const lang of ['fr', 'en'] as const) {
        const doc = createMap(id, lang);
        expect(spans(doc).reduce((a, b) => a + b, 0)).toBe(doc.steps.length);
        expect(doc.personas.length).toBeGreaterThan(0);
        for (const d of doc.dividers) expect(doc.personas.some((p) => p.id === d.after)).toBe(true);
      }
    }
    expect(createMap('mission-map', 'en').phases[0].title).toBe('Before');
    expect(createMap('mission-map', 'fr').phases[0].title).toBe('Avant');
  });
});

describe('alternatives', () => {
  it('adds a second card to a cell and promotes it when the first goes', () => {
    let doc = exampleBlueprint();
    const key = ops.activityKey(doc.personas[0].id, doc.steps[0].slots[0]);
    const first = doc.activities[key].id;
    const r = ops.addAlternative(doc, key);
    expect(r.activityId).not.toBeNull();
    doc = ops.setActivityText(r.doc, ops.altKey(key), 'ou par téléphone');
    doc = ops.toggleLink(doc, first, r.activityId!);
    const removed = ops.removeActivity(doc, key);
    expect(removed.activities[key].text).toBe('ou par téléphone');
    expect(removed.activities[ops.altKey(key)]).toBeUndefined();
    expect(removed.links.some((l) => l.from === first)).toBe(false);
  });

  it('keeps cells valid when a card with an alternative is dragged away', () => {
    const base = exampleBlueprint();
    const key = ops.activityKey(base.personas[2].id, base.steps[0].slots[0]);
    const to = ops.activityKey(base.personas[2].id, base.steps[1].slots[0]);
    let doc = ops.createActivity(base, base.personas[2].id, base.steps[0].slots[0]).doc;
    doc = ops.addAlternative(doc, key).doc;
    const altId = doc.activities[ops.altKey(key)].id;
    doc = ops.moveActivity(doc, key, to);
    expect(doc.activities[key].id).toBe(altId);
    expect(doc.activities[ops.altKey(key)]).toBeUndefined();
  });
});

describe('more than two cards in a cell', () => {
  it('stacks cards at the bottom of the cell, in order', () => {
    let doc = exampleBlueprint();
    const key = ops.activityKey(doc.personas[0].id, doc.steps[0].slots[0]);
    const ids = [doc.activities[key].id];
    for (let i = 0; i < 3; i++) {
      // Adding from any card of the cell appends at the bottom.
      const from = i === 0 ? key : ops.altKey(key, i);
      const r = ops.addAlternative(doc, from);
      ids.push(r.activityId!);
      doc = r.doc;
    }
    const keys = ops.cellCardKeys(doc.activities, key);
    expect(keys).toEqual([key, ops.altKey(key), ops.altKey(key, 2), ops.altKey(key, 3)]);
    expect(keys.map((k) => doc.activities[k].id)).toEqual(ids);
    expect(ops.cellKey(ops.altKey(key, 3))).toBe(key);
    expect(ops.isAltKey(ops.altKey(key, 2))).toBe(true);
    expect(ops.isAltKey(key)).toBe(false);
  });

  it('moves the cards below up when one in the middle is removed or dragged away', () => {
    let doc = exampleBlueprint();
    const persona = doc.personas[0].id;
    const key = ops.activityKey(persona, doc.steps[0].slots[0]);
    for (let i = 0; i < 3; i++) doc = ops.addAlternative(doc, key).doc;
    doc = ops.setJoiner(doc, ops.altKey(key, 3), 'sinon');
    const [, second, third, fourth] = ops.cellCardKeys(doc.activities, key).map((k) => doc.activities[k]);
    const removed = ops.removeActivity(doc, ops.altKey(key));
    expect(ops.cellCardKeys(removed.activities, key).map((k) => removed.activities[k].id)).toEqual([doc.activities[key].id, third.id, fourth.id]);
    expect(removed.activities[ops.altKey(key, 2)].joiner).toBe('sinon');
    const to = ops.activityKey(persona, doc.steps[1].slots[0]);
    const emptied = ops.removeActivity(doc, to);
    const moved = ops.moveActivity(emptied, ops.altKey(key, 2), to);
    expect(moved.activities[to].id).toBe(third.id);
    expect(ops.cellCardKeys(moved.activities, key).map((k) => moved.activities[k].id)).toEqual([doc.activities[key].id, second.id, fourth.id]);
  });

  it('lists every card of a cell in notes and comments', () => {
    let doc = exampleBlueprint();
    const key = ops.activityKey(doc.personas[0].id, doc.steps[0].slots[0]);
    for (let i = 0; i < 2; i++) doc = ops.addAlternative(doc, key).doc;
    doc = ops.setActivityNote(doc, ops.altKey(key, 2), 'troisième carte');
    expect(ops.collectNotes(doc).some((n) => n.note === 'troisième carte')).toBe(true);
  });
});

describe('alternative wording', () => {
  it('lets the word above an alternative be changed, and drops it if the card moves up', () => {
    let doc = exampleBlueprint();
    const key = ops.activityKey(doc.personas[0].id, doc.steps[0].slots[0]);
    doc = ops.addAlternative(doc, key).doc;
    expect(ops.setJoiner(doc, key, 'sinon')).toBe(doc);
    doc = ops.setJoiner(doc, ops.altKey(key), 'sinon');
    expect(doc.activities[ops.altKey(key)].joiner).toBe('sinon');
    expect(ops.removeActivity(doc, key).activities[key].joiner).toBeUndefined();
  });
});

describe('free text rows', () => {
  it('adds rows, stores text per step and drops it with its step', () => {
    let doc = exampleBlueprint();
    const first = ops.addTextRow(doc, 'Canaux');
    const second = ops.addTextRow(first.doc, 'Texte libre');
    doc = ops.setTextCell(second.doc, first.rowId, doc.steps[0].id, 'Canal : mobile');
    expect(roundTrip(doc).textRows.map((r) => r.title)).toEqual(['Canaux', 'Texte libre']);
    expect(roundTrip(doc).textRows[0].cells[doc.steps[0].id]).toBe('Canal : mobile');
    expect(ops.removeStep(doc, 0).textRows[0].cells).toEqual({});
    expect(ops.removeTextRow(doc, first.rowId).textRows.map((r) => r.id)).toEqual([second.rowId]);
  });

  it('keeps a renamed title and description, and leaves the defaults unset', () => {
    const { doc, rowId } = ops.addTextRow(exampleBlueprint(), 'Infos');
    const renamed = roundTrip(ops.setTextRow(doc, rowId, { title: 'Canaux', text: 'Par où passe le client' }));
    expect(renamed.textRows[0]).toMatchObject({ title: 'Canaux', text: 'Par où passe le client' });
    expect(roundTrip({ ...doc, textRows: [{ id: rowId, cells: {} }] }).textRows[0].text).toBeUndefined();
  });

  it('opens the single information row of older files as the first text row', () => {
    const doc = exampleBlueprint();
    const step = doc.steps[0].id;
    const { textRows: _rows, ...rest } = doc;
    const old = { ...rest, infoRow: true, infos: { [step]: 'Mobile' }, infoTitle: 'Canaux', styles: { [`info:${step}`]: { bg: '#FFF' } } };
    const [map] = parse(JSON.stringify(old)).docs;
    if (map.kind !== 'mission-map') throw new Error('not a map');
    const [row] = map.map.textRows;
    expect(row).toMatchObject({ title: 'Canaux', cells: { [step]: 'Mobile' } });
    expect(map.map.styles[ops.textCellKey(row.id, step)]).toEqual({ bg: '#FFF' });
    // Hidden and empty: nothing to keep.
    const hidden = parse(JSON.stringify({ ...rest, infoRow: false, infos: {} })).docs[0];
    expect(hidden.kind === 'mission-map' && hidden.map.textRows).toEqual([]);
  });
});

describe('choice cards in a map', () => {
  it('creates a choice, finds it by id and turns it back into an activity', async () => {
    const { createFromTemplate } = await import('./templates');
    const doc0 = createFromTemplate('mission-map', 'fr').docs[0];
    if (doc0.kind !== 'mission-map') throw new Error('not a map');
    const map = doc0.map;
    const persona = map.personas[0];
    const slot = map.steps[1].slots[0];
    const { doc, activityId } = ops.createActivity(map, persona.id, slot, 'choice');
    const key = ops.activityKeyOf(doc, activityId)!;
    expect(key).toBe(ops.activityKey(persona.id, slot));
    expect(doc.activities[key].kind).toBe('choice');
    const back = ops.setActivityKind(doc, key, 'activity');
    expect('kind' in back.activities[key]).toBe(false);
    expect(ops.setActivityKind(back, key, 'activity')).toBe(back);
  });
});

describe('needs and frustrations', () => {
  it('shows the row, keeps texts per persona and step, and drops empty ones', () => {
    let doc = exampleBlueprint();
    const [p, q] = doc.personas;
    const [s1, s2] = doc.steps;
    doc = ops.showNeeds(doc, p.id, true);
    expect(doc.personas[0].showNeeds).toBe(true);
    doc = ops.setNeeds(doc, p.id, s1.id, 'needs', 'Être rassuré');
    doc = ops.setNeeds(doc, p.id, s1.id, 'pains', 'Attente');
    doc = ops.setNeeds(doc, q.id, s2.id, 'pains', 'Double saisie');
    expect(doc.needs?.[ops.needsKey(p.id, s1.id)]).toEqual({ needs: 'Être rassuré', pains: 'Attente' });
    doc = ops.setNeeds(doc, p.id, s1.id, 'needs', '');
    expect(doc.needs?.[ops.needsKey(p.id, s1.id)]).toEqual({ pains: 'Attente' });
    // Hiding the row keeps the texts.
    doc = ops.showNeeds(doc, p.id, false);
    expect(doc.personas[0].showNeeds).toBeUndefined();
    expect(doc.needs?.[ops.needsKey(p.id, s1.id)]).toBeDefined();
    // Saved and read back.
    const back = roundTrip(ops.showNeeds(doc, q.id, true));
    expect(back.personas[1].showNeeds).toBe(true);
    expect(back.personas[0].showNeeds).toBeUndefined();
    expect(back.needs).toEqual(doc.needs);
  });

  it('drops the texts of a removed persona or step', () => {
    let doc = exampleBlueprint();
    const [p, q] = doc.personas;
    doc = ops.setNeeds(doc, p.id, doc.steps[0].id, 'needs', 'A');
    doc = ops.setNeeds(doc, q.id, doc.steps[1].id, 'needs', 'B');
    doc = ops.setNeeds(doc, q.id, doc.steps[2].id, 'needs', 'C');
    doc = ops.removePersona(doc, p.id);
    doc = ops.removeStep(doc, 1);
    expect(Object.values(doc.needs ?? {})).toEqual([{ needs: 'C' }]);
  });

  it('reads files without them', () => {
    const back = roundTrip(exampleBlueprint());
    expect(back.needs).toBeUndefined();
    expect(back.personas.every((p) => !('showNeeds' in p))).toBe(true);
  });
});
