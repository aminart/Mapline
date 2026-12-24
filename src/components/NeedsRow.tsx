// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useRef } from 'react';
import { useMap, useStore, useT } from '../store';
import * as ops from '../model/ops';
import type { Persona, PersonaNeeds, Step } from '../model/types';
import { personaAccent } from '../model/theme';
import { shown } from '../lib/shownColor';
import { useFitText } from './useFitText';
import { CheckIcon, CloseIcon } from './Icons';
import { cls } from './cls';
import { FoldedCell, useFollow } from './MapFollow';

/** The needs and frustrations of a persona, under each step, right below their row. */
export function NeedsRow({ persona }: { persona: Persona }) {
  const t = useT();
  const follow = useFollow();
  const steps = useMap((m) => m.steps);
  const custom = useMap((m) => m.styles[`persona:${persona.id}`]);
  const apply = useStore((s) => s.apply);
  const { accent } = personaAccent(persona.color, custom);
  const name = persona.name || t('doc.unnamed');
  return (
    <div className={cls('grid-row needs-row', follow && follow.as !== persona.id && 'is-other')} data-needs={persona.id}>
      <div className="needs-head" style={{ borderColor: shown(accent, 'line') }}>
        <span className="eyebrow needs-title" style={{ color: shown(accent, 'ink') }}>
          {t('needs.title')}
        </span>
        <span className="muted needs-of">{t('needs.of', { name })}</span>
        <span className="muted needs-hint no-export">{t('needs.hint')}</span>
        <button className="chip no-export" title={t('needs.hide')} onClick={() => apply((d) => ops.showNeeds(d, persona.id, false))}>
          {t('needs.hideShort')}
        </button>
      </div>
      {steps.map((s) => (follow?.folded.has(s.id) ? <FoldedCell key={s.id} stepId={s.id} /> : <NeedsCell key={s.id} persona={persona} name={name} step={s} />))}
      <div />
    </div>
  );
}

function NeedsCell({ persona, name, step }: { persona: Persona; name: string; step: Step }) {
  const entry = useMap((m) => m.needs?.[ops.needsKey(persona.id, step.id)]);
  return (
    <div className="box needs" style={{ gridColumn: `span ${step.slots.length}` }} data-step={step.id}>
      <NeedsField personaId={persona.id} name={name} step={step} field="needs" text={entry?.needs ?? ''} />
      <NeedsField personaId={persona.id} name={name} step={step} field="pains" text={entry?.pains ?? ''} />
    </div>
  );
}

function NeedsField(props: { personaId: string; name: string; step: Step; field: keyof PersonaNeeds; text: string }) {
  const { personaId, name, step, field, text } = props;
  const t = useT();
  const apply = useStore((s) => s.apply);
  const ref = useRef<HTMLTextAreaElement>(null);
  useFitText(ref, [text], { unstretched: true });
  const yes = field === 'needs';
  const stepName = step.title || t('doc.unnamed');
  return (
    <label className={cls('needs-field', yes ? 'needs-yes' : 'needs-no', !text.trim() && 'is-empty')} title={t(yes ? 'needs.needs' : 'needs.pains')}>
      <span className="needs-mark" aria-hidden="true">
        {yes ? <CheckIcon size={12} /> : <CloseIcon size={11} />}
      </span>
      <textarea
        ref={ref}
        rows={1}
        value={text}
        placeholder={t(yes ? 'needs.needsPlaceholder' : 'needs.painsPlaceholder')}
        aria-label={t(yes ? 'needs.needsLabel' : 'needs.painsLabel', { name, step: stepName })}
        onChange={(e) => {
          const v = e.target.value;
          apply((d) => ops.setNeeds(d, personaId, step.id, field, v), { coalesce: `needs:${field}:${personaId}:${step.id}` });
        }}
      />
    </label>
  );
}
