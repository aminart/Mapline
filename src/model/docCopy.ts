// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * Copying a tab (a map, a sheet, a flow, a sitemap or a persona links page)
 * and pasting it in the same project, as a copy, or in another open project.
 *
 * In the same project a pasted tab is a copy of it, still tied to what the
 * original was tied to (a map's copy shares its persona sheets, as a
 * duplicated map does). In another project, what the tab points to that the
 * project doesn't have is let go, without losing what can be kept:
 * - a map brings its personas, and the sheets of its personas when asked;
 * - a sheet describes the same persona there, if a map of that project has it;
 * - flows and sitemaps keep the personas that project knows (the expected
 *   content written for another persona goes into the screen's own);
 * - a persona links page turns the personas it can't find into its own.
 */

import type { Id, MissionMapDoc, PersonaLinks, PersonaRef, PersonaSheetDoc, Project, ProjectDoc, Screen, Sitemap } from './types';
import { addDoc, findDoc, sheetFor, sheetIdentity } from './project';
import { flowPersonas, setFlowPersonas } from './links';
import { projectPersonaInfos, resolveRef } from './personaLinks';
import { PERSONA_PALETTE } from './theme';
import { uid } from './ops';

/** A copied tab: the project it was in, as it was then, and the tab's id. */
export interface DocClip {
  source: Project;
  docId: Id;
}

export interface PasteOptions {
  /** The new tab goes after this one (at the end by default). */
  afterId?: Id;
  /** In another project, a map brings the sheets of its personas. */
  withSheets: boolean;
  /** The name of a copy in the same project, from the original's tab name. */
  copyName: (name: string) => string;
  /** The name of a copy of an unnamed flow, sitemap or links page: « copie ». */
  copyWord: string;
  /** The name a map's tab shows when it has none of its own. */
  label: (project: Project, docId: Id) => string;
}

/** Whether pasting `clip` in `target` makes a copy within the same project. */
export function isSameProject(target: Project, clip: DocClip): boolean {
  return !!findDoc(target, clip.docId);
}

/** The persona ids of the project's maps. */
function mapPersonaIds(project: Project): Set<Id> {
  return new Set(project.docs.flatMap((d) => (d.kind === 'mission-map' ? d.map.personas.map((p) => p.id) : [])));
}

/** Whether `project` has a sheet describing the persona `personaId`, whatever its map. */
function hasSheetFor(project: Project, personaId: Id): boolean {
  return project.docs.some((d) => d.kind === 'persona' && d.sheet.link?.personaId === personaId);
}

/**
 * Pastes the tab `clip` holds in `target`; returns the project and the new
 * tab's id (null when the tab can't be found). A map pasted with its sheets
 * comes first, its sheets right after it.
 */
export function pasteDoc(target: Project, clip: DocClip, opts: PasteOptions): { project: Project; docId: Id | null } {
  const doc = findDoc(clip.source, clip.docId);
  if (!doc) return { project: target, docId: null };
  const same = isSameProject(target, clip);
  const docs = same ? copyHere(clip.source, doc, opts) : copyThere(clip.source, doc, target, opts);
  let project = target;
  let after = opts.afterId;
  for (const d of docs) {
    project = addDoc(project, d, after);
    after = d.id;
  }
  return { project, docId: docs[0].id };
}

const clone = <T>(v: T): T => structuredClone(v);

/** A copy of `doc` for its own project. */
function copyHere(source: Project, doc: ProjectDoc, opts: PasteOptions): ProjectDoc[] {
  const id = uid();
  // Its own name, or a map's default one; « Flow · copie » for an unnamed flow.
  const name = doc.name || doc.kind === 'mission-map' ? opts.copyName(doc.name || opts.label(source, doc.id)) : opts.copyWord;
  switch (doc.kind) {
    case 'mission-map':
      // As a duplicated map: its personas share the original's sheets.
      return [{ id, kind: 'mission-map', name, map: clone(doc.map), origin: doc.id }];
    case 'flow':
      // Not a target state of anything: only its cards and what they detail.
      return [{ id, kind: 'flow', name, flow: clone(doc.flow) }];
    case 'sitemap':
      return [{ id, kind: 'sitemap', name, sitemap: clone(doc.sitemap) }];
    case 'persona-links':
      return [{ id, kind: 'persona-links', name, links: clone(doc.links) }];
    case 'persona': {
      // A persona has one sheet: the copy is a sheet of its own, for another persona.
      const who = sheetIdentity(source, doc.sheet);
      return [{ id, kind: 'persona', name: '', sheet: { ...clone(doc.sheet), name: opts.copyName(who.name), role: who.role, color: who.color, link: null, sync: false } }];
    }
  }
}

/** `doc` (with its sheets, for a map) ready for another project, `target`. */
function copyThere(source: Project, doc: ProjectDoc, target: Project, opts: PasteOptions): ProjectDoc[] {
  const id = uid();
  const known = mapPersonaIds(target);
  switch (doc.kind) {
    case 'mission-map': {
      const map = clone(doc.map);
      const copy: MissionMapDoc = { id, kind: 'mission-map', name: doc.name, map };
      // Its personas already in a map there (pasted before): they share that map's sheets.
      const twin = target.docs.find((d) => d.kind === 'mission-map' && d.map.personas.some((p) => map.personas.some((q) => q.id === p.id)));
      if (twin) copy.origin = twin.id;
      const sheets: PersonaSheetDoc[] = [];
      if (opts.withSheets) {
        for (const p of map.personas) {
          const sheet = sheetFor(source, doc.id, p.id);
          if (!sheet || hasSheetFor(target, p.id)) continue;
          sheets.push({ id: uid(), kind: 'persona', name: sheet.name, sheet: { ...clone(sheet.sheet), link: { docId: id, personaId: p.id } } });
        }
      }
      return [copy, ...sheets];
    }
    case 'persona': {
      const sheet = clone(doc.sheet);
      const personaId = sheet.link?.personaId;
      // The map there holding its persona, unless that persona has a sheet already.
      const home =
        personaId && !hasSheetFor(target, personaId)
          ? (target.docs.find((d) => d.id === sheet.link!.docId && d.kind === 'mission-map' && d.map.personas.some((p) => p.id === personaId)) ??
            target.docs.find((d) => d.kind === 'mission-map' && d.map.personas.some((p) => p.id === personaId)))
          : undefined;
      if (home && personaId) return [{ id, kind: 'persona', name: doc.name, sheet: { ...sheet, link: { docId: home.id, personaId } } }];
      // On its own: it keeps the name, role and colour it showed.
      const who = sheetIdentity(source, doc.sheet);
      return [{ id, kind: 'persona', name: doc.name, sheet: { ...sheet, name: who.name, role: who.role, color: who.color, link: null, sync: false } }];
    }
    case 'flow': {
      let flow = clone(doc.flow);
      // The map part it details stays behind, unless that map is there too.
      if (flow.source && !findDoc(target, flow.source.docId)) delete flow.source;
      flow = setFlowPersonas(flow, flowPersonas(flow).filter((p) => known.has(p)));
      flow.nodes = flow.nodes.map((n) => {
        if (!n.personaIds) return n;
        const kept = n.personaIds.filter((p) => known.has(p));
        if (kept.length === n.personaIds.length) return n;
        const { personaIds: _gone, ...rest } = n;
        return kept.length ? { ...rest, personaIds: kept } : rest;
      });
      return [{ id, kind: 'flow', name: doc.name, flow }];
    }
    case 'sitemap':
      return [{ id, kind: 'sitemap', name: doc.name, sitemap: sitemapThere(source, doc.sitemap, target, known) }];
    case 'persona-links':
      return [{ id, kind: 'persona-links', name: doc.name, links: linksThere(source, doc.links, target, known) }];
  }
}

/** A sitemap for another project: personas it doesn't know and links to its documents let go. */
function sitemapThere(source: Project, sitemap: Sitemap, target: Project, known: Set<Id>): Sitemap {
  const names = new Map(projectPersonaInfos(source).map((p) => [p.ref.id, p.name]));
  const screen = (s: Screen): Screen => {
    const out: Screen = { ...s, children: s.children.map(screen) };
    if (s.personaIds) {
      const kept = s.personaIds.filter((p) => known.has(p));
      if (kept.length) out.personaIds = kept;
      else delete out.personaIds;
    }
    if (s.links) {
      const kept = s.links.filter((l) => findDoc(target, l.docId));
      if (kept.length) out.links = kept;
      else delete out.links;
    }
    if (s.noteBy) {
      // What was written for a persona the project doesn't have joins the screen's own content.
      const kept: Record<Id, string> = {};
      const moved: string[] = [];
      for (const [p, text] of Object.entries(s.noteBy)) {
        if (known.has(p)) kept[p] = text;
        else if (text.trim()) moved.push(`${names.get(p) ?? '?'} : ${text.trim()}`);
      }
      if (Object.keys(kept).length) out.noteBy = kept;
      else delete out.noteBy;
      if (moved.length) out.note = [s.note?.trim(), ...moved].filter(Boolean).join('\n');
    }
    return out;
  };
  const out: Sitemap = { ...clone(sitemap), roots: sitemap.roots.map((s) => clone(screen(s))), globals: sitemap.globals.map((s) => clone(screen(s))) };
  if (sitemap.presentAs) {
    const kept = sitemap.presentAs.filter((p) => known.has(p));
    if (kept.length) out.presentAs = kept;
    else delete out.presentAs;
  }
  return out;
}

/** A persona links page for another project: the personas it can't find there become its own. */
function linksThere(source: Project, links: PersonaLinks, target: Project, known: Set<Id>): PersonaLinks {
  const out = clone(links);
  const infos = projectPersonaInfos(source);
  const locals = [...(out.locals ?? [])];
  const gone = new Set<Id>();
  const findThere = (ref: PersonaRef): PersonaRef | null => {
    if (ref.kind === 'local') return ref;
    if (ref.kind === 'persona' && known.has(ref.id)) return ref;
    if (ref.kind === 'sheet') {
      const there = findDoc(target, ref.id);
      if (there?.kind === 'persona' && !there.sheet.link) return ref;
      // A sheet of the source whose persona has a map there.
      const sheet = findDoc(source, ref.id);
      if (sheet?.kind === 'persona' && sheet.sheet.link && known.has(sheet.sheet.link.personaId)) return { kind: 'persona', id: sheet.sheet.link.personaId };
    }
    return null;
  };
  out.nodes = out.nodes.flatMap((n) => {
    const ref = findThere(n.ref);
    if (ref) return [{ ...n, ref }];
    const info = resolveRef(source, n.ref, infos);
    if (!info) {
      gone.add(n.id);
      return [];
    }
    const local = { id: uid(), name: info.name, role: info.role, color: info.hex ?? PERSONA_PALETTE[info.color % PERSONA_PALETTE.length].color, ...(info.system ? { system: true } : {}) };
    locals.push(local);
    return [{ ...n, ref: { kind: 'local' as const, id: local.id } }];
  });
  if (locals.length) out.locals = locals;
  if (gone.size) out.relations = out.relations.filter((r) => !gone.has(r.from) && !gone.has(r.to));
  return out;
}

/** How many persona sheets a map pasted in `target` (another project) could bring along. */
export function sheetsToBring(target: Project, clip: DocClip): number {
  const doc = findDoc(clip.source, clip.docId);
  if (doc?.kind !== 'mission-map' || isSameProject(target, clip)) return 0;
  return doc.map.personas.filter((p) => sheetFor(clip.source, doc.id, p.id) && !hasSheetFor(target, p.id)).length;
}
