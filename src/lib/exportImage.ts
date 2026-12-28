// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

const LINE = '#3A3F4A';
const HALO = '#FFFFFF';
/** Matches the on-screen marker: 7 × the 1.75 px stroke. */
const HEAD_LENGTH = 12;
const HEAD_HALF_WIDTH = 6;

/** Offset of `el` from the top-left of the page layout, in unzoomed px. */
export function layoutOffset(el: HTMLElement): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = el;
  while (n) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

export function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export interface RenderOptions {
  /** Pixels per layout pixel: 1, 2 or 3. */
  scale: number;
  /** Leave the background transparent instead of white. */
  transparent: boolean;
  /**
   * Square corners on white, for formats without transparency (JPEG, PDF).
   * Otherwise the board keeps its rounded corners, with nothing behind them.
   */
  flat?: boolean;
  /** Include the storyboard row, when the project shows it. */
  storyboard: boolean;
  /** Include the additional information row, when the project shows it. */
  info: boolean;
}

/** Where things are on the rendered board, in layout pixels. */
export interface BoardLayout {
  width: number;
  height: number;
  /** Right edge of the persona column, repeated on every PDF page. */
  stripRight: number;
  /** Left and right edges of each step column. */
  steps: { left: number; right: number }[];
  /** Bottom of the objective band (and the gap under it). */
  objectiveBottom: number;
  /** Bottom of the last part that is exported (below it: buttons and margin only). */
  contentBottom: number;
  objective: string;
  /** Phases with a step shown; `n` is their place among all of them, for their default name. */
  phases: { n?: number; left: number; right: number; top: number; height: number; title: string; color: string; size: number }[];
}

/** Styles a frozen text copies from its field, so it reads the same. */
const TEXT_STYLES = [
  'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'word-spacing', 'text-transform', 'text-align', 'text-indent',
  'line-height', 'color', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-right-width',
  'border-bottom-width', 'border-left-width', 'direction',
];

/** The text of `el` (a block holding one text node) cut into the lines the page shows. */
function linesOf(el: HTMLElement): string[] {
  const node = el.firstChild;
  if (!(node instanceof Text)) return [];
  const text = node.data;
  const range = document.createRange();
  const lines: string[] = [];
  let start = 0;
  let top: number | null = null;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') {
      lines.push(text.slice(start, i));
      start = i + 1;
      top = null;
      continue;
    }
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    const rect = Array.from(range.getClientRects()).find((r) => r.width > 0) ?? range.getBoundingClientRect();
    if (top !== null && rect.top > top + 1) {
      // A new line: the spaces it broke on stay at the end of the last one.
      lines.push(text.slice(start, i));
      start = i;
    }
    top = rect.top;
  }
  lines.push(text.slice(start));
  return lines;
}

/**
 * Lays a still copy of each text field of the board over it, its lines
 * broken where the page breaks them, and hides the field's own text.
 *
 * The picture is drawn by the engine from a copy of the page, where a
 * textarea may lay its text out a little wider (WebKit, as in the macOS app)
 * and push the last line out of its box, cut off. Lines that are already
 * broken, and a box that doesn't clip, keep every word as on screen.
 * Returns what puts the fields back.
 */
export function freezeTexts(board: HTMLElement): () => void {
  const undo: (() => void)[] = [];
  for (const field of Array.from(board.querySelectorAll<HTMLTextAreaElement>('textarea'))) {
    const host = field.parentElement;
    if (!host || !field.offsetParent || !field.value || field.closest('.no-export')) continue;
    // The copy is placed against the field's own parent, which stays in the picture.
    const position = host.style.position;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const css = getComputedStyle(field);
    const copy = document.createElement('div');
    copy.className = 'export-text';
    copy.setAttribute('aria-hidden', 'true');
    for (const name of TEXT_STYLES) copy.style.setProperty(name, css.getPropertyValue(name));
    Object.assign(copy.style, {
      position: 'absolute',
      // Where the field is, in the box it is placed against.
      left: `${field.offsetLeft}px`,
      top: `${field.offsetTop}px`,
      width: `${field.offsetWidth}px`,
      minHeight: `${field.offsetHeight}px`,
      margin: '0',
      boxSizing: 'border-box',
      borderStyle: 'solid',
      borderColor: 'transparent',
      background: 'transparent',
      whiteSpace: 'pre-wrap',
      overflowWrap: css.getPropertyValue('overflow-wrap') || 'break-word',
      wordBreak: css.getPropertyValue('word-break'),
      overflow: 'visible',
      pointerEvents: 'none',
      zIndex: '1',
    });
    copy.textContent = field.value;
    field.after(copy);
    // Broken as on screen, then kept so: no wrapping left to the picture's engine.
    copy.textContent = linesOf(copy).join('\n');
    copy.style.whiteSpace = 'pre';
    const color = field.style.color;
    const fill = field.style.getPropertyValue('-webkit-text-fill-color');
    field.style.color = 'transparent';
    field.style.setProperty('-webkit-text-fill-color', 'transparent');
    undo.push(() => {
      copy.remove();
      host.style.position = position;
      field.style.color = color;
      field.style.setProperty('-webkit-text-fill-color', fill);
    });
  }
  return () => undo.reverse().forEach((f) => f());
}

/** Classes that lay the board out as exported: no hints, rows left out, flat or transparent. */
function exportModes(opts: RenderOptions): string[] {
  return ['is-exporting', opts.transparent && 'export-transparent', opts.flat && 'export-flat', !opts.storyboard && 'export-no-storyboard', !opts.info && 'export-no-info'].filter(
    (c): c is string => Boolean(c),
  );
}

/** Runs `fn` while the board is laid out for export, with the empty-field hints cleared. */
export async function withExportLayout<T>(board: HTMLElement, opts: RenderOptions, fn: () => T | Promise<T>): Promise<T> {
  const modes = exportModes(opts);
  board.classList.add(...modes);
  const hinted = Array.from(board.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[placeholder]'));
  const hints = hinted.map((el) => el.placeholder);
  hinted.forEach((el) => (el.placeholder = ''));
  try {
    await nextFrame();
    return await fn();
  } finally {
    hinted.forEach((el, i) => (el.placeholder = hints[i]));
    board.classList.remove(...modes);
  }
}

/** Where the steps, phases and objective are on the board, in layout pixels. */
export function measureLayout(board: HTMLElement): BoardLayout {
  const origin = layoutOffset(board);
  const boardWidth = board.offsetWidth;
  const steps = Array.from(board.querySelectorAll<HTMLElement>('.step[data-step]')).map((el) => {
    const x = layoutOffset(el).x - origin.x;
    return { left: x, right: x + el.offsetWidth };
  });
  const objective = board.querySelector<HTMLElement>('.objective');
  const phases = Array.from(board.querySelectorAll<HTMLElement>('.phase')).flatMap((el, n) => {
    // Folded while following a persona: no page of its own.
    if (el.classList.contains('is-folded')) return [];
    const at = layoutOffset(el);
    const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
    // While texts are frozen the field is see-through: its copy carries the colour shown.
    const shown = input?.parentElement?.querySelector<HTMLElement>(':scope > .export-text') ?? input;
    const style = shown ? getComputedStyle(shown) : null;
    return {
      n,
      left: at.x - origin.x,
      right: at.x - origin.x + el.offsetWidth,
      top: at.y - origin.y,
      height: el.offsetHeight,
      title: input?.value ?? '',
      color: style?.color ?? '#1E3A9E',
      size: style ? parseFloat(style.fontSize) : 14,
    };
  });
  // Buttons such as "Add a persona" are left out of the picture: no blank band for them at the bottom.
  const shown = Array.from(board.children).filter((el): el is HTMLElement => el instanceof HTMLElement && !!el.offsetParent && !el.classList.contains('no-export') && el.offsetHeight > 0);
  const contentBottom = shown.length ? Math.min(board.offsetHeight, Math.max(...shown.map((el) => layoutOffset(el).y - origin.y + el.offsetHeight)) + 16) : board.offsetHeight;
  return {
    width: boardWidth,
    height: board.offsetHeight,
    contentBottom,
    stripRight: steps.length ? steps[0].left - 6 : boardWidth,
    steps,
    objectiveBottom: objective ? layoutOffset(objective).y - origin.y + objective.offsetHeight + 8 : 0,
    objective: objective?.querySelector('textarea')?.value ?? '',
    phases,
  };
}

/**
 * Renders the board on a canvas.
 *
 * The page is captured by html-to-image without the arrows, which are then
 * drawn directly on the canvas: the SVG copy that html-to-image makes is
 * rendered differently by each engine (WebKit on macOS fills the paths).
 * While capturing, the board is flattened (no shadows: WebKit renders them
 * as grey bands) and empty-field hints are cleared.
 */
export async function renderBoardCanvas(board: HTMLElement, opts: RenderOptions): Promise<{ canvas: HTMLCanvasElement; layout: BoardLayout }> {
  const { toCanvas } = await import('html-to-image');

  const modes = exportModes(opts);
  board.classList.add(...modes);
  const hinted = Array.from(board.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[placeholder]'));
  const hints = hinted.map((el) => el.placeholder);
  hinted.forEach((el) => (el.placeholder = ''));
  let canvas: HTMLCanvasElement;
  let origin: { x: number; y: number };
  let layer: { x: number; y: number } | null = null;
  let labels: { cx: number; cy: number; w: number; h: number; text: string; color: string; border: string; font: string }[] = [];
  let boardWidth = 0;
  let layout: BoardLayout = { width: 0, height: 0, stripRight: 0, steps: [], objectiveBottom: 0, contentBottom: 0, objective: '', phases: [] };
  let thaw = () => {};
  let above: { x: number; y: number; w: number; h: number }[] = [];
  try {
    await nextFrame();
    // Maps and flows: every text kept whole, whatever the engine that draws the picture.
    if (board.classList.contains('flow-doc') || board.classList.contains('board') || board.classList.contains('sitemap-doc') || board.classList.contains('plinks-doc')) thaw = freezeTexts(board);
    canvas = await toCanvas(board, {
      pixelRatio: opts.scale,
      // Only flat exports are laid on white: elsewhere the rounded corners stay clear.
      backgroundColor: opts.flat ? '#FFFFFF' : undefined,
      // Arrows and their labels are drawn afterwards, labels over the lines.
      filter: (el) => !(el instanceof Element && (el.classList.contains('no-export') || el.classList.contains('links') || el.classList.contains('link-label'))),
    });
    // Measured while the export layout (e.g. without storyboard) applies.
    origin = layoutOffset(board);
    boardWidth = board.offsetWidth;
    layout = measureLayout(board);
    // Boxes that stay over the arrows, as on screen (persona links' cards).
    above = Array.from(board.querySelectorAll<HTMLElement>('[data-export-above]')).map((el) => {
      const o = layoutOffset(el);
      return { x: o.x - origin.x, y: o.y - origin.y, w: el.offsetWidth, h: el.offsetHeight };
    });
    const svgParent = board.querySelector<SVGSVGElement>('svg.links')?.parentElement;
    if (svgParent) {
      layer = layoutOffset(svgParent);
      const at = layer;
      labels = Array.from(svgParent.querySelectorAll<HTMLElement>(':scope > .link-label')).map((el) => {
        // Positioned by their centre (translate -50%), which offsets ignore.
        const o = layoutOffset(el);
        const style = getComputedStyle(el);
        return {
          cx: o.x - at.x,
          cy: o.y - at.y,
          w: el.offsetWidth,
          h: el.offsetHeight,
          text: el.textContent ?? '',
          color: style.color,
          border: style.borderTopColor,
          font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
        };
      });
    }
  } finally {
    thaw();
    hinted.forEach((el, i) => (el.placeholder = hints[i]));
    board.classList.remove(...modes);
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, layout };
  const lines = Array.from(board.querySelectorAll<SVGPathElement>('svg.links .link-line'));
  if (layer && lines.length > 0) {
    const scale = canvas.width / boardWidth;
    // The picture before the arrows, to put back the boxes that stay over them.
    let before: HTMLCanvasElement | null = null;
    if (above.length) {
      before = document.createElement('canvas');
      before.width = canvas.width;
      before.height = canvas.height;
      before.getContext('2d')?.drawImage(canvas, 0, 0);
    }
    ctx.scale(scale, scale);
    ctx.translate(layer.x - origin.x, layer.y - origin.y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const line of lines) {
      const path = new Path2D(line.getAttribute('d') ?? '');
      const color = line.getAttribute('stroke') ?? LINE;
      const dash = (line.getAttribute('stroke-dasharray') ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
      if (!opts.transparent) {
        ctx.setLineDash([]);
        ctx.strokeStyle = HALO;
        ctx.lineWidth = 5;
        ctx.stroke(path);
      }
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      // Persona links: lines of their own width, with a head at the end, at both ends or none.
      ctx.lineWidth = Number(line.dataset.width) || 1.75;
      ctx.stroke(path);
      ctx.setLineDash([]);

      const total = line.getTotalLength();
      const head = (at: number, toward: number) => {
        const tip = line.getPointAtLength(at);
        const back = line.getPointAtLength(toward);
        const angle = Math.atan2(tip.y - back.y, tip.x - back.x);
        ctx.save();
        ctx.translate(tip.x, tip.y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-HEAD_LENGTH, -HEAD_HALF_WIDTH);
        ctx.lineTo(-HEAD_LENGTH, HEAD_HALF_WIDTH);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      };
      const heads = line.dataset.head ?? 'end';
      if (heads !== 'none') head(total, Math.max(0, total - 1));
      if (heads === 'both') head(0, Math.min(total, 1));
    }
    for (const label of labels) drawLabel(ctx, label);
    if (before) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (const r of above) {
        const [x, y, w, h] = [r.x * scale, r.y * scale, r.w * scale, r.h * scale].map(Math.round);
        ctx.drawImage(before, x, y, w, h, x, y, w, h);
      }
    }
  }
  return { canvas, layout };
}

/** An arrow's label: a white pill with its text, over the line. */
function drawLabel(ctx: CanvasRenderingContext2D, l: { cx: number; cy: number; w: number; h: number; text: string; color: string; border: string; font: string }) {
  const x = l.cx - l.w / 2;
  const y = l.cy - l.h / 2;
  const r = Math.min(10, l.h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x + 0.5, y + 0.5, l.w - 1, l.h - 1, r);
  else ctx.rect(x + 0.5, y + 0.5, l.w - 1, l.h - 1);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = l.border;
  ctx.stroke();
  ctx.font = l.font;
  ctx.fillStyle = l.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let text = l.text;
  const room = l.w - 14;
  while (text.length > 1 && ctx.measureText(text).width > room) text = text.slice(0, -2) + '…';
  ctx.fillText(text, l.cx, l.cy + 0.5);
}
