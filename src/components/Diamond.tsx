// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { diamondCorners } from '../model/flowLayout';
import { CHOICE_STYLE } from '../model/theme';
import type { BoxStyle } from '../model/types';
import { shown, shownBox } from '../lib/shownColor';

export type DiamondRing = 'selected' | 'added' | 'modified' | 'removed';

const RINGS: Record<DiamondRing, string> = { selected: '#2F55D4', added: '#12B76A', modified: '#F79009', removed: '#98A2B3' };

const outline = (w: number, h: number, inset: number) =>
  diamondCorners(w, h, inset)
    .map(([from, tip, to], i) => `${i ? 'L' : 'M'}${from} Q${tip} ${to}`)
    .join(' ') + ' Z';

/**
 * The shape of a flow's choice, behind its text: a diamond with soft corners,
 * amber unless restyled. Its shadow is drawn, and its colours are attributes
 * too: exports draw the picture without the stylesheets.
 */
export function Diamond(props: { w: number; h: number; custom: BoxStyle | undefined; ring?: DiamondRing; removed?: boolean }) {
  const { w, h, custom, ring, removed } = props;
  const fill = custom?.bg ?? CHOICE_STYLE.bg;
  const line = custom?.bc ?? CHOICE_STYLE.bc;
  const box = custom?.bg || custom?.bc ? shownBox(fill, line) : { bg: shown(fill, 'bg'), bc: shown(line, 'line') };
  const d = outline(w, h, 0.75);
  return (
    <svg className="flow-diamond" width={w} height={h} viewBox={`0 0 ${w} ${h}`} overflow="visible" aria-hidden="true">
      {!removed && [4, 2].map((y) => <path key={y} d={d} transform={`translate(0 ${y})`} fill="#141820" fillOpacity={0.045} />)}
      {ring && <path d={outline(w, h, -2.5)} fill="none" stroke={RINGS[ring]} style={ring === 'selected' ? { stroke: 'var(--accent)' } : undefined} strokeWidth={2} />}
      <path className="flow-diamond-fill" d={d} fill={fill} stroke={removed ? RINGS.removed : line} style={{ fill: box.bg, stroke: removed ? undefined : box.bc }} strokeWidth={1.25} strokeDasharray={removed ? '5 4' : undefined} />
    </svg>
  );
}
