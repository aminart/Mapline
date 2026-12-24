// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { activeFlow, useStore, useT } from '../store';
import * as fo from '../model/flow';
import { DIAMOND_FONT, DIAMOND_TEXT, cellBox, flowLayout, flowSize, footKey, nodeBox, type FlowLayout } from '../model/flowLayout';
import { projectPersonas } from '../model/project';
import type { Id } from '../model/types';
import { NoteButton, TagRow, TagSuggestions } from './CardExtras';
import { useFitText } from './useFitText';
import { FitText } from './FitText';
import { LINK_COLORS, LINK_DASH, flowCardTop, personaAccent } from '../model/theme';
import type { Flow, FlowNode, FlowNodeKind } from '../model/types';
import { routeFlow, type RoutedLink } from '../lib/flowRoute';
import { pointAlong, roundedPath } from '../lib/arrows';
import { boardRef } from './Board';
import { useBox } from './useBox';
import { startDrag, useDropTarget } from './dnd';
import { ChevronLeft, CloseIcon, GripIcon, PlusIcon } from './Icons';
import { flowPersonas, resolveSource, toggleFlowPersona } from '../model/links';
import { docLabel } from '../actions';
import { cls } from './cls';
import { useFlowDiff, useFlowFocus, useFlowMerged } from './useDiff';
import { BaseArrows, BaseCard } from './FlowCompare';
import { showTwin } from './compareNav';
import { placeGhosts, type LinkDiff } from '../model/states';
import { FlowPresentationFocus } from './Presentation';
import { BeforeText, ChangeTag } from './ChangeMarks';
import { pillColors, shown } from '../lib/shownColor';
import * as fs from '../model/flowShots';
import { draggedFiles, useShotUi } from '../shotUi';
import { FlowShot, ShotChip, readShot } from './FlowShots';
import { Diamond } from './Diamond';
import { ToolMenu } from './ToolControls';
import { PersonaPicks } from './PersonaPicks';

const DIRECTIONS: fo.Direction[] = ['up', 'right', 'down', 'left'];

/** Measures text widths, for the start and end pills. */
let measureCanvas: HTMLCanvasElement | undefined;

/** A flow: cards on a grid, arrows between them. */
export function FlowView() {
  const zoom = useStore((s) => s.zoom);
  const flow = useStore((s) => activeFlow(s));
  // Height each card's text needs, measured once drawn: rows grow to fit.
  const [measured, setMeasured] = useState<Record<Id, number>>({});
  const onMeasure = useCallback((id: Id, h: number) => setMeasured((m) => (Math.abs((m[id] ?? 0) - h) < 1 ? m : { ...m, [id]: h })), []);
  // And the width a pill's text needs on one line.
  const [widths, setWidths] = useState<Record<Id, number>>({});
  const onMeasureWidth = useCallback((id: Id, w: number) => setWidths((m) => (Math.abs((m[id] ?? 0) - w) < 1 ? m : { ...m, [id]: w })), []);
  const compared = useFlowDiff();
  const presenting = useStore((s) => s.presentStep !== null);
  // Picture files dragged over the flow: dropped, they go to the import dialog.
  const [dropping, setDropping] = useState(false);
  const merged = useFlowMerged() && !presenting;
  const focus = useFlowFocus();
  if (!flow) return null;
  // Compared with its removed cards drawn over it: they take part in the layout.
  const ghosts = merged && compared ? placeGhosts(flow, compared.diff.removed) : [];
  const shown: Flow = ghosts.length ? { ...flow, nodes: flow.nodes.concat(ghosts) } : flow;
  const layout = flowLayout(shown, measured, widths);
  const { cols, rows } = fo.extent(shown);
  // One spare column and row, to drop a card past the edge.
  const size = flowSize(cols + 1, rows + 1, layout);
  const routed = routeFlow(ghosts.length ? { ...shown, links: flow.links } : flow, layout);
  const ids = new Set(shown.nodes.map((n) => n.id));
  const ghostLinks = merged && compared ? compared.links.removed.filter((l) => ids.has(l.from) && ids.has(l.to)) : [];
  const ghostRouted = ghostLinks.length ? routeFlow({ ...shown, links: ghostLinks }, layout) : [];
  const empty: [number, number][] = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) if (!fo.nodeAt(flow, c, r)) empty.push([c, r]);
  const original = new Map(compared?.diff.removed.map((n) => [n.id, n]));
  // Presenting column by column, an arrow shows with the later of its two cards.
  const colOf = new Map(shown.nodes.map((n) => [n.id, n.col]));
  const reveal = (link: { from: Id; to: Id }) => Math.max(colOf.get(link.from) ?? 0, colOf.get(link.to) ?? 0);

  return (
    <div className="board-zoom" style={{ zoom } as CSSProperties}>
      <div
        className={cls('flow-doc', dropping && 'is-shot-drop')}
        ref={boardRef}
        style={{ width: Math.max(size.w, 640) }}
        onDragOver={(e) => {
          if (presenting || !draggedFiles(e)) return;
          e.preventDefault();
          setDropping(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
        }}
        onDrop={(e) => {
          if (!draggedFiles(e)) return;
          e.preventDefault();
          setDropping(false);
          useShotUi.getState().startImport(Array.from(e.dataTransfer.files));
        }}
      >
      <FlowHeader flow={flow} />
      <FlowBrief flow={flow} />
      <FlowPresentationFocus />
      <div className={cls('flow', focus && 'diff-focus')} style={{ width: size.w, height: size.h }}>
        {empty.map(([c, r]) => (
          <DropCell key={`${c}:${r}`} col={c} row={r} layout={layout} />
        ))}
        {ghostRouted.length > 0 && (
          <BaseArrows routed={ghostRouted} removed={new Set(ghostLinks.map((l) => l.id))} comparing prefix="ghost" width={size.w} height={size.h} />
        )}
        <Arrows routed={routed} width={size.w} height={size.h} links={compared?.links} reveal={reveal} />
        {flow.nodes.map((node) => (
          <FlowCard key={node.id} node={node} layout={layout} onMeasure={onMeasure} onMeasureWidth={onMeasureWidth} />
        ))}
        {compared &&
          ghosts.map((node) => (
            <BaseCard key={node.id} flow={compared.base} node={node} original={original.get(node.id)} layout={layout} change="removed" comparing ghost onMeasure={onMeasure} />
          ))}
        <TagSuggestions id={FLOW_TAG_LIST} tags={fo.flowTagCounts(flow).map((x) => x.tag)} />
        {routed.map((r) => (
          <ArrowExtras key={r.link.id} routed={r} change={linkChange(compared?.links, r.link.id)} reveal={reveal(r.link)} />
        ))}
      </div>
      </div>
    </div>
  );
}

/** How an arrow changed since the current state, while comparing: 'same' when it didn't. */
function linkChange(links: LinkDiff | undefined, id: Id): 'added' | 'modified' | 'same' | undefined {
  if (!links) return undefined;
  return links.added.includes(id) ? 'added' : links.modified.includes(id) ? 'modified' : 'same';
}

const LINK_DIFF_COLORS = { added: '#12B76A', modified: '#F79009' } as const;

/** What the flow details (a link back to the map) and the personas it is for. */
function FlowHeader({ flow }: { flow: Flow }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const applyFlow = useStore((s) => s.applyFlow);
  const setDoc = useStore((s) => s.setDoc);
  const focusLater = useStore((s) => s.focusLater);
  const source = resolveSource(project, flow.source);
  const personas = projectPersonas(project);
  const picked = flowPersonas(flow);
  const mains = picked.flatMap((id) => personas.filter((p) => p.persona.id === id));
  if (!source && personas.length === 0) return null;
  const title = source?.title.trim() || t('links.untitled');
  const label = !source ? '' : source.source.kind === 'phase' ? t('links.phase', { title }) : source.source.kind === 'step' ? t('links.step', { n: source.step, title }) : t('links.act', { title });
  const back = () => {
    if (!source) return;
    setDoc(source.source.docId);
    focusLater(`${source.source.kind}:${source.source.id}`);
  };
  return (
    <div className={cls('flow-header', !source && !mains.length && 'no-export')}>
      {source && (
        <button className="flow-source" title={t('links.back', { name: docLabel(project, source.source.docId) })} onClick={back}>
          <span className="no-export">
            <ChevronLeft size={12} />
          </span>
          {t('links.details')} : <strong>{label}</strong>
          <span className="muted-sm">({docLabel(project, source.source.docId)})</span>
        </button>
      )}
      <span className="flow-header-gap" />
      {personas.length > 0 && (
        <div className={cls('flow-main-persona', !mains.length && 'no-export')}>
          <span className="muted-sm">{t('flow.mainPersona')}</span>
          <ToolMenu
            className="flow-main-menu"
            label={t('flow.mainPersonaLabel')}
            face={
              mains.length > 0 ? (
                mains.map(({ persona, style, photo }) => {
                  const { accent, onAccent } = personaAccent(persona.color, style);
                  return (
                    <span key={persona.id} className="flow-main-pill">
                      <span className={cls('flow-main-avatar', persona.system && 'avatar-system')} style={{ background: accent, color: onAccent }} aria-hidden="true">
                        {photo ? <img src={photo} alt="" /> : (persona.name || '?').charAt(0).toUpperCase()}
                      </span>
                      <span className="flow-main-name">{persona.name || t('doc.unnamed')}</span>
                    </span>
                  );
                })
              ) : (
                <span className="muted">{t('flow.noPersona')}</span>
              )
            }
          >
            {() => (
              <div className="flow-persona-picks">
                <PersonaPicks personas={personas} picked={picked} onToggle={(id) => applyFlow((f) => toggleFlowPersona(f, id))} />
                {mains.length > 1 && <span className="hint flow-main-hint">{t('flow.firstPersonaHint', { name: mains[0].persona.name || t('doc.unnamed') })}</span>}
              </div>
            )}
          </ToolMenu>
        </div>
      )}
    </div>
  );
}

/** Free text above the cards: the flow's goals, say, under a title of one's own. */
function FlowBrief({ flow }: { flow: Flow }) {
  const t = useT();
  const applyFlow = useStore((s) => s.applyFlow);
  const docId = useStore((s) => s.docId);
  const ref = useRef<HTMLTextAreaElement>(null);
  const text = flow.brief ?? '';
  useFitText(ref, [text]);
  return (
    <section className={cls('box flow-brief', !text.trim() && 'no-export')}>
      <FitText
        singleLine
        className="flow-brief-title"
        aria-label={t('flow.briefTitleLabel')}
        placeholder={t('flow.briefTitle')}
        value={flow.briefTitle ?? t('flow.briefTitle')}
        onChange={(e) => {
          const v = e.target.value;
          applyFlow((f) => fo.setBrief(f, { briefTitle: v }), { coalesce: `brief-title:${docId}` });
        }}
      />
      <textarea
        ref={ref}
        rows={2}
        className="flow-brief-text"
        aria-label={t('flow.briefLabel')}
        placeholder={t('flow.briefPlaceholder')}
        value={text}
        onChange={(e) => {
          const v = e.target.value;
          applyFlow((f) => fo.setBrief(f, { brief: v }), { coalesce: `brief:${docId}` });
        }}
      />
    </section>
  );
}

/** An empty cell a dragged card can be dropped on (shown while dragging). */
const FLOW_TAG_LIST = 'mm-flow-tag-list';

function DropCell({ col, row, layout }: { col: number; row: number; layout: FlowLayout }) {
  const applyFlow = useStore((s) => s.applyFlow);
  const drop = useDropTarget('fnode', (d) => applyFlow((f) => fo.moveNode(f, d.id, col, row)));
  const box = cellBox(col, row, layout);
  return <div className={cls('flow-drop no-export', drop.over && 'is-drop-target')} style={{ left: box.x, top: box.y, width: box.w, height: box.h }} {...drop.props} />;
}

function Arrows(props: { routed: RoutedLink[]; width: number; height: number; links?: LinkDiff; reveal: (link: { from: Id; to: Id }) => number }) {
  const { routed, width, height, links, reveal } = props;
  const t = useT();
  const sel = useStore((s) => s.sel);
  const select = useStore((s) => s.select);
  return (
    <svg className="links" width={width} height={height}>
      <defs>
        {routed.map(({ link }) => (
          <marker key={link.id} id={`mm-flow-${link.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill={link.color ?? LINK_COLORS[0]} style={{ fill: shown(link.color ?? LINK_COLORS[0], 'line') }} />
          </marker>
        ))}
      </defs>
      {routed.map(({ link, points }) => {
        const d = roundedPath(points);
        const selected = sel === `flink:${link.id}`;
        const dash = LINK_DASH[link.style ?? 'solid'];
        const change = linkChange(links, link.id);
        const marked = change === 'added' || change === 'modified' ? change : null;
        return (
          <g key={link.id} className={cls(change && `diff-${change}-link`, change === 'same' && 'diff-same')} data-link={link.id} data-reveal={reveal(link)}>
            {marked && !selected ? (
              <path d={d} className="link-halo link-diff-halo" fill="none" stroke={LINK_DIFF_COLORS[marked]} strokeWidth={7} strokeLinecap="round" />
            ) : (
              <path d={d} className="link-halo" fill="none" stroke={selected ? '#C9D5F6' : '#FFFFFF'} style={{ stroke: selected ? 'var(--link-halo-on)' : 'var(--link-halo)' }} strokeWidth={selected ? 8 : 5} strokeLinecap="round" />
            )}
            <path
              d={d}
              className="link-line"
              fill="none"
              stroke={link.color ?? LINK_COLORS[0]}
              style={{ stroke: shown(link.color ?? LINK_COLORS[0], 'line') }}
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeDasharray={dash.length ? dash.join(' ') : undefined}
              markerEnd={`url(#mm-flow-${link.id})`}
            />
            <path d={d} className="link-hit" role="button" aria-label={t('flow.selectArrow')} onClick={() => select(`flink:${link.id}`)}>
              <title>{t('flow.selectArrow')}</title>
            </path>
          </g>
        );
      })}
    </svg>
  );
}

/** An arrow's label, and the ⊕ that inserts a card on it. */
function ArrowExtras({ routed, change, reveal }: { routed: RoutedLink; change?: 'added' | 'modified' | 'same'; reveal: number }) {
  const t = useT();
  const sel = useStore((s) => s.sel);
  const select = useStore((s) => s.select);
  const applyFlow = useStore((s) => s.applyFlow);
  const focusLater = useStore((s) => s.focusLater);
  const [menu, setMenu] = useState(false);
  const { link, points } = routed;
  const color = shown(link.color ?? LINK_COLORS[0], 'line');
  // The label near the start (choices name their branches), the ⊕ halfway.
  const at = pointAlong(points, link.label ? 0.25 : 0.5);
  const unanswered = useStore((s) => {
    const f = activeFlow(s);
    return !link.label?.trim() && !!f && s.presentStep === null && fo.unansweredLinks(f).some((l) => l.id === link.id);
  });
  const short = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0) < 150;
  const mid = pointAlong(points, link.label || unanswered ? 0.6 : 0.5);
  const insert = (kind: FlowNodeKind) => {
    let id: string | null = null;
    applyFlow((f) => {
      const r = fo.insertOnLink(f, link.id, kind);
      id = r.nodeId;
      return r.flow;
    });
    setMenu(false);
    if (id) focusLater(`node:${id}`);
  };
  return (
    <>
      {link.label && (
        <button className={cls('link-label', sel === `flink:${link.id}` && 'is-selected', change && `diff-${change}-label`, change === 'same' && 'diff-same')} style={{ left: at.x, top: at.y, color, borderColor: color }} data-reveal={reveal} onClick={() => select(`flink:${link.id}`)}>
          {link.label}
        </button>
      )}
      {unanswered && <AnswerPrompt linkId={link.id} under={sel === `node:${link.from}`} at={pointAlong(points, short ? 0.5 : 0.25)} />}
      {/* No room for both on a short arrow: the answer first. */}
      {!(unanswered && short) && <div className={cls('flow-insert no-export', menu && 'is-open')} style={{ left: mid.x, top: mid.y }}>
        <button className="flow-insert-btn" aria-label={t('flow.insertHere')} title={t('flow.insertHere')} onClick={() => setMenu(!menu)}>
          <PlusIcon size={12} />
        </button>
        {menu && (
          <div className="flow-insert-menu">
            <button className="btn btn-sm" onClick={() => insert('activity')}>
              {t('flow.kind.activity')}
            </button>
            <button className="btn btn-sm" onClick={() => insert('choice')}>
              {t('flow.kind.choice')}
            </button>
          </div>
        )}
      </div>}
    </>
  );
}

/** On a choice's branch without an answer: a mark, and the answers to pick from. `under` the + of its choice while that one is selected. */
function AnswerPrompt({ linkId, at, under }: { linkId: Id; at: { x: number; y: number }; under: boolean }) {
  const t = useT();
  const applyFlow = useStore((s) => s.applyFlow);
  // Opened from its own click, or from the export's list of what is missing.
  const open = useStore((s) => s.sel === `flink:${linkId}`);
  const select = useStore((s) => s.select);
  const [draft, setDraft] = useState('');
  const answer = (label: string) => {
    if (label.trim()) applyFlow((f) => fo.updateFlowLink(f, linkId, { label: label.trim() }));
  };
  const taken = useStore((s) => {
    const f = activeFlow(s);
    const from = f?.links.find((l) => l.id === linkId)?.from;
    return (f?.links ?? []).filter((l) => l.from === from).map((l) => l.label?.trim().toLowerCase()).join('\n');
  }).split('\n');
  const offered = [t('flow.yes'), t('flow.no')].filter((x) => !taken.includes(x.toLowerCase()));
  return (
    <div className={cls('flow-answer no-export', open && 'is-open', under && 'is-under')} style={{ left: at.x, top: at.y }}>
      <button className="flow-answer-mark" title={t('flow.answer.missing')} aria-expanded={open} onClick={() => select(open ? null : `flink:${linkId}`)}>
        {t('flow.answer.mark')}
      </button>
      {open && (
        <div className="flow-insert-menu">
          {offered.map((x) => (
            <button key={x} className="btn btn-sm" onClick={() => answer(x)}>
              {x}
            </button>
          ))}
          <input
            className="text-field flow-answer-input"
            aria-label={t('flow.answer.other')}
            placeholder={t('flow.answer.other')}
            value={draft}
            maxLength={40}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') answer(draft);
            }}
            onBlur={() => answer(draft)}
          />
        </div>
      )}
    </div>
  );
}

function FlowCard(props: { node: FlowNode; layout: FlowLayout; onMeasure: (id: Id, h: number) => void; onMeasureWidth: (id: Id, w: number) => void }) {
  const { node, layout, onMeasure, onMeasureWidth } = props;
  const t = useT();
  const applyFlow = useStore((s) => s.applyFlow);
  const focusLater = useStore((s) => s.focusLater);
  const project = useStore((s) => s.project);
  const tool = useStore((s) => s.tool);
  const linkFrom = useStore((s) => s.linkFrom);
  const setLinkFrom = useStore((s) => s.setLinkFrom);
  const b = useBox<HTMLTextAreaElement>(`node:${node.id}`, 'node');
  const ref = useRef<HTMLDivElement>(null);
  const drop = useDropTarget('fnode', (d) => applyFlow((f) => fo.moveNode(f, d.id, node.col, node.row)));
  const tagFilter = useStore((s) => s.tagFilter);
  const tagColors = useStore((s) => activeFlow(s)?.tagColors);
  const content = useRef<HTMLDivElement>(null);
  // Below a choice's diamond: its tags, its capture.
  const foot = useRef<HTMLDivElement>(null);
  const box = nodeBox(node, layout);
  const flowPersona = useStore((s) => activeFlow(s)?.personaId);
  const allPersonas = projectPersonas(project);
  // The card's own personas, each shown on its corner; the first one's colour tops the card.
  const own = fo.nodePersonas(node).flatMap((id) => allPersonas.filter((p) => p.persona.id === id));
  // Cards without a persona of their own take the flow's main persona's colour.
  const persona = own[0] ?? (flowPersona ? allPersonas.find((p) => p.persona.id === flowPersona) : undefined);
  const tags = node.tags ?? [];
  const dimmed = tagFilter.length > 0 && !tags.some((tag) => tagFilter.includes(tag.toLowerCase()));
  const accent = persona ? personaAccent(persona.persona.color, persona.style).accent : node.kind === 'choice' ? '#A16207' : '#2F55D4';
  const pill = node.kind === 'start' || node.kind === 'end';
  const choice = node.kind === 'choice';
  const compared = useFlowDiff();
  const change = compared?.diff.changes[node.id];
  const before = compared?.diff.before[node.id];
  const shotFormat = useStore((s) => fs.flowShotFormat(activeFlow(s) ?? { nodes: [], links: [], styles: {} }));
  // Presenting a column, the captures show large beside the flow, not on the cards.
  const shotsHidden = useStore((s) => !!activeFlow(s)?.hideShots || (s.presentStep ?? -1) >= 0);
  const presentingCard = useStore((s) => s.presentStep !== null);
  const holdsShot = fs.canHoldShot(node);
  const [shotOver, setShotOver] = useState(false);
  const loadShot = async (file: File | undefined) => {
    if (!file || !holdsShot) return;
    const img = await readShot(file, t('busy.image'));
    if (img) applyFlow((f) => fs.setNodeShot(f, node.id, img));
  };

  const add = (dir: fo.Direction) => {
    let id: string | null = null;
    applyFlow((f) => {
      const r = fo.addNode(f, node.id, dir);
      id = r.nodeId;
      return r.flow;
    });
    if (id) focusLater(`node:${id}`);
  };
  const pick = () => {
    if (!linkFrom) setLinkFrom(node.id);
    else if (linkFrom === node.id) setLinkFrom(null);
    else {
      applyFlow((f: Flow) => fo.toggleFlowLink(f, linkFrom, node.id));
      setLinkFrom(null);
    }
  };
  const setText = (text: string) => applyFlow((f) => fo.setNode(f, node.id, { text }), { coalesce: `node:${node.id}` });
  const isSource = linkFrom === node.id;

  // The text area grows with its text; the card reports the height it needs.
  const noText = useRef<HTMLTextAreaElement>(null);
  useFitText(pill ? noText : b.ref, [node.kind, node.text, b.text.fontFamily, b.text.fontSize, b.text.fontWeight]);
  useLayoutEffect(() => {
    const el = content.current;
    if (!el) return;
    const below = foot.current;
    const report = () => {
      onMeasure(node.id, el.offsetHeight);
      if (below) onMeasure(footKey(node.id), below.offsetHeight);
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    if (below) ro.observe(below);
    return () => ro.disconnect();
  }, [node.id, node.kind, onMeasure]);
  // A pill as wide as its text on one line, up to its cell.
  const placeholder = t(pill ? `flow.kind.${node.kind}` : node.kind === 'choice' ? 'flow.choicePlaceholder' : 'flow.activityPlaceholder');
  useLayoutEffect(() => {
    const el = b.ref.current;
    if (!el || !pill) return;
    const measure = () => {
      const css = getComputedStyle(el);
      const ctx = (measureCanvas ??= document.createElement('canvas')).getContext('2d');
      if (!ctx) return;
      ctx.font = css.font;
      const pad = parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
      onMeasureWidth(node.id, ctx.measureText(node.text || placeholder).width + pad + 2);
    };
    measure();
    document.fonts?.ready.then(measure);
  }, [b.ref, node.id, node.text, pill, placeholder, onMeasureWidth]);

  const badges = own.length > 0 && (
    <span className="flow-personas" title={own.map((p) => p.persona.name || t('doc.unnamed')).join(', ')}>
      {own.map((p) => (
        <span key={p.persona.id} className="flow-persona" style={{ background: personaAccent(p.persona.color, p.style).accent }} aria-label={p.persona.name || t('doc.unnamed')}>
          {p.photo ? <img src={p.photo} alt="" /> : (p.persona.name || '?').charAt(0).toUpperCase()}
        </span>
      ))}
    </span>
  );
  const text = (
    <textarea
      ref={b.ref}
      rows={1}
      className="flow-text"
      aria-label={t('flow.cardText')}
      value={node.text}
      placeholder={placeholder}
      onFocus={b.onFocus}
      onChange={(e) => setText(e.target.value)}
      // A little smaller in a diamond, which has less room.
      style={choice && !b.custom?.size ? { ...b.text, fontSize: DIAMOND_FONT } : b.text}
    />
  );
  const extras = (
    <>
      <TagRow
        tags={tags}
        colors={tagColors}
        listId={FLOW_TAG_LIST}
        onAdd={(tag) => applyFlow((f) => fo.addNodeTag(f, node.id, tag))}
        onRemove={(tag) => applyFlow((f) => fo.removeNodeTag(f, node.id, tag))}
        onRename={(from, to, everywhere) => applyFlow((f) => fo.renameNodeTag(f, everywhere ? null : node.id, from, to))}
        onColor={(tag, i) => applyFlow((f) => fo.setFlowTagColor(f, tag, i))}
        uses={(tag) => {
          const f = activeFlow(useStore.getState());
          return f ? fo.flowTagUses(f, tag) : 0;
        }}
      />
      {change && before !== undefined && <BeforeText text={before} />}
      {node.img && holdsShot && !shotsHidden && <FlowShot node={node} format={shotFormat} onReplace={loadShot} />}
      {node.img && holdsShot && shotsHidden && !presentingCard && <ShotChip node={node} />}
    </>
  );

  return (
    <div
      ref={ref}
      className={cls('box flow-card', `flow-${node.kind}`, b.selected && 'is-selected', (drop.over || shotOver) && 'is-drop-target', node.img && holdsShot && !shotsHidden && 'has-shot', dimmed && 'is-dimmed', change ? `diff-${change}` : compared && 'diff-same')}
      style={{
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        ...(box.diamond ? { '--mid': `${box.diamond / 2}px` } : {}),
        // Start and end are pills, dark unless given a colour of their own.
        ...(pill ? pillColors(b.custom?.bg) : choice ? {} : { ...b.box, borderTopColor: flowCardTop(b.custom, accent) }),
      }}
      data-node={node.id}
      data-diamond={box.diamond}
      data-reveal={node.col}
      {...drop.props}
      onPaste={
        holdsShot
          ? (e) => {
              const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
              if (!file) return;
              e.preventDefault();
              loadShot(file);
            }
          : undefined
      }
      onDragOver={
        holdsShot && !presentingCard
          ? (e) => {
              if (!draggedFiles(e)) return;
              e.preventDefault();
              e.stopPropagation();
              setShotOver(true);
            }
          : undefined
      }
      onDragLeave={holdsShot ? () => setShotOver(false) : undefined}
      onDrop={
        holdsShot
          ? (e) => {
              if (!draggedFiles(e)) return;
              e.preventDefault();
              e.stopPropagation();
              setShotOver(false);
              const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
              // One picture goes on this card; several are matched with the flow's cards.
              if (files.length === 1) loadShot(files[0]);
              else if (files.length > 1) useShotUi.getState().startImport(files);
            }
          : undefined
      }
      onPointerEnter={compared ? () => showTwin(node.id, 'target', true) : undefined}
      onPointerLeave={compared ? () => showTwin(node.id, 'target', false) : undefined}
      onClick={(e) => {
        // A click in the card's empty space edits its text.
        if (e.target === e.currentTarget || e.target === content.current || e.target === content.current?.parentElement) b.ref.current?.focus();
      }}
    >
      {pill ? (
        <div className="flow-card-content" ref={content}>
          <FitText ref={b.ref} singleLine className="flow-pill-text" aria-label={t('flow.cardText')} value={node.text} placeholder={placeholder} onFocus={b.onFocus} onChange={(e) => setText(e.target.value)} />
        </div>
      ) : choice ? (
        <>
          <Diamond w={box.w} h={box.diamond ?? box.h} custom={b.custom} ring={b.selected ? 'selected' : change} />
          <div className="flow-diamond-body" style={{ height: box.diamond }}>
            {change && <ChangeTag change={change} />}
            {badges}
            <div className="flow-diamond-text" style={{ width: `${DIAMOND_TEXT * 100}%` }} ref={content}>
              {text}
            </div>
          </div>
          <div className="flow-diamond-foot" ref={foot}>
            {extras}
          </div>
        </>
      ) : (
        <div className="flow-card-content" ref={content}>
          {change && <ChangeTag change={change} />}
          {badges}
          {text}
          {extras}
        </div>
      )}
      {!pill && (
        <NoteButton
          note={node.note ?? ''}
          onChange={(v, live) => applyFlow((f) => fo.setNodeNote(f, node.id, v), live ? { coalesce: `fnote:${node.id}` } : undefined)}
          resolved={Boolean(node.noteResolved)}
          onResolve={(r) => applyFlow((f) => fo.setNodeNoteResolved(f, node.id, r))}
        />
      )}
      <span className="grip flow-grip card-btn no-export" title={t('flow.drag')} aria-hidden="true" onPointerDown={(e) => startDrag(e, { kind: 'fnode', id: node.id }, ref.current)}>
        <GripIcon size={12} />
      </span>
      <button className="card-btn card-del no-export" aria-label={t('flow.remove')} title={t('flow.remove')} onClick={() => applyFlow((f) => fo.removeNode(f, node.id))}>
        <CloseIcon size={12} />
      </button>
      {b.selected && tool === 'select' &&
        DIRECTIONS.map((dir) => (
          <button key={dir} className={cls('flow-handle no-export', `flow-handle-${dir}`)} aria-label={t(`flow.add.${dir}`)} title={t(`flow.add.${dir}`)} onClick={() => add(dir)}>
            <PlusIcon size={12} />
          </button>
        ))}
      {tool === 'link' && (
        <button className={cls('link-target no-export', isSource && 'is-source')} aria-label={t(isSource ? 'flow.linkCancel' : linkFrom ? 'flow.linkTo' : 'flow.linkFrom')} onClick={pick} />
      )}
    </div>
  );
}

