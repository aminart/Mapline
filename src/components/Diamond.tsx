// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { CHOICE_STYLE } from '../model/theme';
import type { BoxStyle } from '../model/types';
import { shown, shownBox } from '../lib/shownColor';

export type DiamondRing = 'selected' | 'added' | 'modified' | 'removed';

const RINGS: Record<DiamondRing, string> = { selected: '#2F55D4', added: '#12B76A', modified: '#F79009', removed: '#98A2B3' };

/**
 * The shape of a flow's choice, behind its text: amber unless restyled, the
 * persona's accent along its two upper edges as on the other cards' top.
 * Colours are attributes too: exports draw the picture without the stylesheets.
 */
export function Diamond(props: { w: number; h: number; custom: BoxStyle | undefined; top: string; ring?: DiamondRing; removed?: boolean }) {
  const { w, h, custom, top, ring, removed } = props;
  const [cx, cy] = [w / 2, h / 2];
  const at = (m: number) => {
    // Pulled in by `m` pixels, measured across the edges.
    const k = Math.hypot(w, h);
    const [dx, dy] = [(m * k) / h, (m * k) / w];
    return { left: `${dx},${cy}`, top: `${cx},${dy}`, right: `${w - dx},${cy}`, bottom: `${cx},${h - dy}` };
  };
  const p = at(1);
  const r = at(-2);
  const fill = custom?.bg ?? CHOICE_STYLE.bg;
  const line = custom?.bc ?? CHOICE_STYLE.bc;
  const box = custom?.bg || custom?.bc ? shownBox(fill, line) : { bg: shown(fill, 'bg'), bc: shown(line, 'line') };
  const all = (q: typeof p) => `${q.left} ${q.top} ${q.right} ${q.bottom}`;
  return (
    <svg className="flow-diamond" width={w} height={h} viewBox={`0 0 ${w} ${h}`} overflow="visible" aria-hidden="true">
      {ring && <polygon points={all(r)} fill="none" stroke={RINGS[ring]} style={ring === 'selected' ? { stroke: 'var(--accent)' } : undefined} strokeWidth={2} strokeLinejoin="round" />}
      <polygon className="flow-diamond-fill" points={all(p)} fill={fill} stroke={removed ? RINGS.removed : line} style={{ fill: box.bg, stroke: removed ? undefined : box.bc }} strokeWidth={1.5} strokeLinejoin="round" strokeDasharray={removed ? '5 4' : undefined} />
      <polyline className="flow-diamond-top" points={`${p.left} ${p.top} ${p.right}`} fill="none" stroke={top} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
