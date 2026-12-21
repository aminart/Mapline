// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { activeFlow, useStore, useT } from '../store';
import type { Flow, FlowNode, FlowShotFormat, SceneFit } from '../model/types';
import { flowColumns } from '../model/flow';
import * as fs from '../model/flowShots';
import { imageBackdrop, imageSize, readImage } from '../lib/image';
import { withBusy } from '../actions';
import { useShotUi } from '../shotUi';
import { ChevronLeft, ChevronRight, CloseIcon, FitContainIcon, FitCoverIcon, ImageIcon } from './Icons';
import { cls } from './cls';
import { ToolMenu } from './ToolControls';

/** Reads a dropped or pasted picture for a card; null when it is not a readable image. */
export async function readShot(file: File, label: string): Promise<string | null> {
  return withBusy(label, () => readImage(file).catch(() => null));
}

/** Frame size of a capture inside a card of width `inner`. */
export function shotFrame(format: FlowShotFormat, inner: number): CSSProperties {
  return { width: inner, height: Math.round(inner / fs.shotRatio(format)) };
}

/** Name of a card in lists and captions. */
export function cardLabel(node: FlowNode, untitled: string): string {
  const first = node.text.trim().split('\n')[0] ?? '';
  return first || untitled;
}

/** A soft blur of the picture behind it, when shown whole. */
function useBackdrop(img: string, on: boolean): string | null {
  const [backdrop, setBackdrop] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    imageBackdrop(img).then((b) => {
      if (live) setBackdrop(b);
    });
    return () => {
      live = false;
    };
  }, [img, on]);
  return on ? backdrop : null;
}

/** A card's capture, under its text: a click opens it large. */
export function FlowShot({ node, format, onReplace }: { node: FlowNode; format: FlowShotFormat; onReplace: (file: File | undefined) => void }) {
  const t = useT();
  const applyFlow = useStore((s) => s.applyFlow);
  const view = useShotUi((s) => s.view);
  const img = node.img!;
  const fit: SceneFit = node.imgFit === 'cover' ? 'cover' : 'contain';
  const backdrop = useBackdrop(img, fit === 'contain');
  const name = cardLabel(node, t('doc.unnamed'));
  return (
    <div className={cls('flow-shot', fit === 'contain' && 'is-whole')} style={shotFrame(format, 158)}>
      <button className="flow-shot-open" aria-label={t('shot.open', { name })} title={t('shot.open', { name })} onClick={() => view(node.id)}>
        {backdrop && <img className="flow-shot-backdrop" src={backdrop} alt="" draggable={false} />}
        <img className="flow-shot-img" src={img} alt={t('shot.alt', { name })} draggable={false} />
      </button>
      <div className="flow-shot-actions no-export">
        <button
          className="chip chip-raised chip-icon"
          aria-label={fit === 'cover' ? t('sb.fitContain') : t('sb.fitCover')}
          title={fit === 'cover' ? t('sb.fitContain') : t('sb.fitCover')}
          onClick={() => applyFlow((f) => fs.setNodeShotFit(f, node.id, fit === 'cover' ? 'contain' : 'cover'))}
        >
          {fit === 'cover' ? <FitContainIcon /> : <FitCoverIcon />}
        </button>
        <label className="chip chip-raised chip-icon file-label" title={t('shot.replace')}>
          <ImageIcon size={13} />
          <input
            type="file"
            aria-label={t('shot.replace')}
            accept="image/*"
            onChange={(e) => {
              onReplace(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        <button className="chip chip-raised chip-icon" aria-label={t('shot.remove')} title={t('shot.remove')} onClick={() => applyFlow((f) => fs.setNodeShot(f, node.id, null))}>
          <CloseIcon size={12} />
        </button>
      </div>
    </div>
  );
}

/** With the captures hidden, a small button on the card still opens its capture. */
export function ShotChip({ node }: { node: FlowNode }) {
  const t = useT();
  const view = useShotUi((s) => s.view);
  const name = cardLabel(node, t('doc.unnamed'));
  return (
    <button className="flow-shot-chip" aria-label={t('shot.open', { name })} title={t('shot.open', { name })} onClick={() => view(node.id)}>
      <ImageIcon size={12} />
    </button>
  );
}

interface Row {
  file: File;
  img: string | null;
  size: { width: number; height: number } | null;
  /** How the card was found; 'picked' once chosen by hand. */
  how: fs.ShotMatch['how'] | 'picked';
  target: string;
}

const NEW = 'new';
const SKIP = 'skip';

/** Pictures dropped on the flow: each matched with a card, checked, then imported. */
export function ShotImportDialog() {
  const t = useT();
  const files = useShotUi((s) => s.importing);
  const endImport = useShotUi((s) => s.endImport);
  const flow = useStore((s) => activeFlow(s));
  const applyFlow = useStore((s) => s.applyFlow);
  const ref = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [format, setFormat] = useState<FlowShotFormat | null>(null);
  const [detected, setDetected] = useState<FlowShotFormat | null>(null);

  useEffect(() => {
    if (!files || !flow) {
      setRows(null);
      return;
    }
    let live = true;
    (async () => {
      const read = await withBusy(t('shot.reading'), () =>
        Promise.all(
          files.map(async (file) => {
            const img = await readImage(file).catch(() => null);
            return { file, img, size: img ? await imageSize(img) : null };
          }),
        ),
      );
      if (!live) return;
      const matches = fs.matchShots(
        flow,
        read.map((r) => r.file.name),
      );
      setRows(
        read.map((r, i) => {
          const m = matches[i];
          return { ...r, how: m.how, target: !r.img ? SKIP : m.target.kind === 'node' ? m.target.id : NEW };
        }),
      );
      // A first import sets the shape of every capture from the pictures'.
      const first = read.find((r) => r.size)?.size;
      const guess = first ? fs.nearestShotFormat(first.width, first.height) : null;
      setDetected(guess);
      setFormat(!flow.shotFormat && fs.cardsWithShots(flow).length === 0 && guess ? guess : fs.flowShotFormat(flow));
    })();
    return () => {
      live = false;
    };
    // Only for a new set of files.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files]);

  const open = !!files && !!rows;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const cards = useMemo(() => (flow ? flow.nodes.filter(fs.canHoldShot).sort((a, b) => a.col - b.col || a.row - b.row) : []), [flow]);
  const count = rows?.filter((r) => r.img && r.target !== SKIP).length ?? 0;

  const confirm = () => {
    if (!rows || !format) return;
    const shots: fs.ImportedShot[] = rows
      .filter((r) => r.img)
      .map((r) => ({ name: r.file.name, img: r.img!, target: r.target === NEW ? { kind: 'new' } : r.target === SKIP ? { kind: 'skip' } : { kind: 'node', id: r.target } }));
    applyFlow((f: Flow) => fs.setShotsShown(fs.setShotFormat(fs.applyShots(f, shots).flow, format), true));
    endImport();
  };

  return (
    <dialog ref={ref} className="dialog shot-import" aria-labelledby="shot-import-title" onClose={endImport}>
      {rows && flow && (
        <div className="dialog-body">
          <h2 id="shot-import-title">{t('shot.dialog.title', { n: rows.length })}</h2>
          <p className="muted">{t('shot.dialog.intro')}</p>
          <div className="shot-rows" role="table" aria-label={t('shot.dialog.title', { n: rows.length })}>
            <div className="shot-row shot-row-head" role="row">
              <span role="columnheader" />
              <span role="columnheader">{t('shot.dialog.file')}</span>
              <span role="columnheader">{t('shot.dialog.card')}</span>
            </div>
            {rows.map((r, i) => {
              const target = cards.find((c) => c.id === r.target);
              const note = !r.img
                ? t('sb.badImage')
                : r.target === NEW
                  ? t('shot.how.new')
                  : r.target === SKIP
                    ? t('shot.how.skip')
                    : `${t(r.how === 'same' ? 'shot.how.same' : r.how === 'near' ? 'shot.how.near' : 'shot.how.picked')}${target?.img ? t('shot.how.replaces') : ''}`;
              const warn = !r.img || r.how === 'near' || (r.how === 'none' && r.target === NEW);
              return (
                <div key={i} className="shot-row" role="row">
                  <span role="cell" className="shot-thumb">
                    {r.img ? <img src={r.img} alt="" /> : <ImageIcon size={16} />}
                  </span>
                  <span role="cell" className="shot-file">
                    <span className="shot-file-name">{r.file.name}</span>
                    <span className={cls('shot-note', warn && 'is-warn')}>{note}</span>
                  </span>
                  <span role="cell">
                    <select
                      className={cls('shot-select', r.how === 'near' && r.target !== NEW && r.target !== SKIP && 'is-warn')}
                      aria-label={t('shot.dialog.cardFor', { name: r.file.name })}
                      value={r.target}
                      disabled={!r.img}
                      onChange={(e) => {
                        const v = e.target.value;
                        setRows((all) => all && all.map((x, j) => (j === i ? { ...x, target: v, how: 'picked' } : x)));
                      }}
                    >
                      {cards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {cardLabel(c, t('doc.unnamed'))}
                        </option>
                      ))}
                      <option value={NEW}>{t('shot.target.new')}</option>
                      <option value={SKIP}>{t('shot.target.skip')}</option>
                    </select>
                  </span>
                </div>
              );
            })}
          </div>
          <div className="shot-format">
            <span>{t('shot.format')}</span>
            <div className="segmented" role="radiogroup" aria-label={t('shot.format')}>
              {fs.FLOW_SHOT_FORMATS.map((f) => (
                <button key={f} role="radio" aria-checked={format === f} className={cls(format === f && 'is-on')} onClick={() => setFormat(f)}>
                  {f === detected ? t('shot.detected', { format: f }) : f}
                </button>
              ))}
            </div>
          </div>
          <div className="dialog-actions">
            <span className="muted-sm shot-local">{t('shot.dialog.local')}</span>
            <button className="btn" onClick={endImport}>
              {t('new.cancel')}
            </button>
            <button className="btn btn-primary" disabled={count === 0} onClick={confirm}>
              {t('shot.dialog.confirm', { n: count })}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

/** A capture shown large, over everything; arrows move through the flow's captures. */
export function ShotViewer() {
  const t = useT();
  const viewing = useShotUi((s) => s.viewing);
  const view = useShotUi((s) => s.view);
  const flow = useStore((s) => activeFlow(s));
  const ref = useRef<HTMLDialogElement>(null);
  const list = flow ? fs.cardsWithShots(flow) : [];
  const at = list.findIndex((n) => n.id === viewing);
  const node = at >= 0 ? list[at] : null;
  const open = !!node;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const go = (d: number) => {
    const next = list[at + d];
    if (next) view(next.id);
  };
  return (
    <dialog
      ref={ref}
      className="shot-viewer"
      aria-label={t('shot.viewer')}
      onClose={() => view(null)}
      onClick={(e) => {
        if (e.target === e.currentTarget) view(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') go(-1);
        else if (e.key === 'ArrowRight') go(1);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {node && (
        <>
          <img className="shot-viewer-img" src={node.img} alt={t('shot.alt', { name: cardLabel(node, t('doc.unnamed')) })} />
          <div className="shot-viewer-bar">
            <button className="present-btn" aria-label={t('shot.prev')} title={t('shot.prev')} disabled={at <= 0} onClick={() => go(-1)}>
              <ChevronLeft size={18} />
            </button>
            <span className="shot-viewer-name">
              <span className="present-kicker">
                {at + 1} / {list.length}
              </span>
              <span className="present-name">{cardLabel(node, t('doc.unnamed'))}</span>
            </span>
            <button className="present-btn" aria-label={t('shot.next')} title={t('shot.next')} disabled={at >= list.length - 1} onClick={() => go(1)}>
              <ChevronRight size={18} />
            </button>
            <button className="present-btn" aria-label={t('shot.close')} title={t('shot.close')} onClick={() => view(null)}>
              <CloseIcon size={14} />
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

/** Presenting a flow column by column: the column's captures, large, beside the flow. */
export function PresentShots() {
  const t = useT();
  const step = useStore((s) => s.presentStep);
  const flow = useStore((s) => (s.presentStep !== null && s.presentStep >= 0 ? activeFlow(s) : null));
  const view = useShotUi((s) => s.view);
  if (step === null || step < 0 || !flow) return null;
  const col = flowColumns(flow)[step];
  if (col === undefined) return null;
  const shots = fs.columnShots(flow, col);
  if (!shots.length) return null;
  return (
    <aside className={cls('present-shots', shots.length > 1 && 'is-several')} aria-label={t('shot.present')}>
      {shots.map((n) => {
        const name = cardLabel(n, t('doc.unnamed'));
        return (
          <figure key={n.id} className="present-shot">
            <button className="present-shot-open" aria-label={t('shot.open', { name })} onClick={() => view(n.id)}>
              <img src={n.img} alt={t('shot.alt', { name })} />
            </button>
            <figcaption>{name}</figcaption>
          </figure>
        );
      })}
    </aside>
  );
}

/** Whether the column shown while presenting has captures: the flow then makes room for them. */
export function presentHasShots(flow: Flow | null, step: number | null): boolean {
  if (!flow || step === null || step < 0) return false;
  const col = flowColumns(flow)[step];
  return col !== undefined && fs.columnShots(flow, col).length > 0;
}


/** The flow's captures, in the toolbar with nothing selected: import, show on the cards, format. */
export function ScreensMenu({ flow }: { flow: Flow }) {
  const t = useT();
  const applyFlow = useStore((s) => s.applyFlow);
  const startImport = useShotUi((s) => s.startImport);
  const shown = !flow.hideShots;
  const format = fs.flowShotFormat(flow);
  return (
    <ToolMenu label={t('shot.screens')} face={<><ImageIcon size={14} /><span className="tool-pill-text">{t('shot.screens')}</span></>}>
      {(close) => (
        <div className="menu-list shot-menu" role="group" aria-label={t('shot.screens')}>
          <label className="menu-item file-label">
            {t('shot.import')}
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                close();
                startImport(files);
              }}
            />
          </label>
          <button className={cls('menu-item', shown && 'is-on')} aria-pressed={shown} onClick={() => applyFlow((f) => fs.setShotsShown(f, !shown))}>
            {t('shot.show')}
          </button>
          <span className="menu-label">{t('shot.format')}</span>
          <div className="segmented" role="radiogroup" aria-label={t('shot.format')}>
            {fs.FLOW_SHOT_FORMATS.map((f) => (
              <button key={f} role="radio" aria-checked={format === f} className={cls(format === f && 'is-on')} onClick={() => applyFlow((x) => fs.setShotFormat(x, f))}>
                {f}
              </button>
            ))}
          </div>
          <span className="hint">{t('shot.dropHint')}</span>
        </div>
      )}
    </ToolMenu>
  );
}

/** The selected card's capture, in the toolbar: add or replace, fit, remove. */
export function ShotMenu({ node }: { node: FlowNode }) {
  const t = useT();
  const applyFlow = useStore((s) => s.applyFlow);
  const fit: SceneFit = node.imgFit === 'cover' ? 'cover' : 'contain';
  const load = async (file: File | undefined) => {
    if (!file) return;
    const img = await readShot(file, t('busy.image'));
    if (img) applyFlow((f) => fs.setNodeShot(f, node.id, img));
  };
  return (
    <ToolMenu label={t('shot.menu')} face={<><ImageIcon size={14} /><span className="tool-pill-text">{t('shot.menu')}</span></>}>
      {(close) => (
        <div className="menu-list shot-menu" role="group" aria-label={t('shot.menu')}>
          <label className="menu-item file-label">
            {node.img ? t('shot.replace') : t('shot.add')}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                close();
                load(file);
              }}
            />
          </label>
          {node.img && (
            <>
              <button className="menu-item" onClick={() => applyFlow((f) => fs.setNodeShotFit(f, node.id, fit === 'cover' ? 'contain' : 'cover'))}>
                {fit === 'cover' ? t('sb.fitContain') : t('sb.fitCover')}
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  applyFlow((f) => fs.setNodeShot(f, node.id, null));
                  close();
                }}
              >
                {t('shot.remove')}
              </button>
            </>
          )}
          <span className="hint">{t('shot.pasteHint')}</span>
        </div>
      )}
    </ToolMenu>
  );
}
