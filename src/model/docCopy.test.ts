// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { exampleBlueprint, exampleProject } from './fixtures';
import { addDoc, findDoc, missionMapOf, projectFromMap, sheetFor, sheetIdentity } from './project';
import { createFlowDoc, createPersonaLinksDoc, createSheet, createSitemapDoc, sheetDoc } from './templates';
import { pasteDoc, sheetsToBring, type PasteOptions } from './docCopy';
import { addLocal, liveNodes } from './personaLinks';
import type { FlowDoc, PersonaLinksDoc, PersonaSheetDoc, Project, SitemapDoc } from './types';

const opts = (o: Partial<PasteOptions> = {}): PasteOptions => ({
  withSheets: false,
  copyName: (name) => `${name} (copie)`,
  copyWord: 'copie',
  label: (p, id) => findDoc(p, id)?.name || 'Map',
  ...o,
});

/** A project with a map, a sheet for its first persona, a flow, a sitemap and a persona links page. */
function source() {
  let project = exampleProject();
  const mapId = project.docs[0].id;
  project = { ...project, docs: [{ ...project.docs[0], name: 'Réservation' }] };
  const personas = missionMapOf(project, mapId)!.map.personas;
  const sheet = sheetDoc(createSheet('classic', 'fr', { persona: personas[0], mapDocId: mapId }));
  project = addDoc(project, sheet);
  const flow: FlowDoc = createFlowDoc('user', 'fr', 'Parcours');
  flow.flow.personaId = personas[1].id;
  flow.flow.nodes[1] = { ...flow.flow.nodes[1], personaIds: [personas[0].id] };
  flow.flow.source = { docId: mapId, kind: 'step', id: missionMapOf(project, mapId)!.map.steps[0].id };
  project = addDoc(project, flow);
  const sitemap: SitemapDoc = createSitemapDoc('Site');
  sitemap.sitemap.roots = [
    {
      id: 'home',
      name: 'Accueil',
      status: 'new',
      children: [],
      personaIds: [personas[0].id],
      note: 'Bandeau',
      noteBy: { [personas[1].id]: 'Agenda du jour' },
      links: [{ kind: 'step', docId: mapId, id: 'x' }],
    },
  ];
  sitemap.sitemap.presentAs = [personas[0].id];
  project = addDoc(project, sitemap);
  const links: PersonaLinksDoc = createPersonaLinksDoc('fr', personas.map((p) => ({ kind: 'persona' as const, id: p.id })), 'Liens');
  links.links = addLocal(links.links, 'Mutuelle', '#123456').links;
  project = addDoc(project, links);
  return { project, mapId, sheetId: sheet.id, flowId: flow.id, sitemapId: sitemap.id, linksId: links.id, personas };
}

describe('pasting a tab in the same project', () => {
  it('copies a map right after the tab shown, sharing its sheets', () => {
    const { project, mapId, sheetId, personas } = source();
    const r = pasteDoc(project, { source: project, docId: mapId }, opts({ afterId: mapId }));
    const copy = missionMapOf(r.project, r.docId!)!;
    expect(r.project.docs[1].id).toBe(copy.id);
    expect(copy.name).toBe('Réservation (copie)');
    expect(copy.map).toEqual(missionMapOf(project, mapId)!.map);
    expect(sheetFor(r.project, copy.id, personas[0].id)?.id).toBe(sheetId);
    expect(r.project.docs).toHaveLength(project.docs.length + 1);
  });

  it('copies a sheet as a sheet of its own', () => {
    const { project, sheetId } = source();
    const r = pasteDoc(project, { source: project, docId: sheetId }, opts());
    const copy = findDoc(r.project, r.docId!) as PersonaSheetDoc;
    expect(copy.sheet.link).toBeNull();
    expect(copy.sheet.name).toBe('Patient (copie)');
    expect(copy.sheet.blocks).toEqual((findDoc(project, sheetId) as PersonaSheetDoc).sheet.blocks);
  });

  it('keeps what a flow details and its personas', () => {
    const { project, flowId } = source();
    const r = pasteDoc(project, { source: project, docId: flowId }, opts());
    const copy = findDoc(r.project, r.docId!) as FlowDoc;
    expect(copy.flow).toEqual((findDoc(project, flowId) as FlowDoc).flow);
    expect(copy.name).toBe('Parcours (copie)');
  });
});

describe('pasting a tab in another project', () => {
  const other = (): Project => projectFromMap('Autre', exampleBlueprint(), 'Autre map');

  it('brings a map with its personas, and its sheets when asked', () => {
    const { project, mapId, personas } = source();
    const target = other();
    expect(sheetsToBring(target, { source: project, docId: mapId })).toBe(1);
    expect(sheetsToBring(project, { source: project, docId: mapId })).toBe(0);
    const alone = pasteDoc(target, { source: project, docId: mapId }, opts());
    expect(alone.project.docs).toHaveLength(2);
    const copy = missionMapOf(alone.project, alone.docId!)!;
    expect(copy.name).toBe('Réservation');
    expect(copy.origin).toBeUndefined();
    const withSheets = pasteDoc(target, { source: project, docId: mapId }, opts({ withSheets: true }));
    expect(withSheets.project.docs).toHaveLength(3);
    const sheet = sheetFor(withSheets.project, withSheets.docId!, personas[0].id);
    expect(sheet?.sheet.link?.docId).toBe(withSheets.docId);
    expect(sheetIdentity(withSheets.project, sheet!.sheet).name).toBe('Patient');
  });

  it('lets a map share the sheets of the same personas there', () => {
    const { project, mapId, personas } = source();
    const first = pasteDoc(other(), { source: project, docId: mapId }, opts({ withSheets: true })).project;
    expect(sheetsToBring(first, { source: project, docId: mapId })).toBe(0);
    const again = pasteDoc(first, { source: project, docId: mapId }, opts({ withSheets: true }));
    expect(again.project.docs).toHaveLength(first.docs.length + 1);
    expect(sheetFor(again.project, again.docId!, personas[0].id)).toBeDefined();
  });

  it('links a sheet to its persona when a map there has it', () => {
    const { project, mapId, sheetId, personas } = source();
    const lone = pasteDoc(other(), { source: project, docId: sheetId }, opts());
    const loneSheet = findDoc(lone.project, lone.docId!) as PersonaSheetDoc;
    expect(loneSheet.sheet.link).toBeNull();
    expect(loneSheet.sheet.name).toBe('Patient');
    const withMap = pasteDoc(other(), { source: project, docId: mapId }, opts());
    const r = pasteDoc(withMap.project, { source: project, docId: sheetId }, opts());
    const sheet = findDoc(r.project, r.docId!) as PersonaSheetDoc;
    expect(sheet.sheet.link).toEqual({ docId: withMap.docId, personaId: personas[0].id });
  });

  it('lets a flow go of the map and personas the project lacks', () => {
    const { project, mapId, flowId, personas } = source();
    const r = pasteDoc(other(), { source: project, docId: flowId }, opts());
    const flow = (findDoc(r.project, r.docId!) as FlowDoc).flow;
    expect(flow.source).toBeUndefined();
    expect(flow.personaId).toBeUndefined();
    expect(flow.nodes.some((n) => n.personaIds)).toBe(false);
    // With the map pasted first, its personas stay.
    const withMap = pasteDoc(other(), { source: project, docId: mapId }, opts()).project;
    const r2 = pasteDoc(withMap, { source: project, docId: flowId }, opts());
    const flow2 = (findDoc(r2.project, r2.docId!) as FlowDoc).flow;
    expect(flow2.personaId).toBe(personas[1].id);
    expect(flow2.nodes[1].personaIds).toEqual([personas[0].id]);
  });

  it('keeps the expected content written for a persona the project lacks', () => {
    const { project, sitemapId } = source();
    const r = pasteDoc(other(), { source: project, docId: sitemapId }, opts());
    const sitemap = (findDoc(r.project, r.docId!) as SitemapDoc).sitemap;
    const home = sitemap.roots[0];
    expect(home.personaIds).toBeUndefined();
    expect(home.links).toBeUndefined();
    expect(home.noteBy).toBeUndefined();
    expect(home.note).toBe('Bandeau\nSecrétaire : Agenda du jour');
    expect(sitemap.presentAs).toBeUndefined();
  });

  it('turns the personas a links page can’t find into its own', () => {
    const { project, linksId } = source();
    const target = other();
    const r = pasteDoc(target, { source: project, docId: linksId }, opts());
    const links = (findDoc(r.project, r.docId!) as PersonaLinksDoc).links;
    const live = liveNodes(r.project, links);
    expect(live.map((n) => n.info.name)).toEqual(['Patient', 'Secrétaire', 'Praticien', 'Mutuelle']);
    expect(live.every((n) => n.node.ref.kind === 'local')).toBe(true);
    expect(links.locals?.[0].color).toBe('#123456');
  });
});
