// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { askConfirm } from './lib/confirm';
import { activeFlow, activeMap, t, useStore } from './store';
import { isDesktop, openProject, openProjectAt, saveExport, saveProject } from './lib/fileio';
import { forgetRecent, rememberRecent } from './lib/recent';
import { boardRef } from './components/Board';
import { layoutOffset, measureLayout, nextFrame, renderBoardCanvas, withExportLayout, type BoardLayout, type RenderOptions } from './lib/exportImage';
import { boardShapes, sliceShapes, type Shape } from './lib/boardShapes';
import { crop, pdfDocument, type PdfShot, planPhasePages, sitemapPdfDocument, type BranchArea, type PdfLayout, type SitemapPdfLayout } from './lib/exportPdf';
import { branchIds, findScreen, presentParts, sitemapStats, viewAs } from './model/sitemap';
import { knownAs, presentPersonas, sitemapPersonas } from './model/sitemapPersonas';
import { pptxDocument, type Slide } from './lib/exportPptx';
import { copyPng, jpegBlob, pngBlob, type ExportFormat } from './lib/exportFormats';
import { buildCsv } from './lib/exportCsv';
import { ProjectFileError } from './model/serialize';
import { createFlowDoc, createFlowProject, createFromTemplate, createMap, createSheet, createSheetProject, createPersonaLinksDoc, createSitemapDoc, createSitemapProject, sheetDoc, type FlowTemplateId, type SheetTemplateId, type TemplateId } from './model/templates';
import { addDoc, duplicateMap, findDoc, missionMapOf, removeDoc, sheetIdentity, updatePersonaLinks, type CopyKind } from './model/project';
import { addNodes, nearestPaletteColor, projectPersonaInfos, replaceRef } from './model/personaLinks';
import type { Id, MissionMapDoc, Project, Sitemap } from './model/types';
import { withLinksKept } from './model/links';
import { followed, followedMap, mapPersonas, mapPresentPersonas, mapSteps } from './model/mapPersonas';
import { uid } from './model/ops';
import { makeTarget } from './model/states';
import { collectNotes, normalizePhases, phaseIndexOf } from './model/ops';
import { flowColumns, flowStepName } from './model/flow';
import { cardsWithShots, columnShots } from './model/flowShots';
import { flowsDetailing } from './model/links';
import { boundsOf, captureForHtml, captureSitemapForHtml, dynamicHtml, presentationHtml, type HtmlDoc } from './lib/exportHtml';
import { DYNAMIC_KEYS } from './i18n';
import { dynamicData } from './model/dynamicData';
import { forgetLightImages, lightImage } from './lib/image';

function report(err: unknown) {
  if (err instanceof ProjectFileError) window.alert(t(err.reason === 'newer' ? 'file.newer' : 'file.invalid'));
  else window.alert(err instanceof Error ? err.message : String(err));
}

export function newProject(template: TemplateId) {
  const { openTab, lang, setNewProjectOpen } = useStore.getState();
  setNewProjectOpen(false);
  openTab(createFromTemplate(template, lang), null);
}

/** Saves the active project; returns false if cancelled or failed. */
/** A new project holding one persona sheet. */
export function newSheetProject(template: SheetTemplateId) {
  const { openTab, lang, setNewProjectOpen } = useStore.getState();
  setNewProjectOpen(false);
  openTab(createSheetProject(template, lang), null);
}

/**
 * Adds persona sheets to the active project: one per persona of
 * `personaIds` (personas of the mission map `mapDocId`), or a standalone
 * sheet when there are none. Shows the first new sheet.
 */
export function addSheets(template: SheetTemplateId, mapDocId: Id | null, personaIds: Id[]) {
  const { applyProject, setDoc, setNewSheet, lang, docId } = useStore.getState();
  let first: Id | null = null;
  applyProject((project) => {
    const map = mapDocId ? missionMapOf(project, mapDocId)?.map : undefined;
    const personas = map ? personaIds.map((id) => map.personas.find((p) => p.id === id)).filter((p) => p !== undefined) : [];
    const docs = personas.length
      ? personas.map((persona) => sheetDoc(createSheet(template, lang, { persona, mapDocId: mapDocId! })))
      : [sheetDoc(createSheet(template, lang))];
    first = docs[0].id;
    // After the current document and the sheets already beside it.
    return docs.reduce<Project>((p, doc) => addDoc(p, doc), project);
  });
  setNewSheet(null);
  if (first) setDoc(first);
  else if (docId) setDoc(docId);
}

/** A new project holding one flow. */
export function newFlowProject(template: FlowTemplateId) {
  const { openTab, lang, setNewProjectOpen } = useStore.getState();
  setNewProjectOpen(false);
  openTab(createFlowProject(template, lang), null);
}

/** Adds a flow to the active project and shows it. */
export function addFlow(template: FlowTemplateId) {
  const { applyProject, setDoc, setNewFlowOpen, lang, project } = useStore.getState();
  const count = project.docs.filter((d) => d.kind === 'flow').length;
  // A second flow gets a number, so the tabs tell them apart.
  const doc = createFlowDoc(template, lang, count ? String(count + 1) : '');
  applyProject((p) => addDoc(p, doc));
  setNewFlowOpen(false);
  setDoc(doc.id);
}

/** A new project holding one sitemap. */
export function newSitemapProject() {
  const { openTab, lang, setNewProjectOpen } = useStore.getState();
  setNewProjectOpen(false);
  const project = createSitemapProject(lang);
  openTab(project, null);
  const doc = project.docs[0];
  if (doc?.kind === 'sitemap') useStore.getState().focusLater(`screen:${doc.sitemap.roots[0].id}`);
}

/** Adds a sitemap to the active project and shows it, its first screen ready to be named. */
export function addSitemap() {
  const { applyProject, setDoc, project, focusLater } = useStore.getState();
  const count = project.docs.filter((d) => d.kind === 'sitemap').length;
  const doc = createSitemapDoc(count ? String(count + 1) : '');
  applyProject((p) => addDoc(p, doc));
  setDoc(doc.id);
  focusLater(`screen:${doc.sitemap.roots[0].id}`);
}

/** Adds a persona links page to the active project, with every persona of the project on it, and shows it. */
export function addPersonaLinks() {
  const { applyProject, setDoc, project, lang } = useStore.getState();
  const count = project.docs.filter((d) => d.kind === 'persona-links').length;
  const doc = createPersonaLinksDoc(lang, projectPersonaInfos(project).map((p) => p.ref), count ? String(count + 1) : '');
  applyProject((p) => addDoc(p, doc));
  setDoc(doc.id);
}

/**
 * A new persona, from a persona links page: its sheet (with no map) is added
 * to the project, and the persona to the page, selected. The page stays shown.
 */
export function addPersonaFromLinks(name: string, color?: string) {
  const { applyProject, docId, lang, select } = useStore.getState();
  const sheet = sheetDoc({ ...createSheet('classic', lang), name: name.trim(), ...(color ? { color: nearestPaletteColor(color) } : {}) });
  let node: Id | undefined;
  applyProject((p) => {
    const withSheet = addDoc(p, sheet);
    return updatePersonaLinks(withSheet, docId, (links) => {
      const r = addNodes(links, [{ kind: 'sheet', id: sheet.id }]);
      node = r.ids[0];
      return r.links;
    });
  });
  if (node) select(`pnode:${node}`);
}

/**
 * Gives a persona of the active persona links page its own sheet: the card
 * then shows the sheet, with the same relations. The page stays shown.
 */
export function sheetFromLocal(nodeId: Id) {
  const { applyProject, docId, lang, project } = useStore.getState();
  const doc = findDoc(project, docId);
  if (doc?.kind !== 'persona-links') return;
  const node = doc.links.nodes.find((n) => n.id === nodeId);
  const local = node?.ref.kind === 'local' ? doc.links.locals?.find((l) => l.id === node.ref.id) : undefined;
  if (!local) return;
  const sheet = sheetDoc({ ...createSheet('classic', lang), name: local.name, role: local.role, color: nearestPaletteColor(local.color), ...(local.system ? { system: true } : {}) });
  applyProject((p) => updatePersonaLinks(addDoc(p, sheet), docId, (links) => replaceRef(links, nodeId, { kind: 'sheet', id: sheet.id })));
}

/** Adds a map to the active project and shows it. */
export function addMap(template: TemplateId) {
  const { applyProject, setDoc, setNewMapOpen, lang, project } = useStore.getState();
  const count = project.docs.filter((d) => d.kind === 'mission-map').length;
  // A second map gets a number, so the tabs tell them apart.
  const doc: MissionMapDoc = { id: uid(), kind: 'mission-map', name: count ? `${t('doc.missionMap')} ${count + 1}` : '', map: createMap(template, lang) };
  applyProject((p) => addDoc(p, doc));
  setNewMapOpen(false);
  setDoc(doc.id);
}

/** Copies a map of the active project (all of it, or only its personas) and shows the copy. */
export function duplicateMapDoc(id: Id, kind: CopyKind) {
  const { applyProject, setDoc, setNewMapOpen, project } = useStore.getState();
  if (!missionMapOf(project, id)) return;
  let made: Id | null = null;
  applyProject((p) => {
    const r = duplicateMap(p, id, t('map.copyName', { name: docLabel(p, id) }), kind);
    made = r.docId;
    return r.project;
  });
  setNewMapOpen(false);
  if (made) setDoc(made);
}

/**
 * Runs `fn` with the spinner up, labelled `label`: for an image being read
 * or an export, which can take a moment, save dialog included.
 */
export async function withBusy<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const { setBusy } = useStore.getState();
  setBusy(label);
  // Let the spinner paint before the work blocks the page.
  await nextFrame();
  try {
    return await fn();
  } finally {
    setBusy(null);
  }
}

/** The name a document's tab shows. */
export function docLabel(project: Project, id: Id): string {
  const doc = findDoc(project, id);
  if (!doc) return '';
  if (doc.kind === 'mission-map') return doc.name || t('doc.missionMap');
  if (doc.kind === 'flow') return doc.name ? t('flow.named', { name: doc.name }) : t('flow.default');
  if (doc.kind === 'sitemap') return doc.name ? t('sitemap.named', { name: doc.name }) : t('sitemap.default');
  if (doc.kind === 'persona-links') return doc.name ? t('plinks.named', { name: doc.name }) : t('plinks.default');
  return t('doc.sheet', { name: sheetIdentity(project, doc.sheet).name || t('doc.unnamed') });
}

/** Copies a map or a flow as its target state, and shows the copy. */
export function makeTargetDoc(id: Id) {
  const { project, applyProject, setDoc } = useStore.getState();
  const doc = findDoc(project, id);
  if (!doc || doc.kind === 'persona' || doc.kind === 'sitemap' || doc.kind === 'persona-links') return;
  const name = doc.name || (doc.kind === 'mission-map' ? t('doc.missionMap') : '');
  let made: Id | null = null;
  applyProject((p) => {
    const r = makeTarget(p, id, name ? t('state.targetName', { name }) : t('state.targetWord'));
    made = r.docId;
    return r.project;
  });
  if (made) setDoc(made);
}

/** Removes a document from the active project, after asking. */
export function removeDocument(id: Id) {
  const { project } = useStore.getState();
  if (project.docs.length <= 1) return;
  void askConfirm({ message: t('doc.confirmRemove', { name: docLabel(project, id) }), confirm: t('confirm.remove'), danger: true }).then(
    (ok) => ok && useStore.getState().applyProject((p) => withLinksKept(p, (q) => removeDoc(q, id))),
  );
}

export async function save(saveAs = false): Promise<boolean> {
  const { project, filePath, markSaved, activeId } = useStore.getState();
  if (!activeId) return false;
  try {
    const path = await saveProject(project, filePath, saveAs);
    // On desktop no path means the dialog was cancelled. In a browser the
    // file is downloaded: there is no path to remember.
    if (isDesktop && !path) return false;
    markSaved(path);
    if (path) rememberRecent(path, project.title || t('app.untitled'));
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

export async function open() {
  try {
    const result = await openProject();
    if (!result) return;
    showOpened(result.project, result.path);
  } catch (err) {
    report(err);
  }
}

/** Opens a file of the start screen's recent list; one that is gone leaves the list. */
export async function openRecent(path: string) {
  let project: Project;
  try {
    project = await openProjectAt(path);
  } catch (err) {
    forgetRecent(path);
    report(err);
    return;
  }
  showOpened(project, path);
}

/** Shows an opened project: in its own tab, or the tab it is already in. */
function showOpened(project: Project, path: string | null) {
  if (path) rememberRecent(path, project.title || t('app.untitled'));
  const { tabs, filePath, activeId, switchTab, openTab } = useStore.getState();
  // Already open: just bring it to the front.
  const existing = path ? (activeId && filePath === path ? activeId : tabs.find((tab) => tab.filePath === path)?.id) : undefined;
  if (existing) switchTab(existing);
  else openTab(project, path);
}

export function closeTab(id: string) {
  const s = useStore.getState();
  const tab = id === s.activeId ? { project: s.project, dirty: s.dirty } : s.tabs.find((x) => x.id === id);
  if (!tab) return;
  const name = tab.project.title || t('app.untitled');
  if (!tab.dirty) return s.closeTab(id);
  void askConfirm({ message: t('confirm.closeTab', { name }), confirm: t('confirm.close'), danger: true }).then((ok) => ok && useStore.getState().closeTab(id));
}

export interface ExportOptions extends RenderOptions {
  format: ExportFormat;
  pdfLayout: PdfLayout;
  /** PDF in pages: an overview of the whole board first. */
  overview: boolean;
  /** PDF: the activity notes as an appendix. */
  notes: boolean;
  /** PDF of a flow: each capture on a page of its own, after the flow. */
  shotPages?: boolean;
  /** PowerPoint: the active document only, or every document of the project. */
  slides: 'doc' | 'project';
  /** PowerPoint: a map gets one slide per phase rather than one for the whole map. */
  slidePhases: boolean;
  /** PowerPoint: boxes and texts that can be edited, or a picture of each page. */
  slideMode: 'edit' | 'image';
  /** PDF of a sitemap: all of it on one page, or a page per branch after it. */
  sitemapPages: 'fit' | 'branches';
  /** HTML presentation: the documents it holds, in the project's order; every one when unset. */
  htmlDocs?: Id[];
  /** HTML: the app's presentation, or the one that follows a persona. */
  htmlStyle?: 'classic' | 'dynamic';
  /** Dynamic HTML: what the presentation is, over its title ("Research findings"). */
  htmlOver?: string;
}

/** Renders the board for an image export, without selection ring or focus. */
async function renderForExport(opts: RenderOptions): Promise<{ canvas: HTMLCanvasElement; layout: BoardLayout }> {
  const node = boardRef.current;
  if (!node) throw new Error(t('file.exportFailed'));
  const { sel, select } = useStore.getState();
  select(null);
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  await nextFrame();
  await nextFrame();
  try {
    return await renderBoardCanvas(node, opts);
  } finally {
    select(sel);
  }
}

/** Exports the active project; returns false if it failed. */
export function exportBoard(opts: ExportOptions): Promise<boolean> {
  return withBusy(t('export.working'), async () => {
    // A sitemap or a map seen as a persona exports only what that persona sees.
    useStore.setState({ exporting: true });
    try {
      return await exportNow(opts);
    } finally {
      useStore.setState({ exporting: false });
    }
  });
}

/** The persona a sitemap or a map is exported as, after its name: « Arborescence - Léa ». */
function seenAsName(): string {
  const { project, sitemapAs, mapAs, docId } = useStore.getState();
  const doc = findDoc(project, docId);
  const as = doc?.kind === 'sitemap' ? knownAs(project, sitemapAs) : doc?.kind === 'mission-map' ? followed(doc.map, mapAs) : null;
  const p = as ? sitemapPersonas(project).find((x) => x.id === as) : undefined;
  return p ? ` - ${p.name || t('doc.unnamed')}` : '';
}

/** The active flow's captures, in reading order, for their pages in the PDF. */
function pdfShots(state: ReturnType<typeof useStore.getState>): PdfShot[] {
  if (findDoc(state.project, state.docId)?.kind !== 'flow') return [];
  const flow = activeFlow(state);
  if (!flow) return [];
  return cardsWithShots(flow).map((n) => {
    const [first = '', ...rest] = n.text.trim().split('\n');
    return { src: n.img!, name: first.trim() || t('doc.unnamed'), text: rest.join(' ').replace(/\s+/g, ' ').trim() };
  });
}

async function exportNow(opts: ExportOptions): Promise<boolean> {
  const state = useStore.getState();
  const doc = activeMap(state);
  const { lang } = state;
  // The persona followed on the map, if any.
  const mapAs = followed(doc, state.mapAs);
  // Sheets and flows export as one picture, named after the project and the document.
  const single = findDoc(state.project, state.docId)?.kind !== 'mission-map';
  const projectTitle = state.project.title || t('app.untitled');
  const title = single ? `${projectTitle} - ${docLabel(state.project, state.docId)}${seenAsName()}` : opts.format === 'csv' ? projectTitle : `${projectTitle}${seenAsName()}`;
  try {
    if (opts.format === 'csv') {
      const labels = { objective: t('board.objective'), phases: t('board.phases'), steps: t('export.csvSteps'), storyboard: t('sb.title'), note: t('note.title'), or: t('board.or'), info: t('info.title'), needs: t('needs.needs'), pains: t('needs.pains') };
      const csv = buildCsv(doc, labels, lang === 'fr' ? ';' : ',');
      await saveExport(new Blob([csv], { type: 'text/csv;charset=utf-8' }), title, 'csv', t('file.csv'));
      return true;
    }
    if (opts.format === 'html') {
      const html = opts.htmlStyle === 'dynamic' ? await renderDynamicHtml(opts).finally(forgetLightImages) : await renderPresentationHtml(opts);
      await saveExport(new Blob([html], { type: 'text/html;charset=utf-8' }), projectTitle, 'html', t('file.html'));
      return true;
    }
    if (opts.format === 'pptx') {
      const slides = await renderSlides(opts);
      const name = opts.slides === 'project' ? projectTitle : title;
      await saveExport(await pptxDocument(name, slides), name, 'pptx', t('file.pptx'));
      return true;
    }
    const sitemapDoc = findDoc(state.project, state.docId);
    if (opts.format === 'pdf' && sitemapDoc?.kind === 'sitemap' && opts.sitemapPages === 'branches') {
      await exportSitemapPdf(opts, title, sitemapDoc.sitemap);
      return true;
    }
    const { canvas, layout } = await renderForExport(opts);
    if (opts.format === 'png') await saveExport(await pngBlob(canvas), title, 'png', t('file.png'));
    else if (opts.format === 'jpeg') await saveExport(await jpegBlob(canvas), title, 'jpg', t('file.jpeg'));
    else {
      const pdf = await pdfDocument({
        canvas,
        layout,
        title,
        mode: single ? 'fit' : opts.pdfLayout,
        overview: opts.overview,
        notes: opts.notes && !single ? collectNotes(mapAs ? followedMap(doc, mapAs, state.mapAsRelays) : doc) : [],
        shots: opts.shotPages === false ? [] : pdfShots(state),
        labels: {
          page: (n, total) => t('pdf.page', { n, total }),
          steps: (from, to) => t('pdf.steps', { from, to }),
          step: (n) => t('pdf.step', { n }),
          phase: (n) => t('pdf.phase', { n }),
          overview: t('pdf.overview'),
          notes: t('pdf.notes'),
          shot: (n, total) => t('pdf.shot', { n, total }),
        },
      });
      await saveExport(pdf, title, 'pdf', t('file.pdf'));
    }
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

/** Where the tree, its branches and the global screens are on the sitemap as rendered. */
function measureSitemap(doc: HTMLElement, width: number, height: number, summary: string): SitemapPdfLayout {
  const origin = layoutOffset(doc);
  const at = (el: HTMLElement) => {
    const o = layoutOffset(el);
    return { x: o.x - origin.x, y: o.y - origin.y };
  };
  const tree = doc.querySelector<HTMLElement>('.sitemap-tree');
  const rail = doc.querySelector<HTMLElement>('.sitemap-rail');
  const globals = doc.querySelector<HTMLElement>('.sitemap-globals:not(.no-export)');
  const treeAt = tree ? at(tree) : { x: 0, y: 0 };
  const branches = tree ? (JSON.parse(tree.dataset.branches ?? '[]') as BranchArea[]) : [];
  const place = (b: BranchArea): BranchArea => ({
    name: b.name || t('sitemap.untitled'),
    x0: b.x0 + treeAt.x,
    x1: b.x1 + treeAt.x,
    top: b.top + treeAt.y,
    bottom: b.bottom + treeAt.y,
    children: b.children.map(place),
  });
  return {
    width,
    height,
    treeTop: treeAt.y,
    treeBottom: tree ? treeAt.y + tree.offsetHeight : 0,
    railRight: rail ? treeAt.x + rail.offsetWidth : 0,
    branches: branches.map(place),
    globals: globals ? { top: at(globals).y, bottom: at(globals).y + globals.offsetHeight } : null,
    summary,
  };
}

/** A sitemap in PDF, a page per branch: drawn as a tree, whatever the view shown. */
async function exportSitemapPdf(opts: ExportOptions, title: string, sitemap: Sitemap) {
  const { sitemapView, setSitemapView } = useStore.getState();
  if (sitemapView !== 'tree') setSitemapView('tree');
  try {
    const { canvas, layout } = await renderForExport(opts);
    const doc = boardRef.current;
    if (!doc) throw new Error(t('file.exportFailed'));
    const { project, sitemapAs } = useStore.getState();
    const as = knownAs(project, sitemapAs);
    const view = as ? viewAs(sitemap, as) : null;
    const stats = view ? sitemapStats(view.sitemap, view.ghosts) : sitemapStats(sitemap);
    const summary = `${stats.total} ${t('sitemap.total')} · ${t('sitemap.toDo', { views: stats.status.new + stats.status.redo, extras: stats.extrasToDo })}`;
    const pdf = await sitemapPdfDocument({
      canvas,
      layout: measureSitemap(doc, layout.width, layout.height, summary),
      title,
      labels: {
        page: (n, total) => t('pdf.page', { n, total }),
        steps: (from, to) => t('pdf.steps', { from, to }),
        step: (n) => t('pdf.step', { n }),
        phase: (n) => t('pdf.phase', { n }),
        overview: t('pdf.overview'),
        notes: t('pdf.notes'),
        branch: (name) => t('pdf.branch', { name }),
        globals: t('pdf.globals'),
      },
    });
    await saveExport(pdf, title, 'pdf', t('file.pdf'));
  } finally {
    if (sitemapView !== 'tree') setSitemapView(sitemapView);
  }
}

/** The board as shapes, laid out for export, without selection ring or focus. */
async function shapesForExport(opts: RenderOptions): Promise<{ shapes: Shape[]; layout: BoardLayout }> {
  const node = boardRef.current;
  if (!node) throw new Error(t('file.exportFailed'));
  const { sel, select } = useStore.getState();
  select(null);
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  await nextFrame();
  await nextFrame();
  try {
    return await withExportLayout(node, opts, () => ({ shapes: boardShapes(node), layout: measureLayout(node) }));
  } finally {
    select(sel);
  }
}

/**
 * The slides of a PowerPoint export: each document is shown in turn and
 * pictured; a map is cut into its phases when asked. The document that was
 * open is shown again at the end.
 */
async function renderSlides(opts: ExportOptions): Promise<Slide[]> {
  const { project, docId, setDoc } = useStore.getState();
  const docs = opts.slides === 'project' ? project.docs : project.docs.filter((d) => d.id === docId);
  const slides: Slide[] = [];
  try {
    for (const doc of docs) {
      setDoc(doc.id);
      await nextFrame();
      await document.fonts?.ready;
      const label = docLabel(project, doc.id);
      const phases = doc.kind === 'mission-map' && opts.slidePhases;
      if (opts.slideMode === 'edit') {
        const { shapes, layout } = await shapesForExport(opts);
        if (phases && layout.phases.length > 0) {
          for (const p of planPhasePages(layout)) {
            const parts = [{ x0: 0, x1: layout.stripRight }, p];
            const list = sliceShapes(shapes, parts, p.top);
            slides.push({ title: `${label} · ${p.title || t('pdf.phase', { n: p.index + 1 })}`, subtitle: layout.objective, shapes: { list, width: layout.stripRight + p.x1 - p.x0, height: layout.height - p.top } });
          }
        } else {
          slides.push({ title: label, shapes: { list: shapes, width: layout.width, height: layout.height } });
        }
        continue;
      }
      const { canvas, layout } = await renderForExport(opts);
      if (phases && layout.phases.length > 0) {
        for (const p of planPhasePages(layout)) {
          const image = crop(canvas, layout.width, [{ x0: 0, x1: layout.stripRight }, p], p.top, layout.height);
          slides.push({ title: `${label} · ${p.title || t('pdf.phase', { n: p.index + 1 })}`, subtitle: layout.objective, image });
        }
      } else {
        slides.push({ title: label, image: canvas });
      }
    }
  } finally {
    setDoc(docId);
  }
  return slides;
}

/**
 * The presentation as one HTML page that works without the app: each
 * document is shown in turn and pictured, with where its steps, columns
 * and arrows are, so that the page can move through them as the app's
 * presentation mode does. The document that was open is shown again at the end.
 */
async function renderPresentationHtml(opts: ExportOptions): Promise<string> {
  const { project, docId, setDoc, lang } = useStore.getState();
  const projectTitle = project.title || t('app.untitled');
  // Only the documents picked, numbered among themselves.
  const picked = project.docs.filter((d) => !opts.htmlDocs || opts.htmlDocs.includes(d.id));
  if (!picked.length) throw new Error(t('export.html.none'));
  const several = picked.length > 1;
  // A sitemap or a map presented persona by persona makes a page of the HTML more per persona: where each document starts.
  const pagesOf = (d: (typeof picked)[number]) =>
    1 + (d.kind === 'sitemap' ? presentPersonas(project, d.sitemap).length : d.kind === 'mission-map' ? mapPresentPersonas(d.map, d.id, useStore.getState()).length : 0);
  const firstPage = (d: (typeof picked)[number]) => picked.slice(0, picked.indexOf(d)).reduce((n, x) => n + pagesOf(x), 0);
  const docs: HtmlDoc[] = [];
  const render = { ...opts, transparent: false, flat: false };
  try {
    for (const [at, doc] of picked.entries()) {
      setDoc(doc.id);
      await nextFrame();
      await nextFrame();
      await document.fonts?.ready;
      const label = docLabel(project, doc.id);
      const where = several ? `${label} · ${at + 1}/${picked.length}` : label;
      const prefix = several ? `${label} · ` : '';
      const board = boardRef.current;
      if (!board) throw new Error(t('file.exportFailed'));
      if (doc.kind === 'mission-map') {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        const { map } = doc;
        const asBefore = useStore.getState().mapAs;
        const personas = mapPresentPersonas(map, doc.id, useStore.getState());
        // Persona by persona: everyone's map first, then each persona's; else as seen in the app.
        const views: (Id | null)[] = personas.length ? [null, ...personas] : [followed(map, asBefore)];
        const total = map.steps.length;
        const phases = normalizePhases(map.phases, total);
        try {
          for (const as of views) {
            useStore.setState({ mapAs: as, exporting: true });
            await nextFrame();
            await nextFrame();
            const c = await captureForHtml(boardRef.current ?? board, render, 'map');
            const persona = as ? mapPersonas(project, map).find((p) => p.id === as) : undefined;
            const who = persona ? persona.name || t('doc.unnamed') : '';
            // Everyone's map is only an overview when each persona's follows.
            const ids = personas.length && !as ? [] : mapSteps(map, as, useStore.getState());
            docs.push({
              kind: 'map',
              width: c.width,
              height: c.height,
              image: c.image,
              ...(ids.length ? { base: c.base } : {}),
              layer: c.layer,
              arrows: c.arrows,
              labels: c.labels,
              overview: { kicker: ids.length || personas.length ? `${where} · ${t('present.overview')}` : where, name: who ? t('map.as.present', { name: who }) : projectTitle },
              steps: ids.map((id) => {
                const i = map.steps.findIndex((s) => s.id === id);
                const step = map.steps[i];
                const phase = phases[phaseIndexOf(phases, i)];
                const rects = c.steps.get(id) ?? [];
                // A flow left out of the export gets no button.
                const detail = [...flowsDetailing(project, doc.id, 'step', id), ...(phase ? flowsDetailing(project, doc.id, 'phase', phase.id) : [])].filter((f) => picked.includes(f));
                return {
                  id,
                  kicker: `${prefix}${who ? `${who} · ` : ''}${t('present.step', { n: i + 1, total })}${phase?.title ? ` · ${phase.title}` : ''}`,
                  name: step.title || t('board.step', { n: i + 1 }),
                  rects,
                  box: boundsOf(rects),
                  flows: detail.map((f) => ({ doc: firstPage(f), text: t('present.flow', { name: f.name || t('flow.default') }) })),
                };
              }),
              flowBox: c.flowBox,
              columns: [],
            });
          }
        } finally {
          useStore.setState({ mapAs: asBefore });
        }
      } else if (doc.kind === 'flow') {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        const c = await captureForHtml(board, render, 'flow');
        const base: HtmlDoc = { kind: 'flow', width: c.width, height: c.height, image: c.image, layer: c.layer, arrows: c.arrows, labels: c.labels, overview: { kicker: where, name: projectTitle }, steps: [], flowBox: c.flowBox, columns: [] };
        const columns = flowColumns(doc.flow);
        base.columns = columns.map((col, i) => {
          const rects = c.columns.get(col) ?? [];
          // The column's captures, shown large beside the flow as in the app.
          const shots = columnShots(doc.flow, col).map((n) => ({ src: n.img!, name: n.text.trim().split('\n')[0] || t('doc.unnamed') }));
          return {
            col,
            kicker: `${prefix}${t('present.step', { n: i + 1, total: columns.length })}`,
            name: flowStepName(doc.flow, col) || label,
            rects,
            box: boundsOf(rects),
            ...(shots.length ? { shots } : {}),
          };
        });
        if (columns.length > 0) {
          base.base = c.base;
          base.overview.kicker = `${where} · ${t('present.overview')}`;
        }
        docs.push(base);
      } else if (doc.kind === 'sitemap') {
        // Branch by branch, as when presenting: on the tree, whatever the view shown.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        const viewBefore = useStore.getState().sitemapView;
        if (viewBefore !== 'tree') {
          useStore.getState().setSitemapView('tree');
          await nextFrame();
          await nextFrame();
        }
        const asBefore = useStore.getState().sitemapAs;
        const personas = presentPersonas(project, doc.sitemap);
        // Persona by persona: the whole tree first, then each persona's; else as seen in the app.
        const shots: (Id | null)[] = personas.length ? [null, ...personas] : [knownAs(project, asBefore)];
        const all = sitemapPersonas(project);
        try {
          for (const as of shots) {
            useStore.setState({ sitemapAs: as, exporting: true });
            await nextFrame();
            await nextFrame();
            const folded = useStore.getState().folded;
            const view = as ? viewAs(doc.sitemap, as).sitemap : doc.sitemap;
            const overviewOnly = personas.length > 0 && as === null;
            const parts = overviewOnly ? [] : presentParts(doc.sitemap, (id) => !!folded[id], { as });
            const c = await captureSitemapForHtml(
              boardRef.current ?? board,
              render,
              parts.map((p) => (p.kind === 'branch' ? { kind: 'branch' as const, ids: [...branchIds(view, p.id)] } : { kind: 'globals' as const })),
            );
            const branches = parts.filter((p) => p.kind === 'branch');
            const persona = as ? all.find((p) => p.id === as) : undefined;
            const name = persona ? persona.name || t('doc.unnamed') : '';
            docs.push({
              kind: 'sitemap',
              width: c.width,
              height: c.height,
              image: c.image,
              base: parts.length ? c.base : undefined,
              layer: { x: 0, y: 0 },
              arrows: [],
              labels: [],
              overview: { kicker: parts.length ? `${where} · ${t('present.overview')}` : where, name: persona ? t('sitemap.present.as', { name }) : projectTitle },
              steps: parts.map((p, i) => ({
                id: p.kind === 'branch' ? p.id : 'globals',
                kicker: p.kind === 'branch' ? `${prefix}${name ? `${name} · ` : ''}${t('sitemap.present.branch', { n: branches.indexOf(p) + 1, total: branches.length })}` : `${label}${name ? ` · ${name}` : ''}`,
                name: p.kind === 'branch' ? findScreen(doc.sitemap, p.id)?.screen.name || t('sitemap.untitled') : t('sitemap.present.globals'),
                rects: [c.parts[i]],
                box: c.parts[i],
                flows: [],
              })),
              flowBox: [0, 0, c.width, c.height],
              columns: [],
            });
          }
        } finally {
          useStore.setState({ sitemapAs: asBefore });
          if (viewBefore !== 'tree') useStore.getState().setSitemapView(viewBefore);
        }
      } else {
        // Sheets and persona links: one page each, as when presenting.
        const { canvas, layout } = await renderForExport(render);
        docs.push({ kind: 'page', width: layout.width, height: layout.height, image: canvas.toDataURL('image/png'), layer: { x: 0, y: 0 }, arrows: [], labels: [], overview: { kicker: where, name: projectTitle }, steps: [], flowBox: [0, 0, layout.width, layout.height], columns: [] });
      }
    }
  } finally {
    setDoc(docId);
  }
  return presentationHtml({
    title: projectTitle,
    lang,
    strings: {
      title: projectTitle,
      bar: t('present.start'),
      prev: t('present.prev'),
      next: t('present.next'),
      fullscreen: t('present.fullscreen'),
      hint: t('present.htmlHint'),
      shots: t('shot.present'),
      noscript: t('present.noscript'),
    },
    docs,
  });
}

/** The longest side of the pictures a dynamic presentation holds: captures are looked at full screen, photos stay small. */
const LIGHT = { shot: 1600, scene: 1200, photo: 320 };

/** The presentation that follows personas: made of the documents' contents, no board is pictured. */
export async function renderDynamicHtml(opts: Pick<ExportOptions, 'htmlDocs' | 'htmlOver' | 'storyboard' | 'info'>): Promise<string> {
  const { project, lang } = useStore.getState();
  const docIds = project.docs.map((d) => d.id).filter((id) => !opts.htmlDocs || opts.htmlDocs.includes(id));
  if (!docIds.length) throw new Error(t('export.html.none'));
  const data = dynamicData(project, docIds, {
    title: project.title || t('app.untitled'),
    // The page says by itself what each one is: only names, unless there is none.
    label: (doc) => ('name' in doc && doc.name?.trim()) || docLabel(project, doc.id),
    unnamed: t('doc.unnamed'),
    storyboard: opts.storyboard,
    info: opts.info,
    infoTitle: t('info.title'),
  });
  const light = async <K extends string>(on: Partial<Record<K, string>>, key: K, side: number) => {
    const src = on[key];
    if (src) on[key] = await lightImage(src, side);
  };
  await Promise.all([
    ...data.people.map((p) => light(p, 'photo', LIGHT.photo)),
    ...data.docs.flatMap((d) => (d.kind === 'flow' ? d.cards.map((c) => light(c, 'img', LIGHT.shot)) : d.kind === 'map' ? d.steps.map((s) => s.scene && light(s.scene, 'img', LIGHT.scene)) : [])),
  ]);
  const strings = Object.fromEntries(DYNAMIC_KEYS.map((key) => [key.slice('dyn.'.length), t(key)]));
  return dynamicHtml({ ...data, over: opts.htmlOver?.trim() ?? '' }, lang, { ...strings, noscript: t('present.noscript') });
}

/** Copies the board as a PNG; must be called from the click handler itself. */
export function copyBoard(opts: RenderOptions): Promise<void> {
  // As when exporting: only what the persona followed sees.
  useStore.setState({ exporting: true });
  return copyPng(
    renderForExport(opts)
      .finally(() => useStore.setState({ exporting: false }))
      .then((r) => pngBlob(r.canvas)),
  );
}
