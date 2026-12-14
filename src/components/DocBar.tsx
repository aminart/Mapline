// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useStore, useT } from '../store';
import { addPersonaLinks, addSitemap, docLabel, removeDocument } from '../actions';
import { moveDoc, renameDoc } from '../model/project';
import type { ProjectDoc } from '../model/types';
import { CloseIcon, FlowIcon, PasteIcon, MapIcon, PencilIcon, PersonIcon, PersonLinksIcon, PlusIcon, SitemapIcon } from './Icons';
import { cls } from './cls';
import { ToolMenu } from './ToolControls';
import { baselineOf, targetsOf } from '../model/states';
import { startDrag, useDropTarget, type DropPoint } from './dnd';
import { copyDoc, duplicateDoc, pasteCopiedDoc, useCopiedDoc } from '../docClipboard';

/** The documents of the active project, as tabs: its maps, persona sheets and flows. */
export function DocBar() {
  const t = useT();
  const project = useStore((s) => s.project);
  const docId = useStore((s) => s.docId);
  const setDoc = useStore((s) => s.setDoc);
  const setNewSheet = useStore((s) => s.setNewSheet);
  const setNewFlowOpen = useStore((s) => s.setNewFlowOpen);
  const setNewMapOpen = useStore((s) => s.setNewMapOpen);
  const applyProject = useStore((s) => s.applyProject);
  const [editing, setEditing] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  // Where a dragged tab would land, shown by a bar beside a tab.
  const [dropAt, setDropAt] = useState<Insertion | null>(null);
  const drop = useDropTarget(
    'doc',
    (drag, at) => {
      setDropAt(null);
      const to = insertionAt(barRef.current, at);
      if (to) applyProject((p) => moveDoc(p, drag.id, to.to));
    },
    (_drag, at) => setDropAt(insertionAt(barRef.current, at)),
  );
  const shownDrop = drop.over ? dropAt : null;
  /** Alt+Shift+← / →: moves the focused tab one place, and keeps the focus on it. */
  const onTabKey = (e: KeyboardEvent, id: string, index: number) => {
    // Ctrl/Cmd + C, V, D on a focused tab: copy it, paste after it, duplicate it.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      const k = e.key.toLowerCase();
      const run = k === 'c' ? () => copyDoc(id) : k === 'v' ? () => void pasteCopiedDoc(id) : k === 'd' ? () => duplicateDoc(id) : null;
      if (run) {
        // Not a card's shortcut as well.
        e.preventDefault();
        e.stopPropagation();
        run();
      }
      return;
    }
    if (!e.altKey || !e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const to = e.key === 'ArrowLeft' ? index - 1 : index + 2;
    if (to < 0 || to > project.docs.length) return;
    applyProject((p) => moveDoc(p, id, to));
    requestAnimationFrame(() => barRef.current?.querySelector<HTMLElement>(`[data-doc="${CSS.escape(id)}"] .doc-tab-btn`)?.focus());
  };
  // Shown once a lang change re-renders; labels come from the store's language.
  useStore((s) => s.lang);
  const removable = project.docs.length > 1;
  const pasted = useCopiedDoc();
  const pasteLabel = pasted && (pasted.project ? t('doc.pasteFrom', { name: pasted.name, project: pasted.project }) : t('doc.paste', { name: pasted.name }));
  // The tab menu, opened by a right-click at (x, y).
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  return (
    <div ref={barRef} className={cls('docbar', drop.over && 'is-drop')} role="tablist" aria-label={t('doc.label')} {...drop.props}>
      {project.docs.map((doc, index) => {
        const label = docLabel(project, doc.id);
        const active = doc.id === docId;
        // A sheet is named after its persona; maps and flows have their own name.
        const renamable = doc.kind !== 'persona';
        return (
          <div
            key={doc.id}
            data-doc={doc.id}
            className={cls(
              'doc-tab',
              active && 'is-active',
              shownDrop?.mark === index && (shownDrop.after ? 'drop-after' : 'drop-before'),
            )}
          >
            {editing === doc.id ? (
              <RenameField doc={doc} done={() => setEditing(null)} />
            ) : (
              <button
                className="doc-tab-btn"
                role="tab"
                aria-selected={active}
                title={t(renamable ? 'doc.renameHint' : 'doc.moveHint')}
                onPointerDown={(e) => project.docs.length > 1 && startDrag(e, { kind: 'doc', id: doc.id }, e.currentTarget.parentElement)}
                onKeyDown={(e) => onTabKey(e, doc.id, index)}
                onClick={() => setDoc(doc.id)}
                onDoubleClick={() => renamable && setEditing(doc.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ id: doc.id, x: e.clientX, y: e.clientY });
                }}
              >
                {doc.kind === 'mission-map' ? <MapIcon /> : doc.kind === 'flow' ? <FlowIcon /> : doc.kind === 'sitemap' ? <SitemapIcon /> : doc.kind === 'persona-links' ? <PersonLinksIcon /> : <PersonIcon />}
                {label}
                {baselineOf(project, doc.id) ? (
                  <span className="state-badge state-badge-target">{t('state.target')}</span>
                ) : targetsOf(project, doc.id).length > 0 ? (
                  <span className="state-badge">{t('state.current')}</span>
                ) : null}
              </button>
            )}
            {renamable && editing !== doc.id && (
              <button className="icon-btn doc-tab-action" aria-label={t('doc.rename', { name: label })} title={t('doc.rename', { name: label })} onClick={() => setEditing(doc.id)}>
                <PencilIcon size={11} />
              </button>
            )}
            {removable && (
              <button className="icon-btn doc-tab-action" aria-label={t('doc.remove', { name: label })} title={t('doc.remove', { name: label })} onClick={() => removeDocument(doc.id)}>
                <CloseIcon size={11} />
              </button>
            )}
          </div>
        );
      })}
      {/* One button for the four kinds of document: four used to take ~600 px of the bar. */}
      <ToolMenu
        className="doc-add-menu"
        label={t('doc.addAny')}
        face={
          <>
            <PlusIcon size={12} /> {t('doc.addAny')}
          </>
        }
      >
        {(close) => (
          <div className="doc-add-list" role="menu">
            {(
              [
                [<MapIcon key="i" />, t('doc.addMap'), () => setNewMapOpen(true)],
                [<PersonIcon key="i" />, t('doc.add'), () => setNewSheet({ personaId: null })],
                [<FlowIcon key="i" />, t('doc.addFlow'), () => setNewFlowOpen(true)],
                [<SitemapIcon key="i" />, t('doc.addSitemap'), addSitemap],
                [<PersonLinksIcon key="i" />, t('doc.addPersonaLinks'), addPersonaLinks],
                ...(pasteLabel ? ([[<PasteIcon key="i" />, pasteLabel, () => void pasteCopiedDoc()]] as const) : []),
              ] as const
            ).map(([icon, label, run]) => (
              <button
                key={label}
                className="doc-add-item"
                role="menuitem"
                onClick={() => {
                  close();
                  run();
                }}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
        )}
      </ToolMenu>
      {menu && <TabMenu {...menu} pasteLabel={pasteLabel} close={() => setMenu(null)} />}
    </div>
  );
}

/** The menu of a tab, at the right-click: copy, duplicate, paste after it. */
function TabMenu({ id, x, y, pasteLabel, close }: { id: string; x: number; y: number; pasteLabel: string | null; close: () => void }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('button')?.focus();
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', close);
    };
  }, [close]);
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
  const items: [string, string, () => void][] = [
    [t('doc.copy'), `${mod}C`, () => copyDoc(id)],
    [t('doc.duplicate'), `${mod}D`, () => duplicateDoc(id)],
    ...(pasteLabel ? [[pasteLabel, `${mod}V`, () => void pasteCopiedDoc(id)] as [string, string, () => void]] : []),
  ];
  // Kept inside the window.
  const left = Math.min(x, window.innerWidth - 300);
  return (
    <div ref={ref} className="popover-panel doc-tab-menu" role="menu" aria-label={t('doc.menu', { name: docLabel(project, id) })} style={{ left, top: y + 4 }}>
      {items.map(([label, keys, run]) => (
        <button
          key={label}
          className="doc-add-item"
          role="menuitem"
          onClick={() => {
            close();
            run();
          }}
        >
          <span className="doc-tab-menu-label">{label}</span>
          <kbd>{keys}</kbd>
        </button>
      ))}
    </div>
  );
}

/**
 * Where a tab dropped at `at` goes: before the first tab of the pointer's row
 * whose middle is right of it, or after the last tab of that row. Tabs wrap on
 * several rows, so the row is the one under the pointer (or the nearest).
 */
interface Insertion {
  /** For moveDoc: the index of the tab it goes before. */
  to: number;
  /** The tab the bar is drawn beside, and on which side. */
  mark: number;
  after: boolean;
}

function insertionAt(bar: HTMLElement | null, at: DropPoint): Insertion | null {
  if (!bar) return null;
  const tabs = Array.from(bar.querySelectorAll<HTMLElement>(':scope > .doc-tab')).map((el) => el.getBoundingClientRect());
  if (tabs.length === 0) return null;
  const gap = (r: DOMRect) => (at.y < r.top ? r.top - at.y : at.y > r.bottom ? at.y - r.bottom : 0);
  const nearest = Math.min(...tabs.map(gap));
  let last = -1;
  for (let i = 0; i < tabs.length; i++) {
    if (gap(tabs[i]) !== nearest) continue;
    if (at.x < tabs[i].left + tabs[i].width / 2) return { to: i, mark: i, after: false };
    last = i;
  }
  return { to: last + 1, mark: last, after: true };
}

/** The name of a map or flow, edited in its tab: Enter or leaving keeps it, Escape cancels. */
function RenameField({ doc, done }: { doc: ProjectDoc; done: () => void }) {
  const t = useT();
  const applyProject = useStore((s) => s.applyProject);
  const [value, setValue] = useState(doc.name);
  const cancelled = useRef(false);
  const commit = () => {
    if (cancelled.current) return;
    const name = value.trim();
    if (name !== doc.name) applyProject((p) => renameDoc(p, doc.id, name));
    done();
  };
  return (
    <input
      className="doc-tab-input"
      autoFocus
      aria-label={t(doc.kind === 'flow' ? 'flow.name' : doc.kind === 'sitemap' ? 'sitemap.name' : doc.kind === 'persona-links' ? 'plinks.name' : 'doc.mapName')}
      placeholder={t(doc.kind === 'flow' ? 'flow.default' : doc.kind === 'sitemap' ? 'sitemap.default' : doc.kind === 'persona-links' ? 'plinks.default' : 'doc.missionMap')}
      value={value}
      size={Math.max(8, value.length + 1)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          cancelled.current = true;
          done();
        }
      }}
    />
  );
}
