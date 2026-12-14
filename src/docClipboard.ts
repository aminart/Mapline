// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * Copy a tab, then paste it in the same project (a copy right after the
 * tab shown) or in another open project: right-click on a tab, Ctrl+C /
 * Ctrl+V / Ctrl+D on a focused tab, or « Coller » in the Ajouter menu.
 * The copied tab is kept as it was when copied, while the app runs.
 */

import { useSyncExternalStore } from 'react';
import { askChoice } from './lib/confirm';
import { t, useStore } from './store';
import { docLabel } from './actions';
import { pasteDoc, sheetsToBring, type DocClip } from './model/docCopy';
import type { Id } from './model/types';

interface CopiedDoc extends DocClip {
  /** The open project it was copied from. */
  tabId: string | null;
}

let copied: CopiedDoc | null = null;
const listeners = new Set<() => void>();

/** Copies the tab `docId` of the project shown. */
export function copyDoc(docId: Id) {
  const { project, activeId } = useStore.getState();
  if (!project.docs.some((d) => d.id === docId)) return;
  copied = { source: project, docId, tabId: activeId };
  listeners.forEach((l) => l());
}

/** What « Coller » would paste: the tab's name, and its project's when it is another one. */
export function useCopiedDoc(): { name: string; project: string | null } | null {
  const c = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => copied,
  );
  const activeId = useStore((s) => s.activeId);
  useStore((s) => s.lang);
  if (!c) return null;
  const name = docLabel(c.source, c.docId);
  return { name, project: c.tabId === activeId ? null : c.source.title || t('app.untitled') };
}

function paste(clip: DocClip, afterId: Id | undefined, withSheets: boolean) {
  const { applyProject, setDoc } = useStore.getState();
  let made: Id | null = null;
  applyProject((p) => {
    const r = pasteDoc(p, clip, { afterId, withSheets, copyName: (name) => t('map.copyName', { name }), copyWord: t('doc.copyWord'), label: docLabel });
    made = r.docId;
    return r.project;
  });
  if (made) setDoc(made);
}

/**
 * Pastes the copied tab in the project shown, after `afterId` (the tab
 * shown by default). A map going to another project asks whether the
 * sheets of its personas come too.
 */
export async function pasteCopiedDoc(afterId?: Id) {
  const clip = copied;
  const { project, docId } = useStore.getState();
  if (!clip) return;
  const count = sheetsToBring(project, clip);
  let withSheets = false;
  if (count > 0) {
    const answer = await askChoice({
      message: t('doc.pasteSheets', { name: docLabel(clip.source, clip.docId), count }),
      confirm: t('doc.pasteWithSheets'),
      alt: t('doc.pasteMapOnly'),
    });
    if (answer === 'cancel') return;
    withSheets = answer === 'confirm';
  }
  paste(clip, afterId ?? docId, withSheets);
}

/** A copy of the tab `docId` right after it, in the same project. */
export function duplicateDoc(docId: Id) {
  const { project } = useStore.getState();
  paste({ source: project, docId }, docId, false);
}
