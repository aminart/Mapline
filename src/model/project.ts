// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import type { Blueprint, BoxStyle, Flow, FlowDoc, Id, MissionMapDoc, Persona, PersonaLinks, PersonaLinksDoc, PersonaSheet, PersonaSheetDoc, Project, ProjectDoc, Sitemap, SitemapDoc } from './types';
import { dropLinksTo } from './sitemap';
import { needsKey, setPersona, uid, withSystem } from './ops';

export const PROJECT_VERSION = 2;

/** A project holding a single mission map. */
export function projectFromMap(title: string, map: Blueprint, name = ''): Project {
  return { version: PROJECT_VERSION, title, docs: [{ id: uid(), kind: 'mission-map', name, map }] };
}

export function findDoc(project: Project, docId: Id): ProjectDoc | undefined {
  return project.docs.find((d) => d.id === docId);
}

/** The document to show first when a project is opened. */
export function firstDocId(project: Project): Id {
  return project.docs[0].id;
}

/** The mission map `docId`, if that document is one. */
export function missionMapOf(project: Project, docId: Id): MissionMapDoc | undefined {
  const doc = findDoc(project, docId);
  return doc?.kind === 'mission-map' ? doc : undefined;
}

/**
 * Applies `fn` to the mission map `docId`. Returns the same project when
 * nothing changed, so callers can skip history entries.
 */
export function updateMap(project: Project, docId: Id, fn: (map: Blueprint) => Blueprint): Project {
  const doc = missionMapOf(project, docId);
  if (!doc) return project;
  const map = fn(doc.map);
  if (map === doc.map) return project;
  return { ...project, docs: project.docs.map((d) => (d.id === docId ? { ...doc, map } : d)) };
}

export function setProjectTitle(project: Project, title: string): Project {
  return title === project.title ? project : { ...project, title };
}

/** Adds a document after `afterId` (at the end by default). */
export function addDoc(project: Project, doc: ProjectDoc, afterId?: Id): Project {
  const docs = project.docs.slice();
  const at = afterId ? docs.findIndex((d) => d.id === afterId) + 1 : docs.length;
  docs.splice(at > 0 ? at : docs.length, 0, doc);
  return { ...project, docs };
}

/**
 * Moves a tab: the document goes before the one now at `to` (0 to docs.length,
 * counted before the move), so `docs.length` puts it last. Only the order changes.
 */
export function moveDoc(project: Project, docId: Id, to: number): Project {
  const from = project.docs.findIndex((d) => d.id === docId);
  if (from < 0) return project;
  const at = Math.max(0, Math.min(project.docs.length, to));
  const dest = at > from ? at - 1 : at;
  if (dest === from) return project;
  const docs = project.docs.slice();
  const [doc] = docs.splice(from, 1);
  docs.splice(dest, 0, doc);
  return { ...project, docs };
}

/** Removes a document; a project always keeps one. Sheets of a removed mission map keep their own copy, and its flows stay. */
export function removeDoc(project: Project, docId: Id): Project {
  if (project.docs.length <= 1 || !findDoc(project, docId)) return project;
  const docs = project.docs
    .filter((d) => d.id !== docId)
    .map((d) => {
      if (d.kind === 'persona' && d.sheet.link?.docId === docId) {
        // A copy or a target state of the removed map sharing the persona takes the sheet over.
        const heir = sharingMap(project, docId, d.sheet.link.personaId);
        if (heir) return { ...d, sheet: { ...d.sheet, link: { docId: heir, personaId: d.sheet.link.personaId } } };
        // The sheet keeps the name, role and colour it showed.
        const was = d.sheet.sync ? linkedPersona(project, d.sheet)?.persona : undefined;
        const identity = was ? { name: was.name, role: was.role, color: was.color } : {};
        return { ...d, sheet: { ...d.sheet, ...identity, link: null } };
      }
      // A flow detailing part of the removed map no longer does.
      if (d.kind === 'flow' && d.flow.source?.docId === docId) {
        const { source: _gone, ...flow } = d.flow;
        d = { ...d, flow };
      }
      // A target state of the removed document is no longer compared with it.
      if ((d.kind === 'mission-map' || d.kind === 'flow') && d.baseline === docId) {
        const { baseline: _base, ...rest } = d;
        d = rest as typeof d;
      }
      if ((d.kind === 'mission-map' || d.kind === 'flow') && d.detachedFrom === docId) {
        const { detachedFrom: _was, ...rest } = d;
        d = rest as typeof d;
      }
      // Sitemaps no longer link their screens to its cards or steps.
      if (d.kind === 'sitemap') {
        const sitemap = dropLinksTo(d.sitemap, docId);
        if (sitemap !== d.sitemap) d = { ...d, sitemap };
      }
      // Nor is a copy of it still sharing its sheets.
      if (d.kind === 'mission-map' && d.origin === docId) {
        const { origin: _origin, ...rest } = d;
        d = rest;
      }
      return d;
    });
  return { ...project, docs };
}

/** A map made from `docId` (a copy or a target state) that has the persona `personaId`. */
function sharingMap(project: Project, docId: Id, personaId: Id): Id | undefined {
  return project.docs.find(
    (d) => d.kind === 'mission-map' && d.id !== docId && (d.baseline === docId || d.origin === docId) && d.map.personas.some((p) => p.id === personaId),
  )?.id;
}

/** What a map copy holds: everything, or only its personas on an empty board. */
export type CopyKind = 'all' | 'personas';

/**
 * Copies a map right after it, named `name`. Its personas keep their ids,
 * so they share the original's sheets and stay in its flows; a copy of
 * only the personas starts with an empty objective, one empty step, and
 * the persona column (names, roles, colours, styles, divider lines).
 */
export function duplicateMap(project: Project, docId: Id, name: string, kind: CopyKind): { project: Project; docId: Id | null } {
  const doc = missionMapOf(project, docId);
  if (!doc) return { project, docId: null };
  const source = structuredClone(doc.map);
  const ids = new Set(source.personas.map((p) => p.id));
  const map: Blueprint =
    kind === 'all'
      ? source
      : {
          objective: '',
          phases: [{ id: uid(), title: '', span: 1 }],
          steps: [{ id: uid(), title: '', slots: [uid()] }],
          personas: source.personas,
          activities: {},
          scenes: {},
          links: [],
          dividers: source.dividers.map((d) => ({ ...d, id: uid() })),
          tagColors: {},
          styles: Object.fromEntries(Object.entries(source.styles).filter(([key]) => key === 'obj' || (key.startsWith('persona:') && ids.has(key.slice(8))))),
          storyboard: source.storyboard,
          ...(source.sceneFormat ? { sceneFormat: source.sceneFormat } : {}),
          textRows: [],
        };
  const copy: MissionMapDoc = { id: uid(), kind: 'mission-map', name, map, origin: doc.id };
  return { project: addDoc(project, copy, docId), docId: copy.id };
}

export function sheetOf(project: Project, docId: Id): PersonaSheetDoc | undefined {
  const doc = findDoc(project, docId);
  return doc?.kind === 'persona' ? doc : undefined;
}

export function updateSheet(project: Project, docId: Id, fn: (sheet: PersonaSheet) => PersonaSheet): Project {
  const doc = sheetOf(project, docId);
  if (!doc) return project;
  const sheet = fn(doc.sheet);
  if (sheet === doc.sheet) return project;
  return { ...project, docs: project.docs.map((d) => (d.id === docId ? { ...doc, sheet } : d)) };
}

/**
 * The sheet describing a mission map persona, if there is one. A target
 * state's personas share the sheets of its current state's, and a copy's
 * those of the map it was copied from.
 */
export function sheetFor(project: Project, mapDocId: Id, personaId: Id, seen: Set<Id> = new Set()): PersonaSheetDoc | undefined {
  const own = project.docs.find(
    (d): d is PersonaSheetDoc => d.kind === 'persona' && d.sheet.link?.docId === mapDocId && d.sheet.link.personaId === personaId,
  );
  if (own) return own;
  const doc = missionMapOf(project, mapDocId);
  const from = doc?.baseline ?? doc?.origin;
  if (!from || seen.has(mapDocId)) return undefined;
  seen.add(mapDocId);
  return sheetFor(project, from, personaId, seen);
}

/** The mission map persona a sheet describes, while it still exists. */
export function linkedPersona(project: Project, sheet: PersonaSheet): { persona: Persona; mapDocId: Id; style: BoxStyle | undefined } | undefined {
  if (!sheet.link) return undefined;
  const map = missionMapOf(project, sheet.link.docId)?.map;
  const persona = map?.personas.find((p) => p.id === sheet.link!.personaId);
  return map && persona ? { persona, mapDocId: sheet.link.docId, style: map.styles[`persona:${persona.id}`] } : undefined;
}

/**
 * The name, role and colour a sheet shows: its persona's while linked and
 * kept in sync, else its own.
 */
export function sheetIdentity(project: Project, sheet: PersonaSheet): { name: string; role: string; color: number; system: boolean; style: BoxStyle | undefined; synced: boolean } {
  const linked = sheet.sync ? linkedPersona(project, sheet) : undefined;
  if (linked) return { name: linked.persona.name, role: linked.persona.role, color: linked.persona.color, system: !!linked.persona.system, style: linked.style, synced: true };
  return { name: sheet.name, role: sheet.role, color: sheet.color, system: !!sheet.system, style: undefined, synced: false };
}

/**
 * Renames a sheet's persona. While linked and in sync the mission map
 * persona changes too; the sheet keeps a copy in case the link goes.
 */
export function setSheetIdentity(project: Project, docId: Id, patch: { name?: string; role?: string; system?: boolean }): Project {
  const doc = sheetOf(project, docId);
  if (!doc) return project;
  let next = updateSheet(project, docId, (s) => withSystem({ ...s, ...patch }));
  const linked = doc.sheet.sync ? linkedPersona(project, doc.sheet) : undefined;
  if (linked) next = updateMap(next, linked.mapDocId, (m) => setPersona(m, linked.persona.id, patch));
  return next;
}

/** Turns syncing on or off; off, the sheet starts from its persona's current name, role and colour. */
export function setSheetSync(project: Project, docId: Id, sync: boolean): Project {
  const doc = sheetOf(project, docId);
  if (!doc || doc.sheet.sync === sync) return project;
  const linked = linkedPersona(project, doc.sheet);
  return updateSheet(project, docId, (s) =>
    linked ? withSystem({ ...s, sync, name: linked.persona.name, role: linked.persona.role, color: linked.persona.color, system: linked.persona.system }) : { ...s, sync },
  );
}

/**
 * Links a standalone sheet to a map persona. The sheet then shows that
 * persona's name, role and colour, as one made from the map does.
 */
export function linkSheet(project: Project, docId: Id, link: { docId: Id; personaId: Id }): Project {
  if (!missionMapOf(project, link.docId)?.map.personas.some((p) => p.id === link.personaId)) return project;
  return updateSheet(project, docId, (s) => ({ ...s, link, sync: true }));
}

/** Map personas without a sheet, each once: what a standalone sheet can be linked to. */
export function personasWithoutSheet(project: Project): { docId: Id; persona: Persona }[] {
  const seen = new Set<Id>();
  return project.docs.flatMap((d) =>
    d.kind === 'mission-map' ? d.map.personas.filter((p) => !sheetFor(project, d.id, p.id) && !seen.has(p.id) && seen.add(p.id)).map((persona) => ({ docId: d.id, persona })) : [],
  );
}

/** The needs and frustrations a map gives a persona, step after step, one per line, each once. */
export function mapNeeds(map: Blueprint, personaId: Id): { needs: string[]; pains: string[] } {
  const collect = (field: 'needs' | 'pains') => {
    const seen = new Set<string>();
    return map.steps
      .flatMap((step) => (map.needs?.[needsKey(personaId, step.id)]?.[field] ?? '').split('\n'))
      .map((line) => line.replace(/^\s*[-•*]\s+/, '').trim())
      .filter((line) => line && !seen.has(line.toLowerCase()) && seen.add(line.toLowerCase()));
  };
  return { needs: collect('needs'), pains: collect('pains') };
}

/** Where a persona appears in a mission map, for its sheet's summary. */
export function personaFootprint(map: Blueprint, personaId: Id): { steps: number; activities: number; tags: { tag: string; count: number }[] } {
  const slotStep = new Map<Id, Id>();
  for (const step of map.steps) for (const slot of step.slots) slotStep.set(slot, step.id);
  const steps = new Set<Id>();
  const tags = new Map<string, { tag: string; count: number }>();
  let activities = 0;
  for (const [key, act] of Object.entries(map.activities)) {
    const [pid, slot] = key.split(':');
    if (pid !== personaId || !slotStep.has(slot)) continue;
    activities++;
    steps.add(slotStep.get(slot)!);
    for (const tag of act.tags ?? []) {
      const entry = tags.get(tag.toLowerCase()) ?? { tag, count: 0 };
      entry.count++;
      tags.set(tag.toLowerCase(), entry);
    }
  }
  return { steps: steps.size, activities, tags: [...tags.values()].sort((a, b) => b.count - a.count) };
}

export function flowOf(project: Project, docId: Id): FlowDoc | undefined {
  const doc = findDoc(project, docId);
  return doc?.kind === 'flow' ? doc : undefined;
}

export function updateFlow(project: Project, docId: Id, fn: (flow: Flow) => Flow): Project {
  const doc = flowOf(project, docId);
  if (!doc) return project;
  const flow = fn(doc.flow);
  if (flow === doc.flow) return project;
  return { ...project, docs: project.docs.map((d) => (d.id === docId ? { ...doc, flow } : d)) };
}

export function renameDoc(project: Project, docId: Id, name: string): Project {
  const doc = findDoc(project, docId);
  if (!doc || doc.name === name) return project;
  return { ...project, docs: project.docs.map((d) => (d.id === docId ? { ...d, name } : d)) };
}

/** The personas of the project's mission maps, for colouring flow cards and showing their photo. */
export function projectPersonas(project: Project): { persona: Persona; style: BoxStyle | undefined; photo: string | null }[] {
  // A target state shares its personas with its current state: each one is listed once.
  const seen = new Set<Id>();
  return project.docs.flatMap((d) =>
    d.kind === 'mission-map'
      ? d.map.personas
          .filter((persona) => !seen.has(persona.id) && seen.add(persona.id))
          .map((persona) => ({ persona, style: d.map.styles[`persona:${persona.id}`], photo: sheetFor(project, d.id, persona.id)?.sheet.photo ?? null }))
      : [],
  );
}

export function sitemapOf(project: Project, docId: Id): SitemapDoc | undefined {
  const doc = findDoc(project, docId);
  return doc?.kind === 'sitemap' ? doc : undefined;
}

export function updateSitemap(project: Project, docId: Id, fn: (sitemap: Sitemap) => Sitemap): Project {
  const doc = sitemapOf(project, docId);
  if (!doc) return project;
  const sitemap = fn(doc.sitemap);
  if (sitemap === doc.sitemap) return project;
  return { ...project, docs: project.docs.map((d) => (d.id === docId ? { ...doc, sitemap } : d)) };
}

export function personaLinksOf(project: Project, docId: Id): PersonaLinksDoc | undefined {
  const doc = findDoc(project, docId);
  return doc?.kind === 'persona-links' ? doc : undefined;
}

export function updatePersonaLinks(project: Project, docId: Id, fn: (links: PersonaLinks) => PersonaLinks): Project {
  const doc = personaLinksOf(project, docId);
  if (!doc) return project;
  const links = fn(doc.links);
  if (links === doc.links) return project;
  return { ...project, docs: project.docs.map((d) => (d.id === docId ? { ...doc, links } : d)) };
}
