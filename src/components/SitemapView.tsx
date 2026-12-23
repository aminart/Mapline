// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { activeSitemap, isSelected, selectedKeys, useStore, useT } from '../store';
import { isSingular } from '../i18n';
import * as sm from '../model/sitemap';
import { CARD_W, layoutTree, type Branch, type CardBox } from '../model/sitemapLayout';
import type { BranchArea } from '../lib/exportPdf';
import { shownAs, sitemapPersonas, sitemapPlan, type SitemapPersona } from '../model/sitemapPersonas';
import type { Id, Project, Screen, ScreenExtraKind, ScreenLink, Sitemap } from '../model/types';
import { boardRef } from './Board';
import { startDrag, useDropTarget } from './dnd';
import { useFitText } from './useFitText';
import { useFocusKey } from './useFocusKey';
import { GripIcon, PlusIcon, CloseIcon } from './Icons';
import { docLabel } from '../actions';
import { cls } from './cls';

/** Width of the column on the left naming each level and its count. */
export const RAIL_W = 104;

/** A link resolved against the project: what it points to, or null once that is gone. */
export function resolveScreenLink(project: Project, link: ScreenLink): { label: string; where: string } | null {
  const doc = project.docs.find((d) => d.id === link.docId);
  if (!doc) return null;
  if (link.kind === 'node' && doc.kind === 'flow') {
    const node = doc.flow.nodes.find((n) => n.id === link.id);
    return node ? { label: node.text.trim() || '…', where: docLabel(project, doc.id) } : null;
  }
  if (link.kind === 'step' && doc.kind === 'mission-map') {
    const i = doc.map.steps.findIndex((s) => s.id === link.id);
    return i >= 0 ? { label: `${i + 1} · ${doc.map.steps[i].title.trim() || '…'}`, where: docLabel(project, doc.id) } : null;
  }
  return null;
}

/** The links of a screen that still point to something. */
export function liveLinks(project: Project, screen: Screen): ScreenLink[] {
  return (screen.links ?? []).filter((l) => resolveScreenLink(project, l) !== null);
}

/** Whether a screen passes the filter of the toolbar. */
/** Lower case, without accents: « rendez » finds « Rendez-vous », « ecran » finds « Écran ». */
export const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** The filter and the search: a screen matches when it fits both. */
export function screenMatches(project: Project, sitemap: Sitemap, screen: Screen, filter: string, search = ''): boolean {
  const q = fold(search);
  if (q && !fold(`${screen.name} ${screen.note ?? ''}`).includes(q)) return false;
  if (filter === 'all') return true;
  if (filter === 'new' || filter === 'redo' || filter === 'existing') return screen.status === filter;
  const links = liveLinks(project, screen);
  if (filter === 'flow') return links.some((l) => l.kind === 'node');
  if (filter === 'map') return links.some((l) => l.kind === 'step');
  if (filter === 'none') return links.length === 0;
  if (filter === 'extras') return (screen.extras?.length ?? 0) > 0;
  if (filter === 'modal') return sm.isModal(screen);
  if (filter.startsWith('persona:')) return sm.screenPersonas(sitemap, screen.id).ids.includes(filter.slice('persona:'.length));
  return true;
}

/** How the sitemap is shown: as whom, and the tree that persona sees (with the screens it only passes through). */
export interface Shown {
  as: Id | null;
  persona: SitemapPersona | null;
  hide: boolean;
  /** The sitemap drawn: the whole one, or what the persona reaches when hidden. */
  sitemap: Sitemap;
  ghosts: Set<Id>;
  /** The counts: for the persona seen as, else for everyone. */
  stats: sm.SitemapStats;
}

const NO_GHOSTS = new Set<Id>();

export function useShown(sitemap: Sitemap | undefined): Shown | null {
  const project = useStore((s) => s.project);
  const presentStep = useStore((s) => s.presentStep);
  const folded = useStore((s) => s.folded);
  const sitemapAs = useStore((s) => s.sitemapAs);
  const sitemapAsMode = useStore((s) => s.sitemapAsMode);
  const sitemapExporting = useStore((s) => s.sitemapExporting);
  return useMemo(() => {
    if (!sitemap) return null;
    const { as, hide } = shownAs(project, sitemap, { presentStep, folded, sitemapAs, sitemapAsMode, sitemapExporting });
    const persona = as ? (sitemapPersonas(project).find((p) => p.id === as) ?? null) : null;
    if (!as) return { as, persona, hide, sitemap, ghosts: NO_GHOSTS, stats: sm.sitemapStats(sitemap) };
    const view = sm.viewAs(sitemap, as);
    const stats = sm.sitemapStats(view.sitemap, view.ghosts);
    return hide ? { as, persona, hide, sitemap: view.sitemap, ghosts: view.ghosts, stats } : { as, persona, hide, sitemap, ghosts: NO_GHOSTS, stats };
  }, [project, sitemap, presentStep, folded, sitemapAs, sitemapAsMode, sitemapExporting]);
}

/** The draft beside a sitemap, in the right-hand panel: screens to add, things to change. Never exported. */
export function SitemapDraftPanel() {
  const t = useT();
  const sitemap = useStore((s) => activeSitemap(s));
  const applySitemap = useStore((s) => s.applySitemap);
  const setDraftOpen = useStore((s) => s.setDraftOpen);
  if (!sitemap) return null;
  return (
    <aside className="sheet-preview sitemap-draft-panel" aria-label={t('sitemap.draft')}>
      <div className="sheet-preview-head">
        <span className="eyebrow">{t('sitemap.draft')}</span>
        <button className="icon-btn" aria-label={t('sitemap.draftClose')} title={t('sitemap.draftClose')} onClick={() => setDraftOpen(false)}>
          <CloseIcon size={13} />
        </button>
      </div>
      <textarea
        className="text-field sitemap-draft-field"
        aria-label={t('sitemap.draft')}
        placeholder={t('sitemap.draftPlaceholder')}
        autoFocus
        value={sitemap.draft ?? ''}
        onChange={(e) => {
          const draft = e.target.value;
          applySitemap((m) => sm.setSitemapDraft(m, draft), { coalesce: 'sitemap-draft' });
        }}
      />
      <p className="muted-sm">{t('sitemap.draftHint')}</p>
    </aside>
  );
}

/** A sitemap: the counts for the estimate, the tree (or the list), the global screens. */
export function SitemapView() {
  const zoom = useStore((s) => s.zoom);
  const full = useStore((s) => activeSitemap(s));
  const presenting = useStore((s) => s.presentStep !== null);
  // Presenting shows the tree, branch by branch.
  const view = useStore((s) => (s.presentStep !== null ? 'tree' : s.sitemapView));
  const shown = useShown(full);
  const focus = usePresentFocus(full, shown);
  useDeleteKey();
  if (!full || !shown) return null;
  const sitemap = shown.sitemap;
  return (
    <div className="board-zoom" style={{ zoom } as CSSProperties}>
      <div
        className={cls('sitemap-doc', presenting && 'is-presenting', focus && 'has-focus', focus === 'globals' && 'focus-globals', shown.as && 'is-seen-as')}
        style={shown.persona ? ({ '--as-color': shown.persona.color } as CSSProperties) : undefined}
        ref={boardRef}
      >
        <SitemapSummary full={full} shown={shown} />
        {view === 'tree' ? (
          <>
            <SitemapTree sitemap={sitemap} shown={shown} focus={focus instanceof Set ? focus : null} />
            <GlobalScreens sitemap={sitemap} shown={shown} />
          </>
        ) : (
          <SitemapList sitemap={sitemap} shown={shown} />
        )}
      </div>
    </div>
  );
}

/**
 * While presenting a sitemap, what stands out: the screens of the branch
 * shown, or the global screens; null on the overview.
 */
function usePresentFocus(sitemap: Sitemap | undefined, shown: Shown | null): Set<Id> | 'globals' | null {
  const step = useStore((s) => s.presentStep);
  const folded = useStore((s) => s.folded);
  const project = useStore((s) => s.project);
  const as = useStore((s) => s.sitemapAs);
  if (!sitemap || !shown || step === null || step < 0) return null;
  const part = sitemapPlan(project, sitemap, folded, as)[step];
  if (!part || part.kind === 'overview') return null;
  return part.kind === 'globals' ? 'globals' : sm.branchIds(shown.sitemap, part.id);
}

/** Delete or Backspace removes the selected screens, or the selected dashed arrow, outside a text being typed. */
function useDeleteKey() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const s = useStore.getState();
      if (s.presentStep !== null) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return;
      const also = parseAlsoKey(s.sel);
      if (also) {
        e.preventDefault();
        s.applySitemap((m) => sm.removeAlso(m, also.to, also.from));
        s.select(null);
        return;
      }
      if (!s.sel?.startsWith('screen:')) return;
      e.preventDefault();
      const ids = selectedKeys(s).filter((k) => k.startsWith('screen:')).map((k) => k.slice('screen:'.length));
      s.applySitemap((m) => sm.removeScreens(m, ids));
      s.select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** The counts: every view to plan, per level and status, the modals and messages; per persona when seen as one. */
export function SitemapSummary({ full, shown }: { full: Sitemap; shown: Shown }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const stats = shown.stats;
  const one = (n: number) => isSingular(lang, n);
  const toDo = stats.status.new + stats.status.redo;
  return (
    <div className="sitemap-summary">
      <span className="sitemap-total">
        <strong>{stats.total}</strong> {t(one(stats.total) ? 'sitemap.totalOne' : 'sitemap.total')}
        {shown.persona && (
          <span className="sitemap-as-tag">
            <PersonaDot persona={shown.persona} />
            {t('sitemap.as.for', { name: shown.persona.name || t('doc.unnamed') })}
          </span>
        )}
      </span>
      <span className="sitemap-chips">
        {stats.levels.map((n, i) => (
          <span key={i} className="sitemap-chip">
            {t('sitemap.level', { n: i + 1 })} · <b>{n}</b>
          </span>
        ))}
        <span className="sitemap-chip">
          {t('sitemap.globals')} · <b>{stats.globals}</b>
        </span>
        <span className="sitemap-chip">
          {t('sitemap.extras')} · <b>{stats.extras}</b>
        </span>
      </span>
      <span className="sitemap-chips">
        {sm.SCREEN_STATUSES.map((st) => (
          <span key={st} className={cls('sitemap-chip', `is-${st}`)}>
            {t(`sitemap.status.${st}`)} · <b>{stats.status[st]}</b>
          </span>
        ))}
      </span>
      <span className="sitemap-todo">{t('sitemap.toDo', {
          views: t(one(toDo) ? 'sitemap.viewOne' : 'sitemap.views', { n: toDo }),
          extras: t(one(stats.extrasToDo) ? 'sitemap.extraOne' : 'sitemap.extrasN', { n: stats.extrasToDo }),
        })}</span>
      <PersonaCounts full={full} shown={shown} />
    </div>
  );
}

/** How many views each persona of the sitemap reaches; a click sees the sitemap as it. */
function PersonaCounts({ full, shown }: { full: Sitemap; shown: Shown }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const setAs = useStore((s) => s.setSitemapAs);
  const presenting = useStore((s) => s.presentStep !== null);
  const used = new Set(sm.usedPersonas(full));
  const personas = sitemapPersonas(project).filter((p) => used.has(p.id));
  if (!personas.length || presenting) return null;
  return (
    <span className="sitemap-chips sitemap-persona-counts no-export" role="group" aria-label={t('sitemap.as.counts')}>
      {personas.map((p) => {
        const view = sm.viewAs(full, p.id);
        const n = sm.sitemapStats(view.sitemap, view.ghosts).total;
        const on = shown.as === p.id;
        const name = p.name || t('doc.unnamed');
        return (
          <button key={p.id} className={cls('sitemap-chip sitemap-persona-count', on && 'is-on')} aria-pressed={on} title={on ? t('sitemap.as.everyone') : t('sitemap.as.seeAs', { name })} onClick={() => setAs(on ? null : p.id)}>
            <PersonaDot persona={p} />
            {name} · <b>{n}</b>
          </button>
        );
      })}
    </span>
  );
}

/** A persona's mark: its photo or initial, in its colour; ringed when it has no sheet, square for software. */
export function PersonaDot({ persona, className = 'sitemap-avatar' }: { persona: SitemapPersona; className?: string }) {
  return (
    <span className={cls(className, persona.free && 'is-free', persona.system && 'avatar-system')} style={{ background: persona.color, color: persona.onColor }}>
      {persona.photo ? <img src={persona.photo} alt="" /> : (persona.name || '?').charAt(0).toUpperCase()}
    </span>
  );
}

/** The tree: one row per level, the level's count on the left, connectors between the cards. */
function SitemapTree({ sitemap, shown, focus }: { sitemap: Sitemap; shown: Shown; focus: Set<Id> | null }) {
  const t = useT();
  const folded = useStore((s) => s.folded);
  const applySitemap = useStore((s) => s.applySitemap);
  const focusLater = useStore((s) => s.focusLater);
  // Height each card's content needs, measured once drawn: a level is as tall as its tallest card.
  const [heights, setHeights] = useState<Record<Id, number>>({});
  const onMeasure = useCallback((id: Id, h: number) => setHeights((m) => (Math.abs((m[id] ?? 0) - h) < 1 ? m : { ...m, [id]: h })), []);
  const layout = layoutTree(sitemap.roots, (id) => !!folded[id], heights);
  const stats = shown.stats;
  const byId = new Map(sm.allScreens(sitemap).map((p) => [p.screen.id, p.screen]));
  const add = () => {
    let id: Id | null = null;
    applySitemap((m) => {
      const r = sm.addScreenAfter(m, null);
      id = r.id;
      return r.sitemap;
    });
    if (id) focusLater(`screen:${id}`);
  };
  if (sitemap.roots.length === 0) {
    return (
      <div className="sitemap-empty no-export">
        <button className="add-dashed" onClick={add}>
          <PlusIcon size={12} /> {t('sitemap.addFirst')}
        </button>
      </div>
    );
  }
  // Where each branch is, for the PDF: right of the level column, named.
  const branchArea = (b: Branch): BranchArea => ({ name: byId.get(b.id)?.name ?? '', x0: b.x0 + RAIL_W, x1: b.x1 + RAIL_W, top: b.top, bottom: b.bottom, children: b.children.map(branchArea) });
  return (
    <div className="sitemap-tree" style={{ width: RAIL_W + layout.width + 24, height: layout.height + 24 }} data-branches={JSON.stringify(layout.branches.map(branchArea))}>
      <div className="sitemap-rail" style={{ height: layout.height + 24 }}>
        {layout.levels.map((lv, i) => {
          const n = stats.levels[i] ?? 0;
          return (
            <div key={i} className="sitemap-level" style={{ top: lv.top + lv.height / 2 }}>
              <span className="sitemap-level-name">{t('sitemap.level', { n: i + 1 })}</span>
              <span className="sitemap-level-count">{t(n > 1 ? 'sitemap.views' : 'sitemap.viewOne', { n })}</span>
            </div>
          );
        })}
      </div>
      {layout.segments.map((g, i) => (
        <div key={i} className={cls('sitemap-line', g.w === 0 ? 'is-v' : 'is-h', focus && !focus.has(g.owner) && 'is-out')} style={{ left: RAIL_W + g.x, top: g.y, width: g.w, height: g.h }} />
      ))}
      <AlsoLines sitemap={sitemap} cards={layout.cards} focus={focus} width={RAIL_W + layout.width + 24} height={layout.height + 24} />
      {layout.cards.map((box) => {
        const screen = byId.get(box.id);
        return screen ? <ScreenCard key={box.id} sitemap={sitemap} shown={shown} screen={screen} box={box} onMeasure={onMeasure} out={!!focus && !focus.has(box.id)} /> : null;
      })}
    </div>
  );
}

/** The selection key of the second way to `to` from `from`. */
export function alsoKey(from: Id, to: Id): string {
  return `salso:${encodeURIComponent(from)}:${encodeURIComponent(to)}`;
}

/** The two ends of a selected second way, or null when `sel` is not one. */
export function parseAlsoKey(sel: string | null | undefined): { from: Id; to: Id } | null {
  if (!sel?.startsWith('salso:')) return null;
  const [from, to] = sel.slice('salso:'.length).split(':').map(decodeURIComponent);
  return from && to ? { from, to } : null;
}

/**
 * The second ways to a screen, dashed, from the other screen it can be
 * reached from. Only between screens of the tree that are shown. Each one
 * stands out under the pointer and is picked by a click, to be deleted.
 */
function AlsoLines(props: { sitemap: Sitemap; cards: CardBox[]; focus: Set<Id> | null; width: number; height: number }) {
  const { sitemap, cards, focus, width, height } = props;
  const t = useT();
  const sel = useStore((s) => s.sel);
  const select = useStore((s) => s.select);
  const presenting = useStore((s) => s.presentStep !== null);
  const boxes = new Map(cards.map((c) => [c.id, c]));
  const lines = cards.flatMap((to) => sm.alsoFrom(sitemap, to.id).flatMap((from) => {
    const a = boxes.get(from.id);
    const key = alsoKey(from.id, to.id);
    const title = t('sitemap.alsoArrow', { from: from.name || t('sitemap.untitled'), to: sm.findScreen(sitemap, to.id)?.screen.name || t('sitemap.untitled') });
    return a ? [{ key, title, d: alsoPath(a, to), out: !!focus && !(focus.has(from.id) && focus.has(to.id)) }] : [];
  }));
  if (!lines.length) return null;
  return (
    <svg className="sitemap-also-lines" width={width} height={height} aria-hidden="true">
      <defs>
        <marker id="sitemap-also-head" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
          <path className="sitemap-also-tip" d="M0 0 L10 5 L0 10 z" fill={ALSO_COLOR} />
        </marker>
      </defs>
      {lines.map((l) => {
        const on = !presenting && sel === l.key;
        return (
          <g key={l.key} className={cls('sitemap-also-arrow', on && 'is-selected')}>
            {/* The halo under the pointer or once picked; never in a picture of the page. */}
            {!presenting && <path className="sitemap-also-halo no-export" d={l.d} fill="none" stroke="none" />}
            {/* Drawn by attributes too: the export's picture of the page keeps them, not the style sheet's. */}
            <path className={cls('sitemap-also-line', l.out && 'is-out')} d={l.d} fill="none" stroke={ALSO_COLOR} strokeWidth={1.5} strokeDasharray="5 4" strokeLinecap="round" markerEnd="url(#sitemap-also-head)" />
            {!presenting && (
              <path
                className="sitemap-also-hit no-export"
                d={l.d}
                fill="none"
                stroke="transparent"
                strokeWidth={14}
                onClick={(e) => {
                  e.stopPropagation();
                  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
                  select(l.key);
                }}
              >
                <title>{l.title}</title>
              </path>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** The accent of the light theme, which exports use. */
const ALSO_COLOR = '#0f1d96';

/** Off the centre of a card, so as not to run along the tree's own connector. */
const ALSO_SHIFT = 30;

/**
 * A curve from card `a` to card `b`: from below a card above, from above a
 * card below, and under both, looping, on the same level.
 */
export function alsoPath(a: CardBox, b: CardBox): string {
  const ax = RAIL_W + a.x + a.w / 2 + ALSO_SHIFT;
  const bx = RAIL_W + b.x + b.w / 2 + ALSO_SHIFT;
  if (a.y + a.h <= b.y) {
    const y0 = a.y + a.h;
    const y1 = b.y - 1;
    const k = (y1 - y0) / 2;
    return `M${ax} ${y0} C${ax} ${y0 + k} ${bx} ${y1 - k} ${bx} ${y1}`;
  }
  if (b.y + b.h <= a.y) {
    const y0 = a.y;
    const y1 = b.y + b.h + 1;
    const k = (y0 - y1) / 2;
    return `M${ax} ${y0} C${ax} ${y0 - k} ${bx} ${y1 + k} ${bx} ${y1}`;
  }
  const y0 = a.y + a.h;
  const y1 = b.y + b.h + 1;
  const low = Math.max(y0, y1) + 34;
  return `M${ax} ${y0} C${ax} ${low} ${bx} ${low} ${bx} ${y1}`;
}

/** The global screens: reached from every screen, without children. */
function GlobalScreens({ sitemap, shown }: { sitemap: Sitemap; shown: Shown }) {
  const t = useT();
  const applySitemap = useStore((s) => s.applySitemap);
  const drop = useDropTarget('screen', (d) => applySitemap((m) => sm.moveToGlobals(m, d.id)));
  return (
    <section className={cls('sitemap-globals', sitemap.globals.length === 0 && 'no-export')}>
      <div className="sitemap-globals-head">
        <h3>{t('sitemap.globals')}</h3>
        <span className="muted-sm">{t('sitemap.globalsHint')}</span>
      </div>
      <div className={cls('sitemap-globals-zone', drop.over && 'is-drop-target')} {...drop.props}>
        {sitemap.globals.map((screen) => (
          <ScreenCard key={screen.id} sitemap={sitemap} shown={shown} screen={screen} />
        ))}
        <span className="sitemap-globals-drop no-export">{t('sitemap.globalsDrop')}</span>
      </div>
    </section>
  );
}

type DropWhere = 'before' | 'after' | 'inside';

/** A screen: its name, written in place, its links and personas, its modals and messages. */
function ScreenCard(props: { sitemap: Sitemap; shown: Shown; screen: Screen; box?: CardBox; onMeasure?: (id: Id, h: number) => void; out?: boolean }) {
  const { sitemap, shown, screen, box, onMeasure, out } = props;
  const t = useT();
  const key = `screen:${screen.id}`;
  const project = useStore((s) => s.project);
  const selected = useStore((s) => isSelected(s, key));
  const select = useStore((s) => s.select);
  const applySitemap = useStore((s) => s.applySitemap);
  const filter = useStore((s) => s.sitemapFilter);
  const search = useStore((s) => s.sitemapSearch);
  const folded = useStore((s) => !!s.folded[screen.id]);
  const setFolded = useStore((s) => s.setFolded);
  const ref = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const meta = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const global = !box;
  const [where, setWhere] = useState<DropWhere | null>(null);
  const placeOf = (x: number): DropWhere => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return 'inside';
    const f = (x - r.left) / r.width;
    if (global) return f < 0.5 ? 'before' : 'after';
    return f < 0.25 ? 'before' : f > 0.75 ? 'after' : 'inside';
  };
  const drop = useDropTarget(
    'screen',
    (d, at) => {
      setWhere(null);
      applySitemap((m) => sm.moveScreen(m, d.id, screen.id, placeOf(at.x)));
    },
    (d, at) => setWhere(d.id === screen.id || sm.isInside(sitemap, d.id, screen.id) ? null : placeOf(at.x)),
  );
  useFocusKey(key, field);
  useFitText(field, [screen.name]);
  useLayoutEffect(() => {
    const el = content.current;
    if (!el || !onMeasure) return;
    // The tags sit at the foot of the card, below the text: the card needs both, and its borders.
    const report = () => {
      const card = ref.current;
      const borders = card ? card.offsetHeight - card.clientHeight : 0;
      onMeasure(screen.id, el.offsetHeight + (meta.current?.offsetHeight ?? 0) + borders);
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    if (meta.current) ro.observe(meta.current);
    return () => ro.disconnect();
  }, [screen.id, onMeasure]);

  const links = liveLinks(project, screen);
  const flows = links.filter((l) => l.kind === 'node').length;
  const maps = links.filter((l) => l.kind === 'step').length;
  const ghost = shown.ghosts.has(screen.id);
  const dimmed = !screenMatches(project, sitemap, screen, filter, search) || (!shown.hide && !sm.seenBy(sitemap, screen.id, shown.as));
  const note = sm.screenNote(screen, shown.as);
  const hidden = folded ? sm.countBelow(screen) : 0;
  const showWhere = drop.over && where;
  const also = sm.alsoFrom(sitemap, screen.id);
  const modal = sm.isModal(screen);
  return (
    <div
      ref={ref}
      className={cls('box sitemap-card', `is-${screen.status}`, modal && 'is-modal', selected && 'is-selected', dimmed && 'is-dimmed', ghost && 'is-ghost', out && 'is-out', showWhere && `drop-${where}`, global && 'is-global')}
      style={box ? { left: RAIL_W + box.x, top: box.y, width: box.w, height: box.h } : { width: CARD_W }}
      data-screen={screen.id}
      {...drop.props}
      onClick={(e) => {
        // A click with Shift, Cmd or Ctrl picks the box among others: see multiSelect.
        if (e.shiftKey || e.metaKey || e.ctrlKey) return;
        if (e.target === e.currentTarget || e.target === content.current || e.target === meta.current) field.current?.focus();
      }}
    >
      <div className="sitemap-card-content" ref={content}>
        <textarea
          ref={field}
          rows={1}
          className="sitemap-name"
          aria-label={t('sitemap.screenName')}
          placeholder={t('sitemap.screenPlaceholder')}
          value={screen.name}
          onFocus={() => select(key)}
          onChange={(e) => {
            const name = e.target.value.replace(/\n/g, ' ');
            applySitemap((m) => sm.setScreen(m, screen.id, { name }), { coalesce: `screen-name:${screen.id}` });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />
        {ghost && <p className="sitemap-ghost-note">{t('sitemap.as.ghost')}</p>}
        {!ghost && note.text && (
          <p className={cls('sitemap-note', note.own && 'is-own')} title={note.text}>
            {note.text}
          </p>
        )}
      </div>
      <div className="sitemap-meta" ref={meta}>
        {modal && (
          <span className="sitemap-kind-tag" title={t('sitemap.kind.modalHint')}>
            <span className="sitemap-xmodal" /> {t('sitemap.kind.modal')}
          </span>
        )}
        <span className={cls('sitemap-status', `is-${screen.status}`)}>{t(`sitemap.status.${screen.status}`)}</span>
        {flows > 0 && <span className="sitemap-count">Flow {flows}</span>}
        {maps > 0 && <span className="sitemap-count">Map {maps}</span>}
        {also.length > 0 && (
          <span className="sitemap-also" title={t('sitemap.also.from', { names: also.map((a) => a.name || t('sitemap.untitled')).join(', ') })}>
            ⤴ {also.length}
          </span>
        )}
        <NoteVariants screen={screen} />
        <ScreenAvatars sitemap={sitemap} id={screen.id} />
      </div>
      {(screen.extras?.length ?? 0) > 0 && <ExtraBadges screen={screen} />}
      {box && screen.children.length > 0 && (
        <button
          className="sitemap-fold no-export"
          aria-expanded={!folded}
          aria-label={folded ? t('sitemap.unfold', { n: hidden }) : t('sitemap.fold')}
          title={folded ? t('sitemap.unfold', { n: hidden }) : t('sitemap.fold')}
          onClick={() => setFolded(screen.id, !folded)}
        >
          {folded ? `+${hidden}` : '−'}
        </button>
      )}
      {folded && <span className="sitemap-folded-mark" aria-hidden="true" />}
      <span className="grip sitemap-grip card-btn no-export" title={t('sitemap.drag')} aria-hidden="true" onPointerDown={(e) => startDrag(e, { kind: 'screen', id: screen.id }, ref.current)}>
        <GripIcon size={12} />
      </span>
    </div>
  );
}

/** The personas of a screen: its own, or faded those it takes from the screen above. */
export function ScreenAvatars({ sitemap, id }: { sitemap: Sitemap; id: Id }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const { ids, from } = sm.screenPersonas(sitemap, id);
  const all = sitemapPersonas(project);
  const shown = ids.flatMap((pid) => all.filter((p) => p.id === pid));
  if (shown.length === 0) return null;
  return (
    <span className={cls('sitemap-avatars', from && 'is-inherited')} title={shown.map((p) => p.name || t('doc.unnamed')).join(', ')}>
      {shown.slice(0, 3).map((p) => (
        <PersonaDot key={p.id} persona={p} />
      ))}
      {shown.length > 3 && <span className="sitemap-avatar-more">+{shown.length - 3}</span>}
    </span>
  );
}

/** The personas that have their own version of the screen's expected content: a small square each. */
function NoteVariants({ screen }: { screen: Screen }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const ids = Object.keys(screen.noteBy ?? {});
  if (!ids.length) return null;
  const personas = sitemapPersonas(project).filter((p) => ids.includes(p.id));
  if (!personas.length) return null;
  return (
    <span className="sitemap-variants" title={t('sitemap.note.variants', { names: personas.map((p) => p.name || t('doc.unnamed')).join(', ') })}>
      {personas.map((p) => (
        <i key={p.id} style={{ background: p.color }} />
      ))}
    </span>
  );
}

const EXTRA_GLYPH: Record<ScreenExtraKind, string> = { modal: '', error: '!', success: '✓', info: 'i' };

/** One modal or message kind, as a small coloured mark. */
export function ExtraMark({ kind, count }: { kind: ScreenExtraKind; count?: number }) {
  return (
    <span className={cls('sitemap-xmark', `is-${kind}`)}>
      {kind === 'modal' ? <span className="sitemap-xmodal" /> : EXTRA_GLYPH[kind]}
      {count !== undefined && count > 1 ? <span className="sitemap-xcount">{count}</span> : null}
    </span>
  );
}

/** The modals and messages of a screen, hanging under its card. */
function ExtraBadges({ screen }: { screen: Screen }) {
  const t = useT();
  const extras = screen.extras ?? [];
  const counts = new Map<ScreenExtraKind, number>();
  for (const x of extras) counts.set(x.kind, (counts.get(x.kind) ?? 0) + 1);
  return (
    <span className="sitemap-extras" title={extras.map((x) => `${t(`sitemap.extra.${x.kind}`)} : ${x.name}`).join('\n')}>
      {sm.EXTRA_KINDS.filter((k) => counts.has(k)).map((k) => (
        <ExtraMark key={k} kind={k} count={counts.get(k)} />
      ))}
    </span>
  );
}

/** The same screens as a list: indented by level, with their modals and messages. */
function SitemapList({ sitemap, shown }: { sitemap: Sitemap; shown: Shown }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const folded = useStore((s) => s.folded);
  const setFolded = useStore((s) => s.setFolded);
  const sel = useStore((s) => s.sel);
  const select = useStore((s) => s.select);
  const filter = useStore((s) => s.sitemapFilter);
  const search = useStore((s) => s.sitemapSearch);
  const applySitemap = useStore((s) => s.applySitemap);
  const rows = sm.listRows(sitemap, (id) => !!folded[id]);
  // Seen as everyone: a column for each persona with its own expected content somewhere.
  const variantIds = shown.as ? [] : sm.usedPersonas(sitemap).filter((id) => rows.some((r) => r.screen.noteBy?.[id]?.trim()));
  const variants = sitemapPersonas(project).filter((p) => variantIds.includes(p.id));
  return (
    <table className="sitemap-list">
      <thead>
        <tr>
          <th>{t('sitemap.col.screen')}</th>
          <th>{t('sitemap.col.level')}</th>
          <th>{t('sitemap.col.status')}</th>
          <th>{t('sitemap.col.personas')}</th>
          <th>{t('sitemap.col.links')}</th>
          <th>{shown.persona ? t('sitemap.col.noteFor', { name: shown.persona.name || t('doc.unnamed') }) : t('sitemap.col.note')}</th>
          {variants.map((p) => (
            <th key={p.id}>
              <span className="sitemap-list-variant-head">
                <PersonaDot persona={p} />
                {t('sitemap.col.noteFor', { name: p.name || t('doc.unnamed') })}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.flatMap(({ screen, depth, global }) => {
          const key = `screen:${screen.id}`;
          const dimmed = !screenMatches(project, sitemap, screen, filter, search) || (!shown.hide && !sm.seenBy(sitemap, screen.id, shown.as));
          const ghost = shown.ghosts.has(screen.id);
          const note = sm.screenNote(screen, shown.as);
          const isFolded = !!folded[screen.id];
          const indent = { paddingLeft: depth * 20 };
          const links = liveLinks(project, screen)
            .map((l) => resolveScreenLink(project, l))
            .filter((r) => r !== null)
            .map((r) => r.label);
          const also = sm.alsoFrom(sitemap, screen.id).map((a) => t('sitemap.also.short', { name: a.name || t('sitemap.untitled') }));
          const main = (
            <tr key={screen.id} className={cls(sel === key && 'is-selected', dimmed && 'is-dimmed', ghost && 'is-ghost-row', global && 'is-global-row', sm.isModal(screen) && 'is-modal-row')} onClick={() => select(key)}>
              <td>
                <span className="sitemap-list-name" style={indent}>
                  {!global && screen.children.length > 0 ? (
                    <button
                      className="sitemap-twisty no-export"
                      aria-expanded={!isFolded}
                      aria-label={isFolded ? t('sitemap.unfold', { n: sm.countBelow(screen) }) : t('sitemap.fold')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFolded(screen.id, !isFolded);
                      }}
                    >
                      {isFolded ? '▸' : '▾'}
                    </button>
                  ) : (
                    <span className="sitemap-twisty-gap" />
                  )}
                  {sm.isModal(screen) && (
                    <span title={t('sitemap.kind.modal')}>
                      <ExtraMark kind="modal" />
                    </span>
                  )}
                  <ListName
                    screenKey={key}
                    value={screen.name}
                    onChange={(name) => applySitemap((m) => sm.setScreen(m, screen.id, { name }), { coalesce: `screen-name:${screen.id}` })}
                    onFocus={() => select(key)}
                  />
                </span>
              </td>
              <td className="sitemap-list-muted">{global ? t('sitemap.globalLevel') : t('sitemap.level', { n: depth + 1 })}</td>
              <td>
                <span className={cls('sitemap-status', `is-${screen.status}`)}>{t(`sitemap.status.${screen.status}`)}</span>
              </td>
              <td>
                <ScreenAvatars sitemap={sitemap} id={screen.id} />
              </td>
              <td className="sitemap-list-muted">{[...links, ...also].join(', ') || '–'}</td>
              <td className={cls('sitemap-list-note', note.own && 'is-own')}>{ghost ? t('sitemap.as.ghost') : note.text}</td>
              {variants.map((p) => (
                <td key={p.id} className="sitemap-list-note">
                  {screen.noteBy?.[p.id] ?? ''}
                </td>
              ))}
            </tr>
          );
          const extras = (screen.extras ?? []).map((x) => (
            <tr key={x.id} className={cls('sitemap-extra-row', dimmed && 'is-dimmed')} onClick={() => select(key)}>
              <td>
                <span className="sitemap-list-name" style={{ paddingLeft: depth * 20 + 24 }}>
                  <ExtraMark kind={x.kind} />
                  <span>{x.name || t(`sitemap.extra.${x.kind}`)}</span>
                </span>
              </td>
              <td className="sitemap-list-muted" colSpan={5 + variants.length}>
                {t('sitemap.extraOf', { kind: t(`sitemap.extra.${x.kind}`), screen: screen.name || t('sitemap.untitled') })}
              </td>
            </tr>
          ));
          return [main, ...extras];
        })}
      </tbody>
    </table>
  );
}

function ListName(props: { screenKey: string; value: string; onChange: (v: string) => void; onFocus: () => void }) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  useFocusKey(props.screenKey, ref);
  return (
    <input
      ref={ref}
      className="sitemap-list-input"
      aria-label={t('sitemap.screenName')}
      placeholder={t('sitemap.screenPlaceholder')}
      value={props.value}
      size={Math.max(12, props.value.length + 1)}
      onFocus={props.onFocus}
      onChange={(e) => props.onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
      }}
    />
  );
}
