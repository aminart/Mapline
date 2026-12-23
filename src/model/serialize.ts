// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import type { BlockView, Blueprint, Flow, FlowNode, FlowNodeKind, FlowShotFormat, FlowSource, Id, LinkSide, LinkStyle, LocalPersona, PersonaLinks, PersonaNeeds, PersonaNode, PersonaSheet, Relation, RelationDash, RelationDir, RelationType, Project, ProjectDoc, SceneFormat, Screen, ScreenExtraKind, ScreenLink, ScreenStatus, SheetBlock, Sitemap, TextRow } from './types';
import { normalizePhases, SCENE_FORMATS, uid } from './ops';
import { PROJECT_VERSION } from './project';
import { FLOW_SHOT_FORMATS } from './flowShots';

export const FILE_EXTENSION = 'mapline';
/** Extensions a project can be opened from: files saved before Mapline was renamed included. */
export const OPEN_EXTENSIONS = [FILE_EXTENSION, 'missionmap'];

/** A file that can't be opened; `reason` maps to a translated message. */
export class ProjectFileError extends Error {
  constructor(readonly reason: 'invalid' | 'newer') {
    super(reason);
  }
}

export function serialize(project: Project): string {
  return JSON.stringify(project, null, 2);
}

type Raw = Record<string, unknown>;

const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Parses a project file, filling in anything missing. Files from before
 * version 0.10 hold a single mission map and are read as a project with one
 * document. Throws on invalid input.
 */
export function parse(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectFileError('invalid');
  }
  if (!isObject(raw)) throw new ProjectFileError('invalid');
  const version = raw.version;
  if (typeof version === 'number' && version > PROJECT_VERSION) throw new ProjectFileError('newer');
  if (version === undefined || version === 1) {
    // Version 1: the file is the mission map itself, titled.
    return { version: PROJECT_VERSION, title: String(raw.title ?? ''), docs: [{ id: uid(), kind: 'mission-map', name: '', map: parseMap(raw) }] };
  }
  if (!Array.isArray(raw.docs) || raw.docs.length === 0) throw new ProjectFileError('invalid');
  const hidden = Array.isArray(raw.hiddenColors) ? raw.hiddenColors.filter((c): c is string => typeof c === 'string' && /^#[0-9A-F]{6}$/.test(c)) : [];
  return { version: PROJECT_VERSION, title: String(raw.title ?? ''), docs: raw.docs.map(parseDoc), ...(hidden.length ? { hiddenColors: hidden } : {}) };
}

function parseDoc(raw: unknown): ProjectDoc {
  if (!isObject(raw)) throw new ProjectFileError('invalid');
  const base = { id: typeof raw.id === 'string' && raw.id ? raw.id : uid(), name: String(raw.name ?? '') };
  // A target state names the document of its current state.
  const baseline = {
    ...(typeof raw.baseline === 'string' && raw.baseline ? { baseline: raw.baseline } : {}),
    // A former target state names the one it was compared with.
    ...(typeof raw.detachedFrom === 'string' && raw.detachedFrom ? { detachedFrom: raw.detachedFrom } : {}),
  };
  switch (raw.kind) {
    case 'mission-map':
      return { ...base, kind: 'mission-map', map: parseMap(raw.map), ...baseline, ...(typeof raw.origin === 'string' && raw.origin ? { origin: raw.origin } : {}) };
    case 'persona':
      return { ...base, kind: 'persona', sheet: parseSheet(raw.sheet) };
    case 'flow':
      return { ...base, kind: 'flow', flow: parseFlow(raw.flow), ...baseline };
    case 'sitemap':
      return { ...base, kind: 'sitemap', sitemap: parseSitemap(raw.sitemap) };
    case 'persona-links':
      return { ...base, kind: 'persona-links', links: parsePersonaLinks(raw.links) };
    default:
      // A kind of document this version doesn't know: made by a newer app.
      throw new ProjectFileError('newer');
  }
}

/** A map as stored, including the fields of older versions. */
type RawMap = Partial<Omit<Blueprint, 'textRows'>> & {
  textRows?: Partial<TextRow>[];
  infos?: Record<string, string>;
  infoRow?: boolean;
  infoTitle?: string;
  infoText?: string;
};

function parseMap(input: unknown): Blueprint {
  if (!isObject(input)) throw new ProjectFileError('invalid');
  const raw = input as RawMap;
  if (!Array.isArray(raw.steps) || !Array.isArray(raw.personas)) throw new ProjectFileError('invalid');
  const steps = raw.steps.map((s) => ({
    id: String(s.id),
    title: String(s.title ?? ''),
    slots: Array.isArray(s.slots) && s.slots.length > 0 ? s.slots.map(String) : [`${s.id}-0`],
  }));
  return {
    objective: String(raw.objective ?? ''),
    phases: normalizePhases(Array.isArray(raw.phases) ? raw.phases : [], steps.length),
    steps,
    personas: raw.personas.map((p, i) => ({
      id: String(p.id),
      name: String(p.name ?? ''),
      role: String(p.role ?? ''),
      color: typeof p.color === 'number' ? p.color : i,
      ...(p.showNeeds ? { showNeeds: true } : {}),
      ...(p.system === true ? { system: true } : {}),
    })),
    activities: raw.activities ?? {},
    scenes: raw.scenes ?? {},
    links: Array.isArray(raw.links) ? raw.links.map(knownSides) : [],
    dividers: Array.isArray(raw.dividers) ? raw.dividers : [],
    tagColors: raw.tagColors && typeof raw.tagColors === 'object' ? raw.tagColors : {},
    ...textRowsOf(raw),
    storyboard: Boolean(raw.storyboard),
    ...(SCENE_FORMATS.includes(raw.sceneFormat as SceneFormat) ? { sceneFormat: raw.sceneFormat as SceneFormat } : {}),
    ...needsOf(raw.needs),
  };
}

/** The needs and frustrations, keeping only their texts. */
function needsOf(input: unknown): Pick<Blueprint, 'needs'> {
  if (!isObject(input)) return {};
  const needs: NonNullable<Blueprint['needs']> = {};
  for (const [key, v] of Object.entries(input)) {
    if (!isObject(v)) continue;
    const entry: PersonaNeeds = {};
    if (typeof v.needs === 'string' && v.needs) entry.needs = v.needs;
    if (typeof v.pains === 'string' && v.pains) entry.pains = v.pains;
    if (entry.needs || entry.pains) needs[key] = entry;
  }
  return Object.keys(needs).length ? { needs } : {};
}

/**
 * The free text rows. Files before 1.2 had a single one (infoRow, infos,
 * infoTitle, infoText, and its cells styled as 'info:<step>'): it becomes the
 * first row when it was shown or held text.
 */
function textRowsOf(raw: RawMap): Pick<Blueprint, 'textRows' | 'styles'> {
  const styles: Blueprint['styles'] = raw.styles ?? {};
  if (Array.isArray(raw.textRows)) {
    const textRows = raw.textRows.map((r) => ({
      id: String(r.id ?? uid()),
      ...(typeof r.title === 'string' ? { title: r.title } : {}),
      ...(typeof r.text === 'string' ? { text: r.text } : {}),
      cells: r.cells && typeof r.cells === 'object' ? r.cells : {},
    }));
    return { textRows, styles };
  }
  const cells = raw.infos && typeof raw.infos === 'object' ? raw.infos : {};
  if (!raw.infoRow && !Object.values(cells).some((v) => String(v).trim())) return { textRows: [], styles };
  const id = uid();
  const moved: Blueprint['styles'] = {};
  for (const [key, style] of Object.entries(styles)) moved[/^info:[^:]+$/.test(key) ? `info:${id}:${key.slice(5)}` : key] = style;
  const row = {
    id,
    ...(typeof raw.infoTitle === 'string' ? { title: raw.infoTitle } : {}),
    ...(typeof raw.infoText === 'string' ? { text: raw.infoText } : {}),
    cells,
  };
  return { textRows: [row], styles: moved };
}

/** A tag colour map, when the file has one: index per lower-cased tag. */
function tagColorsOf(v: unknown): { tagColors?: Record<string, number> } {
  if (!isObject(v)) return {};
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && Number.isInteger(n) && n >= 0) out[k] = n;
  return { tagColors: out };
}

const VIEWS: BlockView[] = ['list', 'gauges', 'tags', 'text'];
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const id = (v: unknown) => (typeof v === 'string' && v ? v : uid());

function parseSheet(input: unknown): PersonaSheet {
  if (!isObject(input)) throw new ProjectFileError('invalid');
  const raw = input;
  const link = isObject(raw.link) && typeof raw.link.docId === 'string' && typeof raw.link.personaId === 'string'
    ? { docId: raw.link.docId, personaId: raw.link.personaId }
    : null;
  return {
    name: str(raw.name),
    role: str(raw.role),
    color: typeof raw.color === 'number' ? raw.color : 0,
    photo: typeof raw.photo === 'string' && raw.photo.startsWith('data:image/') ? raw.photo : null,
    ...(raw.system === true ? { system: true } : {}),
    fields: (Array.isArray(raw.fields) ? raw.fields : []).filter(isObject).map((f) => ({ id: id(f.id), label: str(f.label), value: str(f.value) })),
    quote: str(raw.quote),
    tags: (Array.isArray(raw.tags) ? raw.tags : []).filter((t): t is string => typeof t === 'string'),
    ...tagColorsOf(raw.tagColors),
    blocks: (Array.isArray(raw.blocks) ? raw.blocks : []).filter(isObject).map(parseBlock),
    styles: isObject(raw.styles) ? (raw.styles as PersonaSheet['styles']) : {},
    link,
    sync: link ? raw.sync !== false : false,
  };
}

function parseBlock(raw: Record<string, unknown>): SheetBlock {
  const view = VIEWS.includes(raw.view as BlockView) ? (raw.view as BlockView) : 'list';
  return {
    id: id(raw.id),
    title: str(raw.title),
    view,
    accent: typeof raw.accent === 'string' && /^#[0-9a-f]{6}$/i.test(raw.accent) ? raw.accent : '#2F55D4',
    items: (Array.isArray(raw.items) ? raw.items : []).filter(isObject).map((i) => ({
      id: id(i.id),
      text: str(i.text),
      ...(typeof i.level === 'number' ? { level: Math.max(0, Math.min(100, i.level)) } : {}),
    })),
    text: str(raw.text),
    ...placeOf(raw.place),
  };
}

function placeOf(v: unknown): { place?: SheetBlock['place'] } {
  if (!isObject(v)) return {};
  const n = (k: string, min: number) => (typeof v[k] === 'number' && Number.isFinite(v[k]) ? Math.max(min, Math.floor(v[k] as number)) : min);
  return { place: { x: n('x', 0), y: n('y', 0), w: n('w', 1), h: n('h', 1) } };
}

const NODE_KINDS: FlowNodeKind[] = ['start', 'end', 'activity', 'choice'];
const SOURCE_KINDS: FlowSource['kind'][] = ['phase', 'step', 'act'];
const LINK_STYLES: LinkStyle[] = ['solid', 'dashed', 'dotted'];
const LINK_SIDES: LinkSide[] = ['top', 'right', 'bottom', 'left'];

/** A map arrow's sides, kept only when this version knows them: the others count as automatic. */
function knownSides<T extends { fromSide?: unknown; toSide?: unknown }>(link: T): T {
  if ((link.fromSide === undefined || LINK_SIDES.includes(link.fromSide as LinkSide)) && (link.toSide === undefined || LINK_SIDES.includes(link.toSide as LinkSide))) return link;
  const next = { ...link };
  if (!LINK_SIDES.includes(next.fromSide as LinkSide)) delete next.fromSide;
  if (!LINK_SIDES.includes(next.toSide as LinkSide)) delete next.toSide;
  return next;
}
const cellIndex = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** The personas a flow is for: its first one, then the others, each once. */
function flowPersonasOf(input: Record<string, unknown>): { personaId?: Id; otherPersonaIds?: Id[] } {
  const others = Array.isArray(input.otherPersonaIds) ? input.otherPersonaIds : [];
  const [first, ...rest] = [...new Set([input.personaId, ...others].filter((p): p is string => typeof p === 'string' && p !== ''))];
  return first ? { personaId: first, ...(rest.length ? { otherPersonaIds: rest } : {}) } : {};
}

/** A card's personas: the list, or the single `personaId` of older files. */
function nodePersonasOf(n: Record<string, unknown>): { personaIds?: Id[] } {
  const list = Array.isArray(n.personaIds) ? n.personaIds : typeof n.personaId === 'string' ? [n.personaId] : [];
  const ids = [...new Set(list.filter((p): p is string => typeof p === 'string' && p !== ''))];
  return ids.length > 0 ? { personaIds: ids } : {};
}

function parseFlow(input: unknown): Flow {
  if (!isObject(input)) throw new ProjectFileError('invalid');
  const taken = new Set<string>();
  const nodes: FlowNode[] = [];
  for (const n of (Array.isArray(input.nodes) ? input.nodes : []).filter(isObject)) {
    const node: FlowNode = {
      id: id(n.id),
      kind: NODE_KINDS.includes(n.kind as FlowNodeKind) ? (n.kind as FlowNodeKind) : 'activity',
      col: cellIndex(n.col),
      row: cellIndex(n.row),
      text: str(n.text),
      ...nodePersonasOf(n),
      ...(Array.isArray(n.tags) ? { tags: n.tags.filter((t): t is string => typeof t === 'string') } : {}),
      ...(typeof n.note === 'string' && n.note ? { note: n.note } : {}),
      ...(typeof n.note === 'string' && n.note && n.noteResolved === true ? { noteResolved: true } : {}),
      ...(isImageData(n.img) ? { img: n.img } : {}),
      ...(isImageData(n.img) && n.imgFit === 'cover' ? { imgFit: 'cover' as const } : {}),
    };
    // Two cards in one cell can't be shown: the later one is dropped.
    const cell = `${node.col}:${node.row}`;
    if (taken.has(cell)) continue;
    taken.add(cell);
    nodes.push(node);
  }
  const ids = new Set(nodes.map((n) => n.id));
  const links = (Array.isArray(input.links) ? input.links : [])
    .filter(isObject)
    .filter((l) => typeof l.from === 'string' && typeof l.to === 'string' && ids.has(l.from) && ids.has(l.to))
    .map((l) => ({
      id: id(l.id),
      from: l.from as string,
      to: l.to as string,
      ...(typeof l.label === 'string' && l.label ? { label: l.label } : {}),
      ...(LINK_STYLES.includes(l.style as LinkStyle) ? { style: l.style as LinkStyle } : {}),
      ...(typeof l.color === 'string' && /^#[0-9a-f]{6}$/i.test(l.color) ? { color: l.color } : {}),
      ...(LINK_SIDES.includes(l.fromSide as LinkSide) ? { fromSide: l.fromSide as LinkSide } : {}),
      ...(LINK_SIDES.includes(l.toSide as LinkSide) ? { toSide: l.toSide as LinkSide } : {}),
    }));
  const src = input.source;
  const source =
    isObject(src) && typeof src.docId === 'string' && typeof src.id === 'string' && SOURCE_KINDS.includes(src.kind as FlowSource['kind'])
      ? { source: { docId: src.docId, kind: src.kind as FlowSource['kind'], id: src.id } }
      : {};
  return {
    nodes,
    links,
    styles: isObject(input.styles) ? (input.styles as Flow['styles']) : {},
    ...tagColorsOf(input.tagColors),
    ...source,
    ...flowPersonasOf(input),
    ...(typeof input.brief === 'string' && input.brief ? { brief: input.brief } : {}),
    ...(typeof input.briefTitle === 'string' ? { briefTitle: input.briefTitle } : {}),
    ...(FLOW_SHOT_FORMATS.includes(input.shotFormat as FlowShotFormat)
      ? { shotFormat: input.shotFormat as FlowShotFormat }
      : // Captures from 1.14, when unset meant 3:4, keep their shape.
        nodes.some((n) => n.img)
        ? { shotFormat: '3:4' as const }
        : {}),
    ...(input.hideShots === true ? { hideShots: true } : {}),
  };
}

/** A picture stored in the file: a data URL of an image, nothing a page could fetch. */
const isImageData = (v: unknown): v is string => typeof v === 'string' && v.startsWith('data:image/');

const SCREEN_STATUSES: ScreenStatus[] = ['existing', 'new', 'redo'];
const EXTRA_KINDS: ScreenExtraKind[] = ['modal', 'error', 'success', 'info'];

/** A sitemap; a screen met twice (a damaged file) is kept the first time only. */
function parseSitemap(input: unknown): Sitemap {
  if (!isObject(input)) throw new ProjectFileError('invalid');
  const seen = new Set<string>();
  const screens = (v: unknown, depth: number, global: boolean): Screen[] =>
    (Array.isArray(v) ? v : []).filter(isObject).flatMap((raw) => {
      // A screen copied by hand keeps its content under an id of its own.
      const read = id(raw.id);
      const screenId = seen.has(read) ? uid() : read;
      seen.add(screenId);
      const personaIds = Array.isArray(raw.personaIds) ? [...new Set(raw.personaIds.filter((p): p is string => typeof p === 'string' && p !== ''))] : [];
      const links: ScreenLink[] = (Array.isArray(raw.links) ? raw.links : [])
        .filter(isObject)
        .filter((l) => (l.kind === 'node' || l.kind === 'step') && typeof l.docId === 'string' && l.docId && typeof l.id === 'string' && l.id)
        .map((l) => ({ kind: l.kind as ScreenLink['kind'], docId: l.docId as string, id: l.id as string }));
      const extras = (Array.isArray(raw.extras) ? raw.extras : []).filter(isObject).map((x) => ({
        id: id(x.id),
        kind: EXTRA_KINDS.includes(x.kind as ScreenExtraKind) ? (x.kind as ScreenExtraKind) : 'modal',
        name: str(x.name),
      }));
      const also = Array.isArray(raw.also) ? [...new Set(raw.also.filter((a): a is string => typeof a === 'string' && a !== '' && a !== screenId))] : [];
      const note = typeof raw.note === 'string' ? raw.note : '';
      const noteBy = isObject(raw.noteBy) ? Object.entries(raw.noteBy).filter((e): e is [string, string] => e[0] !== '' && typeof e[1] === 'string' && e[1].trim() !== '') : [];
      return [
        {
          id: screenId,
          name: str(raw.name),
          status: SCREEN_STATUSES.includes(raw.status as ScreenStatus) ? (raw.status as ScreenStatus) : 'new',
          // Global screens have no children; a tree deeper than any real product is cut.
          children: global || depth > 40 ? [] : screens(raw.children, depth + 1, false),
          ...(personaIds.length ? { personaIds } : {}),
          ...(links.length ? { links } : {}),
          ...(extras.length ? { extras } : {}),
          ...(raw.kind === 'modal' ? { kind: 'modal' as const } : {}),
          ...(note.trim() ? { note } : {}),
          ...(noteBy.length ? { noteBy: Object.fromEntries(noteBy) } : {}),
          ...(also.length ? { also } : {}),
        },
      ];
    });
  const presentAs = Array.isArray(input.presentAs) ? [...new Set(input.presentAs.filter((p): p is string => typeof p === 'string' && p !== ''))] : [];
  const draft = typeof input.draft === 'string' && input.draft.trim() ? input.draft : '';
  return { roots: screens(input.roots, 0, false), globals: screens(input.globals, 0, true), ...(presentAs.length ? { presentAs } : {}), ...(draft ? { draft } : {}) };
}

const DIRS: RelationDir[] = ['to', 'both', 'none'];
const DASHES: RelationDash[] = ['solid', 'dashed', 'dotted', 'dashdot'];
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);

/** Persona links; relations between personas that aren't on the page, or of no known kind, are dropped. */
function parsePersonaLinks(input: unknown): PersonaLinks {
  if (!isObject(input)) throw new ProjectFileError('invalid');
  const list = (v: unknown) => (Array.isArray(v) ? v : []).filter(isObject);
  const seen = new Set<string>();
  const locals: LocalPersona[] = list(input.locals).flatMap((l) =>
    typeof l.id === 'string' && l.id ? [{ id: l.id, name: str(l.name), role: str(l.role), color: typeof l.color === 'string' && /^#[0-9a-f]{6}$/i.test(l.color) ? l.color.toUpperCase() : '#2F55D4', ...(l.system === true ? { system: true } : {}) }] : [],
  );
  const localIds = new Set(locals.map((l) => l.id));
  const nodes: PersonaNode[] = list(input.nodes).flatMap((n) => {
    const ref = isObject(n.ref) ? n.ref : null;
    if (!ref || (ref.kind !== 'persona' && ref.kind !== 'sheet' && ref.kind !== 'local') || typeof ref.id !== 'string' || !ref.id) return [];
    if (ref.kind === 'local' && !localIds.has(ref.id)) return [];
    const key = `${ref.kind}:${ref.id}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ id: id(n.id), ref: { kind: ref.kind, id: ref.id }, x: num(n.x), y: num(n.y) }];
  });
  const types: RelationType[] = list(input.types).map((t) => ({
    id: id(t.id),
    name: str(t.name),
    color: typeof t.color === 'string' && /^#[0-9a-f]{6}$/i.test(t.color) ? t.color.toUpperCase() : '#3A3F4A',
    dash: DASHES.includes(t.dash as RelationDash) ? (t.dash as RelationDash) : 'solid',
    dir: DIRS.includes(t.dir as RelationDir) ? (t.dir as RelationDir) : 'to',
  }));
  const nodeIds = new Set(nodes.map((n) => n.id));
  const typeIds = new Set(types.map((t) => t.id));
  const relations: Relation[] = list(input.relations).flatMap((r) => {
    if (typeof r.from !== 'string' || typeof r.to !== 'string' || r.from === r.to || !nodeIds.has(r.from) || !nodeIds.has(r.to)) return [];
    if (typeof r.type !== 'string' || !typeIds.has(r.type)) return [];
    const strength = r.strength === 1 || r.strength === 3 ? r.strength : undefined;
    const label = str(r.label);
    return [
      {
        id: id(r.id),
        from: r.from,
        to: r.to,
        type: r.type,
        dir: DIRS.includes(r.dir as RelationDir) ? (r.dir as RelationDir) : 'to',
        ...(label ? { label } : {}),
        ...(strength ? { strength } : {}),
      },
    ];
  });
  const zones = list(input.zones).map((z) => ({ id: id(z.id), title: str(z.title), x: num(z.x), y: num(z.y), w: Math.max(160, num(z.w)), h: Math.max(80, num(z.h)) }));
  // A page's own persona lives as long as its card.
  const kept = locals.filter((l) => nodes.some((n) => n.ref.kind === 'local' && n.ref.id === l.id));
  return { nodes, zones, relations, types, ...(kept.length ? { locals: kept } : {}) };
}
