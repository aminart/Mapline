// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import * as sm from './sitemap';
import { CARD_W, GAP_X, LEVEL_GAP, MIN_CARD_H, layoutTree } from './sitemapLayout';
import { parse, serialize } from './serialize';
import { createSitemapProject } from './templates';
import { removeDoc } from './project';
import type { Screen, Sitemap } from './types';
import { packRun, planSitemapPages, type BranchArea, type SitemapPdfLayout } from '../lib/exportPdf';

const screen = (id: string, children: Screen[] = [], extra: Partial<Screen> = {}): Screen => ({ id, name: id, status: 'new', children, ...extra });

/** Home > (Shop > (List, Item), Account > Orders), and a global Login. */
function sample(): Sitemap {
  return {
    roots: [screen('home', [screen('shop', [screen('list'), screen('item')]), screen('account', [screen('orders')])])],
    globals: [screen('login')],
  };
}

const names = (list: Screen[]): unknown[] => list.map((s) => (s.children.length ? [s.id, names(s.children)] : s.id));

describe('sitemap', () => {
  it('keeps a note on the whole sitemap, read back from a file, an empty one dropped', () => {
    const m = sm.setSitemapNote(sample(), 'Périmètre : site public, hors back-office');
    expect(m.note).toBe('Périmètre : site public, hors back-office');
    // Changes to the screens keep it.
    expect(sm.removeScreen(m, 'shop').note).toBe(m.note);
    const project = createSitemapProject('fr');
    const back = parse(serialize({ ...project, docs: [{ ...project.docs[0], sitemap: m } as (typeof project.docs)[0]] }));
    expect((back.docs[0] as { sitemap: Sitemap }).sitemap.note).toBe(m.note);
    expect('note' in sm.setSitemapNote(m, ' ')).toBe(false);
  });

  it('tags a box as a modal: counted with the modals, not with the screens to plan', () => {
    let m = sm.setScreenKind(sample(), 'item', 'modal');
    expect(sm.findScreen(m, 'item')!.screen.kind).toBe('modal');
    const stats = sm.sitemapStats(m);
    expect(stats.total).toBe(6);
    expect(stats.modals).toBe(1);
    expect(stats.extras).toBe(1);
    expect(stats.extrasToDo).toBe(1);
    expect(stats.levels).toEqual([1, 2, 3]);
    m = sm.setScreenKind(m, 'item', 'screen');
    expect('kind' in sm.findScreen(m, 'item')!.screen).toBe(false);
  });

  it('keeps a note on what a screen should show, an empty one dropped', () => {
    let m = sm.setScreenNote(sample(), 'shop', 'Filtres, tri, 24 produits par page');
    expect(sm.findScreen(m, 'shop')!.screen.note).toBe('Filtres, tri, 24 produits par page');
    m = sm.setScreenNote(m, 'shop', '  ');
    expect('note' in sm.findScreen(m, 'shop')!.screen).toBe(false);
  });

  it('gives a screen a second way in, never from itself or the screen above it', () => {
    let m = sm.addAlso(sample(), 'orders', 'item');
    expect(sm.alsoFrom(m, 'orders').map((s) => s.id)).toEqual(['item']);
    expect(sm.alsoCandidates(m, 'orders').map((p) => p.screen.id)).not.toContain('account');
    expect(sm.alsoCandidates(m, 'orders').map((p) => p.screen.id)).not.toContain('item');
    expect(sm.addAlso(m, 'orders', 'orders')).toBe(m);
    // Gone with the screen it came from.
    m = sm.removeScreen(m, 'shop');
    expect('also' in sm.findScreen(m, 'orders')!.screen).toBe(false);
    m = sm.removeAlso(sm.addAlso(sample(), 'orders', 'login'), 'orders', 'login');
    expect(sm.alsoFrom(m, 'orders')).toEqual([]);
  });

  it('copies screens with the screens under them, pasted with new ids after the selected one', () => {
    const base = sm.addAlso(sm.addScreenExtra(sample(), 'list', 'modal', 'Filtres').sitemap, 'item', 'list');
    const copied = sm.copyScreens(base, ['shop', 'item']);
    // Item comes with Shop.
    expect(copied.map((s) => s.id)).toEqual(['shop']);
    const r = sm.pasteScreens(base, copied, 'account');
    const home = r.sitemap.roots[0];
    expect(home.children.map((s) => s.name)).toEqual(['shop', 'account', 'shop']);
    const pasted = home.children[2];
    expect(r.ids).toEqual([pasted.id]);
    expect(pasted.id).not.toBe('shop');
    expect(pasted.children.map((s) => s.name)).toEqual(['list', 'item']);
    // The second way follows the copy of its screen; extras get ids of their own.
    expect(pasted.children[1].also).toEqual([pasted.children[0].id]);
    expect(pasted.children[0].extras![0].id).not.toBe(base.roots[0].children[0].children[0].extras![0].id);
    // Nothing selected: at the end of the top level. Next to a global screen: global, flattened.
    expect(sm.pasteScreens(base, copied, null).sitemap.roots).toHaveLength(2);
    const g = sm.pasteScreens(base, copied, 'login').sitemap;
    expect(g.globals.map((s) => s.name)).toEqual(['login', 'shop', 'list', 'item']);
    expect(g.globals.every((s) => s.children.length === 0)).toBe(true);
  });

  it('leaves out personas and links unknown to the project pasted into', () => {
    let m = sm.toggleScreenPersona(sample(), 'shop', 'p1');
    m = sm.addScreenLink(m, 'shop', { kind: 'node', docId: 'flowA', id: 'n1' });
    const r = sm.pasteScreens(m, sm.copyScreens(m, ['shop']), null, { persona: () => false, doc: () => false });
    const pasted = sm.findScreen(r.sitemap, r.ids[0])!.screen;
    expect(pasted.personaIds).toBeUndefined();
    expect(pasted.links).toBeUndefined();
  });

  it('duplicates screens right after themselves', () => {
    const r = sm.duplicateScreens(sample(), ['list', 'orders']);
    const byName = (list: Screen[]): unknown[] => list.map((s) => (s.children.length ? [s.name, byName(s.children)] : s.name));
    expect(byName(r.sitemap.roots)).toEqual([['home', [['shop', ['list', 'list', 'item']], ['account', ['orders', 'orders']]]]]);
    expect(r.ids).toHaveLength(2);
  });

  it('presents a sitemap branch by branch, then its global screens', () => {
    expect(sm.presentParts(sample(), () => false)).toEqual([{ kind: 'branch', id: 'shop' }, { kind: 'branch', id: 'account' }, { kind: 'globals' }]);
    expect(sm.presentParts(sample(), (id) => id === 'home')).toEqual([{ kind: 'globals' }]);
    expect([...sm.branchIds(sample(), 'shop')]).toEqual(['shop', 'list', 'item']);
  });

  it('reads the new fields back from a file', () => {
    let m = sm.setScreenKind(sample(), 'item', 'modal');
    m = sm.setScreenNote(m, 'item', 'Photos, prix');
    m = sm.addAlso(m, 'item', 'orders');
    const project = createSitemapProject('fr');
    const doc = { ...project.docs[0], sitemap: m } as typeof project.docs[0];
    const back = parse(serialize({ ...project, docs: [doc] }));
    const item = sm.findScreen((back.docs[0] as { sitemap: typeof m }).sitemap, 'item')!.screen;
    expect(item).toMatchObject({ kind: 'modal', note: 'Photos, prix', also: ['orders'] });
  });

  it('counts screens by level, the global ones apart, and what is to make', () => {
    let m = sample();
    m = sm.setScreen(m, 'home', { status: 'existing' });
    m = sm.addScreenExtra(m, 'item', 'error', 'Out of stock').sitemap;
    m = sm.addScreenExtra(m, 'home', 'modal', 'Cookies').sitemap;
    const stats = sm.sitemapStats(m);
    expect(stats.levels).toEqual([1, 2, 3]);
    expect(stats.globals).toBe(1);
    expect(stats.total).toBe(7);
    expect(stats.status).toEqual({ existing: 1, new: 6, redo: 0 });
    // The modal of an existing screen is not to make.
    expect(stats.extras).toBe(2);
    expect(stats.extrasToDo).toBe(1);
  });

  it('adds a screen beside another, or under it', () => {
    const after = sm.addScreenAfter(sample(), 'shop');
    expect(after.sitemap.roots[0].children.map((s) => s.id)).toEqual(['shop', after.id, 'account']);
    const child = sm.addChildScreen(sample(), 'orders');
    expect(sm.findScreen(child.sitemap, child.id!)).toMatchObject({ depth: 3 });
    // A global screen has no children.
    expect(sm.addChildScreen(sample(), 'login').id).toBeNull();
  });

  it('removes a screen with the screens under it', () => {
    const m = sm.removeScreen(sample(), 'shop');
    expect(names(m.roots)).toEqual([['home', [['account', ['orders']]]]]);
  });

  it('moves a screen before, after or inside another, never into its own branch', () => {
    expect(names(sm.moveScreen(sample(), 'orders', 'list', 'before').roots)).toEqual([['home', [['shop', ['orders', 'list', 'item']], 'account']]]);
    expect(names(sm.moveScreen(sample(), 'account', 'item', 'inside').roots)).toEqual([['home', [['shop', ['list', ['item', [['account', ['orders']]]]]]]]]);
    expect(sm.moveScreen(sample(), 'shop', 'list', 'inside')).toEqual(sample());
  });

  it('makes a screen global, its children taking its place, and back', () => {
    let m = sm.setGlobal(sample(), 'shop', true);
    expect(m.globals.map((s) => s.id)).toEqual(['login', 'shop']);
    expect(names(m.roots)).toEqual([['home', ['list', 'item', ['account', ['orders']]]]]);
    m = sm.setGlobal(m, 'login', false);
    expect(m.globals.map((s) => s.id)).toEqual(['shop']);
    expect(sm.findScreen(m, 'login')).toMatchObject({ depth: 1, global: false });
    // Dropped next to a global screen, a screen becomes global too.
    m = sm.moveScreen(sample(), 'orders', 'login', 'after');
    expect(m.globals.map((s) => s.id)).toEqual(['login', 'orders']);
  });

  it('gives a screen the personas of the closest screen above that has some', () => {
    let m = sm.toggleScreenPersona(sample(), 'shop', 'p1');
    expect(sm.screenPersonas(m, 'item')).toMatchObject({ ids: ['p1'], from: { id: 'shop' } });
    expect(sm.screenPersonas(m, 'shop')).toMatchObject({ ids: ['p1'], from: null });
    expect(sm.screenPersonas(m, 'orders').ids).toEqual([]);
    // Changing an inherited list makes it the screen's own.
    m = sm.toggleScreenPersona(m, 'item', 'p2');
    expect(sm.screenPersonas(m, 'item')).toMatchObject({ ids: ['p1', 'p2'], from: null });
    m = sm.inheritScreenPersonas(m, 'item');
    expect(sm.screenPersonas(m, 'item').from?.id).toBe('shop');
  });

  it('links screens to flow cards and map steps, and forgets the links of a removed document', () => {
    let m = sm.addScreenLink(sample(), 'item', { kind: 'node', docId: 'flow1', id: 'n1' });
    m = sm.addScreenLink(m, 'item', { kind: 'node', docId: 'flow1', id: 'n1' });
    m = sm.addScreenLink(m, 'list', { kind: 'step', docId: 'map1', id: 's1' });
    expect(sm.findScreen(m, 'item')?.screen.links).toHaveLength(1);
    m = sm.dropLinksTo(m, 'flow1');
    expect(sm.findScreen(m, 'item')?.screen.links).toBeUndefined();
    expect(sm.findScreen(m, 'list')?.screen.links).toHaveLength(1);
  });

  it('lists the screens shown, folded branches closed', () => {
    const rows = sm.listRows(sample(), (id) => id === 'shop');
    expect(rows.map((r) => [r.screen.id, r.depth, r.global])).toEqual([
      ['home', 0, false],
      ['shop', 1, false],
      ['account', 1, false],
      ['orders', 2, false],
      ['login', 0, true],
    ]);
  });
});

describe('sitemap files', () => {
  it('round-trips a sitemap project', () => {
    const project = createSitemapProject('fr');
    const doc = project.docs[0];
    if (doc.kind !== 'sitemap') throw new Error('not a sitemap');
    let m = sample();
    m = sm.addScreenExtra(m, 'item', 'success', 'Ajouté').sitemap;
    m = sm.toggleScreenPersona(m, 'shop', 'p1');
    m = sm.addScreenLink(m, 'list', { kind: 'step', docId: 'map1', id: 's1' });
    const full = { ...project, docs: [{ ...doc, sitemap: m }] };
    expect(parse(serialize(full))).toEqual(full);
  });

  it('reads a damaged sitemap safely', () => {
    const project = createSitemapProject('en');
    const raw = JSON.parse(serialize(project));
    raw.docs[0].sitemap = {
      roots: [{ id: 'a', name: 'A', status: 'odd', children: [{ id: 'a', name: 'Same id' }], extras: [{ kind: 'nope', name: 'X' }] }],
      globals: [{ id: 'g', name: 'G', children: [{ id: 'c', name: 'Child' }] }],
    };
    const doc = parse(JSON.stringify(raw)).docs[0];
    if (doc.kind !== 'sitemap') throw new Error('not a sitemap');
    const [a] = doc.sitemap.roots;
    expect(a.status).toBe('new');
    expect(a.children[0].id).not.toBe('a');
    expect(a.extras?.[0].kind).toBe('modal');
    expect(doc.sitemap.globals[0].children).toEqual([]);
  });

  it('drops the links to a document removed from the project', () => {
    const project = createSitemapProject('fr');
    const doc = project.docs[0];
    if (doc.kind !== 'sitemap') throw new Error('not a sitemap');
    const linked = sm.addScreenLink(doc.sitemap, doc.sitemap.roots[0].id, { kind: 'node', docId: 'gone', id: 'n' });
    const withFlow = { ...project, docs: [{ ...doc, sitemap: linked }, { id: 'gone', kind: 'flow' as const, name: '', flow: { nodes: [], edges: [] } }] };
    const after = removeDoc(withFlow as never, 'gone').docs[0];
    if (after.kind !== 'sitemap') throw new Error('not a sitemap');
    expect(after.sitemap.roots[0].links).toBeUndefined();
  });
});

describe('layoutTree', () => {
  it('centres each screen over its children, a row per level', () => {
    const m = sample();
    const layout = layoutTree(m.roots, () => false, { item: 120 });
    const at = (id: string) => layout.cards.find((c) => c.id === id)!;
    expect(layout.levels.map((l) => l.height)).toEqual([MIN_CARD_H, MIN_CARD_H, 120]);
    expect(at('list').y).toBe(2 * (MIN_CARD_H + LEVEL_GAP));
    expect(at('item').x - at('list').x).toBe(CARD_W + GAP_X);
    expect(at('shop').x + CARD_W / 2).toBe((at('list').x + at('item').x + CARD_W) / 2);
    expect(at('home').x + CARD_W / 2).toBe((at('shop').x + at('account').x + CARD_W) / 2);
    // Every card of a level as tall as the row.
    expect(at('list').h).toBe(120);
    expect(layout.width).toBe(3 * CARD_W + 2 * GAP_X);
  });

  it('leaves out the screens under a folded one', () => {
    const layout = layoutTree(sample().roots, (id) => id === 'shop', {});
    expect(layout.cards.map((c) => c.id).sort()).toEqual(['account', 'home', 'orders', 'shop']);
    expect(layout.levels).toHaveLength(3);
  });

  it('gives a branch per screen of the second level, starting just above its card', () => {
    const layout = layoutTree(sample().roots, () => false, {});
    expect(layout.branches.map((b) => b.id)).toEqual(['shop', 'account']);
    const shop = layout.branches[0];
    expect(shop.x1 - shop.x0).toBe(2 * CARD_W + GAP_X);
    expect(shop.children.map((b) => b.id)).toEqual(['list', 'item']);
    expect(shop.bottom).toBeGreaterThan(2 * (MIN_CARD_H + LEVEL_GAP) + MIN_CARD_H);
    expect(shop.top).toBeGreaterThan(MIN_CARD_H + LEVEL_GAP / 2);
    expect(shop.top).toBeLessThan(MIN_CARD_H + LEVEL_GAP);
  });

  it('gives a branch per top screen when there are several', () => {
    const layout = layoutTree([screen('a', [screen('a1')]), screen('b')], () => false, {});
    expect(layout.branches.map((b) => [b.id, b.top])).toEqual([
      ['a', 0],
      ['b', 0],
    ]);
  });
});

describe('planSitemapPages', () => {
  const A4 = { w: 842, h: 595 };
  const labels = { branch: (n: string) => `Branch ${n}`, globals: 'Globals' };
  const layout = (branches: BranchArea[], globals: SitemapPdfLayout['globals'] = null): SitemapPdfLayout => ({
    width: 20000,
    height: 900,
    treeTop: 100,
    treeBottom: 700,
    railRight: 104,
    branches,
    globals,
    summary: '',
  });
  /** A screen's card on the third level, at `x`. */
  const leaf = (name: string, x: number): BranchArea => ({ name, x0: x, x1: x + CARD_W, top: 358, bottom: 448, children: [] });
  /** A branch on the second level over `children`. */
  const node = (name: string, children: BranchArea[]): BranchArea => ({
    name,
    x0: children[0].x0,
    x1: children[children.length - 1].x1,
    top: 230,
    bottom: Math.max(...children.map((c) => c.bottom)),
    children,
  });
  const row = (prefix: string, n: number, from: number) => Array.from({ length: n }, (_, i) => leaf(`${prefix}${i + 1}`, from + i * (CARD_W + GAP_X)));

  it('puts each branch on its page, the level column on its left, then the global screens', () => {
    const pages = planSitemapPages(layout([node('Shop', row('s', 2, 200)), node('Account', row('a', 3, 620))], { top: 720, bottom: 880 }), A4, labels);
    expect(pages.map((p) => p.label)).toEqual(['Branch Shop', 'Branch Account', 'Globals']);
    expect(pages[0].parts[0]).toEqual({ x0: 0, x1: 104 });
    // From just above the branch's card to under its lowest card.
    expect(pages[0]).toMatchObject({ top: 230, bottom: 448 });
    expect(pages[0].k).toBeLessThanOrEqual(1);
    expect(pages[2]).toMatchObject({ top: 720, bottom: 880 });
  });

  it('scales a wide branch down to fit whole, down to 60 %', () => {
    const [page] = planSitemapPages(layout([node('Shop', row('s', 5, 200))]), A4, labels);
    const w = page.parts.reduce((s, p) => s + p.x1 - p.x0, 0);
    expect(w * page.k).toBeLessThanOrEqual(A4.w);
    expect(page.k).toBeGreaterThanOrEqual(0.45);
  });

  it('shows a branch too wide for 60 % by groups of its sub-branches, its path in the title, no card cut', () => {
    const kids = row('s', 20, 200);
    const pages = planSitemapPages(layout([node('Shop', kids)]), A4, labels);
    expect(pages.length).toBeGreaterThan(1);
    for (const p of pages) {
      expect(p.k).toBeGreaterThanOrEqual(0.45);
      expect(p.label).toMatch(/^Branch Shop › s\d+( … s\d+)?$/);
      expect(p.top).toBe(358);
    }
    // Every card on exactly one page, whole.
    for (const c of kids) {
      const on = pages.filter((p) => p.parts[1].x0 <= c.x0 && p.parts[1].x1 >= c.x1);
      expect(on, c.name).toHaveLength(1);
    }
  });

  it('fills the pages of a row about evenly', () => {
    const pages = packRun([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], (g) => g.length <= 8);
    expect(pages.map((g) => g.length)).toEqual([6, 6]);
    expect(pages.flat()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    // Uneven sizes: back to packing in order when an even split would not fit.
    expect(packRun([5, 5, 1, 1], (g) => g.reduce((a, b) => a + b, 0) <= 7)).toEqual([[5], [5, 1, 1]]);
  });

  it('goes down as many levels as it takes', () => {
    const wide = node('Products', row('p', 20, 200));
    const pages = planSitemapPages(layout([{ ...node('Shop', [wide]), top: 100 }]), A4, labels);
    expect(pages.every((p) => p.label.startsWith('Branch Shop › Products › p'))).toBe(true);
  });

  it('keeps a branch within the picture', () => {
    const [page] = planSitemapPages(layout([leaf('Edge', 19900)]), A4, labels);
    expect(page.parts[1].x1).toBeLessThanOrEqual(20000);
  });
});
