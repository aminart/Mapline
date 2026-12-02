// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// Translating the open project's texts when the app's language changes: the
// settings (on or off, the DeepL key) and the call to the engine, made by the
// desktop app (src-tauri/src/translation.rs). The key never comes back here.

import { create } from 'zustand';
import type { Lang } from '../i18n';
import { projectTexts, translateProject, type TranslateEngine } from '../model/translate';
import type { Project } from '../model/types';
import { isDesktop } from './fileio';

const ON_KEY = 'missionmap:translateContent';

/** Why a translation failed, as the engine says it. */
export type TranslateError = 'nokey' | 'key' | 'quota' | 'busy' | 'offline' | 'other';

interface TranslationState {
  /** Translate the project's texts on each change of language. */
  on: boolean;
  /** A DeepL key has been given (null: not known yet). */
  hasKey: boolean | null;
  /** What went wrong the last time, shown in the help menu until the next try. */
  error: TranslateError | null;
}

function readOn(): boolean {
  try {
    return localStorage.getItem(ON_KEY) !== '0';
  } catch {
    return true;
  }
}

export const useTranslation = create<TranslationState>(() => ({ on: readOn(), hasKey: null, error: null }));

export function setTranslateOn(on: boolean) {
  try {
    localStorage.setItem(ON_KEY, on ? '1' : '0');
  } catch {
    // Not critical.
  }
  useTranslation.setState({ on });
}

/**
 * Replaces the engine, for the tests in a browser (no desktop app there).
 * Set on window so a Playwright test can install it before the page loads.
 */
declare global {
  interface Window {
    __maplineTranslate?: TranslateEngine;
  }
}

/** Reads whether a key has been given; in a browser, whether a test engine is installed. */
export async function loadTranslationKey(): Promise<void> {
  if (!isDesktop) {
    useTranslation.setState({ hasKey: !!window.__maplineTranslate });
    return;
  }
  const { invoke } = await import('@tauri-apps/api/core');
  const hasKey = await invoke<boolean>('translation_key_set').catch(() => false);
  useTranslation.setState({ hasKey });
}

/** Keeps the DeepL key (or forgets it, when empty). */
export async function saveTranslationKey(key: string): Promise<void> {
  if (!isDesktop) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('set_translation_key', { key });
  useTranslation.setState({ hasKey: key.trim() !== '', error: null });
}

const desktopEngine: TranslateEngine = async (texts, _from, to) => {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string[]>('translate_texts', { texts, to });
};

function engine(): TranslateEngine | null {
  if (window.__maplineTranslate) return window.__maplineTranslate;
  return isDesktop ? desktopEngine : null;
}

function errorOf(e: unknown): TranslateError {
  const code = typeof e === 'string' ? e : e instanceof Error ? e.message : '';
  return (['nokey', 'key', 'quota', 'busy', 'offline'] as const).find((c) => c === code) ?? 'other';
}

/**
 * The project with its texts in `to`, or null when there is nothing to do
 * (switched off, no key, no text, already in `to`). `from` is the language
 * its texts are in when the project doesn't say.
 */
export async function translatedProject(project: Project, from: Lang, to: Lang): Promise<Project | null> {
  const { on, hasKey } = useTranslation.getState();
  const run = engine();
  const source = project.contentLang ?? from;
  if (!on || !hasKey || !run || source === to || projectTexts(project).length === 0) return null;
  useTranslation.setState({ error: null });
  try {
    return await translateProject(project, source, to, run);
  } catch (e) {
    useTranslation.setState({ error: errorOf(e) });
    return null;
  }
}
