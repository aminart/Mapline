// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { activeSitemap, isSelected, selectedKeys, useStore, useT } from '../store';
import { isSingular } from '../i18n';
import * as sm from '../model/sitemap';
import { CARD_W, layoutTree, type Branch, type CardBox } from '../model/sitemapLayout';
import type { BranchArea } from '../lib/exportPdf';
import { projectPersonas } from '../model/project';
import { personaAccent } from '../model/theme';
import type { Id, Project, Screen, ScreenExtraKind, ScreenLink, Sitemap } from '../model/types';
import { boardRef } from './Board';
import { startDrag, useDropTarget } from './dnd';
import { useFitText } from './useFitText';
import { useFocusKey } from './useFocusKey';
import { GripIcon, PlusIcon } from './Icons';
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
export function screenMatches(project: Project, sitemap: Sitemap, screen: Screen, filter: string): boolean {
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

/** A sitemap: the counts for the estimate, the tree (or the list), the global screens. */
export function SitemapView() {
  const zoom = useStore((s) => s.zoom);
  const sitemap = useStore((s) => activeSitemap(s));
  const presenting = useStore((s) => s.presentStep !== null);
  // Presenting shows the tree, branch by branch.
  const view = useStore((s) => (s.presentStep !== null ? 'tree' : s.sitemapView));
  const focus = usePresentFocus(sitemap);
  useDeleteKey();
  if (!sitemap) return null;
  return (
    <div className="board-zoom" style={{ zoom } as CSSProperties}>
      <div className={cls('sitemap-doc', presenting && 'is-presenting', focus && 'has-focus', focus === 'globals' && 'focus-globals')} ref={boardRef}>
        <SitemapSummary sitemap={sitemap} />
        {view === 'tree' ? (
          <>
            <SitemapTree sitemap={sitemap} focus={focus instanceof Set ? focus : null} />
            <GlobalScreens sitemap={sitemap} />
          </>
        ) : (
          <SitemapList sitemap={sitemap} />
        )}
      </div>
    </div>
  );
}

/**
 * While presenting a sitemap, what stands out: the screens of the branch
 * shown, or the global screens; null on the overview.
 */
function usePresentFocus(sitemap: Sitemap | undefined): Set<Id> | 'globals' | null {
  const step = useStore((s) => s.presentStep);
  const folded = useStore((s) => s.folded);
  if (!sitemap || step === null || step < 0) return null;
  const part = sm.presentParts(sitemap, (id) => !!folded[id])[step];
  if (!part) return null;
  return part.kind === 'globals' ? 'globals' : sm.branchIds(sitemap, part.id);
}

/** Delete or Backspace removes the selected screens, outside a text being typed. */
function useDeleteKey() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const s = useStore.getState();
      if (!s.sel?.startsWith('screen:') || s.presentStep !== null) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      const ids = selectedKeys(s).filter((k) => k.startsWith('screen:')).map((k) => k.slice('screen:'.length));
      s.applySitemap((m) => sm.removeScreens(m, ids));
      s.select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** The counts: every view to plan, per level and status, the modals and messages. */
export function SitemapSummary({ sitemap }: { sitemap: Sitemap }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const stats = sm.sitemapStats(sitemap);
  const one = (n: number) => isSingular(lang, n);
  const toDo = stats.status.new + stats.status.redo;
  return (
    <div className="sitemap-summary">
      <span className="sitemap-total">
        <strong>{stats.total}</strong> {t(one(stats.total) ? 'sitemap.totalOne' : 'sitemap.total')}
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
    </div>
  );
}

/** The tree: one row per level, the level's count on the left, connectors between the cards. */
function SitemapTree({ sitemap, focus }: { sitemap: Sitemap; focus: Set<Id> | null }) {
  const t = useT();
  const folded = useStore((s) => s.folded);
  const applySitemap = useStore((s) => s.applySitemap);
  const focusLater = useStore((s) => s.focusLater);
  // Height each card's content needs, measured once drawn: a level is as tall as its tallest card.
  const [heights, setHeights] = useState<Record<Id, number>>({});
  const onMeasure = useCallback((id: Id, h: number) => setHeights((m) => (Math.abs((m[id] ?? 0) - h) < 1 ? m : { ...m, [id]: h })), []);
  const layout = layoutTree(sitemap.roots, (id) => !!folded[id], heights);
  const stats = sm.sitemapStats(sitemap);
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
        return screen ? <ScreenCard key={box.id} sitemap={sitemap} screen={screen} box={box} onMeasure={onMeasure} out={!!focus && !focus.has(box.id)} /> : null;
      })}
    </div>
  );
}

/**
 * The second ways to a screen, dashed, from the other screen it can be
 * reached from. Only between screens of the tree that are shown.
 */
function AlsoLines(props: { sitemap: Sitemap; cards: CardBox[]; focus: Set<Id> | null; width: number; height: number }) {
  const { sitemap, cards, focus, width, height } = props;
  const boxes = new Map(cards.map((c) => [c.id, c]));
  const lines = cards.flatMap((to) => sm.alsoFrom(sitemap, to.id).flatMap((from) => {
    const a = boxes.get(from.id);
    return a ? [{ key: `${from.id}>${to.id}`, d: alsoPath(a, to), out: !!focus && !(focus.has(from.id) && focus.has(to.id)) }] : [];
  }));
  if (!lines.length) return null;
  return (
    <svg className="sitemap-also-lines" width={width} height={height} aria-hidden="true">
      <defs>
        <marker id="sitemap-also-head" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
          <path className="sitemap-also-tip" d="M0 0 L10 5 L0 10 z" fill={ALSO_COLOR} />
        </marker>
      </defs>
      {lines.map((l) => (
        // Drawn by attributes too: the export's picture of the page keeps them, not the style sheet's.
        <path key={l.key} className={cls('sitemap-also-line', l.out && 'is-out')} d={l.d} fill="none" stroke={ALSO_COLOR} strokeWidth={1.5} strokeDasharray="5 4" strokeLinecap="round" markerEnd="url(#sitemap-also-head)" />
      ))}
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
function GlobalScreens({ sitemap }: { sitemap: Sitemap }) {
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
          <ScreenCard key={screen.id} sitemap={sitemap} screen={screen} />
        ))}
        <span className="sitemap-globals-drop no-export">{t('sitemap.globalsDrop')}</span>
      </div>
    </section>
  );
}

type DropWhere = 'before' | 'after' | 'inside';

/** A screen: its name, written in place, its links and personas, its modals and messages. */
function ScreenCard(props: { sitemap: Sitemap; screen: Screen; box?: CardBox; onMeasure?: (id: Id, h: number) => void; out?: boolean }) {
  const { sitemap, screen, box, onMeasure, out } = props;
  const t = useT();
  const key = `screen:${screen.id}`;
  const project = useStore((s) => s.project);
  const selected = useStore((s) => isSelected(s, key));
  const select = useStore((s) => s.select);
  const applySitemap = useStore((s) => s.applySitemap);
  const filter = useStore((s) => s.sitemapFilter);
  const folded = useStore((s) => !!s.folded[screen.id]);
  const setFolded = useStore((s) => s.setFolded);
  const ref = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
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
    const report = () => onMeasure(screen.id, el.offsetHeight);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [screen.id, onMeasure]);

  const links = liveLinks(project, screen);
  const flows = links.filter((l) => l.kind === 'node').length;
  const maps = links.filter((l) => l.kind === 'step').length;
  const dimmed = !screenMatches(project, sitemap, screen, filter);
  const hidden = folded ? sm.countBelow(screen) : 0;
  const showWhere = drop.over && where;
  const also = sm.alsoFrom(sitemap, screen.id);
  const modal = sm.isModal(screen);
  return (
    <div
      ref={ref}
      className={cls('box sitemap-card', `is-${screen.status}`, modal && 'is-modal', selected && 'is-selected', dimmed && 'is-dimmed', out && 'is-out', showWhere && `drop-${where}`, global && 'is-global')}
      style={box ? { left: RAIL_W + box.x, top: box.y, width: box.w, height: box.h } : { width: CARD_W }}
      data-screen={screen.id}
      {...drop.props}
      onClick={(e) => {
        // A click with Shift, Cmd or Ctrl picks the box among others: see multiSelect.
        if (e.shiftKey || e.metaKey || e.ctrlKey) return;
        if (e.target === e.currentTarget || e.target === content.current) field.current?.focus();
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
        {screen.note && (
          <p className="sitemap-note" title={screen.note}>
            {screen.note}
          </p>
        )}
        <div className="sitemap-meta">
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
          <ScreenAvatars sitemap={sitemap} id={screen.id} />
        </div>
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
  const all = projectPersonas(project);
  const shown = ids.flatMap((pid) => all.filter((p) => p.persona.id === pid));
  if (shown.length === 0) return null;
  return (
    <span className={cls('sitemap-avatars', from && 'is-inherited')} title={shown.map((p) => p.persona.name || t('doc.unnamed')).join(', ')}>
      {shown.slice(0, 3).map(({ persona, style, photo }) => (
        <span key={persona.id} className="sitemap-avatar" style={{ background: personaAccent(persona.color, style).accent }}>
          {photo ? <img src={photo} alt="" /> : (persona.name || '?').charAt(0).toUpperCase()}
        </span>
      ))}
      {shown.length > 3 && <span className="sitemap-avatar-more">+{shown.length - 3}</span>}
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
function SitemapList({ sitemap }: { sitemap: Sitemap }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const folded = useStore((s) => s.folded);
  const setFolded = useStore((s) => s.setFolded);
  const sel = useStore((s) => s.sel);
  const select = useStore((s) => s.select);
  const filter = useStore((s) => s.sitemapFilter);
  const applySitemap = useStore((s) => s.applySitemap);
  const rows = sm.listRows(sitemap, (id) => !!folded[id]);
  return (
    <table className="sitemap-list">
      <thead>
        <tr>
          <th>{t('sitemap.col.screen')}</th>
          <th>{t('sitemap.col.level')}</th>
          <th>{t('sitemap.col.status')}</th>
          <th>{t('sitemap.col.personas')}</th>
          <th>{t('sitemap.col.links')}</th>
          <th>{t('sitemap.col.note')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.flatMap(({ screen, depth, global }) => {
          const key = `screen:${screen.id}`;
          const dimmed = !screenMatches(project, sitemap, screen, filter);
          const isFolded = !!folded[screen.id];
          const indent = { paddingLeft: depth * 20 };
          const links = liveLinks(project, screen)
            .map((l) => resolveScreenLink(project, l))
            .filter((r) => r !== null)
            .map((r) => r.label);
          const also = sm.alsoFrom(sitemap, screen.id).map((a) => t('sitemap.also.short', { name: a.name || t('sitemap.untitled') }));
          const main = (
            <tr key={screen.id} className={cls(sel === key && 'is-selected', dimmed && 'is-dimmed', global && 'is-global-row', sm.isModal(screen) && 'is-modal-row')} onClick={() => select(key)}>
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
              <td className="sitemap-list-note">{screen.note || ''}</td>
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
              <td className="sitemap-list-muted" colSpan={5}>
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
