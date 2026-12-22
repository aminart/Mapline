// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { findNode, unansweredLinks } from './flow';
import { linkedPersona } from './project';
import type { BoxKey, Id, Project } from './types';

/** Something to complete before presenting, and where it is. */
export interface CheckItem {
  kind: 'branch' | 'sheet';
  docId: Id;
  /** What to select there. */
  key: BoxKey;
  /** A branch: the question asked, and the card it leads to. */
  question?: string;
  target?: string;
}

const firstLine = (text: string | undefined) => text?.trim().split('\n')[0] ?? '';

/**
 * What would be missing in a presentation of the documents `docIds`: branches
 * without an answer, and sheets of no map persona (when there is a map).
 */
export function exportCheck(project: Project, docIds: Id[]): CheckItem[] {
  const hasMap = project.docs.some((d) => d.kind === 'mission-map');
  return project.docs
    .filter((d) => docIds.includes(d.id))
    .flatMap((d): CheckItem[] => {
      if (d.kind === 'flow') {
        return unansweredLinks(d.flow).map((l) => ({
          kind: 'branch',
          docId: d.id,
          key: `flink:${l.id}`,
          question: firstLine(findNode(d.flow, l.from)?.text),
          target: firstLine(findNode(d.flow, l.to)?.text),
        }));
      }
      if (d.kind === 'persona' && hasMap && !linkedPersona(project, d.sheet)) return [{ kind: 'sheet', docId: d.id, key: 'identity' }];
      return [];
    });
}
