// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { useEffect, useRef, useState } from 'react';
import { activeFlow, activeMap, useMap, useStore, useT } from '../store';
import { cardsWithShots } from '../model/flowShots';
import { copyBoard, docLabel, exportBoard, renderDynamicHtml, type ExportOptions } from '../actions';
import type { ExportFormat } from '../lib/exportFormats';
import type { PdfLayout } from '../lib/exportPdf';
import { collectNotes } from '../model/ops';
import { findDoc } from '../model/project';
import { followed } from '../model/mapPersonas';
import { exportCheck, type CheckItem } from '../model/exportCheck';
import type { MessageKey } from '../i18n';
import { cls } from './cls';

const OPTIONS_KEY = 'mapline:export';
const FORMATS: ExportFormat[] = ['png', 'jpeg', 'pdf', 'pptx', 'html', 'csv'];
const SCALES = [1, 2, 3];

const DEFAULTS: ExportOptions = { format: 'png', scale: 2, transparent: false, storyboard: true, info: true, pdfLayout: 'a4', overview: true, notes: true, shotPages: true, slides: 'project', slidePhases: true, slideMode: 'edit', sitemapPages: 'branches', htmlStyle: 'classic', htmlOver: '' };
const PDF_LAYOUTS: PdfLayout[] = ['single', 'a4', 'a3', 'phases'];

function loadOptions(): ExportOptions {
  try {
    const saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? '{}') as Partial<ExportOptions>;
    return {
      format: FORMATS.includes(saved.format as ExportFormat) ? (saved.format as ExportFormat) : DEFAULTS.format,
      scale: SCALES.includes(saved.scale ?? 0) ? saved.scale! : DEFAULTS.scale,
      transparent: saved.transparent === true,
      storyboard: saved.storyboard !== false,
      info: saved.info !== false,
      pdfLayout: PDF_LAYOUTS.includes(saved.pdfLayout as PdfLayout) ? (saved.pdfLayout as PdfLayout) : DEFAULTS.pdfLayout,
      overview: saved.overview !== false,
      notes: saved.notes !== false,
      shotPages: saved.shotPages !== false,
      slides: saved.slides === 'doc' ? 'doc' : 'project',
      slidePhases: saved.slidePhases !== false,
      slideMode: saved.slideMode === 'image' ? 'image' : 'edit',
      sitemapPages: saved.sitemapPages === 'fit' ? 'fit' : 'branches',
      htmlStyle: saved.htmlStyle === 'dynamic' ? 'dynamic' : 'classic',
      htmlOver: typeof saved.htmlOver === 'string' ? saved.htmlOver : '',
    };
  } catch {
    return DEFAULTS;
  }
}

/** The format the dialog stands on: a sheet has no table to export. */
function shownFormat(opts: ExportOptions, isSheet: boolean): ExportFormat {
  return isSheet && opts.format === 'csv' ? 'png' : opts.format;
}

export function ExportDialog() {
  const t = useT();
  const isOpen = useStore((s) => s.exportOpen);
  const setOpen = useStore((s) => s.setExportOpen);
  const hasStoryboard = useMap((m) => m.storyboard);
  const hasInfo = useMap((m) => m.textRows.length > 0);
  const noteCount = useMap((m) => collectNotes(m).length);
  const shotCount = useStore((s) => {
    const flow = findDoc(s.project, s.docId)?.kind === 'flow' ? activeFlow(s) : undefined;
    return flow ? cardsWithShots(flow).length : 0;
  });
  // The map is followed as a persona: exported so too.
  const followedName = useStore((s) => {
    const map = activeMap(s);
    const as = followed(map, s.mapAs);
    return as ? map.personas.find((p) => p.id === as)?.name || t('doc.unnamed') : null;
  });
  const ref = useRef<HTMLDialogElement>(null);
  const [opts, setOpts] = useState<ExportOptions>(loadOptions);
  // Sheets and flows: one picture, no table.
  const isSheet = useStore((s) => findDoc(s.project, s.docId)?.kind !== 'mission-map');
  const isSitemap = useStore((s) => findDoc(s.project, s.docId)?.kind === 'sitemap');
  const docCount = useStore((s) => s.project.docs.length);
  const mapCount = useStore((s) => s.project.docs.filter((d) => d.kind === 'mission-map').length);
  // A sheet has no table to export, and fits on one page.
  const formats = isSheet ? FORMATS.filter((f) => f !== 'csv') : FORMATS;
  const shown: ExportOptions = isSheet ? { ...opts, format: opts.format === 'csv' ? 'png' : opts.format, pdfLayout: 'fit' } : opts;
  const project = useStore((s) => s.project);
  // HTML presentation: the whole project, or the tabs ticked (all of them at first).
  const [htmlAll, setHtmlAll] = useState(true);
  const [htmlDocs, setHtmlDocs] = useState<string[]>([]);
  const picked = project.docs.filter((d) => htmlDocs.includes(d.id)).map((d) => d.id);
  const htmlEmpty = shownFormat(opts, isSheet) === 'html' && docCount > 1 && !htmlAll && picked.length === 0;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      setStatus(null);
      setHtmlAll(true);
      setHtmlDocs(useStore.getState().project.docs.map((d) => d.id));
      dialog.showModal();
    }
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  const update = (patch: Partial<ExportOptions>) => {
    const next = { ...opts, ...patch };
    setOpts(next);
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(next));
    } catch {
      // Remembering the choice is a nicety.
    }
  };

  const isImage = shown.format !== 'csv';
  // Made of texts, not of a picture of the boards: no resolution.
  const isDynamic = shown.format === 'html' && opts.htmlStyle === 'dynamic';
  const render = { scale: opts.scale, transparent: shown.format === 'png' && opts.transparent, storyboard: opts.storyboard, info: opts.info };
  // JPEG, PDF and slides have no transparency: square corners on white.
  const flat = shown.format === 'jpeg' || shown.format === 'pdf' || shown.format === 'pptx';
  const slides = docCount > 1 ? opts.slides : 'doc';
  // One slide per phase is offered when the slides include a map.
  const slideMaps = slides === 'project' ? mapCount > 0 : !isSheet;

  const onExport = async () => {
    setBusy(true);
    setStatus(t('export.working'));
    // Close first so the dialog isn't over the board while it is captured.
    setOpen(false);
    const only = shown.format === 'html' && docCount > 1 && !htmlAll ? { htmlDocs: picked } : {};
    await exportBoard({ ...shown, ...render, flat, slides, ...only });
    setBusy(false);
  };

  const onCopy = () => {
    setBusy(true);
    setStatus(t('export.working'));
    useStore.getState().setBusy(t('export.working'));
    // Called straight from the click so the clipboard accepts it.
    copyBoard(render)
      .then(() => setStatus(t('export.copied')))
      .catch((err: unknown) => setStatus(t('export.copyFailed', { msg: err instanceof Error ? err.message : String(err) })))
      .finally(() => {
        setBusy(false);
        useStore.getState().setBusy(null);
      });
  };

  return (
    <dialog
      ref={ref}
      className="dialog dialog-narrow"
      aria-labelledby="export-title"
      onClose={() => setOpen(false)}
      onClick={(e) => {
        if (e.target === ref.current) setOpen(false);
      }}
    >
      <div className="dialog-body">
        <h2 id="export-title">{t('export.title')}</h2>

        <fieldset className="field-group">
          <legend>{t('export.format')}</legend>
          <div className="format-grid">
            {formats.map((f) => (
              <label key={f} className={cls('format-option', shown.format === f && 'is-on')}>
                <input type="radio" name="export-format" value={f} checked={shown.format === f} onChange={() => update({ format: f })} />
                <span className="format-name">{t(`export.${f}` as MessageKey)}</span>
                <span className="muted-sm">{t(`export.${f}.desc` as MessageKey)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {shown.format === 'html' && (
          <fieldset className="field-group">
            <legend>{t('export.html.style')}</legend>
            <div className="segmented segmented-sm">
              {(['classic', 'dynamic'] as const).map((v) => (
                <button key={v} type="button" className={cls(opts.htmlStyle === v && 'is-on')} aria-pressed={opts.htmlStyle === v} onClick={() => update({ htmlStyle: v })}>
                  {t(`export.html.${v}`)}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {isDynamic && (
          <fieldset className="field-group">
            <legend>{t('export.html.over')}</legend>
            <input className="export-over" aria-label={t('export.html.over')} value={opts.htmlOver ?? ''} maxLength={80} placeholder={t('export.html.overHint')} onChange={(e) => update({ htmlOver: e.target.value })} />
          </fieldset>
        )}
        {shown.format === 'html' && docCount > 1 && (
          <fieldset className="field-group export-docs">
            <legend>{t('export.html.docs')}</legend>
            <div className="segmented segmented-sm">
              {([true, false] as const).map((all) => (
                <button key={String(all)} type="button" className={cls(htmlAll === all && 'is-on')} aria-pressed={htmlAll === all} onClick={() => setHtmlAll(all)}>
                  {t(all ? 'export.html.all' : 'export.html.some')}
                </button>
              ))}
            </div>
            {!htmlAll && (
              <div className="export-doc-list">
                {project.docs.map((d) => (
                  <label key={d.id} className="toggle toggle-inline">
                    <input
                      type="checkbox"
                      checked={htmlDocs.includes(d.id)}
                      onChange={(e) => setHtmlDocs(e.target.checked ? [...htmlDocs, d.id] : htmlDocs.filter((x) => x !== d.id))}
                    />
                    <span>{docLabel(project, d.id)}</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}
        {isOpen && shown.format === 'html' && !htmlEmpty && <ExportCheck docIds={docCount > 1 && !htmlAll ? picked : project.docs.map((d) => d.id)} />}
        {followedName && isImage && !isDynamic && <p className="hint export-followed">{t('map.as.export', { name: followedName })}</p>}
        {isImage && (
          <div className="export-options">
            {!(shown.format === 'pptx' && opts.slideMode === 'edit') && !isDynamic && (
              <fieldset className="field-group">
                <legend>{t('export.resolution')}</legend>
                <div className="segmented segmented-sm">
                  {SCALES.map((n) => (
                    <button key={n} type="button" className={cls(opts.scale === n && 'is-on')} aria-pressed={opts.scale === n} onClick={() => update({ scale: n })}>
                      ×{n}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {shown.format === 'png' && (
              <fieldset className="field-group">
                <legend>{t('export.background')}</legend>
                <div className="segmented segmented-sm">
                  <button type="button" className={cls(!opts.transparent && 'is-on')} aria-pressed={!opts.transparent} onClick={() => update({ transparent: false })}>
                    {t('export.white')}
                  </button>
                  <button type="button" className={cls(opts.transparent && 'is-on')} aria-pressed={opts.transparent} onClick={() => update({ transparent: true })}>
                    {t('export.transparent')}
                  </button>
                </div>
              </fieldset>
            )}
            {shown.format === 'pdf' && !isSheet && (
              <fieldset className="field-group">
                <legend>{t('export.pages')}</legend>
                <div className="segmented segmented-sm">
                  {PDF_LAYOUTS.map((l) => (
                    <button key={l} type="button" className={cls(shown.pdfLayout === l && 'is-on')} aria-pressed={shown.pdfLayout === l} onClick={() => update({ pdfLayout: l })}>
                      {t(`export.pages.${l}` as MessageKey)}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {shown.format === 'pdf' && isSitemap && (
              <fieldset className="field-group">
                <legend>{t('export.sitemapPages')}</legend>
                <div className="segmented segmented-sm">
                  {(['branches', 'fit'] as const).map((v) => (
                    <button key={v} type="button" className={cls(opts.sitemapPages === v && 'is-on')} aria-pressed={opts.sitemapPages === v} onClick={() => update({ sitemapPages: v })}>
                      {t(`export.sitemapPages.${v}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {shown.format === 'pptx' && (
              <fieldset className="field-group">
                <legend>{t('export.slideMode')}</legend>
                <div className="segmented segmented-sm">
                  {(['edit', 'image'] as const).map((v) => (
                    <button key={v} type="button" className={cls(opts.slideMode === v && 'is-on')} aria-pressed={opts.slideMode === v} onClick={() => update({ slideMode: v })}>
                      {t(`export.slideMode.${v}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {shown.format === 'pptx' && docCount > 1 && (
              <fieldset className="field-group">
                <legend>{t('export.slides')}</legend>
                <div className="segmented segmented-sm">
                  {(['doc', 'project'] as const).map((v) => (
                    <button key={v} type="button" className={cls(slides === v && 'is-on')} aria-pressed={slides === v} onClick={() => update({ slides: v })}>
                      {t(`export.slides.${v}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {shown.format === 'pptx' && slideMaps && (
              <label className="toggle toggle-inline">
                <input type="checkbox" checked={opts.slidePhases} onChange={(e) => update({ slidePhases: e.target.checked })} />
                <span>{t('export.slidePhases')}</span>
              </label>
            )}
            {shown.format === 'html' && <p className="muted-sm export-note">{t(isDynamic ? 'export.html.dynamicNote' : docCount > 1 && !htmlAll ? 'export.html.noteSome' : 'export.html.note')}</p>}
            {isOpen && isDynamic && !htmlEmpty && <ExportWeight docIds={docCount > 1 && !htmlAll ? picked : project.docs.map((d) => d.id)} storyboard={opts.storyboard} info={opts.info} />}
            {shown.format === 'pdf' && shown.pdfLayout !== 'single' && (
              <label className="toggle toggle-inline">
                <input type="checkbox" checked={opts.overview} onChange={(e) => update({ overview: e.target.checked })} />
                <span>{t('export.overviewPage')}</span>
              </label>
            )}
            {shown.format === 'pdf' && shotCount > 0 && (
              <label className="toggle toggle-inline">
                <input type="checkbox" checked={opts.shotPages !== false} onChange={(e) => update({ shotPages: e.target.checked })} />
                <span>{t('export.shotPages', { n: shotCount })}</span>
              </label>
            )}
            {shown.format === 'pdf' && noteCount > 0 && (
              <label className="toggle toggle-inline">
                <input type="checkbox" checked={opts.notes} onChange={(e) => update({ notes: e.target.checked })} />
                <span>{t('export.notesAppendix', { n: noteCount })}</span>
              </label>
            )}
            {hasStoryboard && (
              <label className="toggle toggle-inline">
                <input type="checkbox" checked={opts.storyboard} onChange={(e) => update({ storyboard: e.target.checked })} />
                <span>{t('export.storyboard')}</span>
              </label>
            )}
            {hasInfo && (
              <label className="toggle toggle-inline">
                <input type="checkbox" checked={opts.info} onChange={(e) => update({ info: e.target.checked })} />
                <span>{t('export.infoRow')}</span>
              </label>
            )}
          </div>
        )}

        <p className="export-status muted-sm" role="status" aria-live="polite">
          {status}
        </p>

        <div className="dialog-actions">
          <button className="btn" onClick={() => setOpen(false)}>
            {t('new.cancel')}
          </button>
          {isImage && shown.format !== 'pptx' && shown.format !== 'html' && (
            <button className="btn" disabled={busy} onClick={onCopy}>
              {t('export.copy')}
            </button>
          )}
          <button className="btn btn-primary" disabled={busy || htmlEmpty} onClick={onExport}>
            {t('export.save')}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** How heavy the dynamic presentation will be: made as it would be exported, then measured. */
function ExportWeight({ docIds, storyboard, info }: { docIds: string[]; storyboard: boolean; info: boolean }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const [bytes, setBytes] = useState<number | null>(null);
  const key = docIds.join();
  useEffect(() => {
    let off = false;
    setBytes(null);
    // Once the dialog is drawn: pictures take a moment to be made lighter.
    const timer = setTimeout(() => {
      renderDynamicHtml({ htmlDocs: key.split(','), storyboard, info })
        .then((html) => !off && setBytes(new Blob([html]).size))
        // Exporting will say what is wrong.
        .catch(() => undefined);
    }, 150);
    return () => {
      off = true;
      clearTimeout(timer);
    };
  }, [project, key, storyboard, info]);
  const mb = (bytes ?? 0) / 1_000_000;
  const size = mb < 1 ? t('export.html.kb', { n: Math.max(1, Math.round(mb * 1000)) }) : t('export.html.mb', { n: mb.toLocaleString(useStore.getState().lang, { maximumFractionDigits: 1 }) });
  return <p className="muted-sm export-note">{bytes === null ? t('export.html.weighing') : t('export.html.weight', { size })}</p>;
}

/** Before a presentation leaves the app: what it would miss, each item opening the place to complete. */
function ExportCheck({ docIds }: { docIds: string[] }) {
  const t = useT();
  const project = useStore((s) => s.project);
  const items = exportCheck(project, docIds);
  // Nothing to check in a project without choices nor sheets.
  if (!items.length) {
    const checked = project.docs.some((d) => docIds.includes(d.id) && (d.kind === 'flow' ? d.flow.nodes.some((n) => n.kind === 'choice') : d.kind === 'persona'));
    return checked ? <p className="export-check is-ok">{t('export.check.ok')}</p> : null;
  }
  const open = (item: CheckItem) => {
    const { setExportOpen, setDoc, select } = useStore.getState();
    setExportOpen(false);
    setDoc(item.docId);
    select(item.key);
    // Once drawn: a branch may be far from where the flow opens.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const at = item.kind === 'branch' ? document.querySelector('.flow-answer.is-open') : null;
        at?.scrollIntoView({ block: 'center', inline: 'center' });
      }),
    );
  };
  return (
    <fieldset className="field-group export-check">
      <legend>{t('export.check.title', { n: items.length })}</legend>
      <ul>
        {items.map((item) => (
          <li key={`${item.docId}:${item.key}`}>
            <button type="button" className="export-check-item" onClick={() => open(item)}>
              <strong>{docLabel(project, item.docId)}</strong>
              <span>
                {item.kind === 'sheet'
                  ? t('export.check.sheet')
                  : t('export.check.branch', { question: item.question || t('export.check.noQuestion'), target: item.target || t('export.check.noTarget') })}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <span className="muted-sm">{t('export.check.hint')}</span>
    </fieldset>
  );
}
