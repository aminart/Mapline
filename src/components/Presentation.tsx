// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useEffect } from 'react';
import { activeFlow, activeMap, activeSitemap, useMap, useStore, useT } from '../store';
import { branchIds, findScreen } from '../model/sitemap';
import { sitemapPersonas, sitemapPlan } from '../model/sitemapPersonas';
import { flowColumns, flowStepName } from '../model/flow';
import { normalizePhases, phaseIndexOf } from '../model/ops';
import { mapPersonas, mapPlan, type MapPart } from '../model/mapPersonas';
import { findDoc } from '../model/project';
import type { Project } from '../model/types';
import { docLabel } from '../actions';
import { boardRef } from './Board';
import { isDesktop } from '../lib/fileio';
import { ChevronLeft, ChevronRight, CloseIcon, FlowIcon } from './Icons';
import { flowsDetailing } from '../model/links';

let zoomBefore = 1;
/** Stops listening for the window leaving full screen. */
let unwatchFullscreen: (() => void) | null = null;

async function setFullscreen(on: boolean) {
  try {
    if (isDesktop) {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().setFullscreen(on);
    } else if (on && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
    } else if (!on && document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    // Presenting still works in a normal window.
  }
}

/**
 * Leaving full screen some other way (Esc in Safari, which keeps the key for
 * itself, or the window's own button) ends the presentation too.
 */
async function watchFullscreenExit() {
  unwatchFullscreen?.();
  unwatchFullscreen = null;
  try {
    if (isDesktop) {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      // macOS animates into full screen: only a window seen full screen can leave it.
      let seen = await win.isFullscreen();
      const unlisten = await win.onResized(async () => {
        const full = await win.isFullscreen();
        if (full) seen = true;
        else if (seen) stopPresentation();
      });
      unwatchFullscreen = unlisten;
    } else if (document.fullscreenElement) {
      const onChange = () => {
        if (!document.fullscreenElement) stopPresentation();
      };
      document.addEventListener('fullscreenchange', onChange);
      unwatchFullscreen = () => document.removeEventListener('fullscreenchange', onChange);
    }
  } catch {
    // Esc and the close button still end it.
  }
}

export function startPresentation() {
  const s = useStore.getState();
  if (!s.activeId || s.presentStep !== null) return;
  zoomBefore = s.zoom;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  useStore.setState({ sel: null, tool: 'select', linkFrom: null });
  s.setPresentStep(-1);
  setFullscreen(true).then(() => {
    // Started and stopped before full screen came on: nothing to watch.
    if (useStore.getState().presentStep !== null) watchFullscreenExit();
  });
}

export function stopPresentation() {
  const s = useStore.getState();
  if (s.presentStep === null) return;
  unwatchFullscreen?.();
  unwatchFullscreen = null;
  s.setPresentStep(null);
  s.setZoom(zoomBefore);
  setFullscreen(false);
}

/**
 * The last position in a document: a map's last step (the last persona's, persona by persona), a flow's last column,
 * a sitemap's last branch (or its global screens); -1 (the whole page) for a sheet.
 */
function lastStep(project: Project, docId: string): number {
  const doc = findDoc(project, docId);
  if (doc?.kind === 'mission-map') return mapPlan(doc.map, { ...useStore.getState(), docId }).length - 1;
  if (doc?.kind === 'flow') return flowColumns(doc.flow).length - 1;
  if (doc?.kind === 'sitemap') {
    const { folded, sitemapAs } = useStore.getState();
    return sitemapPlan(project, doc.sitemap, folded, sitemapAs).length - 1;
  }
  return -1;
}

/**
 * Moves through the presentation, which covers the whole project: each
 * document in turn, a map as its overview (-1) and then each step, a flow
 * as its overview and then each column of cards, a sheet as one page.
 */
export function presentGo(delta: number | 'overview') {
  const s = useStore.getState();
  if (s.presentStep === null) return;
  if (delta === 'overview') {
    s.setPresentStep(-1);
    return;
  }
  const docs = s.project.docs;
  const at = docs.findIndex((d) => d.id === s.docId);
  const next = s.presentStep + delta;
  if (next > lastStep(s.project, s.docId)) {
    if (at < docs.length - 1) s.presentAt(docs[at + 1].id, -1);
  } else if (next < -1) {
    if (at > 0) s.presentAt(docs[at - 1].id, lastStep(s.project, docs[at - 1].id));
  } else {
    s.setPresentStep(next);
  }
}

/**
 * Fits the whole document in the window, never larger than life. The room
 * kept free is the canvas padding, plus the presentation bar when presenting.
 */
export function fitZoom(bottom = 140): number {
  const board = boardRef.current;
  const canvas = board?.closest('.canvas');
  if (!board || !(canvas instanceof HTMLElement)) return 1;
  const w = (canvas.clientWidth - 64) / board.offsetWidth;
  const h = (canvas.clientHeight - bottom) / board.offsetHeight;
  return Math.min(1, w, h);
}

/** A map's step: the board's whole height in the window, never larger than life. */
function heightZoom(): number {
  const board = boardRef.current;
  const canvas = board?.closest('.canvas');
  if (!board || !(canvas instanceof HTMLElement)) return 1;
  return Math.min(1, (canvas.clientHeight - 140) / board.offsetHeight);
}

/** « Ajuster à l'écran » while editing: the whole document, back at its top left corner. */
export function fitToWindow() {
  const s = useStore.getState();
  s.setZoom(fitZoom(32 + 96));
  requestAnimationFrame(() => boardRef.current?.closest('.canvas')?.scrollTo({ left: 0, top: 0 }));
}

/** Zooms a flow so that its cards fill the window's height, a bit larger than life. */
function flowZoom(): number {
  const flow = boardRef.current?.querySelector('.flow');
  const canvas = boardRef.current?.closest('.canvas');
  if (!(flow instanceof HTMLElement) || !(canvas instanceof HTMLElement)) return 1;
  return Math.max(0.8, Math.min(1.6, (canvas.clientHeight - 160) / flow.offsetHeight, (canvas.clientWidth - 64) / 640));
}

/**
 * A sitemap's branch (or its global screens): as large as fits the window,
 * up to a bit larger than life, centred.
 */
function showSitemapPart(step: number) {
  const s = useStore.getState();
  const sitemap = activeSitemap(s);
  const board = boardRef.current;
  const canvas = board?.closest('.canvas');
  if (!sitemap || !board || !(canvas instanceof HTMLElement)) return;
  const part = sitemapPlan(s.project, sitemap, s.folded, s.sitemapAs)[step];
  if (!part) return;
  if (part.kind === 'overview') {
    // The tree a persona sees, whole.
    s.setZoom(fitZoom());
    canvas.scrollTo({ left: 0, top: 0 });
    return;
  }
  const els: Element[] =
    part.kind === 'globals'
      ? Array.from(board.querySelectorAll('.sitemap-globals'))
      : Array.from(branchIds(sitemap, part.id)).flatMap((id) => Array.from(board.querySelectorAll(`.sitemap-tree [data-screen="${CSS.escape(id)}"]`)));
  const box = boxOf(els);
  if (!box) return;
  // Measured at the zoom shown: back to layout pixels, with room for the badges hanging under the cards.
  const z0 = s.zoom || 1;
  const w = box.width / z0 + 48;
  const h = box.height / z0 + 48;
  s.setZoom(Math.max(0.3, Math.min(1.6, (canvas.clientWidth - 64) / w, (canvas.clientHeight - 160) / h)));
  requestAnimationFrame(() => {
    const now = boxOf(els);
    if (!now) return;
    const frame = canvas.getBoundingClientRect();
    canvas.scrollBy({
      left: now.left + now.width / 2 - (frame.left + canvas.clientWidth / 2),
      top: now.top + now.height / 2 - (frame.top + (canvas.clientHeight - 100) / 2),
      behavior: 'smooth',
    });
  });
}

function boxOf(els: Element[]): DOMRect | null {
  const rects = els.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
  if (!rects.length) return null;
  const left = Math.min(...rects.map((r) => r.left));
  const top = Math.min(...rects.map((r) => r.top));
  const right = Math.max(...rects.map((r) => r.right));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  return new DOMRect(left, top, right - left, bottom - top);
}

/** The stop of the map shown while presenting; null on its overview, or on another document. */
function mapPart(s: ReturnType<typeof useStore.getState>): MapPart | null {
  if (s.presentStep === null || s.presentStep < 0 || findDoc(s.project, s.docId)?.kind !== 'mission-map') return null;
  return mapPlan(activeMap(s), s)[s.presentStep] ?? null;
}

/** Bottom bar and board focus while presenting. */
export function PresentationBar() {
  const t = useT();
  const step = useStore((s) => s.presentStep);
  const doc = useMap((m) => m);
  const project = useStore((s) => s.project);
  const docId = useStore((s) => s.docId);
  const setZoom = useStore((s) => s.setZoom);
  useStore((s) => s.lang);

  const flow = useStore((s) => activeFlow(s));
  const isFlow = findDoc(project, docId)?.kind === 'flow';
  const columns = isFlow && flow ? flowColumns(flow) : [];
  const sitemap = useStore((s) => activeSitemap(s));
  const folded = useStore((s) => s.folded);
  const sitemapAs = useStore((s) => s.sitemapAs);
  const isSitemap = findDoc(project, docId)?.kind === 'sitemap';
  const parts = isSitemap && sitemap ? sitemapPlan(project, sitemap, folded, sitemapAs) : [];

  // A whole document fits the window; a map's step is shown with the map's whole
  // height, centred; a flow's column larger, centred, the cards after it still hidden.
  useEffect(() => {
    if (step === null) return;
    if (step < 0) {
      // Measured once the document shown has been drawn.
      requestAnimationFrame(() => {
        setZoom(fitZoom());
        boardRef.current?.closest('.canvas')?.scrollTo({ left: 0, top: 0 });
      });
      return;
    }
    if (isSitemap) {
      // Once the tree the step shows (a persona's) has been drawn and measured.
      requestAnimationFrame(() => requestAnimationFrame(() => showSitemapPart(step)));
      return;
    }
    if (isFlow) {
      const col = columns[step];
      requestAnimationFrame(() => {
        setZoom(flowZoom());
        requestAnimationFrame(() => {
          boardRef.current?.querySelector(`.flow [data-reveal="${col}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        });
      });
      return;
    }
    const part = mapPart(useStore.getState());
    if (part?.kind === 'overview') {
      // A persona's own map, whole.
      requestAnimationFrame(() => {
        setZoom(fitZoom());
        boardRef.current?.closest('.canvas')?.scrollTo({ left: 0, top: 0 });
      });
      return;
    }
    // The whole height of the map, so that no persona row hides under the bar on a small screen.
    setZoom(heightZoom());
    const id = part?.step;
    requestAnimationFrame(() => {
      boardRef.current
        ?.querySelector(`.step[data-step="${CSS.escape(id ?? '')}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    });
    // Only when the step or document changes, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, docId]);

  if (step === null) return null;
  const isMap = findDoc(project, docId)?.kind === 'mission-map';
  const part = isMap ? mapPart(useStore.getState()) : null;
  const total = isMap ? doc.steps.length : 0;
  const stepAt = part?.kind === 'step' ? doc.steps.findIndex((s) => s.id === part.step) : -1;
  const current = stepAt >= 0 ? doc.steps[stepAt] : null;
  const phases = normalizePhases(doc.phases, total);
  const phase = current ? phases[phaseIndexOf(phases, stepAt)]?.title : '';
  const phaseId = current ? phases[phaseIndexOf(phases, stepAt)]?.id : undefined;
  const persona = part?.as ? mapPersonas(project, doc).find((p) => p.id === part.as) : undefined;
  const personaName = persona?.name || t('doc.unnamed');
  // The flows detailing the step shown, then its phase: one click opens them.
  const detail = current ? [...flowsDetailing(project, docId, 'step', current.id), ...(phaseId ? flowsDetailing(project, docId, 'phase', phaseId) : [])] : [];
  const at = project.docs.findIndex((d) => d.id === docId);
  const label = docLabel(project, docId);
  // Which document, when the project has several.
  const where = project.docs.length > 1 ? `${label} · ${at + 1}/${project.docs.length}` : label;
  return (
    <div className="present-bar" role="toolbar" aria-label={t('present.start')}>
      <button className="present-btn" aria-label={t('present.prev')} disabled={at <= 0 && step < 0} onClick={() => presentGo(-1)}>
        <ChevronLeft size={18} />
      </button>
      <div className="present-title" aria-live="polite">
        {isSitemap && step >= 0 && parts[step] ? (
          <SitemapPartTitle label={label} several={project.docs.length > 1} step={step} />
        ) : isFlow && step >= 0 ? (
          <>
            <span className="present-kicker">
              {project.docs.length > 1 ? `${label} · ` : ''}
              {t('present.step', { n: step + 1, total: columns.length })}
            </span>
            <span className="present-name">{flowStepName(flow, columns[step]) || label}</span>
          </>
        ) : current ? (
          <>
            <span className="present-kicker">
              {project.docs.length > 1 ? `${label} · ` : ''}
              {persona ? `${personaName} · ` : ''}
              {t('present.step', { n: stepAt + 1, total })}
              {phase ? ` · ${phase}` : ''}
            </span>
            <span className="present-name">{current.title || t('board.step', { n: stepAt + 1 })}</span>
          </>
        ) : part?.kind === 'overview' ? (
          <>
            <span className="present-kicker">{`${where} · ${t('present.overview')}`}</span>
            <span className="present-name">{t('map.as.present', { name: personaName })}</span>
          </>
        ) : (
          <>
            <span className="present-kicker">{isMap || (isFlow && columns.length > 0) || parts.length > 0 ? `${where} · ${t('present.overview')}` : where}</span>
            <span className="present-name">{project.title || t('app.untitled')}</span>
          </>
        )}
      </div>
      <button className="present-btn" aria-label={t('present.next')} disabled={at >= project.docs.length - 1 && step >= lastStep(project, docId)} onClick={() => presentGo(1)}>
        <ChevronRight size={18} />
      </button>
      {detail.map((f) => (
        <button key={f.id} className="present-flow" onClick={() => useStore.getState().presentAt(f.id, -1)}>
          <FlowIcon size={13} /> {t('present.flow', { name: f.name || t('flow.default') })}
        </button>
      ))}
      <span className="present-hint">{t('present.hint')}</span>
      <button className="present-btn" aria-label={t('present.exit')} title={t('present.exit')} onClick={stopPresentation}>
        <CloseIcon size={14} />
      </button>
    </div>
  );
}

/** What the bar says on a sitemap's branch or its global screens, or the tree a persona sees. */
function SitemapPartTitle({ label, several, step }: { label: string; several: boolean; step: number }) {
  const t = useT();
  const sitemap = useStore((s) => activeSitemap(s));
  const folded = useStore((s) => s.folded);
  const project = useStore((s) => s.project);
  const sitemapAs = useStore((s) => s.sitemapAs);
  if (!sitemap) return null;
  const parts = sitemapPlan(project, sitemap, folded, sitemapAs);
  const part = parts[step];
  if (!part) return null;
  const persona = part.as ? sitemapPersonas(project).find((p) => p.id === part.as) : undefined;
  const who = persona ? `${persona.name || t('doc.unnamed')} · ` : '';
  // Branches are counted among those of the same persona.
  const mine = parts.filter((p) => p.as === part.as);
  const branches = mine.filter((p) => p.kind === 'branch');
  const prefix = several ? `${label} · ` : '';
  if (part.kind === 'overview') {
    return (
      <>
        <span className="present-kicker">{`${prefix}${t('present.overview')}`}</span>
        <span className="present-name">{t('sitemap.present.as', { name: persona?.name || t('doc.unnamed') })}</span>
      </>
    );
  }
  if (part.kind === 'globals') {
    return (
      <>
        <span className="present-kicker">{`${label}${persona ? ` · ${persona.name || t('doc.unnamed')}` : ''}`}</span>
        <span className="present-name">{t('sitemap.present.globals')}</span>
      </>
    );
  }
  const screen = findScreen(sitemap, part.id)?.screen;
  return (
    <>
      <span className="present-kicker">
        {prefix}
        {who}
        {t('sitemap.present.branch', { n: branches.indexOf(part) + 1, total: branches.length })}
      </span>
      <span className="present-name">{screen?.name || t('sitemap.untitled')}</span>
    </>
  );
}

/** CSS that dims every step but the presented one, and hides the arrows that don't touch it. */
export function PresentationFocus() {
  const step = useStore((s) => s.presentStep);
  const id = useStore((s) => {
    const part = mapPart(s);
    return part?.kind === 'step' ? part.step : null;
  });
  if (step === null || !id) return null;
  const stepId = CSS.escape(id);
  const dim = `.board.presenting [data-step]:not([data-step="${stepId}"])`;
  const hide = `.board.presenting [data-link-steps]:not([data-link-steps~="${stepId}"])`;
  return <style>{`${dim} { opacity: 0.18; } ${hide} { opacity: 0; }`}</style>;
}

/**
 * Presenting a flow column by column: the column shown stands out, those
 * before it fade, those after it are not shown yet, nor their arrows.
 */
export function FlowPresentationFocus() {
  const step = useStore((s) => s.presentStep);
  const flow = useStore((s) => (s.presentStep !== null && s.presentStep >= 0 ? activeFlow(s) : null));
  if (step === null || step < 0 || !flow) return null;
  const columns = flowColumns(flow);
  const current = columns[step];
  if (current === undefined) return null;
  const rules = columns.map((c) => {
    const at = `.app.is-presenting .flow [data-reveal="${c}"]`;
    return c > current ? `${at} { opacity: 0; visibility: hidden; }` : c < current ? `${at} { opacity: 0.4; }` : '';
  });
  return <style>{rules.join(' ')}</style>;
}
