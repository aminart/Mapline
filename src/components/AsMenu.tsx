// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import type { ReactNode } from 'react';
import { useT } from '../store';
import type { SitemapPersona } from '../model/sitemapPersonas';
import type { Id } from '../model/types';
import { PersonaDot } from './SitemapView';
import { ToolMenu } from './ToolControls';
import { PersonIcon } from './Icons';
import { cls } from './cls';

/**
 * « Voir comme » : a sitemap or a map as one persona sees it. What isn't
 * theirs is dimmed or hidden; presenting can go persona by persona.
 */
export function AsMenu(props: {
  personas: SitemapPersona[];
  as: Id | null;
  mode: 'dim' | 'hide';
  setAs: (as: Id | null, mode?: 'dim' | 'hide') => void;
  /** The personas presenting goes through. */
  presenting: Id[];
  setPresenting: (ids: Id[]) => void;
  /** Said when there is no persona to pick. */
  none: string;
  /** What is dimmed or hidden: « Les autres écrans ». */
  others: string;
  hint: string;
  /** More settings, under dimmed or hidden. */
  children?: ReactNode;
}) {
  const t = useT();
  const { personas, as, mode, setAs, presenting, setPresenting, none, others, hint, children } = props;
  const current = personas.find((p) => p.id === as);
  const togglePresent = (id: Id) => setPresenting(presenting.includes(id) ? presenting.filter((p) => p !== id) : personas.map((p) => p.id).filter((p) => p === id || presenting.includes(p)));
  return (
    <ToolMenu
      label={t('sitemap.as')}
      title={current ? t('sitemap.as.seeAs', { name: current.name || t('doc.unnamed') }) : t('sitemap.as')}
      className={cls('sitemap-as-menu', current && 'is-filtering')}
      face={
        <>
          {current ? <PersonaDot persona={current} className="persona-chip-dot" /> : <PersonIcon />}
          <span className="tool-pill-text">{current ? current.name || t('doc.unnamed') : t('sitemap.as')}</span>
        </>
      }
    >
      {() => (
        <div className="sitemap-menu sitemap-as-panel" role="group" aria-label={t('sitemap.as')}>
          <span className="tool-kind">{t('sitemap.as')}</span>
          {personas.length === 0 ? (
            <span className="hint">{none}</span>
          ) : (
            <>
              <div className="menu-list">
                <button className={cls('menu-item', !as && 'is-on')} aria-pressed={!as} onClick={() => setAs(null)}>
                  {t('sitemap.as.everyone')}
                </button>
                {personas.map((p) => (
                  <button key={p.id} className={cls('menu-item sitemap-as-item', as === p.id && 'is-on')} aria-pressed={as === p.id} onClick={() => setAs(p.id)}>
                    <PersonaDot persona={p} className="persona-chip-dot" />
                    <span>{p.name || t('doc.unnamed')}</span>
                    {p.free && <span className="muted-sm">{t('sitemap.as.free')}</span>}
                  </button>
                ))}
              </div>
              <div className="sitemap-as-mode">
                <span className="muted-sm">{others}</span>
                <div className="segmented" role="group" aria-label={others}>
                  {(['dim', 'hide'] as const).map((m) => (
                    <button key={m} className={cls(mode === m && 'is-on')} aria-pressed={mode === m} onClick={() => setAs(as, m)}>
                      {t(`sitemap.as.${m}`)}
                    </button>
                  ))}
                </div>
              </div>
              {children}
              <span className="muted-sm">{hint}</span>
              <div className="sitemap-as-present">
                <span className="tool-kind">{t('sitemap.as.present')}</span>
                {personas.map((p) => (
                  <label key={p.id} className="sitemap-as-check">
                    <input type="checkbox" checked={presenting.includes(p.id)} onChange={() => togglePresent(p.id)} />
                    <PersonaDot persona={p} className="persona-chip-dot" />
                    {p.name || t('doc.unnamed')}
                  </label>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </ToolMenu>
  );
}
