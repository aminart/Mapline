// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { askConfirm } from '../lib/confirm';
import { useLayoutEffect, useRef, useState } from 'react';
import { activeMap, t as translate, useMap, useStore, useT } from '../store';
import * as ops from '../model/ops';
import type { Divider, Id, Persona } from '../model/types';
import { CHOICE_STYLE, LINK_COLORS, LINK_DASH, personaAccent } from '../model/theme';
import { useBox } from './useBox';
import { CloseIcon, DiamondIcon, EyeIcon, GripIcon, LineAboveIcon, LineIcon, NeedsIcon, PersonIcon, PlusIcon, SplitIcon } from './Icons';
import { NoteButton, TagRow, TagSuggestions as TagList } from './CardExtras';
import { sheetFor, sheetIdentity } from '../model/project';
import { personaLinks } from '../model/links';
import { cls } from './cls';
import { GAP, ROW_GAP } from './layout';
import { midpoint, roundedPath, type Rect } from '../lib/arrows';
import { routeMap } from '../lib/mapRoute';
import { startDrag, useDropTarget } from './dnd';
import { useFitText } from './useFitText';
import { FitText } from './FitText';
import { useMapDiff } from './useDiff';
import { cellKey, restoreActivity } from '../model/states';
import { BeforeText, ChangeTag, RemovedCard } from './ChangeMarks';
import { shown } from '../lib/shownColor';
import { NeedsRow } from './NeedsRow';
import { FoldedCell, useFollow } from './MapFollow';

export function PersonaGrid() {
  const personas = useMap((m) => m.personas);
  const dividers = useMap((m) => m.dividers);
  // A state ref, so the arrows layer re-measures once the container exists.
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const top = dividers.find((d) => d.after === ops.DIVIDER_TOP);
  const follow = useFollow();
  return (
    <div className="persona-grid" ref={setContainer}>
      {top && personas.length > 0 && <DividerRow key={top.id} divider={top} />}
      {personas.map((p, i) => {
        const divider = dividers.find((d) => d.after === p.id);
        const hidden = follow?.hide && follow.as !== p.id;
        return [
          (!hidden || follow.others.has(p.id)) && <PersonaRow key={p.id} persona={p} index={i} hasDivider={!!divider} canAddAbove={i === 0 && !top} />,
          p.showNeeds && !hidden && <NeedsRow key={`needs:${p.id}`} persona={p} />,
          divider && <DividerRow key={divider.id} divider={divider} />,
        ];
      })}
      <LinksLayer container={container} />
    </div>
  );
}

function PersonaRow(props: { persona: Persona; index: number; hasDivider: boolean; canAddAbove: boolean }) {
  const { persona, index, hasDivider, canAddAbove } = props;
  const t = useT();
  const steps = useMap((m) => m.steps);
  const apply = useStore((s) => s.apply);
  const b = useBox<HTMLTextAreaElement>(`persona:${persona.id}`, 'persona', persona.color);
  const custom = useMap((m) => m.styles[`persona:${persona.id}`]);
  const { accent, onAccent } = personaAccent(persona.color, custom);
  const boxRef = useRef<HTMLDivElement>(null);
  const drop = useDropTarget('persona', (d) => apply((doc) => ops.movePersona(doc, d.index, index)));
  // A separator dropped on the row goes above it or below it, by the half it lands on.
  const rowRef = useRef<HTMLDivElement>(null);
  const dividerDrop = useDropTarget('divider', (d, at) => {
    const r = rowRef.current?.getBoundingClientRect();
    const below = !r || at.y > r.top + r.height / 2;
    apply((doc) => ops.moveDivider(doc, d.id, below ? index + 1 : index));
  });
  const docId = useStore((s) => s.docId);
  const sheet = useStore((s) => sheetFor(s.project, s.docId, persona.id));
  const setSheetPreview = useStore((s) => s.setSheetPreview);
  const setNewSheet = useStore((s) => s.setNewSheet);
  const name = persona.name || t('doc.unnamed');
  const follow = useFollow();
  const setMapAs = useStore((s) => s.setMapAs);
  const mine = follow?.as === persona.id;
  const followLabel = t(mine ? 'map.as.unfollow' : 'sitemap.as.seeAs', { name });
  return (
    <div ref={rowRef} className={cls('grid-row persona-row', dividerDrop.over && 'is-divider-target', follow && !follow.hide && !mine && 'is-other', follow?.others.has(persona.id) && 'has-relay')} {...dividerDrop.props}>
      <div
        ref={boxRef}
        className={cls('box persona', b.selected && 'is-selected', drop.over && 'is-drop-target')}
        style={b.box}
        {...drop.props}
      >
        <span
          className="grip grip-persona no-export"
          title={t('board.dragPersona')}
          aria-hidden="true"
          onPointerDown={(e) => startDrag(e, { kind: 'persona', index }, boxRef.current)}
        >
          <GripIcon />
        </span>
        {/* The photo of the persona's sheet, when it has one. */}
        <div className={cls('avatar', persona.system && 'avatar-system')} aria-hidden="true" style={{ background: accent, color: onAccent }}>
          {sheet?.sheet.photo ? <img src={sheet.sheet.photo} alt="" /> : (persona.name || '?').charAt(0).toUpperCase()}
        </div>
        <div className="persona-fields">
          <FitText
            ref={b.ref}
            singleLine
            aria-label={t('board.personaName')}
            value={persona.name}
            placeholder={t('board.personaName')}
            onFocus={b.onFocus}
            onChange={(e) => {
              const v = e.target.value;
              apply((d) => ops.setPersona(d, persona.id, { name: v }), { coalesce: `persona-name:${persona.id}` });
            }}
            style={b.text}
          />
          <FitText
            aria-label={t('board.personaRole')}
            value={persona.role}
            placeholder={t('board.personaRolePlaceholder')}
            onFocus={b.onFocus}
            onChange={(e) => {
              const v = e.target.value;
              apply((d) => ops.setPersona(d, persona.id, { role: v }), { coalesce: `persona-role:${persona.id}` });
            }}
            style={{ ...b.text, fontSize: 13, fontWeight: 400, opacity: 0.8 }}
          />
        </div>
        <button
          className={cls('icon-btn persona-follow-btn no-export', mine && 'is-on')}
          style={mine ? { color: shown(accent, 'ink') } : undefined}
          title={followLabel}
          aria-label={followLabel}
          aria-pressed={mine}
          onClick={() => setMapAs(mine ? null : persona.id)}
        >
          <EyeIcon />
        </button>
        <button
          className={cls('icon-btn persona-needs-btn no-export', persona.showNeeds && 'is-on')}
          style={persona.showNeeds ? { color: accent } : undefined}
          title={t(persona.showNeeds ? 'needs.hide' : 'needs.show')}
          aria-label={t(persona.showNeeds ? 'needs.hide' : 'needs.show')}
          aria-pressed={!!persona.showNeeds}
          onClick={() => apply((d) => ops.showNeeds(d, persona.id, !persona.showNeeds))}
        >
          <NeedsIcon />
        </button>
        <div className="persona-actions no-export">
          <button className="icon-btn persona-del" aria-label={t('board.removePersona')} title={t('board.removePersona')} onClick={() => removePersona(persona.id)}>
            <CloseIcon />
          </button>
          <button
            className={cls('icon-btn persona-sheet-btn', sheet && 'has-sheet')}
            style={sheet ? { color: accent } : undefined}
            title={sheet ? t('board.openSheetLabel', { name }) : t('board.createSheet')}
            aria-label={sheet ? t('board.openSheetLabel', { name }) : t('board.createSheet')}
            onClick={() => (sheet ? setSheetPreview(sheet.id) : setNewSheet({ personaId: persona.id, mapDocId: docId }))}
          >
            <PersonIcon />
          </button>
          {canAddAbove && (
            <button
              className="icon-btn persona-divider-btn"
              title={t('board.addDividerAbove')}
              aria-label={t('board.addDividerAbove')}
              onClick={() => apply((d) => ops.addDivider(d, ops.DIVIDER_TOP, t('board.dividerDefault')))}
            >
              <LineAboveIcon />
            </button>
          )}
          {!hasDivider && (
            <button
              className="icon-btn persona-divider-btn"
              title={t('board.addDivider')}
              aria-label={t('board.addDivider')}
              onClick={() => apply((d) => ops.addDivider(d, persona.id, t('board.dividerDefault')))}
            >
              <LineIcon />
            </button>
          )}
        </div>
      </div>
      {steps.flatMap((s) =>
        follow?.folded.has(s.id)
          ? [<FoldedCell key={s.id} stepId={s.id} className="cell" />]
          : s.slots.map((slot) => <ActivityCell key={slot} personaId={persona.id} personaColor={persona.color} stepId={s.id} slotId={slot} />),
      )}
      <div />
    </div>
  );
}

function DividerRow({ divider }: { divider: Divider }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} className="divider-row" data-divider={divider.id}>
      <span
        className="grip grip-divider no-export"
        title={t('board.dragDivider')}
        aria-hidden="true"
        onPointerDown={(e) => startDrag(e, { kind: 'divider', id: divider.id }, ref.current)}
      >
        <GripIcon size={12} />
      </span>
      <FitText
        singleLine
        className="divider-label"
        aria-label={t('board.dividerLabel')}
        value={divider.label}
        placeholder={t('board.dividerDefault')}
        onChange={(e) => {
          const v = e.target.value;
          apply((d) => ops.setDividerLabel(d, divider.id, v), { coalesce: `divider:${divider.id}` });
        }}
      />
      <div className="divider-line" aria-hidden="true" />
      <button className="icon-btn no-export" aria-label={t('board.removeDivider')} onClick={() => apply((d) => ops.removeDivider(d, divider.id))}>
        <CloseIcon size={12} />
      </button>
    </div>
  );
}

function ActivityCell(props: { personaId: Id; personaColor: number; stepId: Id; slotId: Id }) {
  const t = useT();
  const { personaId, slotId, stepId } = props;
  const key = ops.activityKey(personaId, slotId);
  const act = useMap((m) => m.activities[key]);
  const follow = useFollow();
  // Keys of the extra cards (alternatives) under the main one, top to bottom.
  const altKeys = useMap((m) => ops.cellCardKeys(m.activities, key).slice(1).join('|'));
  const alts = altKeys ? altKeys.split('|') : [];
  const apply = useStore((s) => s.apply);
  const focusLater = useStore((s) => s.focusLater);
  const drop = useDropTarget('act', (d) => apply((doc) => ops.moveActivity(doc, d.key, key)));
  const diff = useMapDiff();
  // A card of the current state removed from this cell: shown while the cell is empty.
  const removed = !act && diff ? diff.removed.find((r) => cellKey(r.key) === key) : undefined;
  const create = (kind: 'activity' | 'choice') => {
    let id = '';
    apply((d) => {
      const r = ops.createActivity(d, personaId, slotId, kind);
      id = r.activityId;
      return r.doc;
    });
    focusLater(`act:${id}`);
  };

  // Seen as another persona, the rest hidden: only their relays are left of this row.
  if (follow?.hide && follow.as !== personaId) return <RelayCell {...props} />;

  return (
    <div className={cls('cell', drop.over && 'is-drop-target', alts.length > 0 && 'has-alt', alts.length > 1 && 'has-alts')} data-step={stepId} data-persona={personaId} data-slot={slotId} {...drop.props}>
      {act ? (
        <>
          <ActivityCard {...props} activityKey={key} activityId={act.id} choice={act.kind === 'choice'} text={act.text} tags={act.tags ?? []} note={act.note ?? ''} noteResolved={Boolean(act.noteResolved)} canAddAlt={alts.length === 0} />
          {alts.map((k, i) => (
            <AltCard key={k} {...props} activityKey={k} last={i === alts.length - 1} />
          ))}
        </>
      ) : removed ? (
        <RemovedCard text={removed.activity.text} choice={removed.activity.kind === 'choice'} onRestore={() => apply((d) => restoreActivity(d, removed.key, removed.activity))} />
      ) : (
        <>
          <button className="ghost no-export" aria-label={t('board.addActivityHere')} onClick={() => create('activity')}>
            <PlusIcon size={18} />
          </button>
          <button className="ghost-choice no-export" aria-label={t('board.addChoiceHere')} title={t('board.addChoiceHere')} onClick={() => create('choice')}>
            <DiamondIcon size={12} />
          </button>
        </>
      )}
    </div>
  );
}

/** A cell of another persona while the rest is hidden: the cards tied to those of the persona followed. */
function RelayCell(props: { personaId: Id; personaColor: number; stepId: Id; slotId: Id }) {
  const { personaId, slotId, stepId } = props;
  const follow = useFollow();
  const cell = ops.activityKey(personaId, slotId);
  const joined = useMap((m) => ops.cellCardKeys(m.activities, cell).filter((k) => follow?.kept.has(m.activities[k].id)).join('|'));
  const keys = joined ? joined.split('|') : [];
  return (
    <div className={cls('cell', keys.length > 1 && 'has-alt', keys.length > 2 && 'has-alts')} data-step={stepId} data-persona={personaId} data-slot={slotId}>
      {keys.map((k, i) => (
        <AltCard key={k} {...props} activityKey={k} last={i === keys.length - 1} first={i === 0} />
      ))}
    </div>
  );
}

/** An extra card sharing a cell, with the word ("or"…) above it. */
function AltCard(props: { personaId: Id; personaColor: number; stepId: Id; slotId: Id; activityKey: string; last: boolean; first?: boolean }) {
  const { activityKey, last, first, ...rest } = props;
  const alt = useMap((m) => m.activities[activityKey]);
  if (!alt) return null;
  return (
    <>
      {!first && <JoinerInput activityKey={activityKey} joiner={alt.joiner} />}
      <ActivityCard {...rest} activityKey={activityKey} activityId={alt.id} choice={alt.kind === 'choice'} text={alt.text} tags={alt.tags ?? []} note={alt.note ?? ''} noteResolved={Boolean(alt.noteResolved)} canAddAlt={last} />
    </>
  );
}

function ActivityCard(props: {
  personaId: Id;
  personaColor: number;
  stepId: Id;
  slotId: Id;
  activityKey: string;
  activityId: Id;
  /** A decision point rather than an activity. */
  choice: boolean;
  text: string;
  tags: string[];
  note: string;
  noteResolved: boolean;
  /** Show the button that adds an alternative below. */
  canAddAlt: boolean;
}) {
  const t = useT();
  const { personaId, personaColor, stepId, slotId, activityKey, activityId, choice, text, tags, note, noteResolved, canAddAlt } = props;
  const apply = useStore((s) => s.apply);
  const focusLater = useStore((s) => s.focusLater);
  const tool = useStore((s) => s.tool);
  const linkFrom = useStore((s) => s.linkFrom);
  const setLinkFrom = useStore((s) => s.setLinkFrom);
  const tagFilter = useStore((s) => s.tagFilter);
  const tagColors = useMap((m) => m.tagColors);
  const b = useBox<HTMLTextAreaElement>(`act:${activityId}`, 'act');
  const personaStyle = useMap((m) => m.styles[`persona:${personaId}`]);
  // Cards follow their persona's colour unless given a border of their own.
  const { accent } = personaAccent(personaColor, personaStyle);
  const cardRef = useRef<HTMLDivElement>(null);
  const dimmed = tagFilter.length > 0 && !tags.some((tag) => tagFilter.includes(tag.toLowerCase()));
  const diff = useMapDiff();
  const change = diff?.changes[activityId];
  const follow = useFollow();
  const relay = follow?.relays.has(activityId);

  const addRight = () => {
    let id: string | null = null;
    apply((d) => {
      const r = ops.addSlot(d, stepId, slotId, personaId);
      id = r.activityId;
      return r.doc;
    });
    if (id) focusLater(`act:${id}`);
  };

  const addAlt = () => {
    let id: string | null = null;
    apply((d) => {
      const r = ops.addAlternative(d, activityKey);
      id = r.activityId;
      return r.doc;
    });
    if (id) focusLater(`act:${id}`);
  };

  const pick = () => {
    if (!linkFrom) setLinkFrom(activityId);
    else if (linkFrom === activityId) setLinkFrom(null);
    else {
      apply((d) => ops.toggleLink(d, linkFrom, activityId));
      setLinkFrom(null);
    }
  };

  // The card grows with its text.
  // Measured unstretched: a card that filled its cell alone must shrink back
  // when other cards join it.
  useFitText(b.ref, [text, b.text.fontFamily, b.text.fontSize, b.text.fontWeight], { unstretched: true });

  const isSource = linkFrom === activityId;
  return (
    <div
      ref={cardRef}
      className={cls('box card', choice && 'card-choice', b.selected && 'is-selected', dimmed && 'is-dimmed', follow && !follow.kept.has(activityId) && 'is-other', change && `diff-${change}`)}
      data-act={activityId}
      style={{
        ...b.box,
        // Choices are amber unless given a fill or border of their own.
        ...(choice && !b.hasCustomFill ? { background: shown(CHOICE_STYLE.bg, 'bg') } : {}),
        ...(choice && !b.hasCustomBorder ? { borderColor: shown(CHOICE_STYLE.bc, 'line') } : {}),
        borderTopColor: b.hasCustomBorder ? b.box.borderColor : accent,
      }}
    >
      {change && <ChangeTag change={change} />}
      {choice && (
        <span className="choice-tag" aria-hidden="true">
          <DiamondIcon size={18} filled /> {t('flow.kind.choice')}
        </span>
      )}
      <textarea
        ref={b.ref}
        rows={1}
        aria-label={t('board.activity')}
        value={text}
        placeholder={t(choice ? 'flow.choicePlaceholder' : 'board.activityPlaceholder')}
        onFocus={b.onFocus}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            addRight();
          }
        }}
        onChange={(e) => {
          const v = e.target.value;
          apply((d) => ops.setActivityText(d, activityKey, v), { coalesce: `act:${activityId}` });
        }}
        style={b.text}
      />
      <TagRow
        tags={tags}
        colors={tagColors}
        listId={TAG_LIST_ID}
        onAdd={(tag) => apply((d) => ops.addTag(d, activityKey, tag))}
        onRemove={(tag) => apply((d) => ops.removeTag(d, activityKey, tag))}
        onRename={(from, to, everywhere) => apply((d) => ops.renameTag(d, everywhere ? null : activityKey, from, to))}
        onColor={(tag, i) => apply((d) => ops.setTagColor(d, tag, i))}
        uses={(tag) => ops.tagUses(activeMap(useStore.getState()), tag)}
      />
      {relay && <span className="relay-tag no-export">↔ {t('map.as.relay')}</span>}
      {change && diff?.before[activityId] !== undefined && <BeforeText text={diff.before[activityId]} />}
      <span
        className="grip grip-card card-btn no-export"
        title={t('board.dragActivity')}
        aria-hidden="true"
        onPointerDown={(e) => startDrag(e, { kind: 'act', key: activityKey }, cardRef.current)}
      >
        <GripIcon size={12} />
      </span>
      <NoteButton
        note={note}
        onChange={(v, live) => apply((d) => ops.setActivityNote(d, activityKey, v), live ? { coalesce: `note:${activityKey}` } : undefined)}
        resolved={noteResolved}
        onResolve={(r) => apply((d) => ops.setActivityNoteResolved(d, activityKey, r))}
      />
      <button className="card-btn card-del no-export" aria-label={t('board.removeActivity')} onClick={() => apply((d) => ops.removeActivity(d, activityKey))}>
        <CloseIcon size={12} />
      </button>
      <button className="card-btn card-add no-export" title={t('board.addRight')} aria-label={t('board.addRight')} onClick={addRight}>
        <PlusIcon size={13} />
      </button>
      {canAddAlt && (
        <button className="card-btn card-alt no-export" title={t('board.addAlt')} aria-label={t('board.addAlt')} onClick={addAlt}>
          <SplitIcon size={12} />
        </button>
      )}
      {tool === 'link' && (
        <button
          className={cls('link-target no-export', isSource && 'is-source')}
          aria-label={t(isSource ? 'board.linkCancel' : linkFrom ? 'board.linkTo' : 'board.linkFrom')}
          onClick={pick}
        />
      )}
    </div>
  );
}

/** The word between two alternative cards, "or" by default, editable. */
function JoinerInput({ activityKey, joiner }: { activityKey: string; joiner: string | undefined }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const value = joiner ?? t('board.or');
  return (
    <input
      className="alt-or"
      aria-label={t('board.orLabel')}
      title={t('board.orLabel')}
      value={value}
      maxLength={30}
      size={Math.max(2, value.length + 1)}
      onChange={(e) => {
        const v = e.target.value;
        apply((d) => ops.setJoiner(d, activityKey, v), { coalesce: `joiner:${activityKey}` });
      }}
    />
  );
}

/** Suggestions for the tag inputs: every tag already used in the map. */
export function TagSuggestions() {
  // As one string, so typing a card's text doesn't redraw the list.
  const tags = useMap((m) => ops.allTags(m).join('\n'));
  return <TagList id={TAG_LIST_ID} tags={tags ? tags.split('\n') : []} />;
}

const TAG_LIST_ID = 'mm-tag-list';

/** Position of `el` inside `container`, in unzoomed layout pixels. */
function rectWithin(el: HTMLElement, container: HTMLElement): Rect {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = el;
  while (n && n !== container) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

interface Drawn {
  id: Id;
  from: Id;
  to: Id;
  d: string;
  mid: { x: number; y: number };
  label: string;
  color: string;
  dash: number[];
  /** Steps of both ends, so presentation mode can show only a step's arrows. */
  steps: string;
}

function LinksLayer({ container }: { container: HTMLDivElement | null }) {
  const t = useT();
  const links = useMap((m) => m.links);
  // Where cards sit, without their text: typing doesn't re-plan the arrows,
  // a card growing with its text is caught by the resize observer below.
  const structure = useMap((m) =>
    [m.steps.map((st) => st.slots.join(',')).join('|'), m.personas.map((p) => p.id).join(','), Object.keys(m.activities).sort().join(','), m.dividers.map((d) => `${d.id}>${d.after}`).join(','), String(m.storyboard)].join('/'),
  );
  const follow = useFollow();
  const followKey = follow?.key ?? '';
  // Seen as a persona, the arrows that don't touch their cards step back.
  const aside = (p: Drawn) => !!follow && !(follow.kept.has(p.from) && follow.kept.has(p.to) && !(follow.relays.has(p.from) && follow.relays.has(p.to)));
  const sel = useStore((s) => s.sel);
  const select = useStore((s) => s.select);
  const [drawn, setDrawn] = useState<Drawn[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const hovered = useHoveredCard(container);

  // A hovered or selected card (or a selected arrow) brings its arrows forward and fades the others.
  const selAct = sel?.startsWith('act:') ? sel.slice(4) : null;
  const selLink = sel?.startsWith('link:') ? sel.slice(5) : null;
  const focusCard = hovered ?? selAct;
  const focused = new Set<Id>();
  if (focusCard) drawn.forEach((p) => (p.from === focusCard || p.to === focusCard) && focused.add(p.id));
  else if (selLink && drawn.some((p) => p.id === selLink)) focused.add(selLink);
  const focusing = focused.size > 0;
  const linked = new Set<Id>();
  drawn.forEach((p) => focused.has(p.id) && (linked.add(p.from), linked.add(p.to)));
  const linkedKey = [...linked].sort().join(',');

  // The cards at either end of the arrows in focus are outlined.
  useLayoutEffect(() => {
    if (!container || !linkedKey) return;
    const ids = linkedKey.split(',');
    const els = ids.map((id) => container.querySelector<HTMLElement>(`[data-act="${CSS.escape(id)}"]`)).filter((el): el is HTMLElement => !!el);
    els.forEach((el) => el.classList.add('is-link-end'));
    return () => els.forEach((el) => el.classList.remove('is-link-end'));
  }, [container, linkedKey]);

  useLayoutEffect(() => {
    if (!container) return;
    const compute = () => {
      const cards = new Map<string, HTMLElement>();
      container.querySelectorAll<HTMLElement>('[data-act]').forEach((el) => cards.set(el.dataset.act!, el));
      const next: Drawn[] = [];
      // Routes are planned on the grid cells: two alternative cards share one.
      const cellOf = (el: HTMLElement) => rectWithin(el.closest<HTMLElement>('.cell') ?? el, container);
      const rowCells = Array.from(container.querySelectorAll<HTMLElement>('.persona-row')).map((row) => Array.from(row.querySelectorAll<HTMLElement>('.cell')).map((el) => rectWithin(el, container)));
      const routes = routeMap(links, {
        cards: Array.from(cards, ([id, el]) => ({ id, box: rectWithin(el, container), cell: cellOf(el) })),
        // The word between two alternatives, and the empty cells with their + button.
        obstacles: [...container.querySelectorAll<HTMLElement>('.alt-or, .needs-row .needs'), ...Array.from(container.querySelectorAll<HTMLElement>('.persona-row .cell')).filter((el) => !el.querySelector('[data-act]'))].map((el) => rectWithin(el, container)),
        columns: (rowCells[0] ?? []).map((r) => ({ x: r.x, w: r.w })),
        // The needs and frustrations rows count as rows: arrows keep to the gaps around them.
        rows: rowCells
          .filter((r) => r.length)
          .map((r) => ({ y: r[0].y, h: r[0].h }))
          .concat(Array.from(container.querySelectorAll<HTMLElement>('.needs-row .needs'), (el) => rectWithin(el, container)).filter((r, i, all) => all.findIndex((o) => o.y === r.y) === i).map((r) => ({ y: r.y, h: r.h })))
          .sort((a, b) => a.y - b.y),
        gaps: { col: GAP, row: ROW_GAP },
        width: container.offsetWidth,
        height: container.offsetHeight,
      });
      links.forEach((l) => {
        const a = cards.get(l.from);
        const b = cards.get(l.to);
        const points = routes.get(l.id);
        if (!a || !b || !points) return;
        next.push({
          id: l.id,
          from: l.from,
          to: l.to,
          d: roundedPath(points),
          mid: midpoint(points),
          label: l.label ?? '',
          color: l.color ?? LINK_COLORS[0],
          dash: LINK_DASH[l.style ?? 'solid'],
          steps: [a, b].map((el) => el.closest<HTMLElement>('[data-step]')?.dataset.step ?? '').join(' '),
        });
      });
      setDrawn(next);
      setSize({ w: container.offsetWidth, h: container.offsetHeight });
    };
    compute();
    // Re-planned when the grid or a card changes size (a card growing with its text, say).
    const ro = new ResizeObserver(compute);
    ro.observe(container);
    container.querySelectorAll<HTMLElement>('[data-act]').forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [links, structure, followKey, container]);

  return (
    <>
      <svg className={cls('links', focusing && 'is-focusing')} width={size.w} height={size.h}>
        <defs>
          {drawn.map((p) => (
            <marker key={p.id} id={`mm-arrow-${p.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill={p.color} style={{ fill: shown(p.color, 'line') }} />
            </marker>
          ))}
        </defs>
        {drawn.map((p) => {
          const selected = sel === `link:${p.id}`;
          return (
            <g key={p.id} data-link-steps={p.steps} className={cls(follow && (aside(p) ? 'is-aside' : 'is-followed'), focusing && (focused.has(p.id) ? 'is-focus' : 'is-faded'))}>
              <path d={p.d} className="link-halo" fill="none" stroke={selected ? '#C9D5F6' : '#FFFFFF'} style={{ stroke: selected ? 'var(--link-halo-on)' : 'var(--link-halo)' }} strokeWidth={selected ? 8 : 5} strokeLinecap="round" />
              <path
                d={p.d}
                className="link-line"
                fill="none"
                stroke={p.color}
                style={{ stroke: shown(p.color, 'line') }}
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeDasharray={p.dash.length ? p.dash.join(' ') : undefined}
                markerEnd={`url(#mm-arrow-${p.id})`}
              />
              <path d={p.d} className="link-hit" role="button" aria-label={t('board.selectArrow')} onClick={() => select(`link:${p.id}`)}>
                <title>{t('board.selectArrow')}</title>
              </path>
            </g>
          );
        })}
      </svg>
      {drawn
        .filter((p) => p.label)
        .map((p) => (
          <button
            key={p.id}
            data-link-steps={p.steps}
            className={cls('link-label', follow && (aside(p) ? 'is-aside' : 'is-followed'), sel === `link:${p.id}` && 'is-selected', focusing && (focused.has(p.id) ? 'is-focus' : 'is-faded'))}
            style={{ left: p.mid.x, top: p.mid.y, color: shown(p.color, 'line'), borderColor: shown(p.color, 'line') }}
            onClick={() => select(`link:${p.id}`)}
          >
            {p.label}
          </button>
        ))}
    </>
  );
}

/** The id of the activity card under the pointer, if any. */
function useHoveredCard(container: HTMLDivElement | null): Id | null {
  const [id, setId] = useState<Id | null>(null);
  useLayoutEffect(() => {
    if (!container) return;
    const over = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest<HTMLElement>('[data-act]');
      setId(card && container.contains(card) ? card.dataset.act! : null);
    };
    const leave = () => setId(null);
    container.addEventListener('pointerover', over);
    container.addEventListener('pointerleave', leave);
    return () => {
      container.removeEventListener('pointerover', over);
      container.removeEventListener('pointerleave', leave);
    };
  }, [container]);
  return id;
}

/**
 * Removes a map persona. When it has a sheet or is in flows, asks first: the
 * sheet stays with its own copy of the persona, the flows lose its colour.
 */
function removePersona(personaId: Id) {
  const { project, docId, apply } = useStore.getState();
  const { sheet, flows } = personaLinks(project, docId, personaId);
  if (sheet || flows.length > 0) {
    const parts: string[] = [];
    if (sheet) parts.push(translate('links.personaSheet', { name: sheetIdentity(project, sheet.sheet).name || translate('doc.unnamed') }));
    if (flows.length > 0) parts.push(translate('links.personaFlows', { n: flows.length, names: flows.map((f) => f.name || translate('flow.default')).join(', ') }));
    void askConfirm({ message: translate('links.confirmRemovePersona', { what: parts.join(translate('links.and')) }), confirm: translate('confirm.remove'), danger: true }).then(
      (ok) => ok && useStore.getState().apply((d) => ops.removePersona(d, personaId)),
    );
    return;
  }
  apply((d) => ops.removePersona(d, personaId));
}
