// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useT } from '../store';
import { personaAccent } from '../model/theme';
import type { projectPersonas } from '../model/project';
import type { Id } from '../model/types';
import { cls } from './cls';

/** The project's personas, each a chip put on or off. */
export function PersonaPicks({ personas, picked, onToggle }: { personas: ReturnType<typeof projectPersonas>; picked: Id[]; onToggle: (id: Id) => void }) {
  const t = useT();
  return (
    <div className="persona-chips persona-chips-list" role="group" aria-label={t('flow.personas')}>
      {personas.map(({ persona, style, photo }) => {
        const on = picked.includes(persona.id);
        const name = persona.name || t('doc.unnamed');
        return (
          <button key={persona.id} className={cls('persona-chip', on && 'is-on')} aria-pressed={on} title={on ? t('flow.removePersona', { name }) : t('flow.addPersona', { name })} onClick={() => onToggle(persona.id)}>
            <span className={cls('persona-chip-dot', persona.system && 'avatar-system')} style={{ background: personaAccent(persona.color, style).accent }}>
              {photo ? <img src={photo} alt="" /> : name.charAt(0).toUpperCase()}
            </span>
            {name}
          </button>
        );
      })}
    </div>
  );
}
