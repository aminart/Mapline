// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain Node script, without types.
import { convert, labelText } from './drawio-to-mapline.mjs';
import { parse, serialize } from '../src/model/serialize';
import type { FlowDoc, Screen, SitemapDoc } from '../src/model/types';

const vertex = (id: string, value: string, style: string, x: number, y: number, w = 120, h = 60, parent = '1') =>
  `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="${parent}"><mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/></mxCell>`;
const edge = (id: string, s: string, t: string, value = '', style = 'html=1;') =>
  `<mxCell id="${id}" value="${value}" style="${style}" edge="1" parent="1" source="${s}" target="${t}"><mxGeometry relative="1" as="geometry"/></mxCell>`;
const model = (cells: string[]) => `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel>`;
const file = (pages: [string, string][], compress = false) =>
  `<mxfile>${pages.map(([name, m]) => `<diagram name="${name}">${compress ? deflateRawSync(Buffer.from(encodeURIComponent(m))).toString('base64') : m}</diagram>`).join('')}</mxfile>`;

const flowchart = model([
  vertex('s', 'Start', 'ellipse;html=1;', 30, 0, 80, 40),
  vertex('a', 'Ouvre&lt;br&gt;l&amp;#39;app', 'rounded=1;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;', 10, 100),
  vertex('d', 'OK ?', 'rhombus;html=1;', 20, 200, 100, 80),
  vertex('y', 'Continue', 'rounded=1;html=1;', -100, 320),
  vertex('n', 'Recommence', 'rounded=1;html=1;', 140, 320),
  vertex('e', '', 'shape=mxgraph.flowchart.terminator;html=1;', 30, 440, 80, 40),
  vertex('t', 'Légende', 'text;html=1;strokeColor=none;fillColor=none;', 400, 0),
  edge('1a', 's', 'a'),
  edge('1b', 'a', 'd'),
  edge('1c', 'd', 'y', 'Oui', 'html=1;exitX=0;exitY=0.5;'),
  edge('1d', 'd', 'n', '', 'html=1;dashed=1;strokeColor=#b85450;'),
  `<mxCell id="lbl" value="Non" style="edgeLabel;html=1;" vertex="1" parent="1d"><mxGeometry relative="1" as="geometry"/></mxCell>`,
  edge('1e', 'y', 'e'),
  edge('1f', 'n', 'a'),
  edge('1g', 'y', 'ghost'),
]);

describe('drawio-to-mapline', () => {
  it('turns a compressed flowchart into a flow the app opens unchanged', () => {
    const { project, report } = convert(file([['Parcours', flowchart]], true), { title: 'Test' });
    const reopened = parse(serialize(project));
    expect(reopened).toEqual(project);
    const flow = (reopened.docs[0] as FlowDoc).flow;
    const byText = (t: string) => flow.nodes.find((n) => n.text === t)!;
    expect(flow.nodes.map((n) => n.kind).sort()).toEqual(['activity', 'activity', 'activity', 'choice', 'end', 'start']);
    expect(byText("Ouvre\nl'app")).toMatchObject({ col: 1, row: 1 });
    expect(byText('Continue')).toMatchObject({ col: 0, row: 3 });
    expect(byText('Recommence')).toMatchObject({ col: 2, row: 3 });
    expect(byText('Fin').kind).toBe('end');
    expect(flow.links).toHaveLength(6);
    expect(flow.links.find((l) => l.label === 'Oui')).toMatchObject({ fromSide: 'left' });
    expect(flow.links.find((l) => l.label === 'Non')).toMatchObject({ style: 'dashed', color: '#B85450' });
    expect(flow.styles[`node:${byText("Ouvre\nl'app").id}`]).toEqual({ bg: '#DAE8FC', bc: '#6C8EBF' });
    expect(report[0]).toContain('1 flèche(s) sans forme');
    expect(report[0]).toContain('« Légende »');
  });

  it('drops white lines and text that would vanish on a white card', () => {
    const m = model([
      vertex('a', 'A', 'html=1;fillColor=none;strokeColor=#FFFFFF;fontColor=#ffffff;', 0, 0),
      vertex('b', 'B', 'html=1;fillColor=#1A1A2E;strokeColor=#FFFFFF;fontColor=#FFFFFF;', 0, 200),
      edge('x', 'a', 'b', '', 'html=1;strokeColor=#FFFFFF;'),
    ]);
    const flow = (convert(m).project.docs[0] as FlowDoc).flow;
    expect(Object.values(flow.styles)).toEqual([{ bg: '#1A1A2E', bc: '#FFFFFF', color: '#FFFFFF' }]);
    expect(flow.links[0].color).toBeUndefined();
  });

  it('opens a new column when two shapes fall in one cell', () => {
    const m = model([vertex('a', 'A', 'html=1;', 0, 0), vertex('b', 'B', 'html=1;', 30, 10), vertex('c', 'C', 'html=1;', 200, 100), edge('x', 'a', 'c'), edge('y', 'b', 'c')]);
    const flow = (convert(file([['P', m]])).project.docs[0] as FlowDoc).flow;
    expect(flow.nodes.map((n) => [n.text, n.col, n.row])).toEqual([['A', 0, 0], ['B', 1, 0], ['C', 2, 1]]);
    expect((parse(serialize(convert(file([['P', m]])).project)).docs[0] as FlowDoc).flow.nodes).toHaveLength(3);
  });

  it('reads UserObject cells, bare graph models and .drawio.svg files', () => {
    const m = model([`<UserObject id="u" label="Écran &lt;b&gt;1&lt;/b&gt;"><mxCell style="html=1;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="100" height="40" as="geometry"/></mxCell></UserObject>`]);
    expect((convert(m).project.docs[0] as FlowDoc).flow.nodes[0].text).toBe('Écran 1');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" content="${file([['P', m]]).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')}"><g/></svg>`;
    expect((convert(svg).project.docs[0] as FlowDoc).flow.nodes[0].text).toBe('Écran 1');
  });

  it('makes a sitemap: lines go the way they were drawn, lone shapes are global', () => {
    const line = 'endArrow=none;html=1;';
    const m = model([
      vertex('h', 'Accueil', 'html=1;', 200, 0),
      vertex('a', 'Compte', 'html=1;', 300, 100),
      vertex('b', 'Catalogue', 'html=1;', 100, 100),
      vertex('b1', 'Produit', 'html=1;', 100, 200),
      vertex('g', 'Mentions légales', 'html=1;', 600, 0),
      edge('1x', 'h', 'a', '', line),
      edge('1y', 'b', 'h', '', 'endArrow=none;startArrow=classic;html=1;'),
      edge('1z', 'b', 'b1'),
      edge('1w', 'a', 'b1'),
    ]);
    const { project } = convert(file([['Site', m]]), { as: 'both' });
    expect(project.docs.map((d: { kind: string }) => d.kind)).toEqual(['flow', 'sitemap']);
    const sitemap = (parse(serialize(project)).docs[1] as SitemapDoc).sitemap;
    const tree = (s: Screen): unknown => (s.children.length ? { [s.name]: s.children.map(tree) } : s.name);
    expect(sitemap.roots.map(tree)).toEqual([{ Accueil: [{ Catalogue: ['Produit'] }, 'Compte'] }]);
    expect(sitemap.globals.map((s) => s.name)).toEqual(['Mentions légales']);
  });

  it('keeps line breaks and drops markup from labels', () => {
    expect(labelText('<div>Un&nbsp;<b>deux</b></div><div>trois</div>', true)).toBe('Un deux\ntrois');
  });
});
