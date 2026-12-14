// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useRef, useState } from 'react';
import { activeSitemap, selectedKeys, useStore, useT } from '../store';
import * as sm from '../model/sitemap';
import { knownAs, presentPersonas, sitemapPersonas } from '../model/sitemapPersonas';
import type { Id, Project, Screen, ScreenLink, ScreenStatus, Sitemap } from '../model/types';
import { docLabel } from '../actions';
import { ExtraMark, PersonaDot, liveLinks, parseAlsoKey, resolveScreenLink, screenMatches } from './SitemapView';
import { IconButton, ToolMenu } from './ToolControls';
import { AddChildIcon, AddSiblingIcon, CloseIcon, CollapseIcon, ExpandIcon, FilterIcon, GlobeIcon, LinkIcon, ListIcon, NoteIcon, PersonIcon, SitemapIcon, TrashIcon } from './Icons';
import { cls } from './cls';
import { boardRef } from './Board';

/** Sitemap tools, on one line: the view, adding screens, folding, the filter, then the selected screen. */
export function SitemapToolbar() {
  const t = useT();
  const sitemap = useStore((s) => activeSitemap(s));
  const sel = useStore((s) => s.sel);
  const view = useStore((s) => s.sitemapView);
  const setView = useStore((s) => s.setSitemapView);
  // The other view starts from the left: the list's names would otherwise be off screen.
  const showView = (v: 'tree' | 'list') => {
    if (v === view) return;
    setView(v);
    boardRef.current?.closest('.canvas')?.scrollTo({ left: 0 });
  };
  const applySitemap = useStore((s) => s.applySitemap);
  const focusLater = useStore((s) => s.focusLater);
  const setAllFolded = useStore((s) => s.setAllFolded);
  const picked = useStore((s) => selectedKeys(s).filter((k) => k.startsWith('screen:')).length);
  if (!sitemap) return null;
  const id = sel?.startsWith('screen:') ? sel.slice('screen:'.length) : null;
  const place = id ? sm.findScreen(sitemap, id) : undefined;
  const also = parseAlsoKey(sel);
  const add = (child: boolean) => {
    let made: Id | null = null;
    applySitemap((m) => {
      const r = child && place ? sm.addChildScreen(m, place.screen.id) : sm.addScreenAfter(m, place?.screen.id ?? null);
      made = r.id;
      return r.sitemap;
    });
    if (made) {
      if (child && place) useStore.getState().setFolded(place.screen.id, false);
      focusLater(`screen:${made}`);
    }
  };
  const foldBelowTwo = () => {
    const ids = sm.allScreens(sitemap).filter((p) => !p.global && p.depth >= 1 && p.screen.children.length > 0).map((p) => p.screen.id);
    setAllFolded(ids);
  };
  return (
    <div className="toolbar toolbar-compact" role="toolbar" aria-label={t('tool.label')}>
      <div className="segmented segmented-icons" role="group" aria-label={t('sitemap.view')}>
        {(['tree', 'list'] as const).map((v) => (
          <button key={v} className={cls(view === v && 'is-on')} aria-pressed={view === v} aria-label={t(`sitemap.view.${v}`)} title={t(`sitemap.view.${v}`)} onClick={() => showView(v)}>
            {v === 'tree' ? <SitemapIcon size={15} /> : <ListIcon />}
          </button>
        ))}
      </div>
      <div className="divider" />
      <IconButton label={t('sitemap.addScreen')} onClick={() => add(false)}>
        <AddSiblingIcon />
      </IconButton>
      <button className="tool-icon" aria-label={t('sitemap.addChild')} title={t('sitemap.addChild')} disabled={!place || place.global} onClick={() => add(true)}>
        <AddChildIcon />
      </button>
      <IconButton label={t('sitemap.expandAll')} onClick={() => setAllFolded([])}>
        <ExpandIcon />
      </IconButton>
      <IconButton label={t('sitemap.collapseAll')} onClick={foldBelowTwo}>
        <CollapseIcon />
      </IconButton>
      <div className="divider" />
      <AsMenu sitemap={sitemap} />
      <FilterMenu sitemap={sitemap} />
      {/* With no screen selected: the screen's own tools need the room. The panel has its own close button. */}
      {!place && !also && picked < 2 && <DraftButton sitemap={sitemap} />}
      <div className="divider" />
      {also ? <AlsoControls sitemap={sitemap} from={also.from} to={also.to} /> : picked > 1 ? <ManyControls n={picked} /> : place ? <ScreenControls sitemap={sitemap} screen={place.screen} global={place.global} /> : <span className="hint">{t('sitemap.hint')}</span>}
    </div>
  );
}

/**
 * The filter: a search on the screens' names and expected content, and one
 * criterion picked among a few chips. Screens not matching both are dimmed.
 */
function FilterMenu({ sitemap }: { sitemap: Sitemap }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const filter = useStore((s) => s.sitemapFilter);
  const setFilter = useStore((s) => s.setSitemapFilter);
  const search = useStore((s) => s.sitemapSearch);
  const setSearch = useStore((s) => s.setSitemapSearch);
  // Personas have their own menu: « Voir comme ».
  const groups = [
    { key: 'status', chips: ['new', 'redo', 'existing'] },
    { key: 'links', chips: ['flow', 'map', 'none'] },
    { key: 'boxes', chips: ['modal', 'extras'] },
  ] as const;
  const active = filter !== 'all' || !!search.trim();
  const screens = sm.allScreens(sitemap).map((p) => p.screen);
  const found = screens.filter((s) => screenMatches(project, sitemap, s, filter, search)).length;
  const faceText = search.trim() ? t('sitemap.filter.search.face', { q: search.trim() }) : filter !== 'all' ? t(`sitemap.filter.${filter}` as `sitemap.filter.${(typeof FILTERS)[number]}`) : t('sitemap.filter');
  return (
    <ToolMenu
      label={t('sitemap.filter')}
      title={active ? `${t('sitemap.filter')} : ${faceText}` : t('sitemap.filter')}
      className={cls('sitemap-filter-menu', active && 'is-filtering')}
      face={
        <>
          <FilterIcon />
          <span className="tool-pill-text">{faceText}</span>
        </>
      }
    >
      {(close) => (
        <div className="sitemap-menu sitemap-filter-panel" role="group" aria-label={t('sitemap.filter')}>
          <div className="sitemap-search">
            <SearchIcon />
            <input
              type="search"
              autoFocus
              placeholder={t('sitemap.filter.search')}
              aria-label={t('sitemap.filter.search')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') close();
              }}
            />
          </div>
          {groups.map((g) => (
            <div key={g.key} className="sitemap-filter-group">
              <span className="sitemap-filter-label">{t(`sitemap.filter.${g.key}`)}</span>
              <div className="sitemap-filter-chips">
                {g.chips.map((k) => (
                  <button key={k} className={cls('sitemap-filter-chip', filter === k && 'is-on')} aria-pressed={filter === k} onClick={() => setFilter(filter === k ? 'all' : k)}>
                    {t(`sitemap.filter.${k}`)}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {active && (
            <div className="sitemap-filter-foot">
              <span className="muted-sm">{t('sitemap.filter.found', { n: found, total: screens.length })}</span>
              <button
                className="btn btn-sm"
                onClick={() => {
                  setFilter('all');
                  setSearch('');
                }}
              >
                {t('sitemap.filter.clear')}
              </button>
            </div>
          )}
        </div>
      )}
    </ToolMenu>
  );
}

const FILTERS = ['all', 'new', 'redo', 'existing', 'flow', 'map', 'none', 'extras', 'modal'] as const;

const SearchIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.4 10.4 14 14" />
  </svg>
);

/**
 * « Voir comme » : the sitemap as one persona sees it. What it doesn't reach
 * is dimmed or hidden; presenting can go persona by persona.
 */
function AsMenu({ sitemap }: { sitemap: Sitemap }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const as = useStore((s) => knownAs(s.project, s.sitemapAs));
  const mode = useStore((s) => s.sitemapAsMode);
  const setAs = useStore((s) => s.setSitemapAs);
  const applySitemap = useStore((s) => s.applySitemap);
  // The personas the sitemap names on its screens: the others reach only the screens for everyone.
  const used = new Set(sm.usedPersonas(sitemap));
  const personas = sitemapPersonas(project).filter((p) => used.has(p.id) || p.id === as);
  const current = personas.find((p) => p.id === as);
  const presenting = presentPersonas(project, sitemap);
  const togglePresent = (id: Id) => {
    const next = presenting.includes(id) ? presenting.filter((p) => p !== id) : personas.map((p) => p.id).filter((p) => p === id || presenting.includes(p));
    applySitemap((m) => sm.setPresentAs(m, next));
  };
  return (
    <ToolMenu
      label={t('sitemap.as')}
      title={current ? t('sitemap.as.seeAs', { name: current.name || t('doc.unnamed') }) : t('sitemap.as')}
      className={cls('sitemap-as-menu', current && 'is-filtering')}
      face={
        <>
          {current ? <PersonaDot persona={current} className="persona-chip-dot" /> : <PersonIcon />}
          <span className="tool-pill-text">{current ? current.name || t('doc.unnamed') : t('sitemap.as')}</span>
        </>
      }
    >
      {() => (
        <div className="sitemap-menu sitemap-as-panel" role="group" aria-label={t('sitemap.as')}>
          <span className="tool-kind">{t('sitemap.as')}</span>
          {personas.length === 0 ? (
            <span className="hint">{t('sitemap.as.none')}</span>
          ) : (
            <>
              <div className="menu-list">
                <button className={cls('menu-item', !as && 'is-on')} aria-pressed={!as} onClick={() => setAs(null)}>
                  {t('sitemap.as.everyone')}
                </button>
                {personas.map((p) => (
                  <button key={p.id} className={cls('menu-item sitemap-as-item', as === p.id && 'is-on')} aria-pressed={as === p.id} onClick={() => setAs(p.id)}>
                    <PersonaDot persona={p} className="persona-chip-dot" />
                    <span>{p.name || t('doc.unnamed')}</span>
                    {p.free && <span className="muted-sm">{t('sitemap.as.free')}</span>}
                  </button>
                ))}
              </div>
              <div className="sitemap-as-mode">
                <span className="muted-sm">{t('sitemap.as.others')}</span>
                <div className="segmented" role="group" aria-label={t('sitemap.as.others')}>
                  {(['dim', 'hide'] as const).map((m) => (
                    <button key={m} className={cls(mode === m && 'is-on')} aria-pressed={mode === m} onClick={() => setAs(as, m)}>
                      {t(`sitemap.as.${m}`)}
                    </button>
                  ))}
                </div>
              </div>
              <span className="muted-sm">{t('sitemap.as.hint')}</span>
              <div className="sitemap-as-present">
                <span className="tool-kind">{t('sitemap.as.present')}</span>
                {personas.map((p) => (
                  <label key={p.id} className="sitemap-as-check">
                    <input type="checkbox" checked={presenting.includes(p.id)} onChange={() => togglePresent(p.id)} />
                    <PersonaDot persona={p} className="persona-chip-dot" />
                    {p.name || t('doc.unnamed')}
                  </label>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </ToolMenu>
  );
}

/** Opens the draft beside the sitemap, in the right-hand panel. */
function DraftButton({ sitemap }: { sitemap: Sitemap }) {
  const t = useT();
  const open = useStore((s) => s.draftOpen);
  const setDraftOpen = useStore((s) => s.setDraftOpen);
  const has = !!sitemap.draft?.trim();
  return (
    <button
      className={cls('tool-pill sitemap-draft-btn', open && 'is-on', has && 'is-filled')}
      aria-pressed={open}
      aria-label={t('sitemap.draft')}
      title={t('sitemap.draftTitle')}
      onClick={() => setDraftOpen(!open)}
    >
      <NoteIcon size={14} />
      <span className="tool-pill-text">{t('sitemap.draft')}</span>
    </button>
  );
}

/** Several screens picked together: what they can do together. */
function ManyControls({ n }: { n: number }) {
  const t = useT();
  const applySitemap = useStore((s) => s.applySitemap);
  const select = useStore((s) => s.select);
  return (
    <div className="tool-group">
      <span className="tool-kind">{t('sitemap.picked', { n })}</span>
      <span className="hint">{t('sitemap.pickedHint')}</span>
      <IconButton
        label={t('sitemap.removePicked', { n })}
        onClick={() => {
          const ids = selectedKeys(useStore.getState()).filter((k) => k.startsWith('screen:')).map((k) => k.slice('screen:'.length));
          applySitemap((m) => sm.removeScreens(m, ids));
          select(null);
        }}
      >
        <TrashIcon />
      </IconButton>
    </div>
  );
}

/** The dashed arrow picked in the tree: where it goes, and deleting it. */
function AlsoControls({ sitemap, from, to }: { sitemap: Sitemap; from: Id; to: Id }) {
  const t = useT();
  const applySitemap = useStore((s) => s.applySitemap);
  const select = useStore((s) => s.select);
  const a = sm.findScreen(sitemap, from)?.screen;
  const b = sm.findScreen(sitemap, to)?.screen;
  if (!a || !b || !b.also?.includes(from)) return <span className="hint">{t('sitemap.hint')}</span>;
  const name = (s: Screen) => s.name || t('sitemap.untitled');
  return (
    <div className="tool-group sitemap-also-tools">
      <span className="tool-kind">{t('sitemap.alsoArrowKind')}</span>
      <span className="sitemap-also-ends" title={t('sitemap.alsoArrow', { from: name(a), to: name(b) })}>
        <span className="sitemap-also-end">{name(a)}</span>
        <span aria-hidden="true">→</span>
        <span className="sitemap-also-end">{name(b)}</span>
      </span>
      <IconButton
        label={t('sitemap.alsoDelete')}
        onClick={() => {
          applySitemap((m) => sm.removeAlso(m, to, from));
          select(null);
        }}
      >
        <TrashIcon />
      </IconButton>
    </div>
  );
}

/** Screen or modal: a box of the tree that is a modal still counts with the modals. */
function KindMenu({ screen }: { screen: Screen }) {
  const t = useT();
  const applySitemap = useStore((s) => s.applySitemap);
  const kind = screen.kind ?? 'screen';
  return (
    <ToolMenu
      label={t('sitemap.kind.label')}
      title={`${t('sitemap.kind.label')} : ${t(`sitemap.kind.${kind}`)}`}
      className="sitemap-kind-menu"
      face={
        <>
          {kind === 'modal' && <ExtraMark kind="modal" />}
          <span className="tool-pill-text">{t(`sitemap.kind.${kind}`)}</span>
        </>
      }
    >
      {(close) => (
        <div className="menu-list" role="group" aria-label={t('sitemap.kind.label')}>
          {(['screen', 'modal'] as const).map((k) => (
            <button
              key={k}
              className={cls('menu-item', k === kind && 'is-on')}
              aria-pressed={k === kind}
              onClick={() => {
                applySitemap((m) => sm.setScreenKind(m, screen.id, k));
                close();
              }}
            >
              <span className="sitemap-kind-item">
                {k === 'modal' && <ExtraMark kind="modal" />}
                {t(`sitemap.kind.${k}`)}
              </span>
            </button>
          ))}
        </div>
      )}
    </ToolMenu>
  );
}

/**
 * What the screen should show, written in a menu: shown on the card and in
 * the list. One common version, and where it differs, one per persona.
 */
function NoteMenu({ sitemap, screen }: { sitemap: Sitemap; screen: Screen }) {
  const t = useT();
  const applySitemap = useStore((s) => s.applySitemap);
  const project = useStore((s) => s.project);
  const as = useStore((s) => knownAs(s.project, s.sitemapAs));
  const all = sitemapPersonas(project);
  // The screen's personas (every one when it has none), and those already with a version of their own.
  const own = sm.screenPersonas(sitemap, screen.id).ids;
  const tabs = all.filter((p) => (own.length ? own.includes(p.id) : true) || screen.noteBy?.[p.id]);
  const [picked, setTab] = useState<Id | null>(as && tabs.some((p) => p.id === as) ? as : null);
  const tab = picked && tabs.some((p) => p.id === picked) ? picked : null;
  const persona = tabs.find((p) => p.id === tab);
  const has = !!screen.note?.trim() || Object.keys(screen.noteBy ?? {}).length > 0;
  const value = tab ? (screen.noteBy?.[tab] ?? '') : (screen.note ?? '');
  return (
    <ToolMenu label={t('sitemap.note')} title={has ? `${t('sitemap.note')} : ${screen.note ?? ''}` : t('sitemap.note')} className={cls(has && 'is-filled')} face={<NoteIcon size={14} />}>
      {() => (
        <div className="sitemap-menu sitemap-note-menu" role="group" aria-label={t('sitemap.note')}>
          <span className="tool-kind">{t('sitemap.note')}</span>
          {tabs.length > 0 && (
            <div className="sitemap-note-tabs" role="tablist" aria-label={t('sitemap.note.versions')}>
              <button role="tab" aria-selected={!tab} className={cls(!tab && 'is-on')} onClick={() => setTab(null)}>
                {t('sitemap.note.common')}
              </button>
              {tabs.map((p) => (
                <button key={p.id} role="tab" aria-selected={tab === p.id} className={cls(tab === p.id && 'is-on', screen.noteBy?.[p.id] && 'has-own')} title={screen.noteBy?.[p.id] ? undefined : t('sitemap.note.add', { name: p.name || t('doc.unnamed') })} onClick={() => setTab(p.id)}>
                  <i style={{ background: p.color }} />
                  {p.name || t('doc.unnamed')}
                </button>
              ))}
            </div>
          )}
          <textarea
            key={tab ?? 'common'}
            className="text-field sitemap-note-field"
            aria-label={persona ? t('sitemap.col.noteFor', { name: persona.name || t('doc.unnamed') }) : t('sitemap.note')}
            placeholder={persona ? t('sitemap.note.forPlaceholder', { name: persona.name || t('doc.unnamed') }) : t('sitemap.notePlaceholder')}
            rows={5}
            autoFocus
            value={value}
            onChange={(e) => {
              const note = e.target.value;
              if (tab) applySitemap((m) => sm.setScreenNoteFor(m, screen.id, tab, note), { coalesce: `screen-note:${screen.id}:${tab}` });
              else applySitemap((m) => sm.setScreenNote(m, screen.id, note), { coalesce: `screen-note:${screen.id}` });
            }}
          />
          <span className="muted-sm">{tab ? t('sitemap.note.forHint') : tabs.length ? t('sitemap.note.commonHint') : t('sitemap.noteHint')}</span>
        </div>
      )}
    </ToolMenu>
  );
}

/** The other screens this one can also be reached from: a second path, drawn dashed in the tree. */
function AlsoMenu({ sitemap, screen }: { sitemap: Sitemap; screen: Screen }) {
  const t = useT();
  const applySitemap = useStore((s) => s.applySitemap);
  const focusLater = useStore((s) => s.focusLater);
  const also = sm.alsoFrom(sitemap, screen.id);
  const candidates = sm.alsoCandidates(sitemap, screen.id);
  const pad = (depth: number) => '\u00a0\u00a0'.repeat(depth);
  return (
    <ToolMenu
      label={t('sitemap.also')}
      title={also.length ? t('sitemap.also.from', { names: also.map((a) => a.name || t('sitemap.untitled')).join(', ') }) : t('sitemap.also')}
      face={
        <>
          <span className="sitemap-also-glyph" aria-hidden="true">⤴</span>
          <span className="tool-pill-text">{also.length}</span>
        </>
      }
    >
      {() => (
        <div className="sitemap-menu" role="group" aria-label={t('sitemap.also')}>
          <span className="tool-kind">{t('sitemap.also')}</span>
          <span className="muted-sm">{t('sitemap.alsoHint')}</span>
          {also.length === 0 ? (
            <span className="hint">{t('sitemap.alsoNone')}</span>
          ) : (
            <ul className="sitemap-link-list">
              {also.map((a) => (
                <li key={a.id}>
                  <button className="sitemap-link-open" title={t('sitemap.alsoShow')} onClick={() => focusLater(`screen:${a.id}`)}>
                    <span>{a.name || t('sitemap.untitled')}</span>
                  </button>
                  <button className="icon-btn" aria-label={t('sitemap.alsoRemove', { name: a.name || t('sitemap.untitled') })} title={t('sitemap.alsoRemove', { name: a.name || t('sitemap.untitled') })} onClick={() => applySitemap((m) => sm.removeAlso(m, screen.id, a.id))}>
                    <CloseIcon size={11} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {candidates.length > 0 && (
            <select
              className="tool-select sitemap-link-add"
              aria-label={t('sitemap.alsoAdd')}
              value=""
              onChange={(e) => {
                const from = e.target.value;
                if (from) applySitemap((m) => sm.addAlso(m, screen.id, from));
              }}
            >
              <option value="">{t('sitemap.alsoAdd')}</option>
              {candidates.map((p) => (
                <option key={p.screen.id} value={p.screen.id}>
                  {p.global ? `${t('sitemap.globalLevel')} · ` : pad(p.depth)}
                  {p.screen.name || t('sitemap.untitled')}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </ToolMenu>
  );
}

/** The selected screen: its status, global or not, personas, links, modals and messages. */
function ScreenControls({ sitemap, screen, global }: { sitemap: Sitemap; screen: Screen; global: boolean }) {
  const t = useT();
  const applySitemap = useStore((s) => s.applySitemap);
  const select = useStore((s) => s.select);
  const id = screen.id;
  return (
    <div className="tool-group">
      <KindMenu screen={screen} />
      <ToolMenu
        label={t('sitemap.status')}
        title={`${t('sitemap.status')} : ${t(`sitemap.status.${screen.status}`)}`}
        face={
          <>
            <span className={cls('sitemap-status-dot', `is-${screen.status}`)} />
            <span className="tool-pill-text">{t(`sitemap.status.${screen.status}`)}</span>
          </>
        }
      >
        {(close) => (
          <div className="menu-list" role="group" aria-label={t('sitemap.status')}>
            {sm.SCREEN_STATUSES.map((st: ScreenStatus) => (
              <button
                key={st}
                className={cls('menu-item sitemap-status-item', st === screen.status && 'is-on')}
                aria-pressed={st === screen.status}
                onClick={() => {
                  applySitemap((m) => sm.setScreen(m, id, { status: st }));
                  close();
                }}
              >
                <span className={cls('sitemap-status-dot', `is-${st}`)} />
                {t(`sitemap.status.${st}`)}
              </button>
            ))}
          </div>
        )}
      </ToolMenu>
      <button
        className={cls('tool-icon', global && 'is-on')}
        aria-pressed={global}
        aria-label={t('sitemap.global')}
        title={`${t('sitemap.global')} · ${t('sitemap.globalHint')}`}
        onClick={() => applySitemap((m) => sm.setGlobal(m, id, !global))}
      >
        <GlobeIcon />
      </button>
      <NoteMenu sitemap={sitemap} screen={screen} />
      <PersonasMenu sitemap={sitemap} screen={screen} />
      <LinksMenu screen={screen} />
      <AlsoMenu sitemap={sitemap} screen={screen} />
      <ExtrasMenu screen={screen} />
      <IconButton
        label={t('sitemap.remove')}
        onClick={() => {
          applySitemap((m) => sm.removeScreen(m, id));
          select(null);
        }}
      >
        <TrashIcon />
      </IconButton>
    </div>
  );
}

function PersonasMenu({ sitemap, screen }: { sitemap: Sitemap; screen: Screen }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const applySitemap = useStore((s) => s.applySitemap);
  const personas = sitemapPersonas(project);
  if (personas.length === 0) return null;
  const { ids, from } = sm.screenPersonas(sitemap, screen.id);
  const shown = ids.flatMap((pid) => personas.filter((p) => p.id === pid));
  const chip = (p: (typeof personas)[number]) => {
    const on = ids.includes(p.id);
    const name = p.name || t('doc.unnamed');
    return (
      <button
        key={p.id}
        className={cls('persona-chip', on && 'is-on', on && from && 'is-inherited')}
        aria-pressed={on}
        title={on ? t('flow.removePersona', { name }) : t('flow.addPersona', { name })}
        onClick={() => applySitemap((m) => sm.toggleScreenPersona(m, screen.id, p.id))}
      >
        <PersonaDot persona={p} className="persona-chip-dot" />
        {name}
      </button>
    );
  };
  const fromSheets = personas.filter((p) => !p.free);
  const free = personas.filter((p) => p.free);
  return (
    <ToolMenu
      label={t('sitemap.personas')}
      title={from ? t('sitemap.inheritedHint', { name: from.name || t('sitemap.untitled') }) : t('sitemap.personas')}
      className={cls('sitemap-personas-menu', shown.length > 0 && 'has-faces')}
      face={
        <>
          <span className={cls('avatar-stack', from && 'is-inherited')}>
            {shown.slice(0, 3).map((p) => (
              <PersonaDot key={p.id} persona={p} className="persona-chip-dot" />
            ))}
            {shown.length > 3 && <span className="avatar-more">+{shown.length - 3}</span>}
          </span>
          <span className="tool-pill-text">{t('sitemap.personas')}</span>
        </>
      }
    >
      {() => (
        <div className="flow-persona-picks" role="group" aria-label={t('sitemap.personas')}>
          <div className="persona-chips persona-chips-list">{fromSheets.map(chip)}</div>
          {free.length > 0 && (
            <>
              <span className="muted-sm">{t('sitemap.personas.free')}</span>
              <div className="persona-chips persona-chips-list">{free.map(chip)}</div>
            </>
          )}
          {from && <span className="hint">{t('sitemap.inheritedHint', { name: from.name || t('sitemap.untitled') })}</span>}
          {!from && ids.length === 0 && <span className="hint">{t('sitemap.personas.everyone')}</span>}
          {screen.personaIds && (
            <button className="btn btn-sm" onClick={() => applySitemap((m) => sm.inheritScreenPersonas(m, screen.id))}>
              {t('sitemap.inheritBack')}
            </button>
          )}
        </div>
      )}
    </ToolMenu>
  );
}

/** What a screen can be linked to: the cards of the project's flows, the steps of its maps. */
function linkTargets(project: Project): { group: string; options: { value: string; label: string }[] }[] {
  return project.docs.flatMap((d) => {
    if (d.kind === 'flow') {
      const options = d.flow.nodes.filter((n) => n.text.trim()).map((n) => ({ value: `node|${d.id}|${n.id}`, label: n.text.trim() }));
      return options.length ? [{ group: docLabel(project, d.id), options }] : [];
    }
    if (d.kind === 'mission-map') {
      const options = d.map.steps.map((s, i) => ({ value: `step|${d.id}|${s.id}`, label: `${i + 1} · ${s.title.trim() || '…'}` }));
      return options.length ? [{ group: docLabel(project, d.id), options }] : [];
    }
    return [];
  });
}

const linkValue = (l: ScreenLink) => `${l.kind}|${l.docId}|${l.id}`;

function LinksMenu({ screen }: { screen: Screen }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const applySitemap = useStore((s) => s.applySitemap);
  const setDoc = useStore((s) => s.setDoc);
  const focusLater = useStore((s) => s.focusLater);
  const links = liveLinks(project, screen);
  const taken = new Set(links.map(linkValue));
  const groups = linkTargets(project)
    .map((g) => ({ ...g, options: g.options.filter((o) => !taken.has(o.value)) }))
    .filter((g) => g.options.length);
  const open = (l: ScreenLink) => {
    setDoc(l.docId);
    focusLater(`${l.kind}:${l.id}`);
  };
  return (
    <ToolMenu
      label={t('sitemap.links')}
      title={t('sitemap.linksHint')}
      face={
        <>
          <LinkIcon />
          <span className="tool-pill-text">{links.length}</span>
        </>
      }
    >
      {() => (
        <div className="sitemap-menu" role="group" aria-label={t('sitemap.links')}>
          <span className="muted-sm">{t('sitemap.linksHint')}</span>
          {links.length === 0 ? (
            <span className="hint">{t('sitemap.linkNone')}</span>
          ) : (
            <ul className="sitemap-link-list">
              {links.map((l) => {
                const r = resolveScreenLink(project, l)!;
                return (
                  <li key={linkValue(l)}>
                    <button className="sitemap-link-open" title={t('sitemap.linkOpen', { name: r.where })} onClick={() => open(l)}>
                      <span>{r.label}</span>
                      <span className="muted-sm">{r.where}</span>
                    </button>
                    <button className="icon-btn" aria-label={t('sitemap.linkRemove')} title={t('sitemap.linkRemove')} onClick={() => applySitemap((m) => sm.removeScreenLink(m, screen.id, l))}>
                      <CloseIcon size={11} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {groups.length > 0 ? (
            <select
              className="tool-select sitemap-link-add"
              aria-label={t('sitemap.linkAdd')}
              value=""
              onChange={(e) => {
                const [kind, docId, target] = e.target.value.split('|');
                if (!target) return;
                applySitemap((m) => sm.addScreenLink(m, screen.id, { kind: kind as ScreenLink['kind'], docId, id: target }));
              }}
            >
              <option value="">{t('sitemap.linkAdd')}</option>
              {groups.map((g) => (
                <optgroup key={g.group} label={g.group}>
                  {g.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          ) : (
            links.length === 0 && <span className="muted-sm">{t('sitemap.nothingToLink')}</span>
          )}
        </div>
      )}
    </ToolMenu>
  );
}

function ExtrasMenu({ screen }: { screen: Screen }) {
  const t = useT();
  const applySitemap = useStore((s) => s.applySitemap);
  const extras = screen.extras ?? [];
  const focusId = useRef<Id | null>(null);
  const add = (kind: (typeof sm.EXTRA_KINDS)[number]) => {
    applySitemap((m) => {
      const r = sm.addScreenExtra(m, screen.id, kind, t(`sitemap.extraNew.${kind}`));
      focusId.current = r.id;
      return r.sitemap;
    });
  };
  return (
    <ToolMenu
      label={t('sitemap.extras')}
      title={t('sitemap.extras')}
      face={
        extras.length ? (
          <>
            {sm.EXTRA_KINDS.filter((k) => extras.some((x) => x.kind === k)).map((k) => (
              <ExtraMark key={k} kind={k} />
            ))}
            <span className="tool-pill-text">{extras.length}</span>
          </>
        ) : (
          <>
            <ExtraMark kind="modal" />
            <span className="tool-pill-text">0</span>
          </>
        )
      }
    >
      {() => (
        <div className="sitemap-menu sitemap-extras-menu" role="group" aria-label={t('sitemap.extras')}>
          <span className="tool-kind">{t('sitemap.extras')}</span>
          {extras.length === 0 && <span className="hint">{t('sitemap.extrasNone')}</span>}
          {extras.map((x) => (
            <div key={x.id} className="sitemap-extra-edit">
              <ExtraMark kind={x.kind} />
              <input
                className="text-field"
                aria-label={t('sitemap.extraName')}
                value={x.name}
                ref={(el) => {
                  if (el && focusId.current === x.id) {
                    focusId.current = null;
                    el.focus();
                    el.select();
                  }
                }}
                onChange={(e) => {
                  const name = e.target.value;
                  applySitemap((m) => sm.setScreenExtra(m, screen.id, x.id, { name }), { coalesce: `extra-name:${x.id}` });
                }}
              />
              <select className="tool-select" aria-label={t('sitemap.extraKind')} value={x.kind} onChange={(e) => applySitemap((m) => sm.setScreenExtra(m, screen.id, x.id, { kind: e.target.value as typeof x.kind }))}>
                {sm.EXTRA_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`sitemap.extra.${k}`)}
                  </option>
                ))}
              </select>
              <button className="icon-btn" aria-label={t('sitemap.extraRemove', { name: x.name })} title={t('sitemap.extraRemove', { name: x.name })} onClick={() => applySitemap((m) => sm.removeScreenExtra(m, screen.id, x.id))}>
                <CloseIcon size={11} />
              </button>
            </div>
          ))}
          <div className="sitemap-extra-add">
            {sm.EXTRA_KINDS.map((k) => (
              <button key={k} className="btn btn-sm" aria-label={t('sitemap.extraAdd', { kind: t(`sitemap.extra.${k}`) })} onClick={() => add(k)}>
                <ExtraMark kind={k} /> {t(`sitemap.extra.${k}`)}
              </button>
            ))}
          </div>
        </div>
      )}
    </ToolMenu>
  );
}
