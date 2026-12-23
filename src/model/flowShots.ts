// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// Captures of the screens behind a flow's cards: mock-ups exported from a
// design tool (one picture per frame, named after it), dropped on the flow
// to review it with its screens before the high-fidelity design.

import type { Flow, FlowNode, FlowShotFormat, Id, SceneFit } from './types';
import { uid } from './ops';

export const FLOW_SHOT_FORMATS: FlowShotFormat[] = ['16:9', '4:3', '1:1', '3:4', '9:16'];
/** Format of a flow's captures until one is chosen or detected: desktop screens, as most mock-ups reviewed. */
export const FLOW_SHOT_FORMAT: FlowShotFormat = '16:9';

/** Width over height of a capture format. */
export function shotRatio(format: FlowShotFormat): number {
  const [w, h] = format.split(':').map(Number);
  return w / h;
}

/** The flow's capture format. */
export const flowShotFormat = (flow: Flow): FlowShotFormat => flow.shotFormat ?? FLOW_SHOT_FORMAT;

/** The format closest in shape to a picture of this size. */
export function nearestShotFormat(width: number, height: number): FlowShotFormat {
  if (!(width > 0) || !(height > 0)) return FLOW_SHOT_FORMAT;
  const r = Math.log(width / height);
  let best = FLOW_SHOT_FORMAT;
  let gap = Infinity;
  for (const f of FLOW_SHOT_FORMATS) {
    const g = Math.abs(Math.log(shotRatio(f)) - r);
    if (g < gap) {
      gap = g;
      best = f;
    }
  }
  return best;
}

/** Cards that can carry a capture: activities and choices, not the start and end pills. */
export const canHoldShot = (n: Pick<FlowNode, 'kind'>) => n.kind === 'activity' || n.kind === 'choice';

/** Sets or removes a card's capture. A new picture is shown whole. */
export function setNodeShot(flow: Flow, id: Id, img: string | null): Flow {
  return {
    ...flow,
    nodes: flow.nodes.map((n) => {
      if (n.id !== id) return n;
      const next = { ...n };
      delete next.imgFit;
      if (img) next.img = img;
      else delete next.img;
      return next;
    }),
  };
}

/** How a card's capture fills its frame; showing it whole, the default, is not stored. */
export function setNodeShotFit(flow: Flow, id: Id, fit: SceneFit): Flow {
  return {
    ...flow,
    nodes: flow.nodes.map((n) => {
      if (n.id !== id || !n.img) return n;
      const next = { ...n };
      if (fit === 'cover') next.imgFit = 'cover';
      else delete next.imgFit;
      return next;
    }),
  };
}

export function setShotFormat(flow: Flow, format: FlowShotFormat): Flow {
  return { ...flow, shotFormat: format };
}

/** Shows or hides the captures on the cards; they are kept either way. */
export function setShotsShown(flow: Flow, shown: boolean): Flow {
  const next = { ...flow };
  if (shown) delete next.hideShots;
  else next.hideShots = true;
  return next;
}

/** The cards with a capture, in reading order: column by column, top to bottom. */
export function cardsWithShots(flow: Flow): FlowNode[] {
  return flow.nodes.filter((n) => n.img && canHoldShot(n)).sort((a, b) => a.col - b.col || a.row - b.row);
}

/** The cards of a column that have a capture, top to bottom. */
export function columnShots(flow: Flow, col: number): FlowNode[] {
  return cardsWithShots(flow).filter((n) => n.col === col);
}

/**
 * A file's name as a card would say it: without its extension and the
 * numbering design tools and people put in front ("03 - Login.png" → "Login").
 */
export function shotName(fileName: string): string {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, '');
  const bare = base.replace(/^\s*[0-9]+(?:[._-][0-9]+)*(?:\s*[-–—_.)]\s*|\s+)/, '');
  return (bare.trim() || base.trim()).replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
}

/** A name compared without case, accents, punctuation or extra spaces. */
export function comparable(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Pairs of letters, for a likeness between two names that survives small differences. */
function bigrams(s: string): string[] {
  const t = s.replace(/ /g, '');
  const out: string[] = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}

/** Likeness of two comparable names, from 0 to 1 (Dice coefficient of their letter pairs). */
export function likeness(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const x = bigrams(a);
  const y = bigrams(b);
  if (!x.length || !y.length) return 0;
  const pool = new Map<string, number>();
  for (const g of y) pool.set(g, (pool.get(g) ?? 0) + 1);
  let common = 0;
  for (const g of x) {
    const left = pool.get(g) ?? 0;
    if (left > 0) {
      common++;
      pool.set(g, left - 1);
    }
  }
  return (2 * common) / (x.length + y.length);
}

/** Below this likeness, a file and a card are not offered as a pair. */
const NEAR = 0.6;

/** Where an imported picture goes: a card, a new card, or nowhere. */
export type ShotTarget = { kind: 'node'; id: Id } | { kind: 'new' } | { kind: 'skip' };

export interface ShotMatch {
  target: ShotTarget;
  /** How the card was found: same name, a close one (to check), or none. */
  how: 'same' | 'near' | 'none';
}

/**
 * For each file name, the card it most likely shows: a card with the same
 * name first, then the closest one. Each card is given at most one file; a
 * file with no card is offered as a new card.
 */
export function matchShots(flow: Flow, fileNames: string[]): ShotMatch[] {
  const cards = flow.nodes.filter(canHoldShot).sort((a, b) => a.col - b.col || a.row - b.row);
  const cardNames = new Map(cards.map((c) => [c.id, comparable(c.text.split('\n')[0] ?? '')]));
  const names = fileNames.map((f) => comparable(shotName(f)));
  const out: ShotMatch[] = names.map(() => ({ target: { kind: 'new' }, how: 'none' }));
  const taken = new Set<Id>();
  // Same names first, so that a close name never takes a card from its exact one.
  names.forEach((name, i) => {
    const card = cards.find((c) => !taken.has(c.id) && name && cardNames.get(c.id) === name);
    if (card) {
      taken.add(card.id);
      out[i] = { target: { kind: 'node', id: card.id }, how: 'same' };
    }
  });
  // Then the closest pairs, best first.
  const pairs: { i: number; id: Id; score: number }[] = [];
  names.forEach((name, i) => {
    if (out[i].how !== 'none') return;
    for (const c of cards) {
      const cn = cardNames.get(c.id) ?? '';
      const contained = name.length >= 4 && cn.length >= 4 && (cn.includes(name) || name.includes(cn));
      const score = Math.max(likeness(name, cn), contained ? 0.75 : 0);
      if (score >= NEAR) pairs.push({ i, id: c.id, score });
    }
  });
  pairs.sort((a, b) => b.score - a.score);
  for (const p of pairs) {
    if (out[p.i].how !== 'none' || taken.has(p.id)) continue;
    taken.add(p.id);
    out[p.i] = { target: { kind: 'node', id: p.id }, how: 'near' };
  }
  return out;
}

export interface ImportedShot {
  /** The file's name, which a new card takes (without extension or numbering). */
  name: string;
  img: string;
  target: ShotTarget;
}

/**
 * Puts the imported pictures on their cards. Pictures for new cards make a
 * new row under the flow, left to right, in the order of the files.
 */
export function applyShots(flow: Flow, shots: ImportedShot[]): { flow: Flow; created: Id[] } {
  let next = flow;
  const created: Id[] = [];
  const row = flow.nodes.length ? Math.max(...flow.nodes.map((n) => n.row)) + 1 : 0;
  // Under the flow's first card (its start, usually), they begin one column further.
  let col = flow.nodes.length ? Math.min(...flow.nodes.map((n) => n.col)) + 1 : 0;
  for (const s of shots) {
    if (s.target.kind === 'node') {
      next = setNodeShot(next, s.target.id, s.img);
    } else if (s.target.kind === 'new') {
      const node: FlowNode = { id: uid(), kind: 'activity', col: col++, row, text: shotName(s.name), img: s.img };
      next = { ...next, nodes: [...next.nodes, node] };
      created.push(node.id);
    }
  }
  return { flow: next, created };
}
