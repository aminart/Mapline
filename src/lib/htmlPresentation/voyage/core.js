// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// The dynamic HTML presentation, "the journey": its texts, its data and what every part draws with.
// The files of this folder are put end to end, in the order of exportHtml.ts, into one module script of
// the page: they share one scope. All texts are set as text, never HTML.

const $ = (id) => document.getElementById(id);
const data = JSON.parse($('mapline-data').textContent);
const { strings, lang, people: P, docs: DOCS } = data;
const cv = $('cv');
const g = cv.getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => ((t = clamp(t)), t * t * (3 - 2 * t));

/* ---------- Texts ---------- */

/** The page's text `key`, its {holes} filled. */
const msg = (key, vars) => (strings[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
/** "one|several", the right one for `n`; French has no plural for zero. */
const count = (key, n) => {
  const [one, many] = (strings[key] ?? key).split('|');
  return (n === 1 || (n === 0 && lang === 'fr') ? one : many).replace('{n}', String(n));
};
const list = (a) => new Intl.ListFormat(lang).format(a);
/** Inside a sentence: "Réserve" → "réserve", "RDV" stays. */
const lower = (text) => (/^.\p{Lu}/u.test(text) ? text : text[0].toLowerCase() + text.slice(1));
const flatText = (text) => text.replace(/\s+/g, ' ').trim();

/* ---------- What the project holds ---------- */

const FLOWS = Object.fromEntries(DOCS.flatMap((d, i) => (d.kind === 'flow' && d.cards.length ? [[i, tidyFlow(d)]] : [])));
const SITES = DOCS.filter((d) => d.kind === 'site' && (d.roots.length || d.globals.length));
const SHEETS = DOCS.filter((d) => d.kind === 'sheet');
const TIES = DOCS.flatMap((d) => (d.kind === 'links' ? d.ties : []));
/** A map is worth travelling as soon as it says something. */
const MAPS = DOCS.filter((d) => d.kind === 'map' && d.steps.length && (d.cards.length || d.rows.length || d.steps.some((s) => s.scene))).map(readMap);

/** Arrows between cards that are there, once each; a text for every card. */
function tidyFlow(f) {
  const ids = new Set(f.cards.map((c) => c.id));
  const once = new Set();
  const links = f.links.filter((l) => {
    const key = `${l.from}>${l.to}`;
    if (l.from === l.to || !ids.has(l.from) || !ids.has(l.to) || once.has(key)) return false;
    return once.add(key);
  });
  const text = (c) => flatText(c.text) || msg(c.kind === 'start' ? 'start' : c.kind === 'end' ? 'end' : 'untitled');
  return { ...f, links, cards: f.cards.map((c) => ({ ...c, text: text(c) })) };
}

/** A map, and what is worked out from it once: `says[step][person]` and the like. */
function readMap(m) {
  const M = { ...m, cards: m.cards.map((c) => ({ ...c, text: flatText(c.text) })) };
  const STEPS = m.steps.map((s, i) => ({ ...s, title: flatText(s.title) || msg('step', { n: i + 1 }) }));
  M.phases = m.phases.filter((f) => f.to >= f.from).map((f, i) => ({ ...f, title: flatText(f.title) || msg('phase', { n: i + 1 }) }));
  const cards = STEPS.map((_, s) => P.map((_, p) => M.cards.filter((c) => c.step === s && c.person === p)));
  const cardAt = new Map(M.cards.map((c) => [c.id, c]));
  return {
    M,
    STEPS,
    /** Its personas, top to bottom; one without any card, pain or need has no path to follow. */
    ROWS: m.people.filter((p) => M.cards.some((c) => c.person === p) || M.needs[p]),
    /** What each one does at each step, in one sentence: "or" between two possibilities, "then" between two moments. */
    says: cards.map((of) =>
      of.map((c) => (c.length ? c.map((q, i) => (i ? msg(q.slot === c[i - 1].slot ? 'orText' : 'thenText') + lower(q.text) : q.text)).join('') : null)),
    ),
    firsts: cards.map((of) => of.map((c) => c[0]?.text ?? '')),
    /** The same in pieces, to write it large with its markers. */
    bits: cards.map((of) => of.map((c) => c.map((q, i) => ({ op: !i ? '' : q.slot === c[i - 1].slot ? 'or' : 'then', text: q.text })))),
    /** The free rows of the map (tools, channels…): one cell per step. */
    rows: M.rows.map((q) => ({ title: flatText(q.title), cells: Object.fromEntries(Object.entries(q.cells).map(([s, text]) => [s, flatText(text)])) })),
    /** Who hands over to whom. */
    hands: M.links.map((l) => ({ a: cardAt.get(l.from), b: cardAt.get(l.to), label: flatText(l.label) }))
      // From one step to the next of one's own path, the ribbon is the arrow: only its words are left to say.
      .filter((l) => l.a && l.b && (l.a.person !== l.b.person || (l.label && l.a.step !== l.b.step))),
    /** Without a storyboard, steps have no picture: titles, ribbons and bubbles only. */
    bare: !STEPS.some((s) => s.scene?.img),
    /** What each one's cards are tagged with, step by step. */
    marks: cards.map((of) => of.map((c) => [...new Set(c.flatMap((q) => q.tags ?? []).map(flatText).filter(Boolean))])),
    stepIds: unique(STEPS.map((q) => q.title)),
  };
}

/* ---------- Drawing helpers ---------- */

/** Eases towards its target, and says that something still moves. */
let moving = false;
const soft = (v, to, dt, k) => {
  if (still || Math.abs(to - v) < 0.0008) {
    if (v !== to) moving = true;
    return to;
  }
  moving = true;
  return v + (to - v) * (1 - Math.exp(-dt * k));
};
const font = (px, w = 500) => {
  g.font = `${w} ${px}px Roboto, sans-serif`;
};
function wrap(text, w) {
  const out = [];
  let line = '';
  for (const word of text.split(' ')) {
    const t = line ? line + ' ' + word : word;
    if (line && g.measureText(t).width > w) {
      out.push(line);
      line = word;
    } else line = t;
  }
  out.push(line);
  return out;
}
/** The largest size at which a text fits a box. */
const fitted = new Map();
function fit(text, w, h, max, min) {
  const k = `${text}|${Math.round(w)}|${Math.round(h)}|${max}`;
  if (fitted.has(k)) return fitted.get(k);
  if (fitted.size > 900) fitted.clear();
  let px = max,
    ls;
  for (; ; px -= 1) {
    font(px, 700);
    ls = wrap(text, w);
    if (px <= min || (ls.length * px * 1.16 <= h && ls.every((l) => g.measureText(l).width <= w))) break;
  }
  const r = { px, ls };
  fitted.set(k, r);
  return r;
}

/** Shapes are painted, words are real words laid over them at the same place: they can be selected and searched. */
function words(host) {
  const pool = new Map(),
    seen = new Map();
  return {
    put(c, text, x, y, more = '') {
      if (!text || c.globalAlpha < 0.03) return;
      const n = (seen.get(text) ?? 0) + 1,
        key = `${text}#${n}`;
      seen.set(text, n);
      let e = pool.get(key);
      if (!e) {
        e = { el: document.createElement('span'), css: '' };
        e.el.textContent = text;
        pool.set(key, e);
        host.append(e.el);
      }
      const m = c.getTransform(),
        k = Math.min(2, devicePixelRatio || 1),
        [, w, px] = c.font.replace('bold', '700').match(/(\d+) ([\d.]+)px/) ?? [0, 400, 16],
        left = c.textAlign === 'center' ? x - c.measureText(text).width / 2 : x,
        f = (v) => +(+v).toFixed(3);
      const css = `font:${w} ${f(px)}px/${f(px * 1.2)}px Roboto,sans-serif;color:${c.fillStyle};opacity:${f(c.globalAlpha)};transform:matrix(${f(m.a / k)},${f(m.b / k)},${f(m.c / k)},${f(m.d / k)},${f(m.e / k)},${f(m.f / k)}) translate(${f(left)}px,${f(y - px * 0.6)}px)${more}`;
      if (css !== e.css) {
        e.el.style.cssText = css;
        e.css = css;
      }
    },
    end() {
      for (const [k, e] of pool) {
        const i = k.lastIndexOf('#');
        if (+k.slice(i + 1) > (seen.get(k.slice(0, i)) ?? 0)) {
          e.el.remove();
          pool.delete(k);
        }
      }
      seen.clear();
    },
  };
}
const ink0 = words($('ink')),
  put = (t, x, y, more) => ink0.put(g, t, x, y, more);
