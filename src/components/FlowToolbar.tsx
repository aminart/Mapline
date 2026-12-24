// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { activeFlow, useStore, useT } from '../store';
import * as fo from '../model/flow';
import { flowPersonas } from '../model/links';
import { PersonaPicks } from './PersonaPicks';
import { projectPersonas } from '../model/project';
import { CHOICE_STYLE, BORDER_SWATCHES, FILL_SWATCHES, PILL_SWATCHES, flowCardTop, personaAccent, resolveStyle } from '../model/theme';
import type { Flow, FlowNode } from '../model/types';
import { TagManager } from './FormatToolbar';
import { cls } from './cls';
import { TargetButton } from './StateBar';
import { ScreensMenu, ShotMenu } from './FlowShots';
import { canHoldShot } from '../model/flowShots';
import { ArrowControls, ColorMenu, KindMenu, ResetButton, ToolMenu, ToolModes } from './ToolControls';

/** Flow tools: select or connect, tags, and the selected card or arrow. */
export function FlowToolbar() {
  const t = useT();
  const flow = useStore((s) => activeFlow(s));
  const sel = useStore((s) => s.sel);
  const tool = useStore((s) => s.tool);
  const linkFrom = useStore((s) => s.linkFrom);
  const applyFlow = useStore((s) => s.applyFlow);
  if (!flow) return null;
  return (
    <div className="toolbar toolbar-compact" role="toolbar" aria-label={t('tool.label')}>
      <ToolModes />
      <TagManager
        tags={fo.flowTagCounts(flow)}
        colors={flow.tagColors}
        setColor={(tag, i) => applyFlow((f) => fo.setFlowTagColor(f, tag, i))}
        deleteTag={(tag) => applyFlow((f) => fo.deleteFlowTag(f, tag))}
      />
      <div className="divider" />
      {tool === 'link' ? (
        <span className="hint">{t(linkFrom ? 'flow.linkHintTarget' : 'flow.linkHintStart')}</span>
      ) : sel?.startsWith('node:') ? (
        <NodeControls flow={flow} id={sel.slice('node:'.length)} />
      ) : sel?.startsWith('flink:') ? (
        <LinkControls flow={flow} id={sel.slice('flink:'.length)} />
      ) : (
        <>
          <ScreensMenu flow={flow} />
          <span className="hint">{t('flow.hint')}</span>
        </>
      )}
      <TargetButton />
    </div>
  );
}

function NodeControls({ flow, id }: { flow: Flow; id: string }) {
  const t = useT();
  const applyFlow = useStore((s) => s.applyFlow);
  const project = useStore((s) => s.project);
  const node = fo.findNode(flow, id);
  if (!node) return null;
  const custom = flow.styles[`node:${id}`];
  const personas = projectPersonas(project);
  // Those the flow is for, which the card is for too while it names none.
  const mains = flowPersonas(flow).flatMap((pid) => personas.filter((p) => p.persona.id === pid));
  const mainName = mains.length ? mains.map((p) => p.persona.name || t('doc.unnamed')).join(', ') : undefined;
  const editable = node.kind === 'activity' || node.kind === 'choice';
  const picked = fo.nodePersonas(node);
  // As on the card: its first persona's colour, else the flow's main persona's.
  const persona = personas.find((p) => p.persona.id === (picked[0] ?? flow.personaId));
  const accent = persona ? personaAccent(persona.persona.color, persona.style).accent : node.kind === 'choice' ? '#A16207' : '#2F55D4';
  // A choice is amber until restyled.
  const cur = { ...resolveStyle('node', custom), ...(node.kind === 'choice' ? { bg: custom?.bg ?? CHOICE_STYLE.bg, bc: custom?.bc ?? CHOICE_STYLE.bc } : {}) };
  const set = (patch: Flow['styles'][string], live?: boolean) => applyFlow((f) => fo.setNodeStyle(f, id, patch), live ? { coalesce: `style:node:${id}` } : undefined);
  const kinds: FlowNode['kind'][] = ['activity', 'choice', 'start', 'end'];
  return (
    <div className="tool-group">
      <span className="tool-kind">{t('kind.node')}</span>
      <KindMenu value={node.kind} options={kinds.map((k) => ({ key: k, label: t(`flow.kind.${k}`) }))} onPick={(k) => applyFlow((f) => fo.setNodeKind(f, id, k))} />
      {editable && personas.length > 0 && (
        <ToolMenu
          label={t('flow.personas')}
          title={picked.length === 0 ? (mainName !== undefined ? t('flow.inheritPersona', { name: mainName }) : t('flow.noPersonaHint')) : t('flow.personas')}
          face={
            <>
              <span className={cls('avatar-stack', picked.length === 0 && 'is-inherited')}>
                {(picked.length > 0 ? picked : flowPersonas(flow))
                  .map((pid) => personas.find((p) => p.persona.id === pid))
                  .filter((p) => !!p)
                  .slice(0, 3)
                  .map(({ persona, style, photo }) => (
                    <span key={persona.id} className={cls('persona-chip-dot', persona.system && 'avatar-system')} style={{ background: personaAccent(persona.color, style).accent }}>
                      {photo ? <img src={photo} alt="" /> : (persona.name || t('doc.unnamed')).charAt(0).toUpperCase()}
                    </span>
                  ))}
                {(picked.length || mains.length) > 3 && <span className="avatar-more">+{(picked.length || mains.length) - 3}</span>}
              </span>
              <span className="tool-pill-text">{t('flow.personas')}</span>
            </>
          }
        >
          {() => (
            <div className="flow-persona-picks">
              <PersonaPicks personas={personas} picked={picked} onToggle={(pid) => applyFlow((f) => fo.toggleNodePersona(f, id, pid))} />
              {picked.length === 0 && (
                <span className="hint">{mainName !== undefined ? t('flow.inheritPersona', { name: mainName }) : t('flow.noPersonaHint')}</span>
              )}
            </div>
          )}
        </ToolMenu>
      )}
      {editable && (
        <>
          <div className="divider" />
          <ColorMenu label={t('tool.fill')} list={FILL_SWATCHES} value={cur.bg} variant="fill" onPick={(bg, live) => set({ bg }, live)} />
          <ColorMenu label={t('tool.border')} list={BORDER_SWATCHES} value={cur.bc} variant="border" onPick={(bc, live) => set({ bc }, live)} />
          {/* A choice's diamond has no top edge. */}
          {node.kind !== 'choice' && <ColorMenu label={t('flow.topLine')} list={[accent, ...BORDER_SWATCHES.filter((c) => c !== accent && c !== BORDER_SWATCHES[0])]} value={flowCardTop(custom, accent)} variant="top" onPick={(top, live) => set({ top: top === accent && !custom?.bc ? undefined : top }, live)} />}
        </>
      )}
      {canHoldShot(node) && (
        <>
          <div className="divider" />
          <ShotMenu node={node} />
        </>
      )}
      {!editable && (
        <>
          <div className="divider" />
          <ColorMenu
            label={t('tool.fill')}
            list={PILL_SWATCHES}
            value={custom?.bg ?? PILL_SWATCHES[0]}
            variant="fill"
            // The default dark goes back to the theme's own pill colour.
            onPick={(bg, live) => (bg === PILL_SWATCHES[0] ? applyFlow((f) => fo.resetNodeStyle(f, id)) : set({ bg }, live))}
          />
        </>
      )}
      {custom && <ResetButton onClick={() => applyFlow((f) => fo.resetNodeStyle(f, id))} />}
    </div>
  );
}

function LinkControls({ flow, id }: { flow: Flow; id: string }) {
  const t = useT();
  const applyFlow = useStore((s) => s.applyFlow);
  const select = useStore((s) => s.select);
  const link = flow.links.find((l) => l.id === id);
  if (!link) return <span className="hint">{t('tool.noSelection')}</span>;
  return (
    <ArrowControls
      link={link}
      setLabel={(v) => applyFlow((f) => fo.updateFlowLink(f, id, { label: v }), { coalesce: `flink-label:${id}` })}
      update={(patch, live) => applyFlow((f) => fo.updateFlowLink(f, id, patch), live ? { coalesce: `flink-style:${id}` } : undefined)}
      remove={() => {
        applyFlow((f) => fo.removeFlowLink(f, id));
        select(null);
      }}
    />
  );
}
