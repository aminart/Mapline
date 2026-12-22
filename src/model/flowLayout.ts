// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import type { Flow, FlowNode, Id } from './types';

/** Grid of a flow, in layout pixels: cells, gaps between them, margin. */
export const FLOW = {
  cellW: 180,
  /** The smallest card; a row grows to fit its tallest card. */
  cellH: 96,
  gapX: 64,
  gapY: 56,
  pad: 48,
  /** Start and end cards are pills, smaller than their cell; they widen up to the cell for a longer text. */
  pillW: 96,
  pillH: 44,
  /** Choices are diamonds, wider and taller than the other cards; a column that holds one is as wide. */
  choiceW: 236,
  choiceH: 128,
} as const;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** A choice: height of its diamond, at the top of the box. Its tags and capture hang below. */
  diamond?: number;
}

/**
 * Card heights the text needs, as measured on screen, and the row heights
 * that follow. Without one, every row and card has the smallest height.
 */
export interface FlowLayout {
  rows: number[];
  nodes: Record<Id, number>;
  /** Width of each start and end pill. */
  pills: Record<Id, number>;
  /** Width of each column. */
  cols: number[];
  /** Height of each choice's diamond. */
  diamonds: Record<Id, number>;
}

/** Share of a diamond's width its text takes. */
export const DIAMOND_TEXT = 0.58;

/** Height of the diamond a text of height `text` fits in: its corners may graze the edges, lines are seldom full. */
export const diamondHeight = (text: number) => Math.max(FLOW.choiceH, Math.ceil(text / (1.06 - DIAMOND_TEXT)));

/** Length of each edge taken by the round of a diamond's corners. */
const DIAMOND_ROUND = 22;

/**
 * The outline of a rounded diamond in a `w` × `h` box, `inset` pixels within
 * its edges (outside them when negative): for each corner, clockwise from the
 * left one, where its curve starts, the point it bends towards, where it ends.
 */
export function diamondCorners(w: number, h: number, inset = 0): [Point, Point, Point][] {
  const k = Math.hypot(w, h);
  const [dx, dy] = [(inset * k) / h, (inset * k) / w];
  const tips: Point[] = [[dx, h / 2], [w / 2, dy], [w - dx, h / 2], [w / 2, h - dy]];
  const toward = (a: Point, b: Point): Point => {
    const t = Math.min(0.5, DIAMOND_ROUND / Math.hypot(b[0] - a[0], b[1] - a[1]));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  return tips.map((tip, i) => [toward(tip, tips[(i + 3) % 4]), tip, toward(tip, tips[(i + 1) % 4])]);
}

type Point = [number, number];

/**
 * How far inside its box a diamond's edge is, `along` pixels from a point of
 * it: `half` is the half of the side that point is on, `depth` the distance
 * from the point to the centre.
 */
export function diamondEdge(along: number, half: number, depth: number): number {
  const edge = Math.hypot(half, depth);
  const [a, c] = [(DIAMOND_ROUND * half) / edge, (DIAMOND_ROUND * depth) / edge];
  const o = Math.min(half, Math.abs(along));
  return o < a ? (c * (1 + (o / a) ** 2)) / 2 : (depth * o) / half;
}

/** What hangs below a choice's diamond is measured apart from its text. */
export const footKey = (id: Id) => `${id}:foot`;

const isPill = (n: Pick<FlowNode, 'kind'>) => n.kind === 'start' || n.kind === 'end';

const colWidth = (col: number, layout?: FlowLayout) => layout?.cols[col] ?? FLOW.cellW;

const rowHeight = (row: number, layout?: FlowLayout) => layout?.rows[row] ?? FLOW.cellH;

/**
 * Each row as tall as its tallest card. `widths` is the width a pill's text
 * needs on one line: the pill widens up to its cell, then its text wraps.
 */
export function flowLayout(flow: Flow, measured: Record<Id, number>, widths: Record<Id, number> = {}): FlowLayout {
  const rows: number[] = [];
  const nodes: Record<Id, number> = {};
  const pills: Record<Id, number> = {};
  const cols: number[] = [];
  const diamonds: Record<Id, number> = {};
  for (const n of flow.nodes) {
    const pill = isPill(n);
    let h = Math.max(pill ? FLOW.pillH : FLOW.cellH, Math.ceil(measured[n.id] ?? 0));
    if (n.kind === 'choice') {
      diamonds[n.id] = diamondHeight(measured[n.id] ?? 0);
      h = diamonds[n.id] + Math.ceil(measured[footKey(n.id)] ?? 0);
      cols[n.col] = FLOW.choiceW;
    }
    nodes[n.id] = h;
    if (pill) pills[n.id] = Math.min(FLOW.cellW, Math.max(FLOW.pillW, Math.ceil(widths[n.id] ?? 0)));
    rows[n.row] = Math.max(rows[n.row] ?? FLOW.cellH, h);
  }
  return { rows: Array.from(rows, (h) => h ?? FLOW.cellH), nodes, pills, cols: Array.from(cols, (w) => w ?? FLOW.cellW), diamonds };
}

/** The cell at (col, row). */
export function cellBox(col: number, row: number, layout?: FlowLayout): Box {
  let y = FLOW.pad;
  for (let r = 0; r < row; r++) y += rowHeight(r, layout) + FLOW.gapY;
  let x = FLOW.pad;
  for (let c = 0; c < col; c++) x += colWidth(c, layout) + FLOW.gapX;
  return { x, y, w: colWidth(col, layout), h: rowHeight(row, layout) };
}

/** Where a card is drawn: centred in its cell, as tall as its text needs; start and end are pills, choices diamonds. */
export function nodeBox(node: Pick<FlowNode, 'id' | 'col' | 'row' | 'kind'>, layout?: FlowLayout): Box {
  const cell = cellBox(node.col, node.row, layout);
  const pill = isPill(node);
  const w = pill ? (layout?.pills[node.id] ?? FLOW.pillW) : node.kind === 'choice' ? cell.w : FLOW.cellW;
  const h = Math.min(cell.h, layout?.nodes[node.id] ?? (pill ? FLOW.pillH : FLOW.cellH));
  const box = { x: cell.x + (cell.w - w) / 2, y: cell.y + (cell.h - h) / 2, w, h };
  return node.kind === 'choice' ? { ...box, diamond: Math.min(h, layout?.diamonds[node.id] ?? h) } : box;
}

/** Size of the drawing for a flow spanning `cols` × `rows` cells. */
export function flowSize(cols: number, rows: number, layout?: FlowLayout): { w: number; h: number } {
  const last = cellBox(Math.max(0, cols - 1), Math.max(0, rows - 1), layout);
  return {
    w: cols > 0 ? last.x + last.w + FLOW.pad : FLOW.pad * 2,
    h: rows > 0 ? last.y + last.h + FLOW.pad : FLOW.pad * 2,
  };
}
