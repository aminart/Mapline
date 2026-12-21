// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { create } from 'zustand';
import type { Id } from './model/types';

/** What the flow's captures show outside the cards: the import dialog and the capture opened large. */
interface ShotUi {
  /** Picture files waiting in the import dialog. */
  importing: File[] | null;
  /** The card whose capture is shown large. */
  viewing: Id | null;
  startImport: (files: File[]) => void;
  endImport: () => void;
  view: (id: Id | null) => void;
}

export const useShotUi = create<ShotUi>((set) => ({
  importing: null,
  viewing: null,
  startImport: (files) => {
    const pictures = files.filter((f) => f.type.startsWith('image/'));
    if (pictures.length) set({ importing: pictures });
  },
  endImport: () => set({ importing: null }),
  view: (viewing) => set({ viewing }),
}));

/** The picture files a drag carries, if any. */
export function draggedFiles(e: { dataTransfer: DataTransfer | null }): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}
