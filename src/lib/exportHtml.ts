// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import playerJs from './htmlPresentation/player.js?raw';
import playerCss from './htmlPresentation/player.css?raw';
import dynamicJs from './htmlPresentation/dynamic.js?raw';
import dynamicCss from './htmlPresentation/dynamic.css?raw';
import roboto400 from '@fontsource/roboto/files/roboto-latin-400-normal.woff2?inline';
import roboto500 from '@fontsource/roboto/files/roboto-latin-500-normal.woff2?inline';
import roboto700 from '@fontsource/roboto/files/roboto-latin-700-normal.woff2?inline';
import type { DynProject } from '../model/dynamicData';
import { freezeTexts, layoutOffset, withExportLayout, type RenderOptions } from './exportImage';

/** A box on the document, in layout pixels: x, y, width, height. */
export type Rect = [number, number, number, number];

/** What the presentation bar says at a position. */
export interface BarText {
  kicker: string;
  name: string;
}

export interface HtmlArrow {
  d: string;
  color: string;
  dash: string;
  width: number;
  head: 'end' | 'both' | 'none';
  /** Map: the steps the arrow touches; shown only with them. */
  steps: string[] | null;
  /** Flow: the column it appears with. */
  reveal: number | null;
}

export interface HtmlLabel {
  /** Centre, in the arrows' layer. */
  x: number;
  y: number;
  w: number;
  text: string;
  color: string;
  border: string;
  steps: string[] | null;
  reveal: number | null;
}

export interface HtmlStep extends BarText {
  id: string;
  /** Where the step is drawn: shown whole while the others are dimmed. */
  rects: Rect[];
  box: Rect;
  /** Flows detailing the step or its phase: a button opens each. */
  flows: { doc: number; text: string }[];
}

export interface HtmlColumn extends BarText {
  col: number;
  rects: Rect[];
  box: Rect;
  /** Captures of the column's screens, shown large beside the flow. */
  shots?: { src: string; name: string }[];
}

export interface HtmlDoc {
  /** A sitemap is shown branch by branch: its `steps` are its branches, then its global screens. */
  kind: 'map' | 'flow' | 'sitemap' | 'page';
  width: number;
  height: number;
  /** The document as shown, arrows drawn apart (maps and flows). */
  image: string;
  /** Map: every step dimmed. Flow: no card yet. Sitemap: every screen dimmed. */
  base?: string;
  /** Where the arrows' layer is on the document. */
  layer: { x: number; y: number };
  arrows: HtmlArrow[];
  labels: HtmlLabel[];
  overview: BarText;
  steps: HtmlStep[];
  flowBox: Rect;
  columns: HtmlColumn[];
}

export interface HtmlPresentation {
  title: string;
  lang: string;
  strings: { title: string; bar: string; prev: string; next: string; fullscreen: string; hint: string; noscript: string; shots: string };
  docs: HtmlDoc[];
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** JSON that can sit in a script element: nothing in it can close the element. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const FONTS = [
  [400, roboto400],
  [500, roboto500],
  [700, roboto700],
]
  .map(([weight, src]) => `@font-face{font-family:'Roboto';font-style:normal;font-weight:${weight};font-display:block;src:url(${src}) format('woff2');}`)
  .join('\n');

/**
 * Nothing the page may fetch: pictures and fonts come from the page itself,
 * and it can't call any server.
 */
const CSP = "default-src 'none'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

const ICON = (d: string) => `<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

/** A page of its own: its fonts, its styles, its data and the script that shows them. */
function pageHtml(page: { lang: string; title: string; noscript: string; css: string; body: string; data: unknown; js: string }): string {
  return `<!doctype html>
<html lang="${escapeHtml(page.lang)}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Mapline">
<title>${escapeHtml(page.title)}</title>
<style>
${FONTS}
${page.css}
</style>
</head>
<body>
<noscript><p style="padding:32px">${escapeHtml(page.noscript)}</p></noscript>
${page.body}
<script type="application/json" id="mapline-data">${scriptJson(page.data)}</script>
<script>
${page.js}
</script>
</body>
</html>
`;
}

/** The presentation of the app, document by document: its pictures, its data and the script that presents them. */
export function presentationHtml(p: HtmlPresentation): string {
  const s = p.strings;
  const body = `<main class="stage" aria-label="${escapeHtml(p.title)}"></main>
<aside class="present-shots" aria-label="${escapeHtml(s.shots)}" hidden></aside>
<div class="present-bar" role="toolbar" aria-label="${escapeHtml(s.bar)}">
<button type="button" class="present-btn" data-go="prev" aria-label="${escapeHtml(s.prev)}" title="${escapeHtml(s.prev)}">${ICON('M10 3.5 5.5 8l4.5 4.5')}</button>
<div class="present-title" aria-live="polite"><span class="present-kicker"></span><span class="present-name"></span></div>
<button type="button" class="present-btn" data-go="next" aria-label="${escapeHtml(s.next)}" title="${escapeHtml(s.next)}">${ICON('M6 3.5 10.5 8 6 12.5')}</button>
<span class="present-flows"></span>
<span class="present-hint">${escapeHtml(s.hint)}</span>
<button type="button" class="present-btn" data-go="full" aria-label="${escapeHtml(s.fullscreen)}" title="${escapeHtml(s.fullscreen)}">${ICON('M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10')}</button>
</div>`;
  return pageHtml({ lang: p.lang, title: s.title, noscript: s.noscript, css: playerCss, body, data: p, js: playerJs });
}

/** The page's own texts, by their name in dynamic.js. */
export type DynamicStrings = Record<string, string>;

/** The "dynamic" presentation: a persona to follow, a camera going from step to step. */
export function dynamicHtml(project: DynProject, lang: string, strings: DynamicStrings): string {
  const s = (key: string) => escapeHtml(strings[key] ?? '');
  const button = (id: string, label: string, d: string) => `<button type="button" class="btn btn-icon" id="${id}" aria-label="${label}" title="${label}">${ICON(d)}</button>`;
  const body = `<div id="stage" aria-hidden="true"><div id="world"></div></div>
<section id="intro">
<p class="project">${escapeHtml(project.title)}</p>
<h1 id="ask"></h1>
<p id="sum"></p>
<div id="who"></div>
<div id="also"></div>
</section>
<header id="top">
${button('home', s('home'), 'M2.5 7.5 8 2.8l5.5 4.7M4 6.5v6.7h8V6.5')}
<nav id="tabs" aria-label="${s('tabs')}"></nav>
<div id="faces" role="group" aria-label="${s('faces')}"></div>
${button('full', s('fullscreen'), 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10')}
</header>
<footer id="bar">
<div id="track"></div>
<div id="cap" aria-live="polite"></div>
<div id="nav">
<button type="button" class="btn btn-icon" id="play"></button>
${button('prev', s('prev'), 'M10 3.5 5.5 8l4.5 4.5')}
<button type="button" class="btn btn-main" id="next"></button>
</div>
</footer>`;
  return pageHtml({ lang, title: project.title, noscript: strings.noscript ?? '', css: dynamicCss, body, data: { ...project, lang, strings }, js: dynamicJs });
}

/* ---------- Capture, from the document shown in the app ---------- */

/** Where `el` is on the board, in layout pixels. */
function rectOf(el: HTMLElement, origin: { x: number; y: number }): Rect {
  const o = layoutOffset(el);
  return [o.x - origin.x, o.y - origin.y, el.offsetWidth, el.offsetHeight];
}

/**
 * Where `el` is drawn on the board, what overflows it included (a flow
 * card's persona badges sit on its edge), plus `margin` for its shadow.
 */
function drawnRectOf(el: HTMLElement, board: HTMLElement, margin: number): Rect {
  const frame = board.getBoundingClientRect();
  // Screen pixels per layout pixel: the board may be zoomed.
  const k = frame.width / board.offsetWidth || 1;
  // Only what the picture shows: no hidden buttons (insert, hover handles) widening the box.
  const seen = (n: Element) => {
    for (let at: Element | null = n; at && at !== el.parentElement; at = at.parentElement) {
      if (at.classList.contains('no-export')) return false;
      const css = getComputedStyle(at);
      if (css.visibility === 'hidden' || css.display === 'none' || Number(css.opacity) === 0) return false;
    }
    return true;
  };
  const boxes = [el, ...Array.from(el.querySelectorAll('*')).filter(seen)].map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  if (!boxes.length) return [0, 0, 0, 0];
  const x0 = Math.min(...boxes.map((r) => r.left));
  const y0 = Math.min(...boxes.map((r) => r.top));
  const x1 = Math.max(...boxes.map((r) => r.right));
  const y1 = Math.max(...boxes.map((r) => r.bottom));
  const x = Math.max(0, (x0 - frame.left) / k - margin);
  const y = Math.max(0, (y0 - frame.top) / k - margin);
  return [x, y, Math.min(board.offsetWidth - x, (x1 - x0) / k + 2 * margin), Math.min(board.offsetHeight - y, (y1 - y0) / k + 2 * margin)];
}

/** The box around several. */
export function boundsOf(rects: Rect[]): Rect {
  if (!rects.length) return [0, 0, 0, 0];
  const x0 = Math.min(...rects.map((r) => r[0]));
  const y0 = Math.min(...rects.map((r) => r[1]));
  const x1 = Math.max(...rects.map((r) => r[0] + r[2]));
  const y1 = Math.max(...rects.map((r) => r[1] + r[3]));
  return [x0, y0, x1 - x0, y1 - y0];
}

/** Rects without those that lie inside another: a step's column holds its cells. */
export function outerRects(rects: Rect[]): Rect[] {
  const inside = (a: Rect, b: Rect) => a[0] >= b[0] && a[1] >= b[1] && a[0] + a[2] <= b[0] + b[2] && a[1] + a[3] <= b[1] + b[3];
  return rects.filter((r, i) => r[2] > 0 && r[3] > 0 && !rects.some((o, j) => j !== i && inside(r, o) && (!inside(o, r) || j < i)));
}

export interface Capture {
  width: number;
  height: number;
  image: string;
  layer: { x: number; y: number };
  arrows: HtmlArrow[];
  labels: HtmlLabel[];
  /** Map: each step's boxes, by step id. */
  steps: Map<string, Rect[]>;
  /** Flow: each column's cards, by column. */
  columns: Map<number, Rect[]>;
  flowBox: Rect;
}

const shown = (el: HTMLElement) => !!el.offsetParent && !el.closest('.no-export');

/** Arrows and labels are drawn by the page, over the pictures: left out of them. */
const isArrow = (el: Element) => el.classList.contains('links') || el.classList.contains('link-label');

async function picture(board: HTMLElement, scale: number, leaveOut: (el: Element) => boolean): Promise<string> {
  const { toCanvas } = await import('html-to-image');
  const canvas = await toCanvas(board, {
    pixelRatio: scale,
    filter: (el) => !(el instanceof Element && (el.classList.contains('no-export') || leaveOut(el))),
  });
  return canvas.toDataURL('image/png');
}

/**
 * Pictures the map or flow shown in the app, laid out for export, without
 * its arrows; then once more as it looks between two steps: a map with
 * every step dimmed, a flow with no card yet. Also where its steps,
 * columns, arrows and labels are.
 */
export async function captureForHtml(board: HTMLElement, opts: RenderOptions, kind: 'map' | 'flow'): Promise<Capture & { base: string }> {
  return withExportLayout(board, opts, async () => {
    const thaw = freezeTexts(board);
    try {
      const origin = layoutOffset(board);
      const width = board.offsetWidth;
      const height = board.offsetHeight;
      const image = await picture(board, opts.scale, isArrow);

      const svg = board.querySelector<SVGSVGElement>('svg.links');
      const parent = svg?.parentElement;
      const layerAt = parent ? layoutOffset(parent) : origin;
      const layer = { x: layerAt.x - origin.x, y: layerAt.y - origin.y };
      const stepsOf = (el: Element) => el.closest('[data-link-steps]')?.getAttribute('data-link-steps')?.split(/\s+/).filter(Boolean) ?? null;
      const revealOf = (el: Element) => {
        const v = el.closest('[data-reveal]')?.getAttribute('data-reveal');
        return v == null || v === '' ? null : Number(v);
      };
      const arrows: HtmlArrow[] = Array.from(board.querySelectorAll<SVGPathElement>('svg.links .link-line')).map((line) => {
        const head = line.dataset.head;
        return {
          d: line.getAttribute('d') ?? '',
          color: line.getAttribute('stroke') ?? '#3A3F4A',
          dash: line.getAttribute('stroke-dasharray') ?? '',
          width: Number(line.dataset.width) || 1.75,
          head: head === 'both' || head === 'none' ? head : 'end',
          steps: kind === 'map' ? stepsOf(line) : null,
          reveal: kind === 'flow' ? revealOf(line) : null,
        };
      });
      const labels: HtmlLabel[] = parent
        ? Array.from(parent.querySelectorAll<HTMLElement>(':scope > .link-label')).map((el) => {
            // Positioned by their centre (translate -50%), which offsets ignore.
            const o = layoutOffset(el);
            const style = getComputedStyle(el);
            return {
              x: o.x - layerAt.x,
              y: o.y - layerAt.y,
              w: el.offsetWidth,
              text: el.textContent ?? '',
              color: style.color,
              border: style.borderTopColor,
              steps: kind === 'map' ? stepsOf(el) : null,
              reveal: kind === 'flow' ? revealOf(el) : null,
            };
          })
        : [];

      const steps = new Map<string, Rect[]>();
      const columns = new Map<number, Rect[]>();
      let flowBox: Rect = [0, 0, width, height];
      if (kind === 'map') {
        for (const el of Array.from(board.querySelectorAll<HTMLElement>('[data-step]'))) {
          if (!shown(el)) continue;
          const id = el.dataset.step ?? '';
          steps.set(id, [...(steps.get(id) ?? []), drawnRectOf(el, board, 0)]);
        }
        for (const [id, rects] of steps) steps.set(id, outerRects(rects));
      } else {
        for (const el of Array.from(board.querySelectorAll<HTMLElement>('.flow [data-reveal]'))) {
          if (!(el instanceof HTMLElement) || el.classList.contains('link-label') || !shown(el)) continue;
          const col = Number(el.dataset.reveal);
          columns.set(col, [...(columns.get(col) ?? []), drawnRectOf(el, board, 6)]);
        }
        const flow = board.querySelector<HTMLElement>('.flow');
        if (flow) flowBox = rectOf(flow, origin);
      }

      // Between two steps: a map dims every step, a flow shows no card yet.
      let base: string;
      if (kind === 'map') {
        const dim = document.createElement('style');
        dim.textContent = '.board.is-exporting [data-step] { opacity: 0.18 !important; transition: none !important; }';
        document.head.append(dim);
        try {
          base = await picture(board, opts.scale, isArrow);
        } finally {
          dim.remove();
        }
      } else {
        base = await picture(board, opts.scale, (el) => isArrow(el) || (el instanceof HTMLElement && el.dataset.reveal !== undefined && !!el.closest('.flow')));
      }
      return { width, height, image, base, layer, arrows, labels, steps, columns, flowBox };
    } finally {
      thaw();
    }
  });
}

/** Where a sitemap's part is: a branch's cards (with what hangs from them), or the global screens. */
export type SitemapPartRef = { kind: 'branch'; ids: string[] } | { kind: 'globals' };

/**
 * Pictures the sitemap shown in the app, laid out for export, then once more
 * with every screen dimmed; also where each part presented (a branch, the
 * global screens) is drawn.
 */
export async function captureSitemapForHtml(board: HTMLElement, opts: RenderOptions, parts: SitemapPartRef[]): Promise<{ width: number; height: number; image: string; base: string; parts: Rect[] }> {
  return withExportLayout(board, opts, async () => {
    const thaw = freezeTexts(board);
    try {
      const width = board.offsetWidth;
      const height = board.offsetHeight;
      const image = await picture(board, opts.scale, () => false);
      const rects = parts.map((part) => {
        const els =
          part.kind === 'globals'
            ? Array.from(board.querySelectorAll<HTMLElement>('.sitemap-globals'))
            : part.ids.flatMap((id) => Array.from(board.querySelectorAll<HTMLElement>(`.sitemap-tree [data-screen="${CSS.escape(id)}"]`)));
        return boundsOf(els.filter(shown).map((el) => drawnRectOf(el, board, 8)));
      });
      const dim = document.createElement('style');
      dim.textContent = '.sitemap-doc .sitemap-card, .sitemap-doc .sitemap-line, .sitemap-doc .sitemap-also-lines, .sitemap-doc .sitemap-globals, .sitemap-doc .sitemap-summary { opacity: 0.18 !important; transition: none !important; }';
      document.head.append(dim);
      let base: string;
      try {
        base = await picture(board, opts.scale, () => false);
      } finally {
        dim.remove();
      }
      return { width, height, image, base, parts: rects };
    } finally {
      thaw();
    }
  });
}
