// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useEffect, useRef } from 'react';
import type { Lang } from '../i18n';
import { t, useStore } from '../store';
import { loadTranslationKey, translatedProject } from './contentTranslation';

/**
 * Translates the project shown when the app's language changes, and a
 * project opened in another tab whose texts were translated before (its
 * `contentLang` says so), as one undo step.
 */
export function useContentTranslation() {
  const lang = useStore((s) => s.lang);
  const activeId = useStore((s) => s.activeId);
  const shown = useRef<Lang>(lang);

  useEffect(() => {
    void loadTranslationKey();
  }, []);

  useEffect(() => {
    const before = shown.current;
    shown.current = lang;
    const s = useStore.getState();
    if (!s.activeId) return;
    // A tab switch alone: only a project known to be in the other language.
    if (before === lang && !(s.project.contentLang && s.project.contentLang !== lang)) return;
    const project = s.project;
    const tab = s.activeId;
    void (async () => {
      s.setBusy(t('translate.busy'));
      try {
        const next = await translatedProject(project, before, lang);
        const now = useStore.getState();
        // Left as it is if it changed in the meantime.
        if (!next || now.activeId !== tab || now.project !== project) return;
        now.applyProject(() => next);
        if (now.tagFilter.length) now.clearTagFilter();
      } finally {
        useStore.getState().setBusy(null);
      }
    })();
  }, [lang, activeId]);
}
