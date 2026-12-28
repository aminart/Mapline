// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { create } from 'zustand';
import type { Blueprint, BoxKey, BoxStyle, Flow, Id, PersonaLinks, PersonaSheet, Project, Sitemap } from './model/types';
import { uid } from './model/ops';
import { parse } from './model/serialize';
import { findDoc, firstDocId, flowOf, missionMapOf, personaLinksOf, projectFromMap, sheetOf, sitemapOf, updateFlow, updateMap, updatePersonaLinks, updateSheet, updateSitemap } from './model/project';
import { applyTheme, initialTheme, type ThemePref } from './lib/appTheme';
import { initialLang, rememberLang, translate, type Lang, type MessageKey } from './i18n';
import { readSession, writeSession } from './lib/session';
import { withLinksKept } from './model/links';

const HISTORY_LIMIT = 200;
/** Edits with the same coalesce key closer than this form one undo step. */
const COALESCE_MS = 1000;
const SESSION_KEY = 'missionmap:session';
/** Single-project autosave from version 0.1. */
const LEGACY_AUTOSAVE_KEY = 'missionmap:autosave';

export type Tool = 'select' | 'link';

/** Everything that belongs to one open project. */
interface DocState {
  project: Project;
  /** The project's document shown in this tab. */
  docId: Id;
  past: Project[];
  future: Project[];
  lastCoalesce: { key: string; at: number } | null;
  sel: BoxKey | null;
  zoom: number;
  filePath: string | null;
  dirty: boolean;
}

export interface Tab extends DocState {
  id: string;
}

/**
 * The active project's state lives at the top level, so components read
 * `project`, `sel`… directly (the mission map through useMap); `tabs` holds
 * every open project, and the active one's entry is brought up to date
 * whenever tabs are switched or saved.
 */
interface State extends DocState {
  tabs: Tab[];
  activeId: string | null;
  lang: Lang;
  /** Light, dark, or as the system is set. */
  theme: ThemePref;
  /** Box to focus once it is mounted (after creating it). */
  pendingFocus: BoxKey | null;
  /**
   * Several boxes of one kind selected together (Shift or Cmd/Ctrl + click),
   * `sel` being the last one picked; see selectedKeys.
   */
  multi: BoxKey[];
  tool: Tool;
  linkFrom: Id | null;
  newProjectOpen: boolean;
  exportOpen: boolean;
  /** Lower-cased tags: cards without any of them are dimmed. */
  tagFilter: string[];
  /** Presentation mode: null when off, -1 for the overview, else a step index. */
  presentStep: number | null;
  /** Sheet shown in the side panel over the mission map. */
  sheetPreview: Id | null;
  /** The side panel listing every note of the project. */
  commentsOpen: boolean;
  /** The draft panel beside a sitemap. */
  draftOpen: boolean;
  /** New sheet dialog: closed, or open with a persona (of the map `mapDocId`) already picked, or none. */
  newSheet: { personaId: Id | null; mapDocId?: Id } | null;
  newFlowOpen: boolean;
  newMapOpen: boolean;
  /** Something slow under way (an image import, an export): shown as a spinner. */
  busy: string | null;
  /** On a target state: show what changed since its current state. */
  compare: boolean;
  /** While comparing a flow: unchanged cards and arrows fade. */
  compareFocus: boolean;
  /** While comparing a flow: its current state in a pane above, or its removed cards over the target. */
  compareView: 'split' | 'merged';
  /** Sitemaps: shown as a tree or as a list. */
  sitemapView: 'tree' | 'list';
  /** Sitemaps: screens not matching it are dimmed; see SitemapFilter. */
  sitemapFilter: string;
  /** Sitemaps: screens whose name or expected content don't hold it are dimmed too. */
  sitemapSearch: string;
  /** Sitemaps: seen as this persona (« Voir comme »); null: every persona. */
  sitemapAs: Id | null;
  /** Sitemaps, seen as a persona: what it doesn't reach is dimmed, or hidden. Presenting and exports always hide it. */
  sitemapAsMode: 'dim' | 'hide';
  /** Maps: the persona followed (« Voir comme »); null: everyone. Not kept in the file. */
  mapAs: Id | null;
  /** Maps, following a persona: the other rows dimmed, or hidden. Presenting and exports always hide them. */
  mapAsMode: 'dim' | 'hide';
  /** Maps, following a persona: the others' cards tied to theirs by an arrow stay. */
  mapAsRelays: boolean;
  /** Maps, following a persona: steps without them are folded. */
  mapAsFold: boolean;
  /** Maps, by document: the personas presenting goes through, one after the other. Not kept in the file. */
  mapPresentAs: Record<Id, Id[]>;
  /** Sitemaps and maps: an export under way, which hides what the persona seen as doesn't reach. */
  exporting: boolean;
  /** Sitemaps: screens whose children are hidden, while the app runs. */
  folded: Record<Id, true>;
  /** Persona links: personas where placed, or in circles around one. */
  plinksView: 'network' | 'circles';
  /** Persona links: the node the circles are centred on (null: the one with most relations). */
  plinksCenter: Id | null;
  /** Persona links: kinds of relation not shown. */
  plinksHidden: Id[];
  plinksZones: boolean;
  /** Persona links: relations suggested by the steps two personas share in the maps. */
  plinksSuggest: boolean;
  /** Persona links: the kind of the next relation drawn. */
  plinksType: Id | null;

  /** Changes the mission map shown, as one undo step (or merged into the last with the same `coalesce`). */
  apply: (fn: (map: Blueprint) => Blueprint, opts?: { coalesce?: string }) => void;
  /** Changes the project as a whole: its title, its list of documents. */
  applyProject: (fn: (project: Project) => Project, opts?: { coalesce?: string }) => void;
  /** Changes the persona sheet shown. */
  applySheet: (fn: (sheet: PersonaSheet) => PersonaSheet, opts?: { coalesce?: string }) => void;
  /** Changes the flow shown. */
  applyFlow: (fn: (flow: Flow) => Flow, opts?: { coalesce?: string }) => void;
  /** Changes the sitemap shown. */
  applySitemap: (fn: (sitemap: Sitemap) => Sitemap, opts?: { coalesce?: string }) => void;
  setSitemapView: (view: 'tree' | 'list') => void;
  setSitemapFilter: (filter: string) => void;
  setSitemapSearch: (search: string) => void;
  setSitemapAs: (as: Id | null, mode?: 'dim' | 'hide') => void;
  /** Follows a persona on the maps, or everyone again (null). */
  setMapAs: (as: Id | null, mode?: 'dim' | 'hide') => void;
  setMapAsRelays: (relays: boolean) => void;
  setMapAsFold: (fold: boolean) => void;
  setMapPresentAs: (docId: Id, personas: Id[]) => void;
  /** Hides or shows the screens under `id`. */
  setFolded: (id: Id, folded: boolean) => void;
  setAllFolded: (ids: Id[]) => void;
  /** Changes the persona links page shown. */
  applyPersonaLinks: (fn: (links: PersonaLinks) => PersonaLinks, opts?: { coalesce?: string }) => void;
  setPlinks: (patch: Partial<Pick<State, 'plinksView' | 'plinksCenter' | 'plinksHidden' | 'plinksZones' | 'plinksSuggest' | 'plinksType'>>) => void;
  /** Shows another document of the project. */
  setDoc: (docId: Id) => void;
  setSheetPreview: (docId: Id | null) => void;
  setCommentsOpen: (open: boolean) => void;
  setDraftOpen: (open: boolean) => void;
  setNewSheet: (open: { personaId: Id | null; mapDocId?: Id } | null) => void;
  setNewFlowOpen: (open: boolean) => void;
  setNewMapOpen: (open: boolean) => void;
  setBusy: (busy: string | null) => void;
  setCompare: (compare: boolean) => void;
  setCompareFocus: (compareFocus: boolean) => void;
  setCompareView: (compareView: 'split' | 'merged') => void;
  /** Presentation: shows `step` (-1: the whole document) of another document. */
  presentAt: (docId: Id, step: number) => void;
  undo: () => void;
  redo: () => void;
  openTab: (project: Project, filePath: string | null, dirty?: boolean) => void;
  switchTab: (id: string) => void;
  closeTab: (id: string) => void;
  /** When the active project was last saved, for the Save button's feedback. */
  savedAt: number;
  markSaved: (filePath: string | null) => void;
  select: (key: BoxKey | null) => void;
  /** Adds the box to the selection, or takes it out (Shift or Cmd/Ctrl + click). */
  toggleSelect: (key: BoxKey) => void;
  /** Selects these boxes together, the last one as `sel`. */
  selectMany: (keys: BoxKey[]) => void;
  focusLater: (key: BoxKey) => void;
  setTool: (tool: Tool) => void;
  setLinkFrom: (id: Id | null) => void;
  setZoom: (zoom: number) => void;
  setLang: (lang: Lang) => void;
  setTheme: (theme: ThemePref) => void;
  setNewProjectOpen: (open: boolean) => void;
  setExportOpen: (open: boolean) => void;
  toggleTagFilter: (tag: string) => void;
  clearTagFilter: () => void;
  setPresentStep: (step: number | null) => void;
}

function fresh(project: Project, filePath: string | null, dirty = false): DocState {
  return { project, docId: firstDocId(project), past: [], future: [], lastCoalesce: null, sel: null, zoom: 1, filePath, dirty };
}

function pick(s: DocState): DocState {
  const { project, docId, past, future, lastCoalesce, sel, zoom, filePath, dirty } = s;
  return { project, docId, past, future, lastCoalesce, sel, zoom, filePath, dirty };
}

/** Placeholder while no project is open; never shown. */
const EMPTY_MAP: Blueprint = {
  objective: '', phases: [], steps: [], personas: [],
  activities: {}, scenes: {}, links: [], dividers: [], tagColors: {}, styles: {}, storyboard: false,
  textRows: [],
};
const emptyProject = projectFromMap('', EMPTY_MAP);

/** The mission map shown (an empty one when the document isn't a mission map). */
export function activeMap(s: DocState): Blueprint {
  return missionMapOf(s.project, s.docId)?.map ?? EMPTY_MAP;
}

/** The persona sheet shown, if the document is one. */
export function activeSheet(s: DocState): PersonaSheet | undefined {
  return sheetOf(s.project, s.docId)?.sheet;
}

/** The flow shown, if the document is one. */
export function activeFlow(s: DocState): Flow | undefined {
  return flowOf(s.project, s.docId)?.flow;
}

/** The sitemap shown, if the document is one. */
export function activeSitemap(s: DocState): Sitemap | undefined {
  return sitemapOf(s.project, s.docId)?.sitemap;
}

/** The persona links page shown, if the document is one. */
export function activePersonaLinks(s: DocState): PersonaLinks | undefined {
  return personaLinksOf(s.project, s.docId)?.links;
}

/** Box styles of the document shown. */
export function activeStyles(s: DocState): Record<string, BoxStyle> {
  return activeSheet(s)?.styles ?? activeFlow(s)?.styles ?? activeMap(s).styles;
}

const boxKind = (key: BoxKey) => key.split(':')[0];

/**
 * Every selected box: the ones picked together, or just `sel`. The group
 * only counts while it holds `sel`, so selecting anything else drops it.
 */
export function selectedKeys(s: { sel: BoxKey | null; multi: BoxKey[] }): BoxKey[] {
  if (!s.sel) return [];
  return s.multi.includes(s.sel) ? s.multi : [s.sel];
}

/** Whether the box `key` is selected, alone or with others. */
export function isSelected(s: { sel: BoxKey | null; multi: BoxKey[] }, key: BoxKey): boolean {
  return s.sel === key || (s.multi.includes(key) && s.multi.includes(s.sel ?? ''));
}

/** Reads from the mission map shown; re-renders when the selected part changes. */
export function useMap<T>(selector: (map: Blueprint) => T): T {
  return useStore((s) => selector(activeMap(s)));
}

/** The document to show after the project changed under it (undo, redo). */
function keptDocId(project: Project, docId: Id): Id {
  return findDoc(project, docId) ? docId : firstDocId(project);
}

/** Tabs with the active one refreshed from the top-level state. */
export function syncedTabs(s: State): Tab[] {
  return s.tabs.map((t) => (t.id === s.activeId ? { ...pick(s), id: t.id } : t));
}

interface SavedSession {
  active: number;
  /** `doc` in sessions saved before 0.10. */
  tabs: { project?: unknown; doc?: unknown; filePath: string | null; dirty: boolean }[];
}

/** The tabs of a session saved in local storage, before 1.3.1, or by the first versions. */
function legacyTabs(): { tabs: Tab[]; active: number } {
  try {
    const session = localStorage.getItem(SESSION_KEY);
    if (session) {
      const saved = JSON.parse(session) as SavedSession;
      const tabs: Tab[] = [];
      for (const t of saved.tabs) {
        try {
          tabs.push({ ...fresh(parse(JSON.stringify(t.project ?? t.doc)), t.filePath, t.dirty), id: uid() });
        } catch {
          // Skip a damaged entry, keep the others.
        }
      }
      return { tabs, active: Math.min(Math.max(0, saved.active), tabs.length - 1) };
    }
    const legacy = localStorage.getItem(LEGACY_AUTOSAVE_KEY);
    if (legacy) return { tabs: [{ ...fresh(parse(legacy), null, true), id: uid() }], active: 0 };
  } catch {
    // Unreadable session: start with no project open.
  }
  return { tabs: [], active: -1 };
}

/** The tabs of the saved session: IndexedDB first, else local storage. */
async function savedTabs(): Promise<{ tabs: Tab[]; active: number }> {
  const saved = await readSession();
  if (!saved) return legacyTabs();
  const tabs: Tab[] = [];
  for (const t of saved.index.tabs) {
    try {
      const tab: Tab = { ...fresh(parse(JSON.stringify(saved.projects.get(t.key))), t.filePath, t.dirty), id: t.key };
      tabs.push(tab);
      // Read back as saved: only a change writes it again.
      written.set(tab.id, tab.project);
    } catch {
      // Skip a damaged entry, keep the others.
    }
  }
  return { tabs, active: Math.min(Math.max(0, saved.index.active), tabs.length - 1) };
}

/** The project last written for each tab, so unchanged ones aren't written again. */
const written = new Map<string, Project>();
/** Saving waits until the saved session has been read, so it never writes over it. */
let restored = false;

export const useStore = create<State>((set, get) => ({
  // Filled by restoreSession, before the app is first drawn.
  ...fresh(emptyProject, null),
  tabs: [],
  activeId: null,
  lang: initialLang(),
  theme: initialTheme(),
  pendingFocus: null,
  multi: [],
  tool: 'select',
  linkFrom: null,
  newProjectOpen: false,
  exportOpen: false,
  tagFilter: [],
  presentStep: null,
  sheetPreview: null,
  commentsOpen: false,
  draftOpen: false,
  newSheet: null,
  newFlowOpen: false,
  newMapOpen: false,
  busy: null,
  compare: true,
  compareFocus: false,
  compareView: 'split',
  sitemapView: 'tree',
  sitemapFilter: 'all',
  sitemapSearch: '',
  sitemapAs: null,
  sitemapAsMode: 'dim',
  mapAs: null,
  mapAsMode: 'dim',
  mapAsRelays: true,
  mapAsFold: false,
  mapPresentAs: {},
  exporting: false,
  folded: {},
  plinksView: 'network',
  plinksCenter: null,
  plinksHidden: [],
  plinksZones: true,
  plinksSuggest: false,
  plinksType: null,

  apply: (fn, opts) => {
    const { docId, applyProject } = get();
    // A step, a phase or a persona removed takes the links to it along.
    applyProject((project) => withLinksKept(project, (p) => updateMap(p, docId, fn)), opts);
  },

  applySheet: (fn, opts) => {
    const { docId, applyProject } = get();
    applyProject((project) => updateSheet(project, docId, fn), opts);
  },

  applyFlow: (fn, opts) => {
    const { docId, applyProject } = get();
    applyProject((project) => updateFlow(project, docId, fn), opts);
  },

  applySitemap: (fn, opts) => {
    const { docId, applyProject } = get();
    applyProject((project) => updateSitemap(project, docId, fn), opts);
  },
  applyPersonaLinks: (fn, opts) => {
    const { docId, applyProject } = get();
    applyProject((project) => updatePersonaLinks(project, docId, fn), opts);
  },
  setPlinks: (patch) => set(patch),
  setSitemapView: (sitemapView) => set({ sitemapView }),
  setSitemapFilter: (sitemapFilter) => set({ sitemapFilter }),
  setSitemapSearch: (sitemapSearch) => set({ sitemapSearch }),
  setSitemapAs: (sitemapAs, sitemapAsMode) => set(sitemapAsMode ? { sitemapAs, sitemapAsMode } : { sitemapAs }),
  setMapAs: (mapAs, mode) => {
    // Hiding rows folds the steps left empty, dimming them doesn't, until chosen otherwise.
    const modes = mode && mode !== get().mapAsMode ? { mapAsMode: mode, mapAsFold: mode === 'hide' } : {};
    // Nothing stays selected out of sight: Suppr would delete it.
    set({ mapAs, ...modes, sel: null, multi: [], linkFrom: null });
  },
  setMapAsRelays: (mapAsRelays) => set({ mapAsRelays, sel: null, multi: [], linkFrom: null }),
  setMapAsFold: (mapAsFold) => set({ mapAsFold, sel: null, multi: [], linkFrom: null }),
  setMapPresentAs: (docId, personas) => set({ mapPresentAs: { ...get().mapPresentAs, [docId]: personas } }),
  setFolded: (id, folded) => {
    const current = get().folded;
    if (Boolean(current[id]) === folded) return;
    const next = { ...current };
    if (folded) next[id] = true;
    else delete next[id];
    set({ folded: next });
  },
  setAllFolded: (ids) => set({ folded: Object.fromEntries(ids.map((id) => [id, true as const])) }),

  setDoc: (docId) => {
    const s = get();
    if (docId === s.docId || !findDoc(s.project, docId)) return;
    set({ docId, sel: null, tool: 'select', linkFrom: null, pendingFocus: null, presentStep: null, sheetPreview: null, tagFilter: [], sitemapFilter: 'all', sitemapSearch: '', plinksCenter: null });
  },
  // The sheet preview and the comments panel share the side of the window.
  setSheetPreview: (sheetPreview) => set(sheetPreview ? { sheetPreview, commentsOpen: false, draftOpen: false } : { sheetPreview }),
  setCommentsOpen: (commentsOpen) => set(commentsOpen ? { commentsOpen, sheetPreview: null, draftOpen: false } : { commentsOpen }),
  setDraftOpen: (draftOpen) => set(draftOpen ? { draftOpen, sheetPreview: null, commentsOpen: false } : { draftOpen }),
  setNewSheet: (newSheet) => set({ newSheet }),
  setNewFlowOpen: (newFlowOpen) => set({ newFlowOpen }),
  setNewMapOpen: (newMapOpen) => set({ newMapOpen }),
  setBusy: (busy) => set({ busy }),
  setCompare: (compare) => set({ compare }),
  setCompareFocus: (compareFocus) => set({ compareFocus }),
  setCompareView: (compareView) => set({ compareView }),
  presentAt: (docId, step) => {
    if (!findDoc(get().project, docId)) return;
    set({ docId, presentStep: step, sel: null, linkFrom: null, sheetPreview: null, tagFilter: [] });
  },

  applyProject: (fn, opts) => {
    const { project, past, lastCoalesce, activeId, docId } = get();
    if (!activeId) return;
    const next = fn(project);
    if (next === project) return;
    // The document shown may have just been removed.
    const shown = keptDocId(next, docId);
    if (shown !== docId) set({ docId: shown, sel: null, sheetPreview: null });
    const now = Date.now();
    const coalesce =
      opts?.coalesce !== undefined &&
      lastCoalesce?.key === opts.coalesce &&
      now - lastCoalesce.at < COALESCE_MS;
    set({
      project: next,
      past: coalesce ? past : past.concat([project]).slice(-HISTORY_LIMIT),
      future: [],
      lastCoalesce: opts?.coalesce !== undefined ? { key: opts.coalesce, at: now } : null,
      dirty: true,
    });
  },

  undo: () => {
    const { past, future, project, docId } = get();
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    set({
      project: previous,
      docId: keptDocId(previous, docId),
      past: past.slice(0, -1),
      future: [project].concat(future),
      lastCoalesce: null,
      linkFrom: null,
      dirty: true,
    });
  },

  redo: () => {
    const { past, future, project, docId } = get();
    if (future.length === 0) return;
    set({
      project: future[0],
      docId: keptDocId(future[0], docId),
      past: past.concat([project]),
      future: future.slice(1),
      lastCoalesce: null,
      linkFrom: null,
      dirty: true,
    });
  },

  openTab: (project, filePath, dirty = false) => {
    const tab: Tab = { ...fresh(project, filePath, dirty), id: uid() };
    set({ tabs: syncedTabs(get()).concat([tab]), activeId: tab.id, ...pick(tab), tool: 'select', linkFrom: null, sheetPreview: null });
  },

  switchTab: (id) => {
    const s = get();
    if (id === s.activeId) return;
    const tabs = syncedTabs(s);
    const target = tabs.find((t) => t.id === id);
    if (!target) return;
    set({ tabs, activeId: id, ...pick(target), tool: 'select', linkFrom: null, pendingFocus: null, sheetPreview: null });
  },

  closeTab: (id) => {
    const s = get();
    const tabs = syncedTabs(s);
    const index = tabs.findIndex((t) => t.id === id);
    if (index < 0) return;
    const rest = tabs.filter((t) => t.id !== id);
    if (id !== s.activeId) {
      set({ tabs: rest });
      return;
    }
    const next = rest[Math.min(index, rest.length - 1)];
    set({
      tabs: rest,
      activeId: next?.id ?? null,
      ...(next ? pick(next) : fresh(emptyProject, null)),
      tool: 'select',
      linkFrom: null,
      pendingFocus: null,
      sheetPreview: null,
    });
  },

  savedAt: 0,
  markSaved: (filePath) => set({ filePath, dirty: false, savedAt: Date.now() }),
  select: (key) => {
    const s = get();
    if (s.sel !== key || s.multi.length) set({ sel: key, multi: [] });
  },
  toggleSelect: (key) => {
    const kind = boxKind(key);
    let keys = selectedKeys(get());
    // One kind at a time: cards, steps, phases or flow cards.
    if (keys.some((k) => boxKind(k) !== kind)) keys = [];
    keys = keys.includes(key) ? keys.filter((k) => k !== key) : keys.concat([key]);
    get().selectMany(keys);
  },
  selectMany: (keys) => set({ sel: keys[keys.length - 1] ?? null, multi: keys.length > 1 ? keys : [] }),
  focusLater: (key) => set({ pendingFocus: key, sel: key, multi: [] }),
  setTool: (tool) => set({ tool, linkFrom: null }),
  setLinkFrom: (linkFrom) => set({ linkFrom }),
  setZoom: (zoom) => set({ zoom: Math.min(2, Math.max(0.3, Math.round(zoom * 100) / 100)) }),
  setLang: (lang) => {
    rememberLang(lang);
    document.documentElement.lang = lang;
    set({ lang });
  },
  setTheme: (theme) => {
    applyTheme(theme, true);
    set({ theme });
  },
  setNewProjectOpen: (newProjectOpen) => set({ newProjectOpen }),
  setExportOpen: (exportOpen) => set({ exportOpen }),
  toggleTagFilter: (tag) => {
    const key = tag.toLowerCase();
    const f = get().tagFilter;
    set({ tagFilter: f.includes(key) ? f.filter((x) => x !== key) : f.concat([key]) });
  },
  clearTagFilter: () => set({ tagFilter: [] }),
  setPresentStep: (presentStep) => set({ presentStep }),
}));

/** Translation for the current language, for use outside components. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(useStore.getState().lang, key, vars);
}

/** Translation hook: re-renders when the language changes. */
export function useT() {
  const lang = useStore((s) => s.lang);
  return (key: MessageKey, vars?: Record<string, string | number>) => translate(lang, key, vars);
}

/** Opens the projects of the last session, before the app is first drawn. */
export async function restoreSession(): Promise<void> {
  const { tabs, active } = await savedTabs();
  const first = tabs[active];
  if (first) useStore.setState({ ...pick(first), tabs, activeId: first.id });
  restored = true;
}

/**
 * Writes the recovery copy of the open projects now: the projects changed
 * since the last write, and the list of tabs.
 */
export async function saveSession(): Promise<void> {
  if (!restored) return;
  const s = useStore.getState();
  const tabs = syncedTabs(s);
  const changed = new Map<string, unknown>();
  for (const t of tabs) if (written.get(t.id) !== t.project) changed.set(t.id, t.project);
  const index = { active: tabs.findIndex((t) => t.id === s.activeId), tabs: tabs.map((t) => ({ key: t.id, filePath: t.filePath, dirty: t.dirty })) };
  if (await writeSession(index, changed)) {
    for (const t of tabs) written.set(t.id, t.project);
    for (const id of [...written.keys()]) if (!tabs.some((t) => t.id === id)) written.delete(id);
    try {
      // The copy in local storage, from before 1.3.1, is no longer needed.
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(LEGACY_AUTOSAVE_KEY);
    } catch {
      // Nothing to clean up.
    }
    return;
  }
  // No IndexedDB: local storage, as before.
  const session: SavedSession = {
    active: index.active,
    tabs: tabs.map((t) => ({ project: t.project, filePath: t.filePath, dirty: t.dirty })),
  };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    localStorage.removeItem(LEGACY_AUTOSAVE_KEY);
  } catch {
    // Storage full or unavailable: the project files are the source of truth anyway.
  }
}

// Keep a recovery copy of every open project.
let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
useStore.subscribe((state, prev) => {
  if (state.project === prev.project && state.tabs === prev.tabs && state.activeId === prev.activeId && state.dirty === prev.dirty) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => void saveSession(), 500);
});
