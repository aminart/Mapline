// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// A sitemap: the screens of a product as a tree, by level of navigation,
// with the screens reached from everywhere kept apart. Every change returns
// a new sitemap, or the same one when nothing changed.

import type { Id, Screen, ScreenExtra, ScreenExtraKind, ScreenLink, ScreenStatus, Sitemap } from './types';
import { uid } from './ops';

export const SCREEN_STATUSES: ScreenStatus[] = ['existing', 'new', 'redo'];
export const EXTRA_KINDS: ScreenExtraKind[] = ['modal', 'error', 'success', 'info'];

/** A new screen: unnamed and to be made. */
export function newScreen(name = ''): Screen {
  return { id: uid(), name, status: 'new', children: [] };
}

/** A new sitemap: one empty screen to start from. */
export function emptySitemap(): Sitemap {
  return { roots: [newScreen()], globals: [] };
}

/** Where a screen sits: its parent (null at the top or among the global screens), its depth from 0. */
export interface ScreenPlace {
  screen: Screen;
  parent: Screen | null;
  global: boolean;
  depth: number;
}

/** Every screen of the tree, parents before their children, then the global screens. */
export function allScreens(sitemap: Sitemap): ScreenPlace[] {
  const out: ScreenPlace[] = [];
  const visit = (list: Screen[], parent: Screen | null, depth: number) => {
    for (const screen of list) {
      out.push({ screen, parent, global: false, depth });
      visit(screen.children, screen, depth + 1);
    }
  };
  visit(sitemap.roots, null, 0);
  for (const screen of sitemap.globals) out.push({ screen, parent: null, global: true, depth: 0 });
  return out;
}

export function findScreen(sitemap: Sitemap, id: Id): ScreenPlace | undefined {
  return allScreens(sitemap).find((p) => p.screen.id === id);
}

export function isGlobal(sitemap: Sitemap, id: Id): boolean {
  return sitemap.globals.some((s) => s.id === id);
}

/** Applies `fn` to every list of screens (the top level, each screen's children, the global screens). */
function mapLists(sitemap: Sitemap, fn: (list: Screen[], owner: Screen | null, global: boolean) => Screen[]): Sitemap {
  const visit = (list: Screen[], owner: Screen | null): Screen[] => {
    const next = fn(list, owner, false).map((s) => {
      const children = visit(s.children, s);
      return children === s.children ? s : { ...s, children };
    });
    return next.length === list.length && next.every((s, i) => s === list[i]) ? list : next;
  };
  const roots = visit(sitemap.roots, null);
  const globals = fn(sitemap.globals, null, true);
  return roots === sitemap.roots && globals === sitemap.globals ? sitemap : { ...sitemap, roots, globals };
}

/** Applies `fn` to the screen `id`. */
export function updateScreen(sitemap: Sitemap, id: Id, fn: (screen: Screen) => Screen): Sitemap {
  return mapLists(sitemap, (list) => {
    const i = list.findIndex((s) => s.id === id);
    if (i < 0) return list;
    const next = fn(list[i]);
    if (next === list[i]) return list;
    const copy = list.slice();
    copy[i] = next;
    return copy;
  });
}

export function setScreen(sitemap: Sitemap, id: Id, patch: Partial<Pick<Screen, 'name' | 'status'>>): Sitemap {
  return updateScreen(sitemap, id, (s) => (Object.entries(patch).every(([k, v]) => s[k as keyof Screen] === v) ? s : { ...s, ...patch }));
}

/** Tags a box as a screen or as a modal. */
export function setScreenKind(sitemap: Sitemap, id: Id, kind: 'screen' | 'modal'): Sitemap {
  return updateScreen(sitemap, id, (s) => {
    if ((s.kind ?? 'screen') === kind) return s;
    const { kind: _old, ...rest } = s;
    return kind === 'modal' ? { ...rest, kind: 'modal' } : rest;
  });
}

/** Whether a box of the tree is a modal rather than a screen. */
export const isModal = (s: Screen) => s.kind === 'modal';

/** What the screen should show; an empty text drops it. */
export function setScreenNote(sitemap: Sitemap, id: Id, note: string): Sitemap {
  return updateScreen(sitemap, id, (s) => {
    if ((s.note ?? '') === note) return s;
    const { note: _old, ...rest } = s;
    return note.trim() ? { ...rest, note } : rest;
  });
}

/**
 * The screens `id` can also be reached from, beyond the one above it: those
 * still in the sitemap, in the order they were added.
 */
export function alsoFrom(sitemap: Sitemap, id: Id): Screen[] {
  const place = findScreen(sitemap, id);
  if (!place?.screen.also?.length) return [];
  const byId = new Map(allScreens(sitemap).map((p) => [p.screen.id, p.screen]));
  return place.screen.also.filter((a) => a !== id && a !== place.parent?.id).flatMap((a) => byId.get(a) ?? []);
}

/** The screens that can be a second way to `id`: any other, but itself and the one above it. */
export function alsoCandidates(sitemap: Sitemap, id: Id): ScreenPlace[] {
  const place = findScreen(sitemap, id);
  if (!place) return [];
  const taken = new Set(place.screen.also ?? []);
  return allScreens(sitemap).filter((p) => p.screen.id !== id && p.screen.id !== place.parent?.id && !taken.has(p.screen.id));
}

/** Says that `id` can also be reached from `from`. */
export function addAlso(sitemap: Sitemap, id: Id, from: Id): Sitemap {
  if (id === from || !findScreen(sitemap, from)) return sitemap;
  return updateScreen(sitemap, id, (s) => (s.also?.includes(from) ? s : { ...s, also: (s.also ?? []).concat([from]) }));
}

export function removeAlso(sitemap: Sitemap, id: Id, from: Id): Sitemap {
  return updateScreen(sitemap, id, (s) => {
    if (!s.also?.includes(from)) return s;
    const also = s.also.filter((a) => a !== from);
    const { also: _old, ...rest } = s;
    return also.length ? { ...rest, also } : rest;
  });
}

/** Drops the second ways from screens no longer in the sitemap. */
function pruneAlso(sitemap: Sitemap): Sitemap {
  const ids = new Set(allScreens(sitemap).map((p) => p.screen.id));
  return mapLists(sitemap, (list) => {
    if (!list.some((s) => s.also?.some((a) => !ids.has(a)))) return list;
    return list.map((s) => {
      if (!s.also?.some((a) => !ids.has(a))) return s;
      const also = s.also.filter((a) => ids.has(a));
      const { also: _old, ...rest } = s;
      return also.length ? { ...rest, also } : rest;
    });
  });
}

/** Inserts `screen` into the list holding `id`, before or after it. */
function insertBeside(sitemap: Sitemap, id: Id, screen: Screen, where: 'before' | 'after'): Sitemap {
  return mapLists(sitemap, (list) => {
    const i = list.findIndex((s) => s.id === id);
    if (i < 0) return list;
    const copy = list.slice();
    copy.splice(where === 'after' ? i + 1 : i, 0, screen);
    return copy;
  });
}

/** Adds an empty screen after `id`, on its level (at the end of the top level when `id` is null). */
export function addScreenAfter(sitemap: Sitemap, id: Id | null): { sitemap: Sitemap; id: Id } {
  const screen = newScreen();
  if (id === null || !findScreen(sitemap, id)) return { sitemap: { ...sitemap, roots: sitemap.roots.concat([screen]) }, id: screen.id };
  return { sitemap: insertBeside(sitemap, id, screen, 'after'), id: screen.id };
}

/** Adds an empty screen under `id`, after its other children. A global screen has none. */
export function addChildScreen(sitemap: Sitemap, id: Id): { sitemap: Sitemap; id: Id | null } {
  if (isGlobal(sitemap, id) || !findScreen(sitemap, id)) return { sitemap, id: null };
  const screen = newScreen();
  return { sitemap: updateScreen(sitemap, id, (s) => ({ ...s, children: s.children.concat([screen]) })), id: screen.id };
}

/** Takes the screen `id` out, with the screens under it. */
export function removeScreen(sitemap: Sitemap, id: Id): Sitemap {
  const next = mapLists(sitemap, (list) => (list.some((s) => s.id === id) ? list.filter((s) => s.id !== id) : list));
  return next === sitemap ? sitemap : pruneAlso(next);
}

/** Takes out several screens, with the screens under them. */
export function removeScreens(sitemap: Sitemap, ids: Id[]): Sitemap {
  return ids.reduce(removeScreen, sitemap);
}

/* ---------- Copy and paste ---------- */

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * Copies of the screens `ids`, each with the screens under it, in the order
 * of the sitemap; a screen under another one copied comes with it.
 */
export function copyScreens(sitemap: Sitemap, ids: Id[]): Screen[] {
  const picked = new Set(ids);
  return allScreens(sitemap)
    .filter((p) => picked.has(p.screen.id) && !ids.some((other) => other !== p.screen.id && isInside(sitemap, other, p.screen.id)))
    .map((p) => clone(p.screen));
}

/**
 * Puts copies of `screens` after the screen `at` on its level (at the end of
 * the top level when `at` is null). Each pasted screen gets new ids; its
 * second ways keep pointing to screens pasted with it, or to screens of this
 * sitemap. Personas not `known` here and links to documents not `known` are
 * left out. Next to a global screen, the copies and the screens under them
 * become global screens.
 */
export function pasteScreens(
  sitemap: Sitemap,
  screens: Screen[],
  at: Id | null,
  known: { persona: (id: Id) => boolean; doc: (id: Id) => boolean } = { persona: () => true, doc: () => true },
): { sitemap: Sitemap; ids: Id[] } {
  if (!screens.length) return { sitemap, ids: [] };
  const fresh = new Map<Id, Id>();
  const mark = (s: Screen) => {
    fresh.set(s.id, uid());
    s.children.forEach(mark);
  };
  screens.forEach(mark);
  const here = new Set(allScreens(sitemap).map((p) => p.screen.id));
  const copy = (s: Screen): Screen => {
    const { personaIds, links, also, extras, noteBy, ...rest } = s;
    const out: Screen = { ...rest, id: fresh.get(s.id)!, children: s.children.map(copy) };
    const p = personaIds?.filter(known.persona);
    if (p?.length) out.personaIds = p;
    const nb = noteBy ? Object.entries(noteBy).filter(([k, v]) => known.persona(k) && v.trim()) : [];
    if (nb.length) out.noteBy = Object.fromEntries(nb);
    const l = links?.filter((x) => known.doc(x.docId));
    if (l?.length) out.links = clone(l);
    const a = also?.flatMap((x) => (fresh.has(x) ? [fresh.get(x)!] : here.has(x) ? [x] : []));
    if (a?.length) out.also = a;
    if (extras?.length) out.extras = extras.map((x) => ({ ...x, id: uid() }));
    return out;
  };
  const made = screens.map(copy);
  const ids = made.map((s) => s.id);
  const place = at === null ? undefined : findScreen(sitemap, at);
  if (!place) return { sitemap: { ...sitemap, roots: sitemap.roots.concat(made) }, ids };
  if (place.global) {
    const flat: Screen[] = [];
    const visit = (s: Screen) => {
      flat.push({ ...s, children: [] });
      s.children.forEach(visit);
    };
    made.forEach(visit);
    const i = sitemap.globals.findIndex((s) => s.id === at);
    const globals = sitemap.globals.slice();
    globals.splice(i + 1, 0, ...flat);
    return { sitemap: { ...sitemap, globals }, ids };
  }
  const next = mapLists(sitemap, (list) => {
    const i = list.findIndex((s) => s.id === at);
    if (i < 0) return list;
    const out = list.slice();
    out.splice(i + 1, 0, ...made);
    return out;
  });
  return { sitemap: next, ids };
}

/** Copies of the screens `ids` right after each of them. */
export function duplicateScreens(sitemap: Sitemap, ids: Id[]): { sitemap: Sitemap; ids: Id[] } {
  const made: Id[] = [];
  let next = sitemap;
  for (const original of copyScreens(sitemap, ids)) {
    const r = pasteScreens(next, [original], original.id);
    next = r.sitemap;
    made.push(...r.ids);
  }
  return { sitemap: next, ids: made };
}

/** Takes the screen out and puts its children where it was. */
function liftOut(sitemap: Sitemap, id: Id): { sitemap: Sitemap; screen: Screen } | null {
  const place = findScreen(sitemap, id);
  if (!place) return null;
  const { children, ...rest } = place.screen;
  const next = mapLists(sitemap, (list) => {
    const i = list.findIndex((s) => s.id === id);
    if (i < 0) return list;
    const copy = list.slice();
    copy.splice(i, 1, ...children);
    return copy;
  });
  return { sitemap: next, screen: { ...rest, children: [] } };
}

/** Whether `id` is `ancestor` or lies under it. */
export function isInside(sitemap: Sitemap, ancestor: Id, id: Id): boolean {
  const from = findScreen(sitemap, ancestor);
  if (!from) return false;
  const visit = (s: Screen): boolean => s.id === id || s.children.some(visit);
  return visit(from.screen);
}

/**
 * Moves the screen `id`, with the screens under it, beside or under `target`.
 * Next to a global screen it becomes global: its children then stay in the
 * tree, where it was.
 */
export function moveScreen(sitemap: Sitemap, id: Id, target: Id, where: 'before' | 'after' | 'inside'): Sitemap {
  if (id === target || isInside(sitemap, id, target)) return sitemap;
  const from = findScreen(sitemap, id);
  const to = findScreen(sitemap, target);
  if (!from || !to) return sitemap;
  if (where === 'inside' && to.global) return sitemap;
  let moving = from.screen;
  let next: Sitemap;
  if (to.global && !from.global) {
    const lifted = liftOut(sitemap, id)!;
    next = lifted.sitemap;
    moving = lifted.screen;
  } else {
    next = removeScreen(sitemap, id);
  }
  if (where === 'inside') return updateScreen(next, target, (s) => ({ ...s, children: s.children.concat([moving]) }));
  return insertBeside(next, target, moving, where);
}

/**
 * Makes a screen global (its children move up to where it was), or puts a
 * global screen back in the tree: under the first top level screen, or at
 * the top level when there is none.
 */
export function setGlobal(sitemap: Sitemap, id: Id, global: boolean): Sitemap {
  const place = findScreen(sitemap, id);
  if (!place || place.global === global) return sitemap;
  if (global) {
    const lifted = liftOut(sitemap, id)!;
    return { ...lifted.sitemap, globals: lifted.sitemap.globals.concat([lifted.screen]) };
  }
  const globals = sitemap.globals.filter((s) => s.id !== id);
  const first = sitemap.roots[0];
  if (!first) return { ...sitemap, roots: [place.screen], globals };
  return updateScreen({ ...sitemap, globals }, first.id, (s) => ({ ...s, children: s.children.concat([place.screen]) }));
}

/** Moves a screen of the tree, with its children, to the end of the global screens; see setGlobal. */
export function moveToGlobals(sitemap: Sitemap, id: Id): Sitemap {
  return setGlobal(sitemap, id, true);
}

/**
 * The personas of a screen: its own, else those of the closest screen above
 * it that has some (`from` names it).
 */
export function screenPersonas(sitemap: Sitemap, id: Id): { ids: Id[]; from: Screen | null } {
  const path: Screen[] = [];
  const visit = (list: Screen[]): boolean => {
    for (const s of list) {
      path.push(s);
      if (s.id === id || visit(s.children)) return true;
      path.pop();
    }
    return false;
  };
  if (!visit(sitemap.roots)) {
    const g = sitemap.globals.find((s) => s.id === id);
    return { ids: g?.personaIds ?? [], from: null };
  }
  const own = path[path.length - 1];
  if (own.personaIds?.length) return { ids: own.personaIds, from: null };
  for (let i = path.length - 2; i >= 0; i--) if (path[i].personaIds?.length) return { ids: path[i].personaIds!, from: path[i] };
  return { ids: [], from: null };
}

/**
 * Adds a persona to a screen, or takes it off. A screen showing the personas
 * of the screen above it starts from those: it then has its own.
 */
export function toggleScreenPersona(sitemap: Sitemap, id: Id, personaId: Id): Sitemap {
  const current = screenPersonas(sitemap, id).ids;
  const next = current.includes(personaId) ? current.filter((p) => p !== personaId) : current.concat([personaId]);
  return updateScreen(sitemap, id, (s) => {
    const { personaIds: _old, ...rest } = s;
    return next.length ? { ...rest, personaIds: next } : rest;
  });
}

/** Drops a screen's own personas: it shows those of the screen above it again. */
export function inheritScreenPersonas(sitemap: Sitemap, id: Id): Sitemap {
  return updateScreen(sitemap, id, (s) => {
    if (!s.personaIds) return s;
    const { personaIds: _old, ...rest } = s;
    return rest;
  });
}

const sameLink = (a: ScreenLink, b: ScreenLink) => a.kind === b.kind && a.docId === b.docId && a.id === b.id;

export function addScreenLink(sitemap: Sitemap, id: Id, link: ScreenLink): Sitemap {
  return updateScreen(sitemap, id, (s) => (s.links?.some((l) => sameLink(l, link)) ? s : { ...s, links: (s.links ?? []).concat([link]) }));
}

export function removeScreenLink(sitemap: Sitemap, id: Id, link: ScreenLink): Sitemap {
  return updateScreen(sitemap, id, (s) => {
    if (!s.links?.some((l) => sameLink(l, link))) return s;
    const links = s.links.filter((l) => !sameLink(l, link));
    const { links: _old, ...rest } = s;
    return links.length ? { ...rest, links } : rest;
  });
}

/** Drops every link to the document `docId` (removed from the project). */
export function dropLinksTo(sitemap: Sitemap, docId: Id): Sitemap {
  return mapLists(sitemap, (list) => {
    if (!list.some((s) => s.links?.some((l) => l.docId === docId))) return list;
    return list.map((s) => {
      if (!s.links?.some((l) => l.docId === docId)) return s;
      const links = s.links.filter((l) => l.docId !== docId);
      const { links: _old, ...rest } = s;
      return links.length ? { ...rest, links } : rest;
    });
  });
}

/** Adds a modal or a message to a screen. */
export function addScreenExtra(sitemap: Sitemap, id: Id, kind: ScreenExtraKind, name: string): { sitemap: Sitemap; id: Id } {
  const extra: ScreenExtra = { id: uid(), kind, name };
  return { sitemap: updateScreen(sitemap, id, (s) => ({ ...s, extras: (s.extras ?? []).concat([extra]) })), id: extra.id };
}

export function setScreenExtra(sitemap: Sitemap, id: Id, extraId: Id, patch: Partial<Pick<ScreenExtra, 'kind' | 'name'>>): Sitemap {
  return updateScreen(sitemap, id, (s) => {
    const extras = s.extras ?? [];
    const i = extras.findIndex((x) => x.id === extraId);
    if (i < 0 || Object.entries(patch).every(([k, v]) => extras[i][k as keyof ScreenExtra] === v)) return s;
    const copy = extras.slice();
    copy[i] = { ...extras[i], ...patch };
    return { ...s, extras: copy };
  });
}

export function removeScreenExtra(sitemap: Sitemap, id: Id, extraId: Id): Sitemap {
  return updateScreen(sitemap, id, (s) => {
    if (!s.extras?.some((x) => x.id === extraId)) return s;
    const extras = s.extras.filter((x) => x.id !== extraId);
    const { extras: _old, ...rest } = s;
    return extras.length ? { ...rest, extras } : rest;
  });
}

export interface SitemapStats {
  /** Screens per level of the tree, from the top. */
  levels: number[];
  globals: number;
  /** Every screen: the tree's and the global ones. */
  total: number;
  status: Record<ScreenStatus, number>;
  /** Boxes of the tree tagged as modals: counted with the modals, not the screens. */
  modals: number;
  /** Modals and messages, and those of screens to make or redo. */
  extras: number;
  extrasToDo: number;
}

/**
 * What the sitemap holds, for the estimate: folded branches count too.
 * Screens in `skip` (those a persona only passes through) are not counted.
 */
export function sitemapStats(sitemap: Sitemap, skip?: Set<Id>): SitemapStats {
  const stats: SitemapStats = { levels: [], globals: 0, total: 0, status: { existing: 0, new: 0, redo: 0 }, modals: 0, extras: 0, extrasToDo: 0 };
  for (const { screen, global, depth } of allScreens(sitemap)) {
    if (skip?.has(screen.id)) continue;
    if (global) stats.globals++;
    if (!global) stats.levels[depth] = (stats.levels[depth] ?? 0) + 1;
    const n = (screen.extras?.length ?? 0) + (isModal(screen) ? 1 : 0);
    if (isModal(screen)) stats.modals++;
    else {
      stats.total++;
      stats.status[screen.status]++;
    }
    stats.extras += n;
    if (screen.status !== 'existing') stats.extrasToDo += n;
  }
  return stats;
}

/** How many screens lie under `screen`, at every depth. */
export function countBelow(screen: Screen): number {
  return screen.children.reduce((n, c) => n + 1 + countBelow(c), 0);
}

/** The rows of the list view: each shown screen with its depth; folded screens hide theirs. */
export function listRows(sitemap: Sitemap, folded: (id: Id) => boolean): { screen: Screen; depth: number; global: boolean }[] {
  const rows: { screen: Screen; depth: number; global: boolean }[] = [];
  const visit = (list: Screen[], depth: number) => {
    for (const screen of list) {
      rows.push({ screen, depth, global: false });
      if (!folded(screen.id)) visit(screen.children, depth + 1);
    }
  };
  visit(sitemap.roots, 0);
  for (const screen of sitemap.globals) rows.push({ screen, depth: 0, global: true });
  return rows;
}

/** The screen `id` and every screen under it. */
export function branchIds(sitemap: Sitemap, id: Id): Set<Id> {
  const out = new Set<Id>();
  const visit = (s: Screen) => {
    out.add(s.id);
    s.children.forEach(visit);
  };
  const place = findScreen(sitemap, id);
  if (place) visit(place.screen);
  return out;
}

/** One step of a sitemap's presentation, after its overview; `as` names the persona it is seen as. */
export type PresentPart = { kind: 'overview'; as: Id } | { kind: 'branch'; id: Id; as?: Id } | { kind: 'globals'; as?: Id };

/**
 * What presenting a sitemap goes through after its overview: each branch,
 * cut as for the PDF (the second level under a single top screen, else each
 * top screen), then the global screens. Folded screens hide their branches.
 * Seen as a persona (`as`), only what it reaches. Persona by persona
 * (`personas`): for each, the tree it sees, then its branches and global screens.
 */
export function presentParts(sitemap: Sitemap, folded: (id: Id) => boolean, opts: { as?: Id | null; personas?: Id[] } = {}): PresentPart[] {
  const one = (as: Id | null): PresentPart[] => {
    const view = as ? viewAs(sitemap, as).sitemap : sitemap;
    const single = view.roots.length === 1 ? view.roots[0] : null;
    const tops = single ? (folded(single.id) ? [] : single.children) : view.roots;
    const parts: PresentPart[] = tops.map((s) => (as ? { kind: 'branch', id: s.id, as } : { kind: 'branch', id: s.id }));
    if (view.globals.length) parts.push(as ? { kind: 'globals', as } : { kind: 'globals' });
    return parts;
  };
  if (opts.personas?.length) return opts.personas.flatMap((p): PresentPart[] => [{ kind: 'overview', as: p }, ...one(p)]);
  return one(opts.as ?? null);
}

/**
 * The personas a screen is for: its own, else those of the screen above it.
 * None at all means every persona.
 */
export function seenBy(sitemap: Sitemap, id: Id, as: Id | null): boolean {
  if (!as) return true;
  const { ids } = screenPersonas(sitemap, id);
  return ids.length === 0 || ids.includes(as);
}

/**
 * The sitemap as one persona sees it: the screens it reaches, and above them
 * the screens it only passes through (`ghosts`, kept so that the tree holds
 * together). Global screens it doesn't reach are left out. A screen with no
 * persona, here or above it, is for everyone.
 */
export function viewAs(sitemap: Sitemap, as: Id): { sitemap: Sitemap; ghosts: Set<Id> } {
  const ghosts = new Set<Id>();
  const keep = (list: Screen[], above: Id[]): Screen[] =>
    list.flatMap((s) => {
      const ids = s.personaIds?.length ? s.personaIds : above;
      const sees = ids.length === 0 || ids.includes(as);
      const children = keep(s.children, ids);
      if (!sees && children.length === 0) return [];
      if (!sees) ghosts.add(s.id);
      return [children.length === s.children.length && children.every((c, i) => c === s.children[i]) ? s : { ...s, children }];
    });
  const roots = keep(sitemap.roots, []);
  const globals = sitemap.globals.filter((g) => !g.personaIds?.length || g.personaIds.includes(as));
  return { sitemap: { ...sitemap, roots, globals }, ghosts };
}

/** The personas named anywhere in the sitemap, in the order first met. */
export function usedPersonas(sitemap: Sitemap): Id[] {
  const out = new Set<Id>();
  for (const { screen } of allScreens(sitemap)) {
    screen.personaIds?.forEach((p) => out.add(p));
    Object.keys(screen.noteBy ?? {}).forEach((p) => out.add(p));
  }
  return [...out];
}

/** The expected content a persona reads: its own version, else the common one. */
export function screenNote(screen: Screen, as: Id | null): { text: string; own: boolean } {
  const mine = as ? screen.noteBy?.[as] : undefined;
  if (mine?.trim()) return { text: mine, own: true };
  return { text: screen.note ?? '', own: false };
}

/** Writes the expected content of one persona (an empty one goes back to the common content). */
export function setScreenNoteFor(sitemap: Sitemap, id: Id, personaId: Id, note: string): Sitemap {
  return updateScreen(sitemap, id, (s) => {
    const before = s.noteBy?.[personaId] ?? '';
    if (before === note || (!before && !note.trim())) return s;
    const { noteBy: _old, ...rest } = s;
    const next = { ...(s.noteBy ?? {}) };
    if (note.trim()) next[personaId] = note;
    else delete next[personaId];
    return Object.keys(next).length ? { ...rest, noteBy: next } : rest;
  });
}

/** The personas presenting goes through, one after the other; none: the whole sitemap at once. */
export function setPresentAs(sitemap: Sitemap, ids: Id[]): Sitemap {
  const { presentAs: _old, ...rest } = sitemap;
  if (!ids.length) return sitemap.presentAs ? rest : sitemap;
  return { ...rest, presentAs: ids };
}

/** The names of copied screens, one per line, indented by level: what a copy puts on the system clipboard. */
export function screensText(screens: Screen[]): string {
  const lines: string[] = [];
  const visit = (s: Screen, depth: number) => {
    lines.push(`${'  '.repeat(depth)}${s.name}`);
    s.children.forEach((c) => visit(c, depth + 1));
  };
  screens.forEach((s) => visit(s, 0));
  return lines.join('\n');
}

/** The draft kept beside the sitemap; an empty text drops it. */
export function setSitemapDraft(sitemap: Sitemap, draft: string): Sitemap {
  if ((sitemap.draft ?? '') === draft) return sitemap;
  const { draft: _old, ...rest } = sitemap;
  return draft.trim() ? { ...rest, draft } : rest;
}
