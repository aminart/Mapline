// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import type { Lang } from '../i18n';
import type { Blueprint, Flow, PersonaLinks, PersonaSheet, Project, ProjectDoc, Screen, Sitemap } from './types';

/**
 * Translation of a project's own texts (what was typed in its documents),
 * when the app switches between French and English.
 *
 * The documents always hold their texts in one language, `contentLang`.
 * `translations` remembers, for each language, the text to show for each
 * text of the other one: going back restores the texts exactly as they
 * were typed, and only a text changed since is sent to the engine again.
 */

/** Translates texts from one language to the other, in order; `from` may be ignored (detected). */
export type TranslateEngine = (texts: string[], from: Lang, to: Lang) => Promise<string[]>;

/** Calls `f` on every text typed in the project and puts back what it returns. */
export function mapTexts(project: Project, f: (text: string) => string): Project {
  const tx = (s: string) => (s ? f(s) : s);
  const opt = (s: string | undefined) => (s ? f(s) : s);
  const tags = (list: string[] | undefined) => list?.map(tx);
  return {
    ...project,
    title: tx(project.title),
    docs: project.docs.map((doc) => mapDoc(doc, tx, opt, tags)),
  };
}

type Tx = (s: string) => string;
type Opt = (s: string | undefined) => string | undefined;
type Tags = (list: string[] | undefined) => string[] | undefined;

function mapDoc(doc: ProjectDoc, tx: Tx, opt: Opt, tags: Tags): ProjectDoc {
  const name = tx(doc.name);
  switch (doc.kind) {
    case 'mission-map':
      return { ...doc, name, map: mapMap(doc.map, tx, opt, tags) };
    case 'persona':
      return { ...doc, name, sheet: mapSheet(doc.sheet, tx, tags) };
    case 'flow':
      return { ...doc, name, flow: mapFlow(doc.flow, tx, opt, tags) };
    case 'sitemap':
      return { ...doc, name, sitemap: mapSitemap(doc.sitemap, tx) };
    case 'persona-links':
      return { ...doc, name, links: mapPersonaLinks(doc.links, tx, opt) };
  }
}

/** Tag colours are keyed by lower-cased tag: the translated tags keep theirs. */
function mapTagColors(colors: Record<string, number>, used: (string[] | undefined)[], tx: Tx): Record<string, number> {
  const out = { ...colors };
  for (const list of used) {
    for (const tag of list ?? []) {
      const key = tag.toLowerCase();
      if (key in colors) out[tx(tag).toLowerCase()] = colors[key];
    }
  }
  return out;
}

function stripUndefined<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
}

function mapMap(map: Blueprint, tx: Tx, opt: Opt, tags: Tags): Blueprint {
  return {
    ...map,
    objective: tx(map.objective),
    phases: map.phases.map((p) => ({ ...p, title: tx(p.title) })),
    steps: map.steps.map((s) => ({ ...s, title: tx(s.title) })),
    personas: map.personas.map((p) => ({ ...p, name: tx(p.name), role: tx(p.role) })),
    activities: Object.fromEntries(
      Object.entries(map.activities).map(([k, a]) => [
        k,
        stripUndefined({ ...a, text: tx(a.text), tags: tags(a.tags), note: opt(a.note), joiner: opt(a.joiner) }),
      ]),
    ),
    scenes: Object.fromEntries(Object.entries(map.scenes).map(([k, s]) => [k, { ...s, text: tx(s.text) }])),
    links: map.links.map((l) => stripUndefined({ ...l, label: opt(l.label) })),
    dividers: map.dividers.map((d) => ({ ...d, label: tx(d.label) })),
    tagColors: mapTagColors(map.tagColors, Object.values(map.activities).map((a) => a.tags), tx),
    textRows: map.textRows.map((r) =>
      stripUndefined({
        ...r,
        title: opt(r.title),
        text: opt(r.text),
        cells: Object.fromEntries(Object.entries(r.cells).map(([k, v]) => [k, tx(v)])),
      }),
    ),
  };
}

function mapSheet(sheet: PersonaSheet, tx: Tx, tags: Tags): PersonaSheet {
  return {
    ...sheet,
    name: tx(sheet.name),
    role: tx(sheet.role),
    fields: sheet.fields.map((f) => ({ ...f, label: tx(f.label), value: tx(f.value) })),
    quote: tx(sheet.quote),
    tags: tags(sheet.tags) ?? [],
    ...(sheet.tagColors ? { tagColors: mapTagColors(sheet.tagColors, [sheet.tags], tx) } : {}),
    blocks: sheet.blocks.map((b) => ({
      ...b,
      title: tx(b.title),
      text: tx(b.text),
      items: b.items.map((i) => ({ ...i, text: tx(i.text) })),
    })),
  };
}

function mapFlow(flow: Flow, tx: Tx, opt: Opt, tags: Tags): Flow {
  return stripUndefined({
    ...flow,
    nodes: flow.nodes.map((n) => stripUndefined({ ...n, text: tx(n.text), tags: tags(n.tags), note: opt(n.note) })),
    links: flow.links.map((l) => stripUndefined({ ...l, label: opt(l.label) })),
    ...(flow.tagColors ? { tagColors: mapTagColors(flow.tagColors, flow.nodes.map((n) => n.tags), tx) } : {}),
    brief: opt(flow.brief),
    briefTitle: opt(flow.briefTitle),
  });
}

function mapScreen(screen: Screen, tx: Tx): Screen {
  return {
    ...screen,
    name: tx(screen.name),
    children: screen.children.map((c) => mapScreen(c, tx)),
    ...(screen.extras ? { extras: screen.extras.map((e) => ({ ...e, name: tx(e.name) })) } : {}),
  };
}

function mapSitemap(sitemap: Sitemap, tx: Tx): Sitemap {
  return { roots: sitemap.roots.map((s) => mapScreen(s, tx)), globals: sitemap.globals.map((s) => mapScreen(s, tx)) };
}

function mapPersonaLinks(links: PersonaLinks, tx: Tx, opt: Opt): PersonaLinks {
  return {
    ...links,
    zones: links.zones.map((z) => ({ ...z, title: tx(z.title) })),
    types: links.types.map((t) => ({ ...t, name: tx(t.name) })),
    relations: links.relations.map((r) => stripUndefined({ ...r, label: opt(r.label) })),
  };
}

/** Every distinct text typed in the project worth translating (not only digits or signs). */
export function projectTexts(project: Project): string[] {
  const seen = new Set<string>();
  mapTexts(project, (s) => {
    if (/\p{L}/u.test(s)) seen.add(s);
    return s;
  });
  return [...seen];
}

/**
 * The project with its texts in `to`. Texts already met (in `translations`)
 * are taken from there, the others go to `engine` in one call. The memory
 * kept is only that of the texts now in the project, both ways.
 */
export async function translateProject(project: Project, from: Lang, to: Lang, engine: TranslateEngine): Promise<Project> {
  if (from === to) return project;
  const texts = projectTexts(project);
  const known = project.translations?.[to] ?? {};
  const missing = texts.filter((s) => !Object.hasOwn(known, s));
  const done = missing.length ? await engine(missing, from, to) : [];
  if (done.length !== missing.length) throw new Error('translation: wrong number of texts');
  const table = new Map<string, string>();
  for (const s of texts) if (Object.hasOwn(known, s)) table.set(s, known[s]);
  missing.forEach((s, i) => table.set(s, done[i]));

  const forth: Record<string, string> = {};
  const back: Record<string, string> = {};
  for (const [s, t] of table) {
    forth[s] = t;
    // Two texts translated alike: going back gives the first one met.
    if (!Object.hasOwn(back, t)) back[t] = s;
  }
  const translated = mapTexts(project, (s) => table.get(s) ?? s);
  return { ...translated, contentLang: to, translations: { [to]: forth, [from]: back } as Project['translations'] };
}
