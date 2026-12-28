// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * What the "dynamic" HTML presentation holds: the texts, links and pictures
 * of the documents picked, not a picture of their boards, so that the page can
 * lay them out around the persona followed. Personas are named by their
 * position in `people`, documents by theirs in `docs`.
 */

import { cellCardKeys, activityKey, needsKey, normalizePhases, sceneView } from './ops';
import { hueShifted, onDark } from './color';
import { flowPersonas, resolveSource } from './links';
import { flowShotFormat } from './flowShots';
import { linkedPersona, projectPersonas, sheetIdentity } from './project';
import { liveNodes } from './personaLinks';
import { sitemapPersonas } from './sitemapPersonas';
import { personaAccent } from './theme';
import type { Blueprint, Flow, FlowNodeKind, Id, PersonaLinks, PersonaSheet, Project, ProjectDoc, RelationDir, Scene, SceneView, Screen, ScreenStatus, Sitemap } from './types';

/** Behind everything in the page: colours are lightened to read on it. */
export const DYNAMIC_BG = '#0A0C16';

export interface DynPerson {
  name: string;
  role: string;
  initials: string;
  color: string;
  photo?: string;
  /** Software or a system rather than a person: a rounded square. */
  system?: true;
}

export interface DynScene {
  img?: string;
  text: string;
  /** How the picture is framed; centred when unset. */
  view?: SceneView;
  /** Shown whole rather than filling its frame. */
  whole?: true;
}

export interface DynMapCard {
  id: Id;
  person: number;
  step: number;
  /** Column inside its step, and place in its cell (alternatives under the main card). */
  slot: number;
  alt: number;
  text: string;
  choice?: true;
  tags?: string[];
}

export interface DynMap {
  kind: 'map';
  name: string;
  objective: string;
  /** First and last step of each phase. */
  phases: { title: string; from: number; to: number; flows: number[] }[];
  steps: { title: string; slots: number; flows: number[]; scene?: DynScene }[];
  /** The rows, top to bottom. */
  people: number[];
  cards: DynMapCard[];
  links: { from: Id; to: Id; label: string }[];
  /** By person, then by step: one item per line. */
  needs: Record<number, Record<number, { needs: string[]; pains: string[] }>>;
  /** The free text rows under the personas. */
  rows: { title: string; cells: Record<number, string> }[];
}

export interface DynFlowCard {
  id: Id;
  kind: FlowNodeKind;
  col: number;
  row: number;
  text: string;
  /** Who does it: its own personas, else those the flow is for. */
  people: number[];
  tags?: string[];
  img?: string;
  cover?: true;
}

export interface DynFlow {
  kind: 'flow';
  name: string;
  brief: string;
  /** The map part it details. */
  source?: { doc: number | null; title: string };
  people: number[];
  /** Width over height of its captures. */
  ratio: number;
  cards: DynFlowCard[];
  links: { from: Id; to: Id; label: string }[];
}

export interface DynScreen {
  id: Id;
  name: string;
  status: ScreenStatus;
  modal?: true;
  note: string;
  /** The content one person reads instead, by person. */
  noteBy?: Record<number, string>;
  /** Who reaches it; empty: everyone. */
  seen: number[];
  extras: string[];
  /** The flows whose cards it shows. */
  flows: number[];
  children: DynScreen[];
}

export interface DynSite {
  kind: 'site';
  name: string;
  roots: DynScreen[];
  globals: DynScreen[];
  /** Second paths: from a screen to another. */
  also: { from: Id; to: Id }[];
}

export interface DynSheet {
  kind: 'sheet';
  name: string;
  person: number;
  quote: string;
  fields: { label: string; value: string }[];
  tags: string[];
  blocks: { title: string; view: 'list' | 'gauges' | 'tags' | 'text'; text: string; items: { text: string; level: number }[] }[];
}

export interface DynLinks {
  kind: 'links';
  name: string;
  /** The personas on the page, where they stand on it. */
  people: { person: number; x: number; y: number }[];
  ties: { a: number; b: number; type: string; color: string; dir: RelationDir; label: string; strength: 1 | 2 | 3 }[];
}

export type DynDoc = DynMap | DynFlow | DynSite | DynSheet | DynLinks;

export interface DynProject {
  title: string;
  people: DynPerson[];
  docs: DynDoc[];
}

/** "Dr Claire Morel" → "DM"; "Paul" → "PA". */
export function initials(name: string): string {
  const words = name.trim().split(/[\s'’-]+/).filter(Boolean);
  if (!words.length) return '?';
  const letters = words.length > 1 ? [...words[0]][0] + [...words[words.length - 1]][0] : [...words[0]].slice(0, 2).join('');
  return letters.toUpperCase();
}

/** A colour that reads on the page's dark background, and under dark text. */
export function lightened(hex: string): string {
  return onDark(hex, DYNAMIC_BG, 7);
}

const lines = (text: string | undefined) =>
  (text ?? '')
    .split('\n')
    .map((l) => l.replace(/^\s*[-•*]\s+/, '').trim())
    .filter(Boolean);

/** Only pictures held in the file: the page may fetch nothing. */
const picture = (src: string | null | undefined) => (src?.startsWith('data:image/') ? src : undefined);

/** A step's picture and its caption, when it has either. */
function sceneOf(scene: Scene): DynScene | undefined {
  const img = picture(scene.img);
  const text = scene.text.trim();
  if (!img && !text) return undefined;
  return { text, ...(img ? { img, ...(scene.view ? { view: sceneView(scene) } : {}), ...(scene.fit === 'contain' ? { whole: true as const } : {}) } : {}) };
}

/** Two personas of the same colour can't be told apart by their ribbons: the later one moves along the colour wheel. */
export function toldApart(color: string, taken: string[]): string {
  let out = color;
  for (let turn = 1; turn < 9 && taken.includes(out); turn++) out = lightened(hueShifted(color, turn * 40));
  return out;
}

/** The personas the documents `docs` name: rows of a map, cards of a flow, screens of a sitemap, a sheet's, those of a links page. */
function usedPersonas(project: Project, docs: ProjectDoc[]): Set<Id> {
  const used = new Set<Id>();
  const add = (ids: Iterable<Id> | undefined) => {
    for (const id of ids ?? []) used.add(id);
  };
  const screens = (all: Screen[]) => {
    for (const s of all) {
      add(s.personaIds);
      add(Object.keys(s.noteBy ?? {}));
      screens(s.children);
    }
  };
  for (const d of docs) {
    if (d.kind === 'mission-map') add(d.map.personas.map((p) => p.id));
    else if (d.kind === 'flow') {
      add(flowPersonas(d.flow));
      for (const n of d.flow.nodes) add(n.personaIds);
    } else if (d.kind === 'sitemap') {
      screens(d.sitemap.roots);
      screens(d.sitemap.globals);
      add(d.sitemap.presentAs);
    } else if (d.kind === 'persona') {
      used.add(linkedPersona(project, d.sheet)?.persona.id ?? d.id);
    } else if (d.kind === 'persona-links') add(liveNodes(project, d.links).map(({ info }) => info.ref.id));
  }
  return used;
}

/** The project as the dynamic presentation shows it: the documents `docIds`, named by `label`. */
export function dynamicData(project: Project, docIds: Id[], opts: { title: string; label: (doc: ProjectDoc) => string; unnamed: string; storyboard?: boolean; info?: boolean; infoTitle?: string }): DynProject {
  const docs = project.docs.filter((d) => docIds.includes(d.id));
  const docAt = new Map(docs.map((d, i) => [d.id, i]));

  const people: DynPerson[] = [];
  const personAt = new Map<Id, number>();
  const addPerson = (id: Id, p: { name: string; role: string; color: string; photo: string | null; system: boolean }) => {
    const name = p.name.trim() || opts.unnamed;
    const photo = picture(p.photo);
    personAt.set(id, people.length);
    people.push({ name, role: p.role.trim(), initials: initials(name), color: toldApart(lightened(p.color), people.map((q) => q.color)), ...(photo ? { photo } : {}), ...(p.system ? { system: true as const } : {}) });
  };
  // Only the personas of the documents exported: the others' names, roles and photos stay out of the file.
  const used = usedPersonas(project, docs);
  for (const p of sitemapPersonas(project)) if (used.has(p.id)) addPerson(p.id, p);
  const indexes = (ids: Id[] | undefined) => (ids ?? []).flatMap((id) => personAt.get(id) ?? []);

  const flowsOf = (mapId: Id, kind: 'phase' | 'step', id: Id) => docs.flatMap((d, i) => (d.kind === 'flow' && d.flow.source?.docId === mapId && d.flow.source.kind === kind && d.flow.source.id === id ? [i] : []));

  const mapOf = (doc: ProjectDoc & { kind: 'mission-map' }): DynMap => {
    const map: Blueprint = doc.map;
    let at = 0;
    const phases = normalizePhases(map.phases, map.steps.length).map((p) => {
      const from = at;
      at += p.span;
      return { title: p.title, from, to: at - 1, flows: flowsOf(doc.id, 'phase', p.id) };
    });
    const cards: DynMapCard[] = [];
    for (const persona of map.personas) {
      const person = personAt.get(persona.id)!;
      map.steps.forEach((step, s) =>
        step.slots.forEach((slot, col) =>
          cellCardKeys(map.activities, activityKey(persona.id, slot))
            .map((key) => map.activities[key])
            // An empty card says nothing to an audience.
            .filter((a) => a.text.trim())
            .forEach((a, alt) => cards.push({ id: a.id, person, step: s, slot: col, alt, text: a.text.trim(), ...(a.kind === 'choice' ? { choice: true as const } : {}), ...(a.tags?.length ? { tags: a.tags } : {}) })),
        ),
      );
    }
    const drawn = new Set(cards.map((c) => c.id));
    const needs: DynMap['needs'] = {};
    // Only what the map shows: a persona's needs and pains stay in the app while their row is hidden.
    for (const persona of map.personas.filter((p) => p.showNeeds)) {
      map.steps.forEach((step, s) => {
        const n = map.needs?.[needsKey(persona.id, step.id)];
        const item = { needs: lines(n?.needs), pains: lines(n?.pains) };
        if (item.needs.length || item.pains.length) (needs[personAt.get(persona.id)!] ??= {})[s] = item;
      });
    }
    return {
      kind: 'map',
      name: opts.label(doc),
      objective: map.objective.trim(),
      phases,
      steps: map.steps.map((step) => {
        const scene = map.scenes[step.id];
        const told = opts.storyboard !== false && map.storyboard && scene ? sceneOf(scene) : undefined;
        return { title: step.title.trim(), slots: step.slots.length, flows: flowsOf(doc.id, 'step', step.id), ...(told ? { scene: told } : {}) };
      }),
      people: map.personas.map((p) => personAt.get(p.id)!),
      cards,
      links: map.links.filter((l) => drawn.has(l.from) && drawn.has(l.to)).map((l) => ({ from: l.from, to: l.to, label: l.label?.trim() ?? '' })),
      needs,
      rows:
        opts.info === false
          ? []
          : map.textRows
              .map((r) => ({ title: r.title?.trim() || opts.infoTitle || '', cells: Object.fromEntries(map.steps.flatMap((s, i) => (r.cells[s.id]?.trim() ? [[i, r.cells[s.id].trim()]] : []))) }))
              .filter((r) => Object.keys(r.cells).length > 0),
    };
  };

  const flowDocOf = (doc: ProjectDoc & { kind: 'flow' }): DynFlow => {
    const flow: Flow = doc.flow;
    const source = resolveSource(project, flow.source);
    const known = new Set(projectPersonas(project).map((p) => p.persona.id));
    const main = indexes(flowPersonas(flow).filter((id) => known.has(id)));
    const [w, h] = flowShotFormat(flow).split(':').map(Number);
    return {
      kind: 'flow',
      name: opts.label(doc),
      brief: flow.brief?.trim() ?? '',
      ...(source ? { source: { doc: docAt.get(source.source.docId) ?? null, title: source.title.trim() } } : {}),
      people: main,
      ratio: w / h,
      cards: flow.nodes.map((n) => {
        const own = indexes(n.personaIds);
        const img = picture(n.img);
        return {
          id: n.id,
          kind: n.kind,
          col: n.col,
          row: n.row,
          text: n.text.trim(),
          people: own.length ? own : n.kind === 'activity' ? main : [],
          ...(n.tags?.length ? { tags: n.tags } : {}),
          ...(img ? { img, ...(n.imgFit === 'cover' ? { cover: true as const } : {}) } : {}),
        };
      }),
      links: flow.links.map((l) => ({ from: l.from, to: l.to, label: l.label?.trim() ?? '' })),
    };
  };

  const siteOf = (doc: ProjectDoc & { kind: 'sitemap' }): DynSite => {
    const sitemap: Sitemap = doc.sitemap;
    const also: DynSite['also'] = [];
    const screenOf = (s: Screen, above: Id[]): DynScreen => {
      const ids = s.personaIds?.length ? s.personaIds : above;
      s.also?.forEach((from) => also.push({ from, to: s.id }));
      const noteBy = Object.entries(s.noteBy ?? {}).flatMap(([id, note]) => (personAt.has(id) && note.trim() ? [[personAt.get(id)!, note.trim()] as const] : []));
      return {
        id: s.id,
        name: s.name.trim() || opts.unnamed,
        status: s.status,
        ...(s.kind === 'modal' ? { modal: true as const } : {}),
        note: s.note?.trim() ?? '',
        ...(noteBy.length ? { noteBy: Object.fromEntries(noteBy) } : {}),
        seen: indexes(ids),
        extras: (s.extras ?? []).map((e) => e.name.trim()).filter(Boolean),
        flows: [...new Set((s.links ?? []).flatMap((l) => (l.kind === 'node' ? (docAt.get(l.docId) ?? []) : [])))],
        children: s.children.map((c) => screenOf(c, ids)),
      };
    };
    return { kind: 'site', name: opts.label(doc), roots: sitemap.roots.map((s) => screenOf(s, [])), globals: sitemap.globals.map((s) => screenOf(s, [])), also };
  };

  const sheetOf = (doc: ProjectDoc & { kind: 'persona' }): DynSheet => {
    const sheet: PersonaSheet = doc.sheet;
    const who = linkedPersona(project, sheet)?.persona.id ?? doc.id;
    const identity = sheetIdentity(project, sheet);
    if (!personAt.has(who)) addPerson(who, { name: identity.name, role: identity.role, color: personaAccent(identity.color, identity.style).accent, photo: sheet.photo, system: identity.system });
    return {
      kind: 'sheet',
      name: opts.label(doc),
      person: personAt.get(who)!,
      quote: sheet.quote.trim().replace(/^[«"“]\s*|\s*[»"”]$/g, ''),
      fields: sheet.fields.map((f) => ({ label: f.label.trim(), value: f.value.trim() })).filter((f) => f.value),
      tags: sheet.tags,
      blocks: sheet.blocks
        .map((b) => ({
          title: b.title.trim(),
          view: b.view,
          text: b.view === 'text' ? b.text.trim() : '',
          items: b.view === 'text' ? [] : b.items.filter((i) => i.text.trim()).map((i) => ({ text: i.text.trim(), level: i.level ?? 0 })),
        }))
        .filter((b) => b.text || b.items.length),
    };
  };

  const linksOf = (doc: ProjectDoc & { kind: 'persona-links' }): DynLinks => {
    const links: PersonaLinks = doc.links;
    const live = liveNodes(project, links).filter(({ info }) => personAt.has(info.ref.id));
    const who = new Map(live.map(({ node, info }) => [node.id, personAt.get(info.ref.id)!]));
    return {
      kind: 'links',
      name: opts.label(doc),
      people: live.map(({ node, info }) => ({ person: personAt.get(info.ref.id)!, x: node.x, y: node.y })),
      ties: links.relations.flatMap((r) => {
        const a = who.get(r.from);
        const b = who.get(r.to);
        const type = links.types.find((t) => t.id === r.type);
        if (a === undefined || b === undefined) return [];
        return [{ a, b, type: type?.name.trim() ?? '', color: lightened(type?.color ?? '#8B919C'), dir: r.dir, label: r.label?.trim() ?? '', strength: r.strength ?? 2 }];
      }),
    };
  };

  return {
    title: opts.title,
    docs: docs.map((d): DynDoc => (d.kind === 'mission-map' ? mapOf(d) : d.kind === 'flow' ? flowDocOf(d) : d.kind === 'sitemap' ? siteOf(d) : d.kind === 'persona' ? sheetOf(d) : linksOf(d))),
    people,
  };
}
