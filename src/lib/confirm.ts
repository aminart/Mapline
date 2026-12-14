// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// Questions asked before a step that loses something: in Mapline's own dialog, like the app's
// other windows, rather than the system's confirm box.

import { useSyncExternalStore } from 'react';

export interface ConfirmRequest {
  message: string;
  /** The button that goes ahead, named after what it does: « Supprimer », « Fermer »… */
  confirm: string;
  /** Red when going ahead removes something. */
  danger?: boolean;
  /** A second way to go ahead, shown between Annuler and `confirm` (see askChoice). */
  alt?: string;
}

/** What was answered: Annuler (or Échap), the main button, or the second one. */
export type ConfirmAnswer = 'cancel' | 'confirm' | 'alt';

interface Pending extends ConfirmRequest {
  resolve: (answer: ConfirmAnswer) => void;
}

let pending: Pending | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Shows the question; resolves to true when the user goes ahead, false on Annuler or Échap. */
export function askConfirm(request: ConfirmRequest): Promise<boolean> {
  return askChoice({ ...request, alt: undefined }).then((answer) => answer === 'confirm');
}

/** Shows a question with two ways to go ahead (`confirm` and `alt`), and Annuler. */
export function askChoice(request: ConfirmRequest): Promise<ConfirmAnswer> {
  // A question still open is answered « no » before the new one replaces it.
  pending?.resolve('cancel');
  return new Promise((resolve) => {
    pending = { ...request, resolve };
    notify();
  });
}

/** Answers the open question and closes it: true or false for the main button or Annuler. */
export function answerConfirm(answer: boolean | ConfirmAnswer) {
  const p = pending;
  pending = null;
  notify();
  p?.resolve(answer === true ? 'confirm' : answer === false ? 'cancel' : answer);
}

export function usePendingConfirm(): ConfirmRequest | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pending,
  );
}
