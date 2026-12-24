// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import type { Activity, Blueprint, BoxKey, BoxStyle, Divider, Id, Link, Persona, PersonaNeeds, Phase, Scene, SceneFit, SceneFormat, SceneView } from './types';
import { PERSONA_PALETTE } from './theme';

export function uid(): Id {
  return Math.random().toString(36).slice(2, 10);
}

export function activityKey(personaId: Id, slotId: Id): string {
  return `${personaId}:${slotId}`;
}

const ALT = 'b';

/**
 * Key of the n-th extra card (alternative) sharing a cell with the card at
 * `key`: `:b` for the second card of the cell, then `:b2`, `:b3`…
 */
export function altKey(key: string, n = 1): string {
  return `${key}:${ALT}${n > 1 ? n : ''}`;
}

/** Position of an alternative in its cell (1 for the second card), or 0 for a main card. */
function altIndex(key: string): number {
  const parts = key.split(':');
  if (parts.length < 3) return 0;
  const m = /^b(\d*)$/.exec(parts[parts.length - 1]);
  return m ? (m[1] ? Number(m[1]) : 1) : 0;
}

export function isAltKey(key: string): boolean {
  return altIndex(key) > 0;
}

/** The cell an activity key is in: an alternative's key without its suffix. */
export function cellKey(key: string): string {
  return isAltKey(key) ? key.slice(0, key.lastIndexOf(':')) : key;
}

/** Keys of the cards in the cell at `key`, top to bottom (main card first). */
export function cellCardKeys(activities: Blueprint['activities'], key: string): string[] {
  const out: string[] = [];
  if (activities[key]) out.push(key);
  for (let n = 1; activities[altKey(key, n)]; n++) out.push(altKey(key, n));
  return out;
}

/**
 * Keeps each cell's cards numbered without gaps: when a card is removed or
 * moved away, the ones below move up, and the first alternative takes the
 * main card's place (dropping its joiner).
 */
function promoteAlternatives(activities: Blueprint['activities']): Blueprint['activities'] {
  const cells = new Map<string, { n: number; key: string }[]>();
  for (const key of Object.keys(activities)) {
    const n = altIndex(key);
    const cell = n ? cellKey(key) : key;
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell)!.push({ n, key });
  }
  const out: Blueprint['activities'] = {};
  for (const [cell, cards] of cells) {
    cards.sort((a, b) => a.n - b.n);
    cards.forEach(({ n, key }, i) => {
      const card = activities[key];
      if (i === 0) {
        if (n === 0) out[cell] = card;
        else {
          const { joiner: _joiner, ...rest } = card;
          out[cell] = rest;
        }
      } else out[altKey(cell, i)] = card;
    });
  }
  return out;
}

export function normalizePhases(phases: Phase[], stepCount: number): Phase[] {
  const ph = phases.map((p) => ({ ...p, span: Math.max(1, Math.floor(p.span)) }));
  if (ph.length === 0) return stepCount > 0 ? [{ id: uid(), title: '', span: stepCount }] : [];
  let sum = ph.reduce((n, p) => n + p.span, 0);
  while (sum > stepCount && ph.length > 0) {
    const last = ph[ph.length - 1];
    if (last.span > 1) last.span--;
    else if (ph.length > 1) ph.pop();
    else break;
    sum--;
  }
  if (sum < stepCount) ph[ph.length - 1].span += stepCount - sum;
  return ph;
}

export function phaseIndexOf(phases: Phase[], stepIndex: number): number {
  let start = 0;
  for (let k = 0; k < phases.length; k++) {
    if (stepIndex < start + phases[k].span) return k;
    start += phases[k].span;
  }
  return phases.length - 1;
}

/** Drops activities, links and scenes that no longer have a home. */
function prune(doc: Blueprint): Blueprint {
  const personas = new Set(doc.personas.map((p) => p.id));
  const slots = new Set(doc.steps.flatMap((s) => s.slots));
  const steps = new Set(doc.steps.map((s) => s.id));
  const activities: Blueprint['activities'] = {};
  const alive = new Set<Id>();
  for (const [key, act] of Object.entries(promoteAlternatives(doc.activities))) {
    const [personaId, slotId] = key.split(':');
    if (personas.has(personaId) && slots.has(slotId)) {
      activities[key] = act;
      alive.add(act.id);
    }
  }
  const scenes: Blueprint['scenes'] = {};
  for (const [stepId, scene] of Object.entries(doc.scenes)) if (steps.has(stepId)) scenes[stepId] = scene;
  const textRows = doc.textRows.map((r) => ({ ...r, cells: Object.fromEntries(Object.entries(r.cells).filter(([stepId]) => steps.has(stepId))) }));
  const links = doc.links.filter((l) => alive.has(l.from) && alive.has(l.to));
  const dividers = doc.dividers.filter((d) => d.after === DIVIDER_TOP || personas.has(d.after));
  const out = { ...doc, activities, scenes, textRows, links, dividers };
  if (doc.needs) {
    out.needs = Object.fromEntries(
      Object.entries(doc.needs).filter(([key]) => {
        const [personaId, stepId] = key.split(':');
        return personas.has(personaId) && steps.has(stepId);
      }),
    );
  }
  return out;
}

// Steps

export function insertStep(doc: Blueprint, index: number): { doc: Blueprint; stepId: Id } {
  const stepId = uid();
  const steps = doc.steps.slice();
  const phases = normalizePhases(doc.phases, steps.length);
  if (phases.length === 0) phases.push({ id: uid(), title: '', span: 0 });
  phases[phaseIndexOf(phases, index)].span++;
  steps.splice(index, 0, { id: stepId, title: '', slots: [uid()] });
  return { doc: { ...doc, steps, phases }, stepId };
}

export function removeStep(doc: Blueprint, index: number): Blueprint {
  const steps = doc.steps.slice();
  const phases = normalizePhases(doc.phases, steps.length);
  const k = phaseIndexOf(phases, index);
  phases[k].span--;
  if (phases[k].span === 0) phases.splice(k, 1);
  steps.splice(index, 1);
  return prune({ ...doc, steps, phases });
}

export function setStepTitle(doc: Blueprint, stepId: Id, title: string): Blueprint {
  return { ...doc, steps: doc.steps.map((s) => (s.id === stepId ? { ...s, title } : s)) };
}

/**
 * Adds a column of activities to a step, after `afterSlot` (or at the end).
 * When `personaId` is given, an empty activity is created for it there.
 */
export function addSlot(
  doc: Blueprint,
  stepId: Id,
  afterSlot: Id | null,
  personaId: Id | null,
): { doc: Blueprint; activityId: Id | null } {
  const slot = uid();
  const steps = doc.steps.map((s) => {
    if (s.id !== stepId) return s;
    const slots = s.slots.slice();
    const at = afterSlot ? slots.indexOf(afterSlot) + 1 : slots.length;
    slots.splice(at, 0, slot);
    return { ...s, slots };
  });
  if (!personaId) return { doc: { ...doc, steps }, activityId: null };
  const activityId = uid();
  const activities = { ...doc.activities, [activityKey(personaId, slot)]: { id: activityId, text: '' } };
  return { doc: { ...doc, steps, activities }, activityId };
}

export function removeLastSlot(doc: Blueprint, stepId: Id): Blueprint {
  const steps = doc.steps.map((s) =>
    s.id === stepId && s.slots.length > 1 ? { ...s, slots: s.slots.slice(0, -1) } : s,
  );
  return prune({ ...doc, steps });
}

// Phases

export function setPhaseTitle(doc: Blueprint, index: number, title: string): Blueprint {
  const phases = normalizePhases(doc.phases, doc.steps.length);
  phases[index] = { ...phases[index], title };
  return { ...doc, phases };
}

/** Moves the right edge of phase `index` by one step (dir = +1 grows, -1 shrinks). */
export function movePhaseEdge(doc: Blueprint, index: number, dir: 1 | -1): Blueprint {
  const phases = normalizePhases(doc.phases, doc.steps.length);
  const next = phases[index + 1];
  if (!next) return doc;
  if (dir > 0) {
    phases[index].span++;
    next.span--;
    if (next.span === 0) phases.splice(index + 1, 1);
  } else if (phases[index].span > 1) {
    phases[index].span--;
    next.span++;
  }
  return { ...doc, phases };
}

export function addPhase(doc: Blueprint): Blueprint {
  const phases = normalizePhases(doc.phases, doc.steps.length);
  const last = phases[phases.length - 1];
  if (last && last.span > 1) {
    last.span--;
    phases.push({ id: uid(), title: '', span: 1 });
    return { ...doc, phases };
  }
  // No step to spare: the new phase comes with a new step.
  const steps = doc.steps.concat([{ id: uid(), title: '', slots: [uid()] }]);
  phases.push({ id: uid(), title: '', span: 1 });
  return { ...doc, steps, phases };
}

/**
 * Inserts a new phase before phase `index` (or at the end). It comes with
 * a new empty step, so the phases around it keep all their steps.
 */
export function insertPhase(doc: Blueprint, index: number): { doc: Blueprint; phaseId: Id; stepId: Id } {
  const phases = normalizePhases(doc.phases, doc.steps.length);
  const at = Math.max(0, Math.min(index, phases.length));
  const stepIndex = phases.slice(0, at).reduce((n, p) => n + p.span, 0);
  const stepId = uid();
  const phaseId = uid();
  const steps = doc.steps.slice();
  steps.splice(stepIndex, 0, { id: stepId, title: '', slots: [uid()] });
  phases.splice(at, 0, { id: phaseId, title: '', span: 1 });
  return { doc: { ...doc, steps, phases }, phaseId, stepId };
}

/** Removes a phase by merging its steps into the neighbouring phase. */
export function removePhase(doc: Blueprint, index: number): Blueprint {
  const phases = normalizePhases(doc.phases, doc.steps.length);
  if (phases.length < 2) return doc;
  const into = index > 0 ? index - 1 : 1;
  phases[into].span += phases[index].span;
  phases.splice(index, 1);
  return { ...doc, phases };
}

// Personas

export function addPersona(doc: Blueprint): Blueprint {
  const color = doc.personas.length % PERSONA_PALETTE.length;
  return { ...doc, personas: doc.personas.concat([{ id: uid(), name: '', role: '', color }]) };
}

export function removePersona(doc: Blueprint, personaId: Id): Blueprint {
  return prune({ ...doc, personas: doc.personas.filter((p) => p.id !== personaId) });
}

export function setPersona(doc: Blueprint, personaId: Id, patch: { name?: string; role?: string; system?: boolean }): Blueprint {
  return { ...doc, personas: doc.personas.map((p) => (p.id === personaId ? withSystem({ ...p, ...patch }) : p)) };
}

/** Software or a system rather than a person: kept as `system: true`, absent for a person. */
export function withSystem<T extends { system?: boolean }>(o: T): T {
  if (o.system) return o.system === true ? o : { ...o, system: true };
  if (!('system' in o)) return o;
  const { system: _drop, ...rest } = o;
  return rest as T;
}

// Needs and frustrations

export function needsKey(personaId: Id, stepId: Id): string {
  return `${personaId}:${stepId}`;
}

/** Shows or hides the needs and frustrations row under a persona; its texts are kept. */
export function showNeeds(doc: Blueprint, personaId: Id, show: boolean): Blueprint {
  return { ...doc, personas: doc.personas.map((p) => (p.id === personaId ? { ...p, showNeeds: show || undefined } : p)) };
}

/** Sets the needs or the frustrations of a persona at a step; an empty entry is dropped. */
export function setNeeds(doc: Blueprint, personaId: Id, stepId: Id, field: keyof PersonaNeeds, text: string): Blueprint {
  const key = needsKey(personaId, stepId);
  const next: PersonaNeeds = { ...doc.needs?.[key], [field]: text };
  if (!next[field]) delete next[field];
  const needs = { ...doc.needs };
  if (next.needs || next.pains) needs[key] = next;
  else delete needs[key];
  return { ...doc, needs };
}

// Activities

export function createActivity(doc: Blueprint, personaId: Id, slotId: Id, kind: 'activity' | 'choice' = 'activity'): { doc: Blueprint; activityId: Id } {
  const activityId = uid();
  const card: Activity = kind === 'choice' ? { id: activityId, text: '', kind } : { id: activityId, text: '' };
  const activities = { ...doc.activities, [activityKey(personaId, slotId)]: card };
  return { doc: { ...doc, activities }, activityId };
}

/** Adds a card at the bottom of the cell at `key`, for an alternative at the same moment. */
export function addAlternative(doc: Blueprint, key: string): { doc: Blueprint; activityId: Id | null } {
  const cell = cellKey(key);
  if (!doc.activities[cell]) return { doc, activityId: null };
  const n = cellCardKeys(doc.activities, cell).length;
  const activityId = uid();
  return { doc: { ...doc, activities: { ...doc.activities, [altKey(cell, n)]: { id: activityId, text: '' } } }, activityId };
}

/** The word above an alternative card, e.g. "or", "else", "if refused". */
export function setJoiner(doc: Blueprint, key: string, joiner: string): Blueprint {
  const act = doc.activities[key];
  if (!act || !isAltKey(key)) return doc;
  return { ...doc, activities: { ...doc.activities, [key]: { ...act, joiner } } };
}

export function setActivityText(doc: Blueprint, key: string, text: string): Blueprint {
  const act = doc.activities[key];
  if (!act) return doc;
  return { ...doc, activities: { ...doc.activities, [key]: { ...act, text } } };
}

/** The key of the card whose id is `id`. */
export function activityKeyOf(doc: Blueprint, id: Id): string | undefined {
  return Object.keys(doc.activities).find((k) => doc.activities[k].id === id);
}

/** Makes a card a choice (a decision point) or an activity again. */
export function setActivityKind(doc: Blueprint, key: string, kind: 'activity' | 'choice'): Blueprint {
  const act = doc.activities[key];
  if (!act || (act.kind ?? 'activity') === kind) return doc;
  const { kind: _old, ...rest } = act;
  return { ...doc, activities: { ...doc.activities, [key]: kind === 'choice' ? { ...rest, kind } : rest } };
}

export function setActivityNote(doc: Blueprint, key: string, note: string): Blueprint {
  const act = doc.activities[key];
  if (!act) return doc;
  const { note: _old, noteResolved: resolved, ...rest } = act;
  // A deleted note takes its resolved mark with it.
  const next = note.trim() ? { ...rest, note, ...(resolved ? { noteResolved: true } : {}) } : rest;
  return { ...doc, activities: { ...doc.activities, [key]: next } };
}

/** Marks an activity's note as resolved, or open again. */
export function setActivityNoteResolved(doc: Blueprint, key: string, resolved: boolean): Blueprint {
  const act = doc.activities[key];
  if (!act?.note?.trim() || Boolean(act.noteResolved) === resolved) return doc;
  const { noteResolved: _old, ...rest } = act;
  return { ...doc, activities: { ...doc.activities, [key]: resolved ? { ...rest, noteResolved: true } : rest } };
}

export interface NoteEntry {
  stepIndex: number;
  stepTitle: string;
  persona: string;
  activity: string;
  note: string;
}

/** Every activity note, in board order (step by step, then persona). */
export function collectNotes(doc: Blueprint): NoteEntry[] {
  const out: NoteEntry[] = [];
  doc.steps.forEach((step, stepIndex) => {
    for (const persona of doc.personas) {
      for (const slot of step.slots) {
        const key = activityKey(persona.id, slot);
        for (const act of cellCardKeys(doc.activities, key).map((k) => doc.activities[k])) {
          if (act?.note?.trim()) {
            out.push({ stepIndex, stepTitle: step.title, persona: persona.name, activity: act.text.trim(), note: act.note.trim() });
          }
        }
      }
    }
  });
  return out;
}

export const MAX_TAG_LENGTH = 30;

/** `tags` with `tag` added, or null when it is blank or already there (case-insensitive). */
export function withTag(tags: string[], tag: string): string[] | null {
  const clean = tag.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH);
  if (!clean || tags.some((x) => x.toLowerCase() === clean.toLowerCase())) return null;
  return tags.concat([clean]);
}

/**
 * `tags` with `from` renamed `to` (case-insensitive), or null when `to` is
 * blank or nothing changes. When the card already carries `to`, the two merge.
 */
export function renamedTags(tags: string[], from: string, to: string): string[] | null {
  const clean = to.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH);
  const key = from.toLowerCase();
  if (!clean || !tags.some((x) => x.toLowerCase() === key)) return null;
  const out: string[] = [];
  for (const x of tags) {
    const next = x.toLowerCase() === key ? clean : x;
    if (!out.some((y) => y.toLowerCase() === next.toLowerCase())) out.push(next);
  }
  return out.length === tags.length && out.every((x, i) => x === tags[i]) ? null : out;
}

/**
 * The colours after renaming `from` to `to`: the new name takes the old
 * one's colour unless it has its own; `everywhere` drops the old name's.
 */
export function renamedTagColors(colors: Record<string, number> | undefined, from: string, to: string, everywhere: boolean): Record<string, number> {
  const out = { ...colors };
  const [a, b] = [from.toLowerCase(), to.trim().replace(/\s+/g, ' ').toLowerCase()];
  if (a === b) return out;
  if (out[a] !== undefined && out[b] === undefined) out[b] = out[a];
  if (everywhere) delete out[a];
  return out;
}

/** Renames a tag on one activity (`key`), or on every activity when `key` is null. */
export function renameTag(doc: Blueprint, key: string | null, from: string, to: string): Blueprint {
  let changed = false;
  const activities: Blueprint['activities'] = {};
  for (const [k, act] of Object.entries(doc.activities)) {
    const tags = key === null || k === key ? renamedTags(act.tags ?? [], from, to) : null;
    activities[k] = tags ? { ...act, tags } : act;
    if (tags) changed = true;
  }
  if (!changed) return doc;
  return { ...doc, activities, tagColors: renamedTagColors(doc.tagColors, from, to, key === null) };
}

/** How many activities carry `tag` (case-insensitive). */
export function tagUses(doc: Blueprint, tag: string): number {
  const key = tag.toLowerCase();
  return Object.values(doc.activities).filter((a) => a.tags?.some((x) => x.toLowerCase() === key)).length;
}

/** Adds a tag to an activity, ignoring blanks and duplicates (case-insensitive). */
export function addTag(doc: Blueprint, key: string, tag: string): Blueprint {
  const act = doc.activities[key];
  const tags = act ? withTag(act.tags ?? [], tag) : null;
  if (!act || !tags) return doc;
  return { ...doc, activities: { ...doc.activities, [key]: { ...act, tags } } };
}

export function removeTag(doc: Blueprint, key: string, tag: string): Blueprint {
  const act = doc.activities[key];
  if (!act?.tags?.includes(tag)) return doc;
  return { ...doc, activities: { ...doc.activities, [key]: { ...act, tags: act.tags.filter((x) => x !== tag) } } };
}

/** Every tag used in the project, for suggestions. */
export function allTags(doc: Blueprint): string[] {
  const seen = new Map<string, string>();
  for (const act of Object.values(doc.activities)) for (const tag of act.tags ?? []) seen.set(tag.toLowerCase(), tag);
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function removeActivity(doc: Blueprint, key: string): Blueprint {
  const activities = { ...doc.activities };
  delete activities[key];
  return prune({ ...doc, activities });
}

// Links

/** Adds an arrow from → to, or removes it if it already exists. */
export function toggleLink(doc: Blueprint, from: Id, to: Id): Blueprint {
  if (from === to) return doc;
  const exists = doc.links.some((l) => l.from === from && l.to === to);
  const links = exists
    ? doc.links.filter((l) => !(l.from === from && l.to === to))
    : doc.links.concat([{ id: uid(), from, to }]);
  return { ...doc, links };
}

export function removeLink(doc: Blueprint, linkId: Id): Blueprint {
  return { ...doc, links: doc.links.filter((l) => l.id !== linkId) };
}

// Free text rows

/** Adds a free text row at the bottom, titled `title`. */
export function addTextRow(doc: Blueprint, title: string): { doc: Blueprint; rowId: Id } {
  const rowId = uid();
  return { doc: { ...doc, textRows: doc.textRows.concat([{ id: rowId, title, cells: {} }]) }, rowId };
}

export function removeTextRow(doc: Blueprint, rowId: Id): Blueprint {
  return { ...doc, textRows: doc.textRows.filter((r) => r.id !== rowId) };
}

/** Renames a row or changes its description. */
export function setTextRow(doc: Blueprint, rowId: Id, patch: { title?: string; text?: string }): Blueprint {
  return { ...doc, textRows: doc.textRows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)) };
}

/** The text of a row under one step. */
export function setTextCell(doc: Blueprint, rowId: Id, stepId: Id, text: string): Blueprint {
  return { ...doc, textRows: doc.textRows.map((r) => (r.id === rowId ? { ...r, cells: { ...r.cells, [stepId]: text } } : r)) };
}

/** Key of a row's cell under a step, for its style. */
export const textCellKey = (rowId: Id, stepId: Id): BoxKey => `info:${rowId}:${stepId}`;

// Storyboard

export function setScene(doc: Blueprint, stepId: Id, patch: Partial<Scene>): Blueprint {
  const prev = doc.scenes[stepId] ?? { img: null, text: '' };
  return { ...doc, scenes: { ...doc.scenes, [stepId]: { ...prev, ...patch } } };
}

export const SCENE_MAX_ZOOM = 4;
export const DEFAULT_SCENE_VIEW: SceneView = { x: 50, y: 50, zoom: 1 };

const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

/** A scene's framing, with any missing or out of range value brought back in range. */
export function sceneView(scene: Scene | undefined): SceneView {
  const v = scene?.view;
  return {
    x: clamp(v?.x, 0, 100, 50),
    y: clamp(v?.y, 0, 100, 50),
    zoom: clamp(v?.zoom, 1, SCENE_MAX_ZOOM, 1),
  };
}

/** Changes how a scene's image is framed; the default framing is not stored. */
export function setSceneView(doc: Blueprint, stepId: Id, view: SceneView): Blueprint {
  const prev = doc.scenes[stepId];
  if (!prev) return doc;
  const next = sceneView({ ...prev, view });
  const isDefault = next.x === 50 && next.y === 50 && next.zoom === 1;
  const scene = { ...prev };
  if (isDefault) delete scene.view;
  else scene.view = next;
  return { ...doc, scenes: { ...doc.scenes, [stepId]: scene } };
}

export const SCENE_FORMATS: SceneFormat[] = ['16:9', '4:3', '1:1', '3:4'];
/** Format of new storyboards. */
export const DEFAULT_SCENE_FORMAT: SceneFormat = '4:3';

/** Width over height of a storyboard format. */
export function sceneRatio(format: SceneFormat): number {
  const [w, h] = format.split(':').map(Number);
  return w / h;
}

/**
 * Below this ratio between the image's shape and the frame's (or above its
 * inverse), filling the frame would cut away too much: a new image is then
 * shown whole. A phone screenshot in a 4:3 frame is about 0.35.
 */
const CONTAIN_BELOW = 0.6;

/** How a new image of `width` × `height` px is best fitted into a frame of `format`. */
export function autoSceneFit(format: SceneFormat | undefined, width: number, height: number): SceneFit {
  if (!format || !(width > 0) || !(height > 0)) return 'cover';
  const r = width / height / sceneRatio(format);
  return r < CONTAIN_BELOW || r > 1 / CONTAIN_BELOW ? 'contain' : 'cover';
}

/** Changes how a scene's image is fitted; filling, the default, is not stored. */
export function setSceneFit(doc: Blueprint, stepId: Id, fit: SceneFit): Blueprint {
  const prev = doc.scenes[stepId];
  if (!prev) return doc;
  const scene = { ...prev };
  if (fit === 'contain') scene.fit = 'contain';
  else delete scene.fit;
  return { ...doc, scenes: { ...doc.scenes, [stepId]: scene } };
}

/** Sets the storyboard's format; null goes back to frames as wide as their step. */
export function setSceneFormat(doc: Blueprint, format: SceneFormat | null): Blueprint {
  const next = { ...doc };
  if (format) next.sceneFormat = format;
  else delete next.sceneFormat;
  return next;
}

// Styles

export function setBoxStyle(doc: Blueprint, key: BoxKey, patch: BoxStyle): Blueprint {
  return { ...doc, styles: { ...doc.styles, [key]: { ...doc.styles[key], ...patch } } };
}

export function resetBoxStyle(doc: Blueprint, key: BoxKey): Blueprint {
  const styles = { ...doc.styles };
  delete styles[key];
  return { ...doc, styles };
}

/** The flat list of activity columns, left to right. */
export function columns(doc: Blueprint): { stepId: Id; slotId: Id; stepIndex: number }[] {
  return doc.steps.flatMap((s, stepIndex) => s.slots.map((slotId) => ({ stepId: s.id, slotId, stepIndex })));
}

// Reordering (drag and drop)

function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * Moves an activity to another cell. If the target holds an activity, the
 * two swap places. Arrows follow, since they point at activity ids.
 */
export function moveActivity(doc: Blueprint, fromKey: string, toKey: string): Blueprint {
  const act = doc.activities[fromKey];
  if (!act || fromKey === toKey) return doc;
  const activities = { ...doc.activities };
  const other = activities[toKey];
  activities[toKey] = act;
  if (other) activities[fromKey] = other;
  else delete activities[fromKey];
  return { ...doc, activities: promoteAlternatives(activities) };
}

/**
 * Moves a step (with its activities and scene) to another position. Phases
 * keep their sizes, so the step joins whichever phase covers its new place.
 */
export function moveStep(doc: Blueprint, from: number, to: number): Blueprint {
  if (from === to || from < 0 || to < 0 || from >= doc.steps.length || to >= doc.steps.length) return doc;
  return { ...doc, steps: moveItem(doc.steps, from, to) };
}

/**
 * Moves a phase with all its steps (and so their activities, scenes and row
 * cells, which hang on the steps) to another place among the phases. Each
 * phase keeps its size; the phase lands where phase `to` was.
 */
export function movePhase(doc: Blueprint, from: number, to: number): Blueprint {
  const phases = normalizePhases(doc.phases, doc.steps.length);
  if (from === to || from < 0 || to < 0 || from >= phases.length || to >= phases.length) return doc;
  const blocks: Blueprint['steps'][] = [];
  let start = 0;
  for (const p of phases) {
    blocks.push(doc.steps.slice(start, start + p.span));
    start += p.span;
  }
  return { ...doc, phases: moveItem(phases, from, to), steps: moveItem(blocks, from, to).flat() };
}

/**
 * Moves a persona row. Separators keep their place between rows (the line of
 * visibility stays where it was drawn), whichever personas end up around them.
 */
export function movePersona(doc: Blueprint, from: number, to: number): Blueprint {
  if (from === to || from < 0 || to < 0 || from >= doc.personas.length || to >= doc.personas.length) return doc;
  const personas = moveItem(doc.personas, from, to);
  const dividers = doc.dividers.map((d) => ({ ...d, after: gapAnchor(personas, dividerGap(doc, d)) }));
  return { ...doc, personas, dividers };
}

// Arrows

export function updateLink(doc: Blueprint, linkId: Id, patch: Partial<Pick<Link, 'label' | 'style' | 'color' | 'fromSide' | 'toSide'>>): Blueprint {
  return {
    ...doc,
    links: doc.links.map((l) => {
      if (l.id !== linkId) return l;
      const next = { ...l, ...patch };
      // A side set back to automatic is left out of the file.
      if (!next.fromSide) delete next.fromSide;
      if (!next.toSide) delete next.toSide;
      return next;
    }),
  };
}

// Separators

/** `after` value of a divider drawn above the first persona. */
export const DIVIDER_TOP = '';

export function addDivider(doc: Blueprint, after: Id, label: string): Blueprint {
  if (doc.dividers.some((d) => d.after === after)) return doc;
  return { ...doc, dividers: doc.dividers.concat([{ id: uid(), after, label }]) };
}

/** How many persona rows sit above a separator. */
export function dividerGap(doc: Blueprint, divider: Divider): number {
  return divider.after === DIVIDER_TOP ? 0 : doc.personas.findIndex((p) => p.id === divider.after) + 1;
}

const gapAnchor = (personas: Persona[], gap: number): Id => (gap <= 0 ? DIVIDER_TOP : personas[gap - 1].id);

/**
 * Moves a separator between other rows: `gap` counts the persona rows above
 * its new place. A place that already has a separator is refused.
 */
export function moveDivider(doc: Blueprint, id: Id, gap: number): Blueprint {
  if (gap < 0 || gap > doc.personas.length) return doc;
  const after = gapAnchor(doc.personas, gap);
  if (doc.dividers.some((d) => d.after === after)) return doc;
  return { ...doc, dividers: doc.dividers.map((d) => (d.id === id ? { ...d, after } : d)) };
}

export function setDividerLabel(doc: Blueprint, id: Id, label: string): Blueprint {
  return { ...doc, dividers: doc.dividers.map((d) => (d.id === id ? { ...d, label } : d)) };
}

export function removeDivider(doc: Blueprint, id: Id): Blueprint {
  return { ...doc, dividers: doc.dividers.filter((d) => d.id !== id) };
}

// Tags across the project

/** How many activities carry each tag (keyed by the tag as first written). */
export function tagCounts(doc: Blueprint): { tag: string; count: number }[] {
  const counts = new Map<string, { tag: string; count: number }>();
  for (const act of Object.values(doc.activities)) {
    for (const tag of act.tags ?? []) {
      const key = tag.toLowerCase();
      const entry = counts.get(key) ?? { tag, count: 0 };
      entry.count++;
      counts.set(key, entry);
    }
  }
  return [...counts.values()].sort((a, b) => a.tag.localeCompare(b.tag));
}

export function setTagColor(doc: Blueprint, tag: string, color: number): Blueprint {
  return { ...doc, tagColors: { ...doc.tagColors, [tag.toLowerCase()]: color } };
}

/** Removes a tag from every activity. */
export function deleteTagEverywhere(doc: Blueprint, tag: string): Blueprint {
  const key = tag.toLowerCase();
  const activities: Blueprint['activities'] = {};
  for (const [k, act] of Object.entries(doc.activities)) {
    activities[k] = act.tags?.some((t) => t.toLowerCase() === key)
      ? { ...act, tags: act.tags.filter((t) => t.toLowerCase() !== key) }
      : act;
  }
  const tagColors = { ...doc.tagColors };
  delete tagColors[key];
  return { ...doc, activities, tagColors };
}
