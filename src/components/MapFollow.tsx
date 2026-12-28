// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { activeMap, useMap, useStore, useT } from '../store';
import { followed, followView, mapPersonas, mapPresentPersonas, shownMapAs } from '../model/mapPersonas';
import { needsKey } from '../model/ops';
import { missionMapOf } from '../model/project';
import type { Id, Step } from '../model/types';
import { AsMenu } from './AsMenu';
import { PersonaDot } from './SitemapView';
import { ChevronLeft, ChevronRight } from './Icons';

/** The map as drawn while following a persona. */
export interface Follow {
  as: Id;
  /** The rest is hidden rather than dimmed. */
  hide: boolean;
  /** Cards kept: theirs, and their relays. */
  kept: Set<Id>;
  relays: Set<Id>;
  /** The other personas with a relay: their rows stay when the rest is hidden. */
  others: Set<Id>;
  folded: Set<Id>;
  /** Changes whenever any of the above does. */
  key: string;
}

const FollowContext = createContext<Follow | null>(null);

/** How the map is seen as a persona; null: as everyone. */
export const useFollow = () => useContext(FollowContext);

/** What the board draws, worked out once for all its rows. */
export function FollowProvider({ children }: { children: ReactNode }) {
  // As one string, so typing a card's text doesn't redraw the board.
  const key = useStore((s) => {
    const map = missionMapOf(s.project, s.docId)?.map;
    if (!map) return '';
    const { as, hide, folded } = shownMapAs(map, s);
    if (!as) return '';
    const v = followView(map, as, s.mapAsRelays);
    return JSON.stringify([as, hide, [...v.own], [...v.relays], [...v.others], folded]);
  });
  const follow = useMemo<Follow | null>(() => {
    if (!key) return null;
    const [as, hide, own, relays, others, folded] = JSON.parse(key) as [Id, boolean, Id[], Id[], Id[], Id[]];
    return { as, hide, kept: new Set([...own, ...relays]), relays: new Set(relays), others: new Set(others), folded: new Set(folded), key };
  }, [key]);
  return <FollowContext.Provider value={follow}>{children}</FollowContext.Provider>;
}

/** How many activity columns a step takes: a folded one takes a single narrow one. */
export const stepSpan = (step: Step, follow: Follow | null) => (follow?.folded.has(step.id) ? 1 : step.slots.length);

/** What a row shows under a folded step. */
export function FoldedCell({ stepId, className }: { stepId: Id; className?: string }) {
  return <div className={`fold-cell${className ? ` ${className}` : ''}`} data-step={stepId} aria-hidden="true" />;
}

/** « Voir comme » in the map's toolbar. */
export function MapAsMenu() {
  const t = useT();
  const project = useStore((s) => s.project);
  const docId = useStore((s) => s.docId);
  const map = useMap((m) => m);
  const as = useStore((s) => followed(activeMap(s), s.mapAs));
  const mode = useStore((s) => s.mapAsMode);
  const relays = useStore((s) => s.mapAsRelays);
  const fold = useStore((s) => s.mapAsFold);
  const mapPresentAs = useStore((s) => s.mapPresentAs);
  const { setMapAs, setMapAsRelays, setMapAsFold, setMapPresentAs } = useStore.getState();
  return (
    <AsMenu
      personas={mapPersonas(project, map)}
      as={as}
      mode={mode}
      setAs={setMapAs}
      presenting={mapPresentPersonas(map, docId, { mapPresentAs })}
      setPresenting={(ids) => setMapPresentAs(docId, ids)}
      none={t('map.as.none')}
      others={t('map.as.others')}
      hint={t('map.as.hint')}
    >
      <label className="sitemap-as-check">
        <input type="checkbox" checked={relays} onChange={(e) => setMapAsRelays(e.target.checked)} />
        {t('map.as.relays')}
      </label>
      <label className="sitemap-as-check">
        <input type="checkbox" checked={fold} onChange={(e) => setMapAsFold(e.target.checked)} />
        {t('map.as.fold')}
      </label>
    </AsMenu>
  );
}

/** Over the map while following a persona: who, what they do, the next one, and everyone again. */
export function FollowBar() {
  const t = useT();
  const project = useStore((s) => s.project);
  const map = useMap((m) => m);
  const as = useStore((s) => followed(activeMap(s), s.mapAs));
  const relays = useStore((s) => s.mapAsRelays);
  const setMapAs = useStore((s) => s.setMapAs);
  if (!as) return null;
  const personas = mapPersonas(project, map);
  const at = personas.findIndex((p) => p.id === as);
  const persona = personas[at];
  if (!persona) return null;
  const view = followView(map, as, relays);
  const count = (key: 'cards' | 'steps' | 'pains', n: number) => t(n === 1 ? `map.as.${key}One` : `map.as.${key}`, { n });
  const pains = map.personas.find((p) => p.id === as)?.showNeeds
    ? map.steps.reduce((n, s) => n + (map.needs?.[needsKey(as, s.id)]?.pains ?? '').split('\n').filter((l) => l.trim()).length, 0)
    : 0;
  const facts = [count('cards', view.own.size), count('steps', view.steps.size), relays && t('map.as.relays.n', { n: view.relays.size }), pains > 0 && count('pains', pains)].filter(Boolean);
  const go = (delta: number) => setMapAs(personas[(at + delta + personas.length) % personas.length].id);
  return (
    <div className="follow-bar" role="region" aria-label={t('map.as.bar')} style={{ '--as-color': persona.color } as React.CSSProperties}>
      <PersonaDot persona={persona} className="persona-chip-dot" />
      <span aria-live="polite">
        {t('map.as.following')} <strong>{persona.name || t('doc.unnamed')}</strong>
      </span>
      <span className="muted-sm">{facts.join(' · ')}</span>
      <span className="follow-bar-actions">
        {personas.length > 1 && (
          <>
            <button className="icon-btn" aria-label={t('map.as.prev')} title={t('map.as.prev')} onClick={() => go(-1)}>
              <ChevronLeft size={14} />
            </button>
            <button className="icon-btn" aria-label={t('map.as.next')} title={t('map.as.next')} onClick={() => go(1)}>
              <ChevronRight size={14} />
            </button>
          </>
        )}
        <button className="btn btn-sm" onClick={() => setMapAs(null)}>
          {t('map.as.stop')}
        </button>
      </span>
    </div>
  );
}
