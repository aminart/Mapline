#!/usr/bin/env node
// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * Converts a draw.io diagram (.drawio, .xml, or .drawio.svg) into a .mapline
 * project, outside the app: each page becomes a flow, a sitemap, or both.
 * No dependency beyond Node 20. See scripts/drawio-to-mapline.md.
 *
 *   node scripts/drawio-to-mapline.mjs diagram.drawio [--as flow|sitemap|both] [-o out.mapline] [--no-colors]
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// XML: a small reader, enough for draw.io files (elements, attributes, text).

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Parses XML into { name, attrs, children, text } elements; the root element is returned. */
export function parseXml(xml) {
  const root = { name: '#document', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) {
      if (stack.length > 1) stack.pop();
    } else if (m[3]) {
      const attrs = {};
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decodeEntities(a[2] ?? a[3] ?? '');
      const el = { name: m[3], attrs, children: [], text: '' };
      top.children.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6]) top.text += decodeEntities(m[6]);
  }
  return root.children.find((c) => c.name !== '#text') ?? root;
}

const findAll = (el, name, out = []) => {
  for (const c of el.children) {
    if (c.name === name) out.push(c);
    else findAll(c, name, out);
  }
  return out;
};

// ---------------------------------------------------------------------------
// draw.io: pages and cells.

/** A diagram page's content, inflated when draw.io compressed it (deflate + base64 + URI encoding). */
function inflatePage(text) {
  const data = text.trim();
  if (!data) return null;
  if (data.startsWith('<')) return parseXml(data);
  const raw = inflateRawSync(Buffer.from(data, 'base64')).toString('utf8');
  let xml;
  try {
    xml = decodeURIComponent(raw);
  } catch {
    xml = raw;
  }
  return parseXml(xml);
}

/** The pages of a draw.io file: { name, model } with model the mxGraphModel element. */
export function readPages(text) {
  let root = parseXml(text);
  // A .drawio.svg holds the whole draw.io file in its `content` attribute.
  if (root.name === 'svg') {
    if (!root.attrs.content) throw new Error('Ce SVG ne contient pas de diagramme draw.io (attribut « content » absent).');
    const content = root.attrs.content.trim();
    root = content.startsWith('<') ? parseXml(content) : parseXml(Buffer.from(content, 'base64').toString('utf8'));
  }
  if (root.name === 'mxGraphModel') return [{ name: '', model: root }];
  if (root.name !== 'mxfile') throw new Error(`Fichier non reconnu : <${root.name}> au lieu de <mxfile> ou <mxGraphModel>.`);
  return findAll(root, 'diagram').map((d, i) => {
    const inner = d.children.find((c) => c.name === 'mxGraphModel');
    const model = inner ?? inflatePage(d.text);
    return { name: d.attrs.name ?? `Page ${i + 1}`, model: model && model.name === 'mxGraphModel' ? model : null };
  });
}

/** draw.io style string → { shape, keys }: "rhombus;whiteSpace=wrap;fillColor=#fff" */
export function parseStyle(style = '') {
  const keys = {};
  let shape = '';
  for (const part of style.split(';')) {
    if (!part) continue;
    const i = part.indexOf('=');
    if (i < 0) {
      if (!shape) shape = part;
      keys[part] = '1';
    } else keys[part.slice(0, i)] = part.slice(i + 1);
  }
  return { shape: keys.shape ?? shape, base: shape, keys };
}

/** A label as plain text: draw.io labels are often HTML. */
export function labelText(value = '', html = false) {
  let s = value;
  if (html || /<[a-z][\s\S]*>/i.test(s)) {
    s = s
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(div|p|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, '');
    s = decodeEntities(s);
  }
  return s
    .replace(/ /g, ' ')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Cells of a page: draw.io may wrap a cell in <UserObject> or <object> carrying its id and label. */
function cellsOf(model) {
  const rootEl = model.children.find((c) => c.name === 'root');
  if (!rootEl) return [];
  return rootEl.children.flatMap((el) => {
    let attrs = el.attrs;
    let cellEl = el;
    if (el.name === 'UserObject' || el.name === 'object') {
      cellEl = el.children.find((c) => c.name === 'mxCell');
      if (!cellEl) return [];
      attrs = { ...cellEl.attrs, id: el.attrs.id, value: el.attrs.label ?? '' };
    } else if (el.name !== 'mxCell') return [];
    const g = cellEl.children.find((c) => c.name === 'mxGeometry');
    const n = (k) => (g && g.attrs[k] !== undefined ? Number(g.attrs[k]) || 0 : 0);
    const point = (as) => {
      const p = g?.children.find((c) => c.name === 'mxPoint' && c.attrs.as === as);
      return p ? { x: Number(p.attrs.x) || 0, y: Number(p.attrs.y) || 0 } : undefined;
    };
    return [
      {
        id: attrs.id,
        value: attrs.value ?? '',
        style: parseStyle(attrs.style),
        vertex: attrs.vertex === '1',
        edge: attrs.edge === '1',
        parent: attrs.parent,
        source: attrs.source,
        target: attrs.target,
        geo: { x: n('x'), y: n('y'), w: n('width'), h: n('height'), relative: g?.attrs.relative === '1', sourcePoint: point('sourcePoint'), targetPoint: point('targetPoint') },
      },
    ];
  });
}

const CHOICE_SHAPES = /^(rhombus|mxgraph\.flowchart\.decision)$/;
const TERMINAL_SHAPES = /^(ellipse|doubleEllipse|mxgraph\.flowchart\.(terminator|start_1|start_2|on-page_reference)|mxgraph\.bpmn\.(event|shape))$/;
const START_TEXT = /^(d[ée]but|d[ée]part|start|begin|entr[ée]e)$/i;
const END_TEXT = /^(fin|end|stop|sortie|exit|termin[ée])$/i;

/** A shape that holds other shapes (a lane, a group, a frame), or floats as a caption. */
const isContainer = (c, hasChildren) => c.style.keys.swimlane === '1' || c.style.base === 'swimlane' || c.style.base === 'group' || (hasChildren && c.style.keys.container === '1');
const isCaption = (c) => c.style.base === 'text' || c.style.base === 'label' || (c.style.keys.strokeColor === 'none' && (c.style.keys.fillColor === 'none' || c.style.keys.fillColor === undefined) && c.style.base !== 'ellipse');

/**
 * A page read as a graph: its shapes (with absolute centres) and its arrows,
 * with what was left out, for the summary.
 */
export function pageGraph(model) {
  const cells = cellsOf(model);
  const byId = new Map(cells.map((c) => [c.id, c]));
  // Layers are the root's children: cell "0" and the cells whose parent is it.
  const rootId = cells.find((c) => c.parent === undefined)?.id;
  const isLayer = (c) => c && !c.vertex && !c.edge && (c.parent === undefined || c.parent === rootId);

  const absolute = (c, seen = new Set()) => {
    const p = byId.get(c.parent);
    if (!p || isLayer(p) || !p.vertex || seen.has(p.id)) return { x: c.geo.x, y: c.geo.y };
    seen.add(p.id);
    const o = absolute(p, seen);
    return { x: o.x + c.geo.x, y: o.y + c.geo.y };
  };

  const edges = cells.filter((c) => c.edge);
  const edgeIds = new Set(edges.map((e) => e.id));
  const parents = new Set(cells.filter((c) => c.vertex && !edgeIds.has(c.parent)).map((c) => c.parent));
  const shapes = cells.filter((c) => c.vertex && !edgeIds.has(c.parent) && !isContainer(c, parents.has(c.id)) && !isCaption(c));
  // An arrow drawn up to a shape without being glued to it: the shape under its end.
  const under = (pt, parentId) => {
    if (!pt) return undefined;
    const p = byId.get(parentId);
    const o = p && p.vertex ? absolute(p) : { x: 0, y: 0 };
    const x = pt.x + o.x;
    const y = pt.y + o.y;
    const m = 12;
    let best;
    for (const c of shapes) {
      const a = absolute(c);
      if (x >= a.x - m && x <= a.x + c.geo.w + m && y >= a.y - m && y <= a.y + c.geo.h + m && (!best || c.geo.w * c.geo.h < best.geo.w * best.geo.h)) best = c;
    }
    return best?.id;
  };
  for (const e of edges) {
    e.source ??= under(e.geo.sourcePoint, e.parent);
    e.target ??= under(e.geo.targetPoint, e.parent);
  }
  const connected = new Set(edges.flatMap((e) => [e.source, e.target]));
  // Text on an arrow is a vertex whose parent is that arrow.
  const edgeLabels = new Map();
  const skipped = [];
  const nodes = [];
  for (const c of cells) {
    if (!c.vertex) continue;
    if (edgeIds.has(c.parent)) {
      const t = labelText(c.value, c.style.keys.html === '1');
      if (t) edgeLabels.set(c.parent, [edgeLabels.get(c.parent), t].filter(Boolean).join(' '));
      continue;
    }
    const text = labelText(c.value, c.style.keys.html === '1');
    const container = isContainer(c, parents.has(c.id));
    if (!connected.has(c.id) && (container || isCaption(c) || (!text && c.style.shape !== 'rhombus'))) {
      if (text) skipped.push(text.split('\n')[0]);
      continue;
    }
    const pos = absolute(c);
    nodes.push({ id: c.id, text, style: c.style, x: pos.x, y: pos.y, w: c.geo.w || 120, h: c.geo.h || 60, cx: pos.x + (c.geo.w || 120) / 2, cy: pos.y + (c.geo.h || 60) / 2 });
  }
  const ids = new Set(nodes.map((n) => n.id));
  let dangling = 0;
  const links = [];
  for (const e of edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) {
      dangling++;
      continue;
    }
    const label = [labelText(e.value, e.style.keys.html === '1'), edgeLabels.get(e.id)].filter(Boolean).join(' ');
    links.push({ id: e.id, from: e.source, to: e.target, label, style: e.style });
  }
  return { nodes, links, skipped, dangling };
}

// ---------------------------------------------------------------------------
// Mapline documents.

const uid = () => Math.random().toString(36).slice(2, 10);

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** Groups values into bands: a new band starts when a value is more than `tol` past the band's first one. */
function bands(values, tol) {
  const order = [...new Set(values)].sort((a, b) => a - b);
  const band = new Map();
  let index = -1;
  let start = -Infinity;
  for (const v of order) {
    if (v - start > tol) {
      index++;
      start = v;
    }
    band.set(v, index);
  }
  return band;
}

/** #RGB or #RRGGBB → #RRGGBB; anything else (none, default, gradients) → undefined. */
export function hexColor(v) {
  if (typeof v !== 'string') return undefined;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim());
  if (!m) return undefined;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${h.toUpperCase()}`;
}

/** Relative luminance of #RRGGBB, from 0 (black) to 1 (white). */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** A colour drawn on a white card or page, kept only if it shows there (diagrams drawn on a dark page use white lines and text). */
const visibleOnWhite = (hex) => (hex && luminance(hex) < 0.8 ? hex : undefined);

/** The side an arrow leaves or enters by, when draw.io pinned it to an edge of the shape. */
function sideOf(x, y) {
  if (x === undefined || y === undefined) return undefined;
  const fx = Number(x);
  const fy = Number(y);
  if (fx === 0) return 'left';
  if (fx === 1) return 'right';
  if (fy === 0) return 'top';
  if (fy === 1) return 'bottom';
  return undefined;
}

function nodeKind(n, incoming, outgoing) {
  if (CHOICE_SHAPES.test(n.style.shape) || CHOICE_SHAPES.test(n.style.base)) return 'choice';
  const firstLine = n.text.split('\n')[0];
  if (START_TEXT.test(firstLine)) return 'start';
  if (END_TEXT.test(firstLine)) return 'end';
  const roundPill = n.style.keys.rounded === '1' && Number(n.style.keys.arcSize ?? 0) >= 40;
  if (TERMINAL_SHAPES.test(n.style.shape) || TERMINAL_SHAPES.test(n.style.base) || roundPill) {
    if (!incoming && outgoing) return 'start';
    if (incoming && !outgoing) return 'end';
    if (!incoming && !outgoing) return 'start';
  }
  return 'activity';
}

/** A page as a Mapline flow: shapes laid on the grid in the order draw.io shows them. */
export function toFlow(graph, { colors = true } = {}) {
  const { nodes, links } = graph;
  const incoming = new Set(links.map((l) => l.to));
  const outgoing = new Set(links.map((l) => l.from));
  const colTol = Math.max(30, median(nodes.map((n) => n.w)) * 0.5);
  const rowTol = Math.max(20, median(nodes.map((n) => n.h)) * 0.5);
  const colOf = bands(nodes.map((n) => n.cx), colTol);
  const rowOf = bands(nodes.map((n) => n.cy), rowTol);
  const placed = nodes.map((n) => ({ src: n, col: colOf.get(n.cx), row: rowOf.get(n.cy) }));

  // Two shapes in one cell: extra columns are opened next to it, from the right so indexes hold.
  const cells = new Map();
  for (const p of placed) {
    const key = `${p.col}:${p.row}`;
    cells.set(key, [...(cells.get(key) ?? []), p]);
  }
  const crowded = [...cells.values()].filter((g) => g.length > 1).sort((a, b) => b[0].col - a[0].col);
  for (const group of crowded) {
    const col = group[0].col;
    const extra = group.length - 1;
    for (const p of placed) if (p.col > col) p.col += extra;
    group.sort((a, b) => a.src.cx - b.src.cx).forEach((p, i) => (p.col = col + i));
  }

  const ids = new Map(nodes.map((n) => [n.id, uid()]));
  const styles = {};
  const flowNodes = placed.map(({ src, col, row }) => {
    const kind = nodeKind(src, incoming.has(src.id), outgoing.has(src.id));
    const id = ids.get(src.id);
    if (colors) {
      const k = src.style.keys;
      const s = {};
      const bg = hexColor(k.fillColor);
      const bc = hexColor(k.strokeColor);
      const color = hexColor(k.fontColor);
      const onWhite = !bg || luminance(bg) > 0.6;
      if (bg && bg !== '#FFFFFF') s.bg = bg;
      if (bc && bc !== '#000000' && (!onWhite || visibleOnWhite(bc))) s.bc = bc;
      if (color && color !== '#000000' && (!onWhite || visibleOnWhite(color))) s.color = color;
      if (k.fontStyle && Number(k.fontStyle) & 1) s.weight = 700;
      if (Object.keys(s).length) styles[`node:${id}`] = s;
    }
    const text = src.text || (kind === 'start' ? 'Début' : kind === 'end' ? 'Fin' : '');
    return { id, kind, col, row, text };
  });

  const seen = new Set();
  const flowLinks = [];
  for (const l of links) {
    const from = ids.get(l.from);
    const to = ids.get(l.to);
    const key = `${from}>${to}`;
    if (from === to || seen.has(key)) continue;
    seen.add(key);
    const k = l.style.keys;
    const link = { id: uid(), from, to };
    if (l.label) link.label = l.label;
    if (k.dashed === '1') link.style = /^\s*[0-2](\s+[0-4])?\s*$/.test(k.dashPattern ?? '') ? 'dotted' : 'dashed';
    const color = colors ? visibleOnWhite(hexColor(k.strokeColor)) : undefined;
    if (color && color !== '#000000') link.color = color;
    const fromSide = sideOf(k.exitX, k.exitY);
    const toSide = sideOf(k.entryX, k.entryY);
    if (fromSide) link.fromSide = fromSide;
    if (toSide) link.toSide = toSide;
    // An arrow drawn backwards (only a start arrow) goes the other way.
    if ((k.endArrow === 'none' || k.endArrow === '') && k.startArrow && k.startArrow !== 'none') {
      [link.from, link.to] = [link.to, link.from];
      [link.fromSide, link.toSide] = [link.toSide, link.fromSide];
      if (!link.fromSide) delete link.fromSide;
      if (!link.toSide) delete link.toSide;
    }
    flowLinks.push(link);
  }
  return { nodes: flowNodes, links: flowLinks, styles };
}

/**
 * A page as a Mapline sitemap: each line goes from a screen to a screen under
 * it, in the direction it was drawn (with or without an arrow head), unless
 * only its start has a head. Shapes with no line at all are global screens; a
 * screen reached twice stays under its first parent.
 */
export function toSitemap(graph) {
  const { nodes, links } = graph;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const vertical = links.reduce((acc, l) => acc + Math.abs(byId.get(l.to).cy - byId.get(l.from).cy) - Math.abs(byId.get(l.to).cx - byId.get(l.from).cx), 0) >= 0;
  const before = (a, b) => (vertical ? a.cy - b.cy || a.cx - b.cx : a.cx - b.cx || a.cy - b.cy);
  const children = new Map(nodes.map((n) => [n.id, []]));
  const hasParent = new Set();
  for (const l of links) {
    let from = l.from;
    let to = l.to;
    const k = l.style.keys;
    if (k.endArrow === 'none' && k.startArrow && k.startArrow !== 'none') [from, to] = [to, from];
    if (from === to) continue;
    children.get(from).push(to);
    hasParent.add(to);
  }
  const linked = new Set(links.flatMap((l) => [l.from, l.to]));
  const order = (list) => [...list].sort((a, b) => (vertical ? a.cx - b.cx || a.cy - b.cy : a.cy - b.cy || a.cx - b.cx));
  const visited = new Set();
  // A screen reached twice is kept under its first parent only.
  const build = (n) => {
    visited.add(n.id);
    const out = { id: uid(), name: n.text, status: 'new', children: [] };
    for (const c of order(children.get(n.id).map((id) => byId.get(id)))) {
      if (visited.has(c.id)) continue;
      out.children.push(build(c));
    }
    return out;
  };
  const roots = [];
  const candidates = [...nodes].filter((n) => linked.has(n.id)).sort(before);
  for (const n of candidates.filter((n) => !hasParent.has(n.id))) if (!visited.has(n.id)) roots.push(build(n));
  // Loops with no top: the highest shape left starts a tree.
  for (const n of candidates) if (!visited.has(n.id)) roots.push(build(n));
  const globals = order(nodes.filter((n) => !linked.has(n.id))).map((n) => ({ id: uid(), name: n.text, status: 'new', children: [] }));
  return { roots, globals };
}

const count = (screens) => screens.reduce((s, x) => s + 1 + count(x.children), 0);

/** A whole draw.io file as a Mapline project; `report` lists what each page gave. */
export function convert(text, { as = 'flow', title = '', colors = true } = {}) {
  const pages = readPages(text);
  const docs = [];
  const report = [];
  const many = pages.length > 1;
  pages.forEach((page, i) => {
    const name = page.name || (many ? `Page ${i + 1}` : '');
    if (!page.model) {
      report.push(`Page « ${name} » : illisible, ignorée.`);
      return;
    }
    const graph = pageGraph(page.model);
    if (graph.nodes.length === 0) {
      report.push(`Page « ${name} » : aucune forme, ignorée.`);
      return;
    }
    const notes = [];
    if (graph.dangling) notes.push(`${graph.dangling} flèche(s) sans forme à un bout ignorée(s)`);
    if (graph.skipped.length) notes.push(`textes seuls ou conteneurs ignorés : ${graph.skipped.slice(0, 5).map((s) => `« ${s} »`).join(', ')}${graph.skipped.length > 5 ? '…' : ''}`);
    const suffix = notes.length ? ` (${notes.join(' ; ')})` : '';
    if (as === 'flow' || as === 'both') {
      const flow = toFlow(graph, { colors });
      docs.push({ id: uid(), kind: 'flow', name, flow });
      report.push(`Page « ${name || 'unique'} » → Flow : ${flow.nodes.length} cartes, ${flow.links.length} flèches${suffix}.`);
    }
    if (as === 'sitemap' || as === 'both') {
      const sitemap = toSitemap(graph);
      docs.push({ id: uid(), kind: 'sitemap', name, sitemap });
      report.push(`Page « ${name || 'unique'} » → Arborescence : ${count(sitemap.roots)} écrans dans l'arbre, ${sitemap.globals.length} écran(s) global(aux)${suffix}.`);
    }
  });
  if (docs.length === 0) throw new Error('Aucune page avec des formes : rien à convertir.');
  return { project: { version: 2, title, docs }, report };
}

// ---------------------------------------------------------------------------
// Command line.

const USAGE = `Usage : node scripts/drawio-to-mapline.mjs <fichier.drawio> [options]

  --as flow|sitemap|both   Type de document produit par page (défaut : flow)
                           sitemap = Arborescence ; both = un Flow et une Arborescence
  -o, --out <fichier>      Fichier .mapline à écrire (défaut : à côté du fichier d'origine)
  --no-colors              Ignore les couleurs de draw.io (fond, bordure, texte, flèches)
  -h, --help               Affiche cette aide`;

function main(argv) {
  const args = { as: 'flow', colors: true, out: null, input: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') {
      console.log(USAGE);
      return 0;
    } else if (a === '--as') args.as = argv[++i];
    else if (a.startsWith('--as=')) args.as = a.slice(5);
    else if (a === '-o' || a === '--out') args.out = argv[++i];
    else if (a === '--no-colors') args.colors = false;
    else if (!args.input) args.input = a;
    else {
      console.error(`Argument inattendu : ${a}\n\n${USAGE}`);
      return 1;
    }
  }
  if (!args.input) {
    console.error(USAGE);
    return 1;
  }
  if (!['flow', 'sitemap', 'both'].includes(args.as)) {
    console.error(`--as attend flow, sitemap ou both (reçu : ${args.as}).`);
    return 1;
  }
  const input = resolve(args.input);
  const name = basename(input).replace(/(\.drawio)?\.(drawio|xml|svg)$/i, '') || basename(input, extname(input));
  const out = resolve(args.out ?? input.replace(/(\.drawio)?\.(drawio|xml|svg)$/i, '') + '.mapline');
  try {
    const { project, report } = convert(readFileSync(input, 'utf8'), { as: args.as, title: name, colors: args.colors });
    writeFileSync(out, JSON.stringify(project, null, 2));
    for (const line of report) console.log(line);
    console.log(`Écrit : ${out}`);
    return 0;
  } catch (e) {
    console.error(`Conversion impossible : ${e.message}`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
