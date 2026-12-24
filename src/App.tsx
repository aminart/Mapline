// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { ConfirmDialog } from './components/ConfirmDialog';
import { useEffect, useRef, useState } from 'react';
import { activeFlow, useStore, useT } from './store';
import { closeTab, open, save } from './actions';
import { TopBar } from './components/TopBar';
import { FormatToolbar } from './components/FormatToolbar';
import { SheetToolbar } from './components/SheetToolbar';
import { SheetView } from './components/SheetView';
import { FlowView } from './components/FlowView';
import { FlowToolbar } from './components/FlowToolbar';
import { SitemapView } from './components/SitemapView';
import { SitemapToolbar } from './components/SitemapToolbar';
import { PersonaLinksView } from './components/PersonaLinksView';
import { PersonaLinksToolbar } from './components/PersonaLinksToolbar';
import { SheetPreview } from './components/SheetPreview';
import { DocBar } from './components/DocBar';
import { StateBar } from './components/StateBar';
import { FollowBar } from './components/MapFollow';
import { BaseFlow } from './components/FlowCompare';
import { useFlowSplit } from './components/useDiff';
import { ChevronDown, ChevronRight, FitIcon } from './components/Icons';
import { NewSheetDialog } from './components/NewSheetDialog';
import { Board } from './components/Board';
import { NewFlowDialog, NewMapDialog, NewProjectDialog, StartScreen } from './components/Templates';
import { WhatsNew } from './components/WhatsNew';
import { BusyOverlay } from './components/BusyOverlay';
import { CommentsPanel } from './components/CommentsPanel';
import { SitemapDraftPanel } from './components/SitemapView';
import { ExportDialog } from './components/ExportDialog';
import { PresentShots, ShotImportDialog, ShotViewer, presentHasShots } from './components/FlowShots';
import { PresentationBar, fitToWindow, presentGo, startPresentation, stopPresentation } from './components/Presentation';
import { removeLink } from './model/ops';
import { removeFlowLink } from './model/flow';
import { removeNode, removeRelation, removeZone } from './model/personaLinks';
import { findDoc } from './model/project';
import { cls } from './components/cls';
import { installCardClipboard } from './cardClipboard';
import { installMultiSelect } from './multiSelect';

/** Clears the selection and leaves the field being edited. */
function deselect() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  useStore.getState().select(null);
}

/** Clicking an empty part of the canvas or board deselects. */
function onCanvasPointerDown(e: React.PointerEvent) {
  const target = e.target as Element;
  if (target.closest('.box, button, input, textarea, select, label, a, .links, .link-label, .sitemap-also-hit, .ghost, .grip, .note, dialog, .sitemap-list tr, .plinks-node, .plinks-zone-bar, .plinks-pop')) return;
  if (useStore.getState().sel) deselect();
}

/** The document shown in the active tab, by kind. */
function DocView() {
  const activeId = useStore((s) => s.activeId);
  const docId = useStore((s) => s.docId);
  const kind = useStore((s) => findDoc(s.project, s.docId)?.kind);
  switch (kind) {
    case 'mission-map':
      return <Board key={`${activeId}:${docId}`} />;
    case 'persona':
      return <SheetView key={`${activeId}:${docId}`} />;
    case 'flow':
      return <FlowView key={`${activeId}:${docId}`} />;
    case 'sitemap':
      return <SitemapView key={`${activeId}:${docId}`} />;
    case 'persona-links':
      return <PersonaLinksView key={`${activeId}:${docId}`} />;
    default:
      return null;
  }
}

/** Share of the height the current state takes over the target, kept while the app runs. */
let splitShare = 0.5;
let splitCollapsed = false;
const clampShare = (v: number) => Math.min(0.85, Math.max(0.15, v));

/**
 * A flow's target state compared with its current state: the current state
 * above, read only, the target below; scrolling one sideways scrolls both.
 * The bar between them resizes them, or folds the current state away.
 */
function SplitView() {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLElement>(null);
  const bottom = useRef<HTMLElement>(null);
  const syncing = useRef(false);
  const [share, setShareState] = useState(splitShare);
  const [collapsed, setCollapsedState] = useState(splitCollapsed);
  const setShare = (v: number) => setShareState((splitShare = clampShare(v)));
  const setCollapsed = (v: boolean) => setCollapsedState((splitCollapsed = v));
  const sync = (from: HTMLElement | null, to: HTMLElement | null) => {
    if (!from || !to) return;
    if (syncing.current) {
      syncing.current = false;
      return;
    }
    if (to.scrollLeft !== from.scrollLeft) {
      syncing.current = true;
      to.scrollLeft = from.scrollLeft;
    }
  };
  // Unfolded, the current state comes back where the target is scrolled.
  useEffect(() => {
    if (!collapsed && top.current && bottom.current) top.current.scrollLeft = bottom.current.scrollLeft;
  }, [collapsed]);
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (collapsed || (e.target as HTMLElement).closest('button')) return;
    const box = root.current?.getBoundingClientRect();
    if (!box) return;
    e.preventDefault();
    const move = (ev: PointerEvent) => setShare((ev.clientY - box.top) / box.height);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return (
    <div className="split" ref={root}>
      {!collapsed && (
        <main
          ref={top}
          className="canvas canvas-pane canvas-base"
          style={{ flex: `0 0 ${share * 100}%` }}
          aria-label={t('state.current')}
          onScroll={() => sync(top.current, bottom.current)}
        >
          <BaseFlow />
        </main>
      )}
      <div
        className={cls('split-handle', collapsed && 'is-collapsed')}
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('state.resize')}
        aria-valuenow={Math.round(share * 100)}
        tabIndex={collapsed ? -1 : 0}
        onPointerDown={drag}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') setShare(share - 0.05);
          else if (e.key === 'ArrowDown') setShare(share + 0.05);
        }}
      >
        <button className="split-fold" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
          {t(collapsed ? 'state.expand' : 'state.collapse')}
        </button>
      </div>
      <main ref={bottom} className="canvas canvas-pane" onPointerDown={onCanvasPointerDown} onScroll={() => sync(bottom.current, top.current)}>
        <DocView />
      </main>
    </div>
  );
}

export function App() {
  const t = useT();
  const activeId = useStore((s) => s.activeId);
  const zoom = useStore((s) => s.zoom);
  const setZoom = useStore((s) => s.setZoom);
  const lang = useStore((s) => s.lang);
  const presenting = useStore((s) => s.presentStep !== null);
  const kind = useStore((s) => findDoc(s.project, s.docId)?.kind);
  const commenting = useStore((s) => s.commentsOpen) && activeId !== null && !presenting;
  const drafting = useStore((s) => s.draftOpen) && activeId !== null && kind === 'sitemap' && !presenting;
  const previewing = (useStore((s) => s.sheetPreview !== null) && kind === 'mission-map' && !presenting) || commenting || drafting;
  const split = useFlowSplit() && !presenting;
  // Presenting a flow's column that has captures: they show large on the right.
  const presentShots = useStore((s) => kind === 'flow' && presentHasShots(activeFlow(s) ?? null, s.presentStep));

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => installCardClipboard(), []);
  useEffect(() => installMultiSelect(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      if (s.presentStep !== null) {
        const keys: Record<string, () => void> = {
          ArrowRight: () => presentGo(1),
          ArrowDown: () => presentGo(1),
          PageDown: () => presentGo(1),
          ' ': () => presentGo(1),
          ArrowLeft: () => presentGo(-1),
          ArrowUp: () => presentGo(-1),
          PageUp: () => presentGo(-1),
          Home: () => presentGo('overview'),
          Escape: stopPresentation,
        };
        const run = keys[e.key];
        if (run) {
          e.preventDefault();
          run();
        }
        return;
      }
      if (e.key === 'F5' && s.activeId) {
        e.preventDefault();
        startPresentation();
        return;
      }
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]');
      if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && s.sel?.startsWith('link:')) {
        const id = s.sel.slice('link:'.length);
        s.apply((d) => removeLink(d, id));
        s.select(null);
        e.preventDefault();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && s.sel?.startsWith('flink:')) {
        const id = s.sel.slice('flink:'.length);
        s.applyFlow((f) => removeFlowLink(f, id));
        s.select(null);
        e.preventDefault();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && s.sel && /^p(rel|node|zone):/.test(s.sel)) {
        const [kind, id] = s.sel.split(':');
        s.applyPersonaLinks((m) => (kind === 'prel' ? removeRelation(m, id) : kind === 'pnode' ? removeNode(m, id) : removeZone(m, id)));
        s.select(null);
        e.preventDefault();
        return;
      }
      if (e.key === 'Escape') {
        if (s.linkFrom) s.setLinkFrom(null);
        else if (s.tool === 'link') s.setTool('select');
        else deselect();
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'n') s.setNewProjectOpen(true);
      else if (k === 'o') open();
      else if (!s.activeId) return;
      else if (k === 'z' && !e.shiftKey) s.undo();
      else if ((k === 'z' && e.shiftKey) || k === 'y') s.redo();
      else if (k === 's') save(e.shiftKey);
      else if (k === 'w') closeTab(s.activeId);
      else if (k === 'e') s.setExportOpen(true);
      else if (k === '=' || k === '+') s.setZoom(s.zoom + 0.1);
      else if (k === '-') s.setZoom(s.zoom - 0.1);
      else if (k === '0') s.setZoom(1);
      else if (k === '1') fitToWindow();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={cls('app', presenting && 'is-presenting', presentShots && 'has-present-shots', previewing && 'has-preview')}>
      {!presenting && <TopBar />}
      {!presenting && <WhatsNew />}
      {activeId && !presenting && <DocBar />}
      {activeId && !presenting && (kind === 'persona' ? <SheetToolbar /> : kind === 'flow' ? <FlowToolbar /> : kind === 'sitemap' ? <SitemapToolbar /> : kind === 'persona-links' ? <PersonaLinksToolbar /> : <FormatToolbar />)}
      {activeId && !presenting && (kind === 'mission-map' || kind === 'flow') && <StateBar />}
      {activeId && !presenting && kind === 'mission-map' && <FollowBar />}
      <div className="workspace">
        {split ? (
          <SplitView />
        ) : (
          <main className="canvas" onPointerDown={onCanvasPointerDown}>
            {activeId ? <DocView /> : <StartScreen />}
          </main>
        )}
        {activeId && kind === 'mission-map' && !presenting && <SheetPreview />}
        {commenting && <CommentsPanel />}
        {drafting && <SitemapDraftPanel />}
      </div>
      {presenting && kind === 'flow' && <PresentShots />}
      {presenting && <PresentationBar />}
      {activeId && !presenting && (
        <div className="zoom-ctl" role="group" aria-label={t('zoom.label')}>
          <button aria-label={t('zoom.out')} onClick={() => setZoom(zoom - 0.1)}>
            −
          </button>
          <button className="zoom-value" aria-label={t('zoom.reset')} onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)} %
          </button>
          <button aria-label={t('zoom.in')} onClick={() => setZoom(zoom + 0.1)}>
            +
          </button>
          <span className="zoom-sep" aria-hidden="true" />
          <button className="zoom-fit" aria-label={t('zoom.fit')} title={`${t('zoom.fit')} (Ctrl+1)`} onClick={fitToWindow}>
            <FitIcon size={15} />
          </button>
        </div>
      )}
      <NewProjectDialog />
      {activeId && <NewSheetDialog />}
      {activeId && <NewFlowDialog />}
      {activeId && <NewMapDialog />}
      <ConfirmDialog />
      <BusyOverlay />
      {activeId && <ExportDialog />}
      {activeId && kind === 'flow' && <ShotImportDialog />}
      {activeId && kind === 'flow' && <ShotViewer />}
    </div>
  );
}
