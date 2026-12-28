// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// « Voir comme » on a map: what stays when one persona is followed. Their
// row stays, and the cards of the others that an arrow ties to theirs (their
// relays). Steps where nothing of that remains can be folded away.

import { needsKey } from './ops';
import { sitemapPersonas, type SitemapPersona } from './sitemapPersonas';
import type { Blueprint, Id, Project } from './types';

/** A map's personas in the order of its rows, with their colours and photos. */
export function mapPersonas(project: Project, map: Blueprint): SitemapPersona[] {
  const all = new Map(sitemapPersonas(project).map((p) => [p.id, p]));
  return map.personas.flatMap((p) => all.get(p.id) ?? []);
}

/** The persona followed, if the map has them. */
export function followed(map: Blueprint, as: Id | null): Id | null {
  return as && map.personas.some((p) => p.id === as) ? as : null;
}

export interface FollowView {
  as: Id;
  /** The persona's cards. */
  own: Set<Id>;
  /** Cards of the other personas tied to theirs by an arrow. */
  relays: Set<Id>;
  /** The other personas those cards belong to. */
  others: Set<Id>;
  /** Steps with one of their cards, a relay, or something in their needs and frustrations. */
  steps: Set<Id>;
}

/** What remains of a map when following `as`; without relays, only their own row. */
export function followView(map: Blueprint, as: Id, withRelays = true): FollowView {
  const stepOfSlot = new Map(map.steps.flatMap((s) => s.slots.map((slot) => [slot, s.id] as const)));
  const at = new Map<Id, { persona: Id; step: Id | undefined }>();
  const own = new Set<Id>();
  for (const [key, act] of Object.entries(map.activities)) {
    const [persona, slot] = key.split(':');
    at.set(act.id, { persona, step: stepOfSlot.get(slot) });
    if (persona === as) own.add(act.id);
  }
  const relays = new Set<Id>();
  if (withRelays) {
    for (const l of map.links) {
      if (own.has(l.from) && at.has(l.to) && !own.has(l.to)) relays.add(l.to);
      if (own.has(l.to) && at.has(l.from) && !own.has(l.from)) relays.add(l.from);
    }
  }
  const steps = new Set<Id>();
  for (const id of [...own, ...relays]) {
    const step = at.get(id)?.step;
    if (step) steps.add(step);
  }
  if (map.personas.find((p) => p.id === as)?.showNeeds) {
    for (const s of map.steps) {
      const n = map.needs?.[needsKey(as, s.id)];
      if (n?.needs?.trim() || n?.pains?.trim()) steps.add(s.id);
    }
  }
  return { as, own, relays, others: new Set([...relays].map((id) => at.get(id)!.persona)), steps };
}

/** The steps to fold: those without the persona. None when they are nowhere yet, so that there is somewhere to write. */
export function foldedSteps(map: Blueprint, view: FollowView): Id[] {
  return view.steps.size ? map.steps.filter((s) => !view.steps.has(s.id)).map((s) => s.id) : [];
}

/** The map without the cards hidden when following `as`: for what is listed rather than pictured. */
export function followedMap(map: Blueprint, as: Id, withRelays = true): Blueprint {
  const { own, relays } = followView(map, as, withRelays);
  return { ...map, activities: Object.fromEntries(Object.entries(map.activities).filter(([, a]) => own.has(a.id) || relays.has(a.id))) };
}

/** One stop when presenting a map after its overview. `as`: whose map it is; null: everyone's. */
export type MapPart = { kind: 'overview'; as: Id } | { kind: 'step'; as: Id | null; step: Id };

/** How the app follows a persona on maps; see the store. */
export interface FollowState {
  docId: Id;
  presentStep: number | null;
  mapAs: Id | null;
  mapAsMode: 'dim' | 'hide';
  mapAsRelays: boolean;
  mapAsFold: boolean;
  mapPresentAs: Record<Id, Id[]>;
  exporting: boolean;
}

/** The personas presenting this map goes through, those it still has, in the order of its rows. */
export function mapPresentPersonas(map: Blueprint, docId: Id, st: Pick<FollowState, 'mapPresentAs'>): Id[] {
  const picked = st.mapPresentAs[docId];
  return picked?.length ? map.personas.map((p) => p.id).filter((id) => picked.includes(id)) : [];
}

/** « Masquer » folds or not as chosen; « Griser », hidden only to present or export, folds. */
const foldsHidden = (st: Pick<FollowState, 'mapAsMode' | 'mapAsFold'>) => st.mapAsMode === 'dim' || st.mapAsFold;

/** The steps shown for `as` when presenting or exporting. */
export function mapSteps(map: Blueprint, as: Id | null, st: Pick<FollowState, 'mapAsMode' | 'mapAsFold' | 'mapAsRelays'>): Id[] {
  const folded = new Set(as && foldsHidden(st) ? foldedSteps(map, followView(map, as, st.mapAsRelays)) : []);
  return map.steps.map((s) => s.id).filter((id) => !folded.has(id));
}

/**
 * What presenting a map goes through after its overview: its steps, those of
 * the persona followed, or, persona by persona, each one's map then its steps.
 */
export function mapPlan(map: Blueprint, st: Omit<FollowState, 'presentStep' | 'exporting'>): MapPart[] {
  const personas = mapPresentPersonas(map, st.docId, st);
  const stepsOf = (as: Id | null): MapPart[] => mapSteps(map, as, st).map((step) => ({ kind: 'step', as, step }));
  if (personas.length) return personas.flatMap((as) => [{ kind: 'overview' as const, as }, ...stepsOf(as)]);
  return stepsOf(followed(map, st.mapAs));
}

/** Who the map is seen as right now, whether the rest is hidden, and the steps folded. */
export function shownMapAs(map: Blueprint, st: FollowState): { as: Id | null; hide: boolean; folded: Id[] } {
  const presenting = st.presentStep !== null;
  let as = followed(map, st.mapAs);
  if (st.presentStep !== null) {
    if (st.presentStep >= 0) as = mapPlan(map, st)[st.presentStep]?.as ?? null;
    // Persona by persona, the overview is everyone's.
    else if (mapPresentPersonas(map, st.docId, st).length) as = null;
  }
  if (!as) return { as: null, hide: false, folded: [] };
  const forced = presenting || st.exporting;
  const fold = forced ? foldsHidden(st) : st.mapAsFold;
  return { as, hide: forced || st.mapAsMode === 'hide', folded: fold ? foldedSteps(map, followView(map, as, st.mapAsRelays)) : [] };
}
