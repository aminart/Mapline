// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// The script of the "dynamic" HTML presentation, copied as is into the page.
// Every tab is a scene: cards (HTML) and arrows (SVG) placed in one large
// space that a camera moves over. Each stop of a scene says where its cards
// go; the engine animates from where they are. Following a persona keeps
// their cards only, their path first. All texts are set as text, never HTML.
(() => {
  const data = JSON.parse(document.getElementById('mapline-data').textContent);
  const { people, docs, strings } = data;
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const world = $('world');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const SVG = 'http://www.w3.org/2000/svg';
  const ACCENT = '#8E9BFF';
  const CARD_W = 240;
  const CARD_H = 100;

  /* ---------- Texts ---------- */

  const t = (key, vars) => (strings[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
  /** "one|several", the right one for `n`; French has no plural for zero. */
  const count = (key, n) => {
    const [one, many] = (strings[key] ?? key).split('|');
    return (n === 1 || (n === 0 && data.lang === 'fr') ? one : many).replace('{n}', String(n));
  };
  const firstLine = (s) => s.split('\n')[0];
  const sentence = (s) => (/[.!?…]$/.test(s) ? s : `${s}.`);

  function el(tag, cls, ...kids) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...kids.filter((k) => k != null && k !== ''));
    return e;
  }
  const tint = (e, color) => {
    e.style.setProperty('--c', color);
    return e;
  };
  function image(src, cls) {
    const img = el('img', cls);
    img.src = src;
    img.alt = '';
    img.draggable = false;
    return img;
  }
  // Software or a system gets a rounded square, a person a circle.
  const face = (p, cls) => {
    const e = el('span', p.system ? `${cls} is-system` : cls, p.photo ? image(p.photo) : p.initials);
    e.setAttribute('aria-hidden', 'true');
    return e;
  };

  /* ---------- Scenes: cards and arrows ---------- */

  function svgEl(parent, tag, attrs) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent.append(e);
    return e;
  }

  /** An empty scene: its arrows, and the path followed through its cards. */
  function newScene(kind, name) {
    const root = el('div', `scene scene-${kind}`);
    const svg = svgEl(root, 'svg', {});
    const arrows = svgEl(svg, 'g', {});
    const trail = {
      bg: svgEl(svg, 'path', { fill: 'none', stroke: '#262A45', 'stroke-width': 14, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
      line: svgEl(svg, 'path', { fill: 'none', 'stroke-width': 14, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
      runner: svgEl(svg, 'circle', { r: 15, stroke: '#0A0C16', 'stroke-width': 5 }),
      /** The cards it goes through, and how far it is (an index, fractional). */
      nodes: [],
      v: 0,
      o: 0,
    };
    world.append(root);
    return { kind, name, root, arrows, trail, nodes: [], edges: [], people: [] };
  }

  /** Puts a card in a scene. Clicks reach it unless the stage was dragged. */
  function put(sc, e, onClick, floor) {
    if (floor) sc.root.prepend(e);
    else sc.root.append(e);
    e.classList.add('node');
    const n = { el: e, x: 0, y: 0, o: 0, s: 0.3, floor: !!floor, to: null, drawn: null };
    sc.nodes.push(n);
    if (onClick) {
      e.tabIndex = -1;
      e.addEventListener('click', () => {
        if (dragged || view.intro) return;
        stop();
        onClick(n);
      });
    }
    return n;
  }

  function connect(sc, a, b, opts = {}) {
    const e = { a, b, o: 0, to: 0, on: false, color: '#6E76A3', width: 3, straight: false, bend: 0, ...opts };
    e.el = svgEl(sc.arrows, 'path', { fill: 'none', 'stroke-linecap': 'round' });
    if (e.label) {
      e.tag = tint(el('div', 'tag', e.label), e.color);
      sc.root.append(e.tag);
    }
    sc.edges.push(e);
    return e;
  }

  /** A card: who, and what; light grey without a colour. */
  function card(cls, who, text, color, extra) {
    const e = el('button', `card ${cls}`, who ? el('span', 'card-who', who) : null, el('span', 'card-text', text), extra);
    if (color) tint(e, color);
    return e;
  }
  const tagsOf = (tags) => (tags && tags.length ? el('span', 'card-tags', ...tags.map((x) => el('i', '', x))) : null);

  /* ---------- Layout: each stop says where its cards go ---------- */

  let W = 0;
  let H = 0;
  let narrow = false;
  let dragged = false;
  /** Zoomed in by hand: the stop can then be moved about, and a swipe no longer turns it. */
  let zoomed = false;
  let view = { intro: true, sc: null, who: null, i: 0 };
  /** The persona followed, kept from tab to tab. */
  let followed = null;

  const set = (n, x, y, o = 1, s = 1, d = 0) => {
    n.to = { x, y, o, s, d };
  };
  const light = (e, o, on = false) => {
    e.to = o;
    e.on = on;
  };
  /** Shows the whole text of a card, so that it is measured with it. */
  const openCard = (n) => n.el.classList.add('is-open');
  const tall = (n) => n.el.offsetHeight;
  const wide = (n) => n.el.offsetWidth;

  function area() {
    const top = $('top').offsetHeight;
    const bottom = $('bar').offsetHeight;
    return { w: W, h: Math.max(80, H - top - bottom), cx: W / 2, cy: top + (H - top - bottom) / 2 };
  }
  function fit(x0, y0, x1, y1, max = 1.7, pad = 24) {
    const a = area();
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: Math.max(0.04, Math.min(max, (a.w - 2 * pad) / Math.max(1, x1 - x0), (a.h - 2 * pad) / Math.max(1, y1 - y0))), rx: 0, rz: 0, cx: a.cx, cy: a.cy };
  }
  /** The camera framing `nodes` where they go. */
  function frame(nodes, max, pad) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const n of nodes) {
      const w = (wide(n) / 2) * n.to.s;
      const h = (tall(n) / 2) * n.to.s;
      x0 = Math.min(x0, n.to.x - w);
      x1 = Math.max(x1, n.to.x + w);
      y0 = Math.min(y0, n.to.y - h);
      y1 = Math.max(y1, n.to.y + h);
    }
    return nodes.length ? fit(x0, y0, x1, y1, max, pad) : fit(-200, -100, 200, 100);
  }
  function setTrail(sc, nodes, color) {
    const fresh = nodes[0] !== sc.trail.nodes[0];
    sc.trail.nodes = nodes;
    sc.trail.line.setAttribute('stroke', color);
    sc.trail.runner.setAttribute('fill', color);
    if (fresh) sc.trail.v = sc.trail.o = 0;
  }

  /* ---------- Camera and animation ---------- */

  const cam = { x: 0, y: 0, z: 0.4, rx: 0, rz: 0, cx: 0, cy: 0 };
  let move = null;
  let raf = 0;
  let drift = 0;
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  const mix = (a, b, x) => a + (b - a) * x;
  const clamp01 = (x) => Math.max(0, Math.min(1, x));

  /** Goes to `target` while the cards of `scenes` go to their places. */
  function run(scenes, target, dur, trail, dip = 0) {
    const still = calm.matches;
    move = { t0: performance.now(), dur: still ? 1 : dur, dip: still ? 0 : dip, from: { ...cam }, to: target, late: 0, scenes };
    for (const sc of scenes) {
      sc.root.hidden = false;
      for (const n of sc.nodes) {
        n.from = { x: n.x, y: n.y, o: n.o, s: n.s };
        n.wait = still ? 0 : Math.min(n.to.d, dur * 0.55);
        move.late = Math.max(move.late, n.wait);
        if (!n.floor) n.el.style.zIndex = n.to.o > 0.9 ? 3 : 2;
        n.el.style.pointerEvents = n.to.o < 0.1 ? 'none' : '';
      }
      for (const e of sc.edges) {
        e.from = e.o;
        e.el.classList.toggle('is-marching', e.on);
        e.el.setAttribute('stroke', e.on && !e.straight ? '#EDEFF8' : e.color);
        e.el.setAttribute('stroke-width', e.on && !e.straight ? 5 : e.width);
      }
      const goal = sc === view.sc && trail ? trail : { v: sc.trail.v, o: 0 };
      sc.trail.from = { v: sc.trail.v, o: sc.trail.o };
      sc.trail.goal = goal;
    }
    world.style.willChange = 'transform';
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    let live = false;
    if (move) {
      const spent = now - move.t0;
      const x = ease(clamp01(spent / move.dur));
      for (const k in cam) cam[k] = mix(move.from[k], move.to[k], x);
      cam.z *= 1 - move.dip * Math.sin(Math.PI * x);
      for (const sc of move.scenes) {
        for (const n of sc.nodes) {
          if (!n.from.o && !n.to.o) {
            n.x = n.to.x;
            n.y = n.to.y;
            n.s = n.to.s;
            n.o = 0;
            continue;
          }
          const u = ease(clamp01((spent - n.wait) / move.dur));
          n.x = mix(n.from.x, n.to.x, u);
          n.y = mix(n.from.y, n.to.y, u);
          n.o = mix(n.from.o, n.to.o, u);
          n.s = mix(n.from.s, n.to.s, u);
        }
        for (const e of sc.edges) e.o = mix(e.from, e.to, x);
        sc.trail.v = mix(sc.trail.from.v, sc.trail.goal.v, x);
        sc.trail.o = mix(sc.trail.from.o, sc.trail.goal.o, x);
        draw(sc);
      }
      if (spent < move.dur + move.late) live = true;
      else {
        // The scene left is gone: nothing of it to draw until it is opened again.
        for (const sc of move.scenes) if (sc !== view.sc) sc.root.hidden = true;
        move = null;
        world.style.willChange = '';
      }
    }
    if (view.intro && !calm.matches && !document.hidden) live = true;
    place(live ? now : 0);
    raf = live ? requestAnimationFrame(tick) : 0;
  }

  function place(now) {
    drift = view.intro && now ? Math.sin(now / 5200) * 70 : drift * 0.9;
    if (Math.abs(drift) < 0.5) drift = 0;
    world.style.transform = `translate(${cam.cx + drift}px,${cam.cy}px) rotateX(${cam.rx}deg) rotateZ(${cam.rz}deg) scale(${cam.z}) translate(${-cam.x}px,${-cam.y}px)`;
  }

  const curve = (a, b) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return Math.abs(dx) >= Math.abs(dy) ? `C${a.x + dx / 2} ${a.y} ${b.x - dx / 2} ${b.y} ${b.x} ${b.y}` : `C${a.x} ${a.y + dy / 2} ${b.x} ${b.y - dy / 2} ${b.x} ${b.y}`;
  };
  /** The control point of a bent line, `bend` pixels off its middle. */
  const elbow = (a, b, bend) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (a.x + b.x) / 2 - ((b.y - a.y) / len) * bend * 2, y: (a.y + b.y) / 2 + ((b.x - a.x) / len) * bend * 2 };
  };

  function draw(sc) {
    for (const n of sc.nodes) {
      const on = n.o >= 0.01;
      if (on !== n.drawn) {
        n.el.style.visibility = on ? '' : 'hidden';
        n.drawn = on;
      }
      if (!on) continue;
      n.el.style.transform = `translate(${n.x}px,${n.y}px) translate(-50%,-50%) scale(${n.s})`;
      n.el.style.opacity = n.o;
    }
    for (const e of sc.edges) {
      const { a, b } = e;
      const o = e.o * Math.min(1, a.o * 1.2, b.o * 1.2);
      const on = o >= 0.02;
      e.el.style.display = on ? '' : 'none';
      // An answer or a relation is read when its arrow is in play, not over the whole board.
      const said = on && e.tag && (e.on || e.say);
      if (e.tag) e.tag.style.visibility = said ? '' : 'hidden';
      if (!on) continue;
      const mid = e.straight ? elbow(a, b, e.bend) : null;
      e.el.style.opacity = o;
      e.el.setAttribute('d', `M${a.x} ${a.y}${mid ? `Q${mid.x} ${mid.y} ${b.x} ${b.y}` : curve(a, b)}`);
      if (said) {
        const at = mid ? { x: (a.x + b.x + 2 * mid.x) / 4, y: (a.y + b.y + 2 * mid.y) / 4 } : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        e.tag.style.opacity = o;
        e.tag.style.transform = `translate(${at.x}px,${at.y}px) translate(-50%,-50%)`;
      }
    }
    drawTrail(sc.trail);
  }

  function drawTrail(tr) {
    const on = tr.o > 0.01 && tr.nodes.length > 0;
    for (const e of [tr.bg, tr.line, tr.runner]) {
      e.style.display = on ? '' : 'none';
      e.style.opacity = tr.o;
    }
    if (!on) return;
    const ns = tr.nodes;
    const upTo = (k) => `M${ns[0].x} ${ns[0].y}${ns.slice(1, k + 1).map((n, j) => curve(ns[j], n)).join('')}`;
    // The length to a card is measured, so that the runner stops right on it.
    const k = Math.min(ns.length - 1, Math.max(0, Math.floor(tr.v)));
    const lengthTo = (j) => {
      if (j <= 0) return 0;
      tr.bg.setAttribute('d', upTo(j));
      return tr.bg.getTotalLength();
    };
    const from = lengthTo(k);
    const gone = k < ns.length - 1 && tr.v > k ? mix(from, lengthTo(k + 1), tr.v - k) : from;
    const whole = upTo(ns.length - 1);
    tr.bg.setAttribute('d', whole);
    tr.line.setAttribute('d', whole);
    tr.line.setAttribute('stroke-dasharray', `${gone} 999999`);
    if (gone < 1) tr.line.style.display = 'none';
    const at = tr.bg.getPointAtLength(gone);
    tr.runner.setAttribute('cx', at.x);
    tr.runner.setAttribute('cy', at.y);
  }

  /* ---------- Map ---------- */

  function buildMap(doc, tab) {
    const sc = newScene('map', doc.name);
    const COL = 262;
    const LANE_W = 250;
    // Where each step starts: as many columns as it has.
    const starts = [];
    let cols = 0;
    for (const s of doc.steps) {
      starts.push(cols);
      cols += Math.max(1, s.slots);
    }
    const stepLeft = (s) => starts[s] * COL - COL / 2;
    const stepRight = (s) => stepLeft(s) + Math.max(1, doc.steps[s].slots) * COL;
    const left = -LANE_W - COL / 2;
    const right = Math.max(1, cols) * COL - COL / 2;
    const stepName = (s) => firstLine(doc.steps[s].title) || t('step', { n: s + 1 });
    const phaseName = (k) => firstLine(doc.phases[k].title) || t('phase', { n: k + 1 });
    const phaseOf = (s) => doc.phases.findIndex((p) => s >= p.from && s <= p.to);

    // The rows: as high as their fullest cell.
    let y = 0;
    const rows = new Map();
    const lane = (title, sub, color, h) => {
      const e = tint(el('div', 'lane', el('b', '', title, sub ? el('small', '', sub) : null)), color);
      e.style.width = `${right - left}px`;
      e.style.height = `${h}px`;
      const n = put(sc, e, null, true);
      n.home = { x: (left + right) / 2, y: y + h / 2 };
      return n;
    };
    for (const p of doc.people) {
      const stack = Math.max(1, ...doc.cards.filter((c) => c.person === p).map((c) => c.alt + 1));
      const h = stack * CARD_H + (stack - 1) * 12 + 12;
      rows.set(p, { top: y + 6, lane: lane(people[p].name, people[p].role, people[p].color, h) });
      y += h + 14;
    }
    const notes = [];
    for (const r of doc.rows) {
      lane(r.title, '', '#C6CADF', 132);
      for (const [s, text] of Object.entries(r.cells)) {
        const e = el('div', 'cell', text);
        const n = put(sc, e, null);
        n.step = Number(s);
        n.home = { x: (stepLeft(n.step) + stepRight(n.step)) / 2, y: y + 66 };
        notes.push(n);
      }
      y += 146;
    }
    const bottom = y;
    doc.phases.forEach((p, k) => {
      const e = el('div', 'phase', phaseName(k));
      e.style.width = `${stepRight(p.to) - stepLeft(p.from) - 22}px`;
      const n = put(sc, e, null, true);
      n.home = { x: (stepLeft(p.from) + stepRight(p.to)) / 2, y: -118 };
    });
    doc.steps.forEach((_, s) => {
      const n = put(sc, el('div', 'head', stepName(s)), null, true);
      n.home = { x: (stepLeft(s) + stepRight(s)) / 2, y: -54 };
    });

    const cards = new Map();
    for (const c of doc.cards) {
      const p = people[c.person];
      const n = put(sc, card(c.choice ? 'is-choice' : '', p.name, c.text, p.color, tagsOf(c.tags)), () => {
        const at = stops(c.person).findIndex((stop) => stop.nodes.includes(n));
        show(tab, c.person, at + 1);
      });
      n.card = c;
      n.home = { x: (starts[c.step] + c.slot) * COL, y: rows.get(c.person).top + c.alt * (CARD_H + 12) + CARD_H / 2 };
      cards.set(c.id, n);
    }
    const all = [...cards.values()];
    for (const l of doc.links) connect(sc, cards.get(l.from), cards.get(l.to), { label: l.label });
    const scenes = doc.steps.map((s) => (s.scene ? put(sc, el('figure', 'scene-shot', image(s.scene.img), s.scene.text ? el('figcaption', '', s.scene.text) : null)) : null));

    // A persona's path: the steps they act in, with their cards there.
    const paths = new Map();
    const stops = (p) => {
      if (!paths.has(p)) {
        const by = new Map();
        for (const n of all) if (n.card.person === p) by.set(n.card.step, [...(by.get(n.card.step) ?? []), n]);
        paths.set(p, [...by].sort((a, b) => a[0] - b[0]).map(([step, nodes]) => ({ step, nodes })));
      }
      return paths.get(p);
    };
    /** The cards of others linked to a stop: those leading to it, those it leads to. */
    const around = (stop) => {
      const before = [];
      const after = [];
      for (const e of sc.edges) {
        const [into, out] = [stop.nodes.includes(e.b), stop.nodes.includes(e.a)];
        if (into && !out && e.a.card.person !== stop.nodes[0].card.person && !before.includes(e.a)) before.push(e.a);
        if (out && !into && e.b.card.person !== stop.nodes[0].card.person && !before.includes(e.b) && !after.includes(e.b)) after.push(e.b);
      }
      return { before, after };
    };
    sc.people = doc.people.filter((p) => stops(p).length > 0);
    const flowsAt = (s) => [...new Set([...doc.steps[s].flows, ...(doc.phases[phaseOf(s)]?.flows ?? [])])];

    /** The board as in the app; one phase, or one persona, brought out. */
    function board(phase, person) {
      for (const n of sc.nodes) {
        if (!n.home) continue;
        let o = 1;
        if (phase && n.card && (n.card.step < phase.from || n.card.step > phase.to)) o = 0.12;
        if (person != null && n.card && n.card.person !== person) o = 0.14;
        if (person != null && n.floor && n.el.classList.contains('lane') && n !== rows.get(person)?.lane) o = 0.35;
        set(n, n.home.x, n.home.y, o, 1, n.card ? Math.min(500, n.card.step * 22) : 0);
      }
      for (const e of sc.edges) light(e, person != null ? 0.1 : phase ? 0.45 : 0.8);
    }
    /** What isn't on stage folds into the nearest card of the path. */
    function fold(path) {
      const own = path.flatMap((s) => s.nodes);
      for (const n of sc.nodes) {
        if (n.to) continue;
        const near = n.card && own.reduce((m, k) => (Math.abs(k.card.step - n.card.step) < Math.abs(m.card.step - n.card.step) ? k : m));
        if (near) set(n, near.to.x, near.to.y, 0, 0.35, Math.min(300, Math.abs(n.card.step - near.card.step) * 18));
        else set(n, n.x, n.y, 0);
      }
    }

    sc.preview = (person) => board(null, person);
    sc.max = () => (view.who != null ? stops(view.who).length + 1 : doc.phases.length);
    sc.lay = (i, was) => {
      const same = was.sc === sc && was.who === view.who && !was.intro;
      if (view.who == null) {
        const phase = doc.phases[i - 1];
        board(phase, null);
        const to = phase ? fit(stepLeft(phase.from), -150, stepRight(phase.to), bottom, 1.5, 14) : fit(left, -150, right, bottom, 1.5, 14);
        if (phase && narrow) to.z = Math.max(to.z, 0.4);
        return { cam: to, dur: same ? 1000 : 1400 };
      }
      const path = stops(view.who);
      const own = path.flatMap((s) => s.nodes);
      setTrail(sc, own, people[view.who].color);
      if (i === 0 || i === path.length + 1) {
        // The whole path, folded into a grid that fills the screen, row after row back and forth.
        const a = area();
        let per = 1;
        let best = 0;
        for (let c = 1; c <= own.length; c++) {
          const z = Math.min(a.w / (c * 300), a.h / (Math.ceil(own.length / c) * 165));
          if (z > best) [best, per] = [z, c];
        }
        const n = Math.ceil(own.length / per);
        const at = { x: cam.x, y: cam.y };
        own.forEach((m, j) => {
          const r = Math.floor(j / per);
          const c = j % per;
          set(m, at.x + ((r % 2 ? per - 1 - c : c) - (per - 1) / 2) * 300, at.y + (r - (n - 1) / 2) * 165, 1, 1, Math.min(600, j * 45));
        });
        fold(path);
        for (const e of sc.edges) light(e, 0);
        return { cam: frame(own), dur: same ? 1200 : 1500, trail: { v: own.length - 1, o: 1 } };
      }
      const k = i - 1;
      const here = path[k];
      const { before, after } = around(here);
      for (const n of [...here.nodes, ...before, ...after]) openCard(n);
      const gapX = 24;
      const inRow = (nodes, limit) => {
        const out = [];
        for (let j = 0; j < nodes.length; j += limit) out.push(nodes.slice(j, j + limit));
        return out;
      };
      const blockW = (s) => (narrow ? CARD_W : s.nodes.length * (CARD_W + gapX) - gapX);
      // Stops one after the other; the one shown stays where the eye already is.
      const from = same || was.sc !== sc || was.who == null ? here.nodes[0] : cam;
      const xs = [0];
      for (let j = 1; j < path.length; j++) xs.push(xs[j - 1] + (narrow ? 420 : Math.max(760, (blockW(path[j - 1]) + blockW(path[j])) / 2 + 420)));
      const wave = (j) => (j % 2 ? 1 : -1) * 80;
      const bx = same ? from.x : cam.x;
      const by = same ? from.y : cam.y;
      const heights = [];
      path.forEach((s, j) => {
        const cx = bx + xs[j] - xs[k];
        const cy = by + wave(j) - wave(k);
        if (narrow) {
          const h = s.nodes.reduce((sum, n) => sum + tall(n) + 16, -16);
          let top = cy - h / 2;
          for (const n of s.nodes) {
            set(n, cx, top + tall(n) / 2, j === k ? 1 : 0.45);
            top += tall(n) + 16;
          }
          heights.push(h);
        } else {
          s.nodes.forEach((n, m) => set(n, cx + (m - (s.nodes.length - 1) / 2) * (CARD_W + gapX), cy, j === k ? 1 : 0.45));
          heights.push(Math.max(...s.nodes.map(tall)));
        }
      });
      // Who they meet there: above, what leads to the step; below, what it leads to.
      const group = [...here.nodes];
      const side = (nodes, dir) => {
        let edge = by + (dir * heights[k]) / 2 + dir * 60;
        let order = 0;
        for (const row of inRow(nodes, narrow ? 1 : 4)) {
          const h = Math.max(...row.map(tall));
          row.forEach((n, j) => {
            set(n, bx + (j - (row.length - 1) / 2) * (CARD_W + gapX), edge + (dir * h) / 2, 1, 1, 160 + order++ * 90);
            group.push(n);
          });
          edge += dir * (h + 18);
        }
        return edge;
      };
      const top = side(before, -1);
      side(after, 1);
      const shot = scenes[here.step];
      if (shot) {
        if (narrow) set(shot, bx, top - tall(shot) / 2, 1, 1, 220);
        else set(shot, bx - Math.max(blockW(here), Math.min(4, Math.max(before.length, after.length)) * (CARD_W + gapX)) / 2 - 40 - wide(shot) / 2, by, 1, 1, 220);
        group.push(shot);
      }
      fold(path);
      for (const e of sc.edges) if ((here.nodes.includes(e.a) || here.nodes.includes(e.b)) && group.includes(e.a) && group.includes(e.b)) light(e, 1, true);
      return { cam: frame(group), dur: same ? 1050 : 1300, trail: { v: own.indexOf(here.nodes[0]), o: 1 }, dip: same && was.i >= 1 && was.i <= path.length ? 0.2 : 0.08 };
    };
    sc.main = () => (view.who != null ? (stops(view.who)[view.i - 1]?.nodes ?? []) : []);
    sc.caption = (i, c) => {
      if (view.who == null) {
        const phase = doc.phases[i - 1];
        if (!phase) say(c, t('wholeMap'), doc.name, doc.objective ? sentence(firstLine(doc.objective)) : t('mapSum', { people: count('nPeople', doc.people.length), steps: count('nSteps', doc.steps.length) }));
        else {
          say(c, t('phaseOf', { n: i, total: doc.phases.length }), phaseName(i - 1), doc.steps.slice(phase.from, phase.to + 1).map((_, j) => stepName(phase.from + j)).join(', '));
          c.append(hops(flowHops(phase.flows)));
        }
        return;
      }
      const p = people[view.who];
      const path = stops(view.who);
      if (i === 0 || i === path.length + 1) {
        const met = [...new Set(path.flatMap((s) => Object.values(around(s)).flat()).map((n) => n.card.person))];
        const pains = Object.values(doc.needs[view.who] ?? {}).reduce((n, x) => n + x.pains.length, 0);
        const sums = [count('nSteps', path.length), ...(met.length ? [count('nMet', met.length)] : []), ...(pains ? [count('nPains', pains)] : [])];
        say(c, p.role, t(i ? 'pathWhole' : 'eyesOf', { name: p.name }), sentence(sums.join(', ')));
        if (i) c.append(hops([...met.slice(0, narrow ? 1 : 3).map((q) => ({ text: t('follow', { name: people[q].name }), color: people[q].color, go: () => show(tab, q, 0) })), ...sheetHop(view.who)]));
        return;
      }
      const here = path[i - 1];
      const phase = phaseOf(here.step);
      say(c, `${t('stopOf', { name: p.name, n: i, total: path.length })}${doc.phases.length > 1 && phase >= 0 ? ` · ${phaseName(phase)}` : ''}`, stepName(here.step));
      // The stage is hidden from screen readers: what it shows is said here.
      c.append(el('span', 'sr', here.nodes.map((n) => sentence(n.card.text)).join(' ')));
      const wants = doc.needs[view.who]?.[here.step];
      if (wants?.needs.length) c.append(fact(t('needs'), wants.needs.join(' · ')));
      if (wants?.pains.length) c.append(fact(t('pains'), wants.pains.join(' · ')));
      const { before, after } = around(here);
      const met = [...before, ...after].filter((n, j, list) => list.findIndex((m) => m.card.person === n.card.person) === j);
      c.append(
        hops([
          ...met.slice(0, narrow ? 2 : 4).map((n) => ({ text: t('sideOf', { name: people[n.card.person].name }), color: people[n.card.person].color, go: () => show(tab, n.card.person, stops(n.card.person).findIndex((s) => s.step === n.card.step) + 1) })),
          ...flowHops(flowsAt(here.step)),
        ]),
      );
    };
    sc.label = (k) => {
      if (view.who == null) return k ? phaseName(k - 1) : t('wholeMap');
      const path = stops(view.who);
      return k === 0 ? t('overview') : k > path.length ? t('recap') : stepName(path[k - 1].step);
    };
    sc.first = () => t(view.who == null ? 'byPhase' : 'begin');
    /** Another persona at the same step, when they are there too. */
    sc.samePlace = (person, i) => {
      const here = view.who != null ? stops(view.who)[i - 1] : null;
      return here ? stops(person).findIndex((s) => s.step === here.step) + 1 : 0;
    };
    sc.stepsOf = (person) => ({ total: doc.steps.length, on: stops(person).map((s) => s.step) });
    sc.sums = { steps: doc.steps.length, cards: doc.cards.length };
    return sc;
  }

  /* ---------- Flow: lived card by card, each choice made by the viewer ---------- */

  function buildFlow(doc, tab) {
    const sc = newScene('flow', doc.name);
    const nodes = new Map();
    for (const c of doc.cards) {
      const who = c.people.map((p) => people[p].name).join(', ');
      const color = c.people.length ? people[c.people[0]].color : '#EDEFF8';
      const text = c.text || t(c.kind === 'start' ? 'start' : c.kind === 'end' ? 'end' : 'untitled');
      const e =
        c.kind === 'choice'
          ? el('button', 'choice', el('span', 'choice-shape'), el('span', 'choice-text', text))
          : c.kind === 'activity'
            ? card('', who, text, color, tagsOf(c.tags))
            : el('button', 'pill', text);
      const n = put(sc, e, () => {
        const last = path[view.i - 1];
        if (last && outs(last).some((l) => l.to === c.id)) return choose(c.id);
        const at = path.indexOf(c.id);
        if (at >= 0) show(tab, view.who, at + 1);
      });
      n.card = c;
      n.text = text;
      if (c.img) {
        const shot = el('div', `shot${c.cover ? ' is-cover' : ''}`, image(c.img));
        const w = doc.ratio >= 1 ? 440 : 340 * doc.ratio;
        shot.style.width = `${w}px`;
        shot.style.height = `${w / doc.ratio}px`;
        shot.title = t('shotZoom');
        n.shot = put(sc, shot);
        // A click fills the screen with it; another goes back.
        shot.addEventListener('click', () => {
          if (dragged || move) return;
          stop();
          if (zoomed) return goTo(view.i);
          const s = n.shot;
          const a = area();
          Object.assign(cam, { x: s.x, y: s.y, z: Math.min((a.w - 32) / (wide(s) * s.s), (a.h - 32) / (tall(s) * s.s)) });
          zoomed = true;
          place();
        });
      }
      nodes.set(c.id, n);
    }
    // A diamond holds a text of w × h when w/W + h/H is at most 1.
    for (const n of nodes.values()) {
      if (n.card.kind !== 'choice') continue;
      const h = Math.max(130, Math.ceil(n.el.querySelector('.choice-text').offsetHeight / 0.36));
      n.el.style.height = `${h}px`;
      n.el.style.setProperty('--k', h / CARD_W);
    }
    const links = doc.links.filter((l) => nodes.has(l.from) && nodes.has(l.to));
    for (const l of links) {
      const e = connect(sc, nodes.get(l.from), nodes.get(l.to), { label: l.label, color: l.label ? ACCENT : '#6E76A3' });
      e.link = l;
      // An answer on the flow is taken like its card.
      if (e.tag && links.filter((x) => x.from === l.from).length > 1) {
        e.tag.classList.add('is-answer');
        e.tag.setAttribute('role', 'button');
        e.tag.addEventListener('click', () => {
          if (dragged) return;
          const j = path.indexOf(l.from);
          if (j < 0 || j >= view.i) return;
          stop();
          path = [...path.slice(0, j + 1), l.to];
          pickAt = -1;
          show(tab, view.who, j + 2);
        });
      }
    }
    const outs = (id) => links.filter((l) => l.from === id);
    // Where it starts: its start cards, else those nothing leads to, else the first one.
    const order = [...doc.cards].sort((a, b) => a.col - b.col || a.row - b.row);
    let starts = order.filter((c) => c.kind === 'start');
    if (!starts.length) starts = order.filter((c) => outs(c.id).length && !links.some((l) => l.to === c.id));
    if (!starts.length) starts = order.slice(0, 1);
    /** The cards gone through, in order. */
    let path = [];
    const next = () => (path.length ? outs(path[path.length - 1]) : starts.map((c) => ({ to: c.id, label: nodes.get(c.id).text })));
    const done = () => path.length > 0 && !next().length;
    const theirs = (person) => doc.cards.filter((c) => c.people.includes(person));
    sc.people = people.map((_, p) => p).filter((p) => doc.people.includes(p) || theirs(p).length > 0);

    function choose(id) {
      path = [...path.slice(0, view.i), id];
      show(tab, view.who, path.length);
    }
    const cut = (i) => (i ? outs(path[i - 1]) : starts.map((c) => ({ to: c.id, label: nodes.get(c.id).text })));
    /** At a choice, the answer ↑ ↓ stand on: the one taken before, else the first. */
    let pick = 0;
    let pickAt = -1;
    const atChoice = (i) => i > 0 && i <= path.length && outs(path[i - 1]).length > 1;
    const picked = (i) => {
      const ways = outs(path[i - 1]);
      if (pickAt !== i) {
        pick = Math.max(0, ways.findIndex((l) => l.to === path[i]));
        pickAt = i;
      }
      return ways[Math.min(pick, ways.length - 1)];
    };
    /** ↑ ↓: from answer to answer at a choice, else to the card stacked above or below on another answer. */
    sc.vertical = (d) => {
      const i = view.i;
      if (atChoice(i)) {
        const ways = outs(path[i - 1]);
        picked(i);
        const k = Math.max(0, Math.min(ways.length - 1, pick + d));
        if (k === pick) return false;
        pick = k;
        goTo(i);
        return true;
      }
      if (i < 2 || i > path.length) return false;
      const ways = outs(path[i - 2]);
      const k = ways.findIndex((l) => l.to === path[i - 1]) + d;
      if (ways.length < 2 || k < 0 || k >= ways.length) return false;
      path = [...path.slice(0, i - 1), ways[k].to];
      pickAt = -1;
      goTo(i);
      return true;
    };
    sc.restart = () => {
      path = [];
    };
    sc.trailIds = {
      save: () => path.map((id) => doc.cards.findIndex((c) => c.id === id)).join('.'),
      /** A path from the page's address: kept as far as its cards follow each other. */
      load: (text) => {
        path = [];
        for (const k of text.split('.').filter(Boolean)) {
          const id = doc.cards[Number(k)]?.id;
          if (!id || !next().some((l) => l.to === id)) break;
          path.push(id);
        }
      },
    };
    sc.max = () => path.length + (done() ? 1 : 0);
    /** Makes room for the next card: false at a choice, which is the viewer's (`auto` takes the first answer). */
    sc.ahead = (auto) => {
      // At a choice, the answer picked; what came after another one is dropped.
      if (atChoice(view.i)) {
        const way = picked(view.i);
        if (path[view.i] !== way.to) path = [...path.slice(0, view.i), way.to];
        return true;
      }
      if (view.i < sc.max()) return true;
      if (view.i > path.length) return false;
      const ways = cut(view.i);
      if (!ways.length || (ways.length > 1 && !auto) || path.length > doc.cards.length * 3) return false;
      path.push(ways[0].to);
      return true;
    };
    sc.canGo = () => view.i < sc.max() || (view.i <= path.length && cut(view.i).length >= 1);

    /** Rows and columns as in the app, as far apart as their cards need. */
    function grid(spread) {
      const across = new Map();
      const cols = [...new Set(doc.cards.map((c) => c.col))].sort((a, b) => a - b);
      const rows = [...new Set(doc.cards.map((c) => c.row))].sort((a, b) => a - b);
      const lines = narrow ? cols : rows;
      let y = 0;
      const ys = new Map();
      for (const line of lines) {
        const h = Math.max(...[...nodes.values()].filter((n) => (narrow ? n.card.col : n.card.row) === line).map(tall));
        ys.set(line, y + h / 2);
        y += h + 70 * spread;
      }
      const xs = narrow ? rows : cols;
      for (const n of nodes.values()) across.set(n, [xs.indexOf(narrow ? n.card.row : n.card.col) * (narrow ? 264 : 290) * spread, ys.get(narrow ? n.card.col : n.card.row)]);
      return across;
    }
    sc.lay = (i) => {
      const whole = i === 0 || i === path.length + 1;
      const all = [...nodes.values()];
      const been = path.slice(0, i).map((id) => nodes.get(id));
      if (!whole) {
        openCard(been[been.length - 1]);
        for (const l of outs(path[i - 1])) openCard(nodes.get(l.to));
      }
      const at = grid(whole ? 1 : 2);
      const mine = view.who != null ? new Set(theirs(view.who).map((c) => c.id)) : null;
      for (const n of all) {
        const [x, y] = at.get(n);
        const seen = been.includes(n);
        const o = i === 0 ? (!mine || mine.has(n.card.id) || n.card.kind !== 'activity' ? 1 : 0.25) : whole ? (seen ? 1 : 0.22) : seen ? 0.4 : 0;
        set(n, x, y, o, 1, whole ? Math.min(500, n.card.col * 40) : 0);
        if (n.shot) set(n.shot, x, y, 0, 0.2);
      }
      for (const e of sc.edges) {
        e.say = i === 0;
        light(e, whole ? (i ? 0.35 : 0.9) : 0);
      }
      setTrail(sc, been, ACCENT);
      if (whole) return { cam: frame(all, 1.2), dur: 1400, trail: { v: Math.max(0, been.length - 1), o: i ? 1 : 0 } };
      const here = been[been.length - 1];
      const { x, y } = here.to;
      here.to.o = 1;
      const shown = [here];
      const ways = outs(here.card.id);
      if (here.shot) {
        const s = here.shot;
        // Beside the card; on the side the answers don't take.
        if (narrow) set(s, x, y - tall(here) / 2 - 24 - tall(s) / 2, 1, 1, 220);
        else set(s, x + (ways.length > 1 ? -1 : 1) * (wide(here) / 2 + 28 + wide(s) / 2), y, 1, 1, 220);
        shown.push(s);
      }
      const way = ways.length > 1 ? picked(i) : null;
      if (ways.length > 1) {
        const two = narrow && ways.length === 2;
        const hs = ways.map((l) => tall(nodes.get(l.to)));
        const sum = hs.reduce((a, h) => a + h + 60, -60);
        let top = narrow ? y + tall(here) / 2 + 90 : y - sum / 2;
        ways.forEach((l, j) => {
          const n = nodes.get(l.to);
          if (n === here) return;
          set(n, two ? x + (j - 0.5) * 262 : x + (narrow ? 0 : 420), two ? top + hs[j] / 2 : top + hs[j] / 2, 1, 1, 260 + j * 110);
          if (!two) top += hs[j] + (narrow ? 34 : 60);
          shown.push(n);
          n.el.classList.toggle('is-picked', l === way);
          light(sc.edges.find((e) => e.link === l), l === way ? 1 : 0.45, true);
        });
      }
      const v = been.length - 1;
      // Coming from elsewhere: from the card before, not from the start.
      if (sc.trail.o < 0.5) sc.trail.v = Math.max(0, v - 1);
      return { cam: frame(shown, 1.6), dur: 1050, trail: { v, o: 1 }, dip: 0.14 };
    };
    sc.main = () => (view.i && view.i <= path.length ? [nodes.get(path[view.i - 1])] : []);
    sc.caption = (i, c) => {
      const back = doc.source?.doc != null ? [{ text: t('backTo', { name: docs[doc.source.doc].name }), go: () => openDoc(doc.source.doc, followed, 0) }] : [];
      if (i === 0) {
        const p = view.who != null ? people[view.who] : null;
        const choices = doc.cards.filter((x) => outs(x.id).length > 1).length;
        const does = p ? theirs(view.who).length : 0;
        say(
          c,
          doc.source ? t('details', { name: firstLine(doc.source.title) }) : doc.people.length ? doc.people.map((q) => people[q].name).join(', ') : t('flow'),
          doc.name,
          p ? t('flowMine', { name: p.name, cards: count('nCards', does), total: doc.cards.filter((x) => x.kind === 'activity').length }) : doc.brief ? firstLine(doc.brief) : choices ? t('flowChoices', { choices: count('nChoices', choices) }) : sentence(count('nCards', doc.cards.length)),
        );
        if (starts.length > 1) c.append(hops(starts.map((s) => ({ text: nodes.get(s.id).text, color: '#EDEFF8', go: () => choose(s.id) }))));
        return;
      }
      if (i > path.length) {
        const last = nodes.get(path[path.length - 1]);
        say(c, t('yourPath'), firstLine(last.text), t('flowSeen', { cards: count('nCards', new Set(path).size), total: doc.cards.length }));
        const others = path.flatMap((id, j) => (outs(id).length > 1 ? outs(id).filter((l) => l.to !== path[j + 1] && !path.includes(l.to)).slice(0, 1).map((l) => ({ text: t('whatIf', { name: [firstLine(nodes.get(id).text), l.label || firstLine(nodes.get(l.to).text)].join(' ') }), color: '#EDEFF8', go: () => ((path = [...path.slice(0, j + 1), l.to]), show(tab, view.who, path.length)) })) : []));
        c.append(hops([...others.slice(narrow ? -1 : -2), ...back]));
        return;
      }
      const n = nodes.get(path[i - 1]);
      const ways = outs(n.card.id);
      const who = n.card.people.map((p) => people[p].name).join(', ');
      say(c, ways.length > 1 ? t('yourChoice') : who || t(n.card.kind === 'start' ? 'start' : n.card.kind === 'end' ? 'end' : 'flow'), firstLine(n.text), ways.length > 1 ? t(narrow ? 'choiceTap' : 'choiceKeys') : undefined);
    };
    sc.label = (k) => (k === 0 ? t('overview') : k > path.length ? t('recap') : firstLine(nodes.get(path[k - 1]).text));
    sc.first = () => t('begin');
    // As many stops as gone through, and a few more while there is a way on.
    sc.track = () => 1 + path.length + (done() ? 1 : 4);
    return sc;
  }

  /* ---------- Sitemap: unfolds branch by branch, down to what a persona reaches ---------- */

  function buildSite(doc, tab) {
    const sc = newScene('site', doc.name);
    const byId = new Map();
    const make = (s, cls, onClick) => {
      const status = t(`status_${s.status}`) + (s.modal ? ` · ${t('modal')}` : '');
      const extra = el('span', 'card-note');
      const n = put(sc, card(`screen is-${s.status}${cls}`, status, s.name, null, extra), onClick);
      n.screen = s;
      n.note = extra;
      byId.set(s.id, n);
      return n;
    };
    // One home screen: its children are the branches. Several: the sitemap's name stands above them.
    const home = doc.roots.length === 1 && doc.roots[0].children.length ? doc.roots[0] : null;
    const top = home ? make(home, ' is-top', () => show(tab, view.who, 0)) : put(sc, el('button', 'card screen is-top', el('span', 'card-text', doc.name)), () => show(tab, view.who, 0));
    const parts = (home ? home.children : doc.roots).map((s) => ({ screen: s, name: s.name }));
    if (doc.globals.length) parts.push({ screen: { id: 'globals', name: t('globals'), status: 'existing', note: '', seen: [], extras: [], flows: [], children: doc.globals }, name: t('globals'), globals: true });
    const branches = parts.map((b) => {
      const go = () => show(tab, view.who, visible().indexOf(b) + 1);
      b.head = b.globals ? put(sc, el('button', 'card screen is-top', el('span', 'card-text', b.name)), go) : make(b.screen, ' is-head', go);
      b.head.screen = b.screen;
      if (!b.globals) connect(sc, top, b.head);
      const walk = (s, parent) =>
        s.children.map((child) => {
          const n = make(child, '', go);
          if (!b.globals || parent !== b.head) connect(sc, parent, n);
          return { node: n, screen: child, kids: walk(child, n) };
        });
      b.tree = walk(b.screen, b.head);
      return b;
    });
    for (const l of doc.also) if (byId.has(l.from) && byId.has(l.to)) connect(sc, byId.get(l.from), byId.get(l.to), { also: true }).el.setAttribute('stroke-dasharray', '4 12');

    const reaches = (s, p) => !s.seen.length || s.seen.includes(p);
    /** A screen passed through on the way to one they reach is kept too. */
    const keeps = (s, p) => p == null || (s.id === 'globals' ? s.children.some((c) => keeps(c, p)) : reaches(s, p) || s.children.some((c) => keeps(c, p)));
    const visible = () => branches.filter((b) => keeps(b.screen, view.who));
    const kept = (tree) => tree.filter((x) => keeps(x.screen, view.who)).map((x) => ({ ...x, kids: kept(x.kids) }));
    const flat = (tree, depth = 0) => tree.flatMap((x) => [{ ...x, depth }, ...flat(x.kids, depth + 1)]);
    const everyone = [...byId.values()].map((n) => n.screen);
    sc.people = people.map((_, p) => p).filter((p) => everyone.some((s) => s.seen.includes(p) || s.noteBy?.[p]));

    /** Screens under one another, those below a screen set back to the right: how high they are. */
    function outline(tree, x, y, delay, list) {
      let at = y;
      flat(tree).forEach(({ node, depth }, j) => {
        const h = tall(node);
        set(node, x + depth * 28, at + h / 2, 1, 1, Math.min(700, delay + j * 45));
        list.push(node);
        at += h + 16;
      });
      return at - y;
    }
    sc.max = () => visible().length;
    sc.lay = (i) => {
      const p = view.who;
      for (const n of byId.values()) {
        const s = n.screen;
        const note = (p != null && s.noteBy?.[p]) || s.note;
        n.note.textContent = [note, s.extras.length ? s.extras.join(' · ') : ''].filter(Boolean).join('\n');
      }
      const list = visible();
      const shown = [];
      if (i === 0) {
        set(top, 0, 0);
        shown.push(top);
        const per = narrow ? 2 : list.length <= 7 ? list.length : Math.ceil(list.length / 2);
        const trees = list.map((b) => kept(b.tree));
        const indent = narrow ? 0 : Math.max(0, ...trees.flatMap((x) => flat(x).map((y) => y.depth))) * 28;
        const colW = (narrow ? 264 : 286) + indent;
        let y = tall(top) / 2 + 70;
        for (let r = 0; r < list.length; r += per) {
          const row = list.slice(r, r + per);
          let deepest = 0;
          row.forEach((b, j) => {
            const x = (j - (row.length - 1) / 2) * colW - indent / 2;
            const h = tall(b.head);
            set(b.head, x, y + h / 2, 1, 1, 120 + j * 70);
            shown.push(b.head);
            const below = narrow ? 0 : outline(trees[r + j], x + 14, y + h + 24, 240 + j * 70, shown);
            deepest = Math.max(deepest, h + 24 + below);
          });
          y += deepest + 60;
        }
        for (const e of sc.edges) light(e, e.also ? 0.5 : 0.9);
        return { cam: frame(shown, 1.3), dur: 1300 };
      }
      const b = list[i - 1];
      const tree = kept(b.tree);
      for (const n of [b.head, ...flat(tree).map((x) => x.node)]) openCard(n);
      set(b.head, 0, 0);
      shown.push(b.head);
      let y = tall(b.head) / 2 + 60;
      let widest = CARD_W;
      if (narrow) outline(tree, 0, y, 200, shown);
      else {
        const per = tree.length <= 5 ? tree.length : Math.ceil(tree.length / Math.ceil(tree.length / 5));
        for (let r = 0; r < tree.length; r += per) {
          const row = tree.slice(r, r + per);
          const steps = row.map((x) => 270 + Math.max(0, ...flat(x.kids, 1).map((k) => k.depth)) * 28);
          const w = steps.reduce((a, s) => a + s, 0);
          let x = -w / 2;
          let deepest = 0;
          row.forEach((item, j) => {
            deepest = Math.max(deepest, outline([item], x + 135, y, 200 + (r + j) * 90, shown));
            x += steps[j];
          });
          widest = Math.max(widest, w);
          y += deepest + 34;
        }
      }
      // The branches on each side, dimmed: there is more on the way.
      for (const d of [-1, 1]) {
        const beside = list[i - 1 + d];
        if (beside) set(beside.head, d * (widest / 2 + (narrow ? 300 : 620)), 0, 0.4);
      }
      for (const e of sc.edges) light(e, e.also ? 0 : 1);
      return { cam: frame(shown, 1.7), dur: 1050, dip: 0.16 };
    };
    sc.main = () => (view.i ? [visible()[view.i - 1].head] : []);
    sc.caption = (i, c) => {
      const p = view.who != null ? people[view.who] : null;
      const list = visible();
      if (i === 0) {
        const mine = p ? everyone.filter((s) => reaches(s, view.who)) : everyone;
        const fresh = mine.filter((s) => s.status === 'new').length;
        const n = p ? t('screensOf', { screens: count('nScreens', mine.length), total: everyone.length }) : count('nScreens', everyone.length);
        say(c, p ? doc.name : t('sitemap'), p ? t(mine.length ? 'seesWhat' : 'seesNothing', { name: p.name }) : doc.name, sentence(n + (fresh ? `, ${t('ofNew', { n: fresh })}` : '')));
        if (p) c.append(hops([{ text: t('showAll'), go: () => show(tab, null, 0) }]));
        return;
      }
      const b = list[i - 1];
      const screens = [b, ...flat(kept(b.tree))].map((x) => x.screen);
      say(c, t(p ? 'branchBy' : 'branchOf', { n: i, total: list.length, name: p?.name }), b.name);
      c.append(el('span', 'sr', screens.slice(1).map((s) => sentence(s.name)).join(' ')));
      const flows = [...new Set(screens.flatMap((s) => s.flows))];
      c.append(
        hops([
          ...sc.people
            .filter((q) => q !== view.who && keeps(b.screen, q))
            .slice(0, narrow ? 2 : 4)
            .map((q) => ({
              text: t('seeAs', { name: people[q].name }),
              color: people[q].color,
              go: () => show(tab, q, branches.filter((x) => keeps(x.screen, q)).indexOf(b) + 1),
            })),
          ...flowHops(flows),
        ]),
      );
    };
    sc.label = (k) => (k ? visible()[k - 1].name : t('sitemap'));
    sc.first = () => t('enter');
    return sc;
  }

  /* ---------- Sheets: one scene, unfolding around the persona ---------- */

  function buildSheets(sheets, tab) {
    const sc = newScene('sheet', t('sheets'));
    sc.people = [...new Set(sheets.map((s) => s.person))];
    sc.always = true;
    const portrait = put(sc, el('button', 'portrait'), () => show(tab, view.who, 0));
    const pool = [];
    let filled = null;
    let used = [];

    function blocksOf(sheet) {
      const list = [];
      if (sheet.quote) list.push({ title: t('quote'), kind: 'say', body: [`« ${sheet.quote} »`] });
      const facts = sheet.fields.map((f) => el('p', '', el('span', 'muted', f.label ? `${f.label} : ` : ''), f.value));
      if (sheet.tags.length) facts.push(el('p', 'chips', ...sheet.tags.map((x) => el('i', '', x))));
      if (facts.length) list.push({ title: t('profile'), kind: 'facts', body: facts });
      for (const b of sheet.blocks) {
        const body =
          b.view === 'text'
            ? b.text.split(/\n+/).map((x) => el('p', '', x))
            : b.view === 'tags'
              ? [el('p', 'chips', ...b.items.map((x) => el('i', '', x.text)))]
              : b.view === 'gauges'
                ? b.items.flatMap((x) => {
                    const bar = el('u');
                    bar.style.setProperty('--v', `${Math.max(0, Math.min(100, x.level))}%`);
                    return [el('p', 'gauge-name', x.text), el('div', 'gauge', bar)];
                  })
                : b.items.map((x) => el('p', '', x.text));
        list.push({ title: b.title || t('untitled'), kind: b.view, body });
      }
      // Where they are on the first map they act in.
      const map = scenes.find((x) => x.kind === 'map' && peopleOf(x).includes(sheet.person));
      if (map) {
        const { total, on } = open(map).stepsOf(sheet.person);
        const dots = el('div', 'dots', ...Array.from({ length: total }, (_, k) => el('u', on.includes(k) ? 'is-on' : '')));
        list.push({ title: t('onTheWay'), kind: 'dots', body: [dots, el('p', '', t('stepsOn', { steps: count('nSteps', on.length), total }))] });
      }
      return list;
    }
    function fill(person) {
      if (filled === person) return;
      filled = person;
      const p = people[person];
      portrait.el.replaceChildren(p.photo ? image(p.photo) : p.initials);
      portrait.el.classList.toggle('is-system', !!p.system);
      const list = blocksOf(sheets.find((s) => s.person === person));
      while (pool.length < list.length) {
        const n = put(sc, el('button', 'block'), () => show(tab, view.who, used.indexOf(n) + 1));
        pool.push(n);
      }
      used = list.map((b, k) => {
        const n = pool[k];
        n.title = b.title;
        n.kind = b.kind;
        n.el.classList.toggle('is-say', b.kind === 'say');
        n.el.replaceChildren(...(b.kind === 'say' ? [] : [el('h3', '', b.title)]), ...b.body);
        return n;
      });
      for (const n of sc.nodes) tint(n.el, p.color);
    }
    sc.ready = () => fill(view.who);
    sc.max = () => used.length;
    sc.lay = (i, was) => {
      if (was.sc === sc && was.who !== view.who) for (const n of pool) Object.assign(n, { x: 0, y: 0, o: 0, s: 0.2 });
      const GAP = 26;
      const wait = (n) => Math.min(800, 150 + used.indexOf(n) * 90);
      set(portrait, 0, 0);
      if (narrow) {
        let y = tall(portrait) / 2 + 30;
        for (const n of used) {
          set(n, 0, y + tall(n) / 2, 1, 1, wait(n));
          y += tall(n) + GAP;
        }
      } else {
        // The quote under the portrait, the blocks in columns on both sides, the shortest first.
        const say = used.filter((n) => n.kind === 'say');
        const rest = used.filter((n) => n.kind !== 'say');
        const cols = (rest.length > 6 ? [-430, 430, -850, 850] : [-430, 430]).map((x) => ({ x, h: 0, nodes: [] }));
        for (const n of rest) {
          const col = cols.reduce((m, c) => (c.h < m.h ? c : m));
          col.nodes.push(n);
          col.h += tall(n) + GAP;
        }
        const middle = say.length ? (tall(say[0]) + GAP) / 2 : 0;
        for (const n of say) set(n, 0, tall(portrait) / 2 + GAP + tall(n) / 2, 1, 1, wait(n));
        for (const c of cols) {
          let y = middle - (c.h - GAP) / 2;
          for (const n of c.nodes) {
            set(n, c.x, y + tall(n) / 2, 1, 1, wait(n));
            y += tall(n) + GAP;
          }
        }
      }
      if (i === 0) return { cam: frame([portrait, ...used], 1.25), dur: 1300 };
      used.forEach((n, k) => {
        if (k !== i - 1) n.to.o = 0.3;
      });
      portrait.to.o = 0.5;
      return { cam: frame([used[i - 1]], narrow ? 1 : 1.7, narrow ? 16 : 50), dur: 950, dip: 0.1 };
    };
    sc.main = () => [];
    sc.caption = (i, c) => {
      const p = people[view.who];
      say(c, i ? [p.name, p.role].filter(Boolean).join(', ') : p.role, i ? used[i - 1].title : p.name);
      if (i) c.append(el('span', 'sr', used[i - 1].el.innerText));
      const map = scenes.find((x) => x.kind === 'map' && peopleOf(x).includes(view.who));
      const links = scenes.find((x) => x.kind === 'links' && peopleOf(x).includes(view.who));
      const who = view.who;
      c.append(hops([...(map ? [{ text: t('followPath'), color: p.color, go: () => show(map, who, 0) }] : []), ...(links ? [{ text: t('seeLinks'), go: () => show(links, who, 0) }] : [])]));
    };
    sc.label = (k) => (k ? used[k - 1].title : t('wholeSheet'));
    sc.first = () => t('begin');
    return sc;
  }

  /* ---------- Persona links: the network gathers around one persona ---------- */

  function buildLinks(doc, tab) {
    const sc = newScene('links', doc.name);
    const nodes = new Map();
    // Around a ring, in the order they stand on the page.
    const mid = (k) => doc.people.reduce((n, p) => n + p[k], 0) / Math.max(1, doc.people.length);
    const [mx, my] = [mid('x'), mid('y')];
    const ring = [...new Map(doc.people.map((p) => [p.person, p])).values()].sort((a, b) => Math.atan2(a.y - my, a.x - mx) - Math.atan2(b.y - my, b.x - mx));
    for (const { person } of ring) {
      const p = people[person];
      nodes.set(person, put(sc, tint(el('button', 'person', el('span', p.system ? 'person-face is-system' : 'person-face', p.photo ? image(p.photo) : p.initials), el('span', 'person-name', p.name)), p.color), () => show(tab, person, 0)));
    }
    // Several links between the same two are bent apart.
    const pairs = new Map();
    const ties = doc.ties
      .filter((x) => x.a !== x.b)
      .map((x) => {
        const key = [x.a, x.b].sort((a, b) => a - b).join();
        const n = pairs.get(key) ?? 0;
        pairs.set(key, n + 1);
        const bend = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 46 * (x.a < x.b ? 1 : -1);
        return { ...x, edge: connect(sc, nodes.get(x.a), nodes.get(x.b), { label: x.type, color: x.color, width: x.strength * 4, straight: true, bend }) };
      });
    sc.people = ring.map((p) => p.person);
    const of = (p) => ties.filter((x) => x.a === p || x.b === p).sort((x, y) => y.strength - x.strength);
    const other = (x, p) => (x.a === p ? x.b : x.a);

    sc.max = () => (view.who != null ? of(view.who).length : 0);
    sc.lay = (i) => {
      const [kx, ky] = narrow ? [0.72, 1.15] : [1.55, 0.82];
      for (const x of ties) x.edge.say = false;
      if (view.who == null) {
        const r = Math.max(250, (ring.length * 215) / (2 * Math.PI));
        ring.forEach(({ person }, k) => {
          const a = (k / ring.length) * Math.PI * 2 - Math.PI;
          set(nodes.get(person), Math.cos(a) * r * kx, Math.sin(a) * r * ky, 1, 1, Math.min(700, k * 60));
        });
        for (const x of ties) {
          x.edge.say = !narrow && ties.length <= 12;
          light(x.edge, 0.75);
        }
        return { cam: frame([...nodes.values()], 1.3), dur: 1300 };
      }
      const mine = of(view.who);
      const met = [...new Set(mine.map((x) => other(x, view.who)))];
      const here = nodes.get(view.who);
      set(here, 0, 0, 1, 1.25);
      const grow = Math.max(1, met.length / 7);
      const seen = i ? [other(mine[i - 1], view.who)] : met;
      met.forEach((q, k) => {
        const a = (k / met.length) * Math.PI * 2 - Math.PI / (met.length === 2 ? 1 : 2) + 0.3;
        // The stronger the link, the closer.
        const d = [0, 480, 420, 360][Math.max(...mine.filter((x) => other(x, view.who) === q).map((x) => x.strength))] * grow;
        set(nodes.get(q), Math.cos(a) * d * kx, Math.sin(a) * d * ky, seen.includes(q) ? 1 : 0.16, 1, Math.min(700, k * 70));
      });
      mine.forEach((x, k) => {
        const on = !i || i === k + 1;
        x.edge.say = on;
        light(x.edge, on ? 1 : 0.12, i === k + 1 && x.dir === 'to');
      });
      return { cam: frame([here, ...seen.map((q) => nodes.get(q))], 1.5), dur: 1100, dip: i ? 0.08 : 0 };
    };
    // Nothing to go through before someone is at the centre: the first one is.
    sc.begin = () => (view.who == null && sc.people.length ? () => show(tab, sc.people[0], 0) : null);
    sc.main = () => [];
    sc.caption = (i, c) => {
      if (view.who == null) {
        say(c, t('links'), doc.name, t('linksSum', { links: count('nLinks', ties.length) }));
        return;
      }
      const p = people[view.who];
      const mine = of(view.who);
      if (i === 0) {
        say(c, p.role, t('aroundWho', { name: p.name }), t('linksHint', { links: count('nLinks', mine.length) }));
        c.append(hops([...sheetHop(view.who), { text: t('wholeNetwork'), go: () => show(tab, null, 0) }]));
        return;
      }
      const x = mine[i - 1];
      const q = other(x, view.who);
      const names = x.dir === 'to' ? t('fromTo', { a: people[x.a].name, b: people[x.b].name }) : t('withWho', { a: p.name, b: people[q].name });
      say(c, `${x.type ? `${x.type} · ` : ''}${t(`strength_${x.strength}`)}`, names, x.label ? sentence(x.label) : '');
      c.append(hops([{ text: t('center', { name: people[q].name }), color: people[q].color, go: () => show(tab, q, 0) }]));
    };
    sc.label = (k) => (k ? people[other(of(view.who)[k - 1], view.who)].name : t('wholeNetwork'));
    sc.first = () => t('begin');
    return sc;
  }

  /* ---------- The tabs: a scene each, built when first opened ---------- */

  const scenes = [];
  docs.forEach((doc, k) => {
    if (doc.kind === 'sheet') {
      const tab = scenes.find((s) => s.kind === 'sheet');
      if (tab) tab.docs.push(k);
      else scenes.push({ kind: 'sheet', name: t('sheets'), docs: [k] });
    } else scenes.push({ kind: doc.kind, name: doc.name, docs: [k] });
  });
  const BUILD = { map: buildMap, flow: buildFlow, site: buildSite, links: buildLinks };
  function open(tab) {
    if (!tab.scene) {
      tab.scene = tab.kind === 'sheet' ? buildSheets(tab.docs.map((k) => docs[k]), tab) : BUILD[tab.kind](docs[tab.docs[0]], tab);
      for (const n of tab.scene.nodes) n.el.style.visibility = 'hidden';
      tab.scene.tab = tab;
      tab.scene.root.hidden = true;
    }
    return tab.scene;
  }
  /** Who can be followed there; the whole tab is built to know. */
  const peopleOf = (tab) => open(tab).people;
  const tabOf = (docIndex) => scenes.find((s) => s.docs.includes(docIndex));
  const openDoc = (docIndex, who, i) => {
    const tab = tabOf(docIndex);
    open(tab).restart?.();
    show(tab, who, i);
  };

  /* ---------- Captions ---------- */

  function say(c, small, title, text) {
    c.append(el('small', '', small), el('h2', '', title));
    if (text) c.append(el('p', '', text));
  }
  const fact = (name, value) => el('p', '', el('b', '', `${name} : `), value);
  /** The ways to go on from a stop, as buttons. */
  function hops(list) {
    const d = el('div', 'hops');
    for (const h of list) {
      const b = el('button', `${h.color ? '' : 'is-plain'} ${h.cls ?? ''}`, h.text);
      b.type = 'button';
      if (h.color) tint(b, h.color);
      b.onclick = () => {
        stop();
        h.go();
      };
      d.append(b);
    }
    return list.length ? d : '';
  }
  const flowHops = (list) => list.map((k) => ({ text: t('openDoc', { name: docs[k].name }), go: () => openDoc(k, followed, 0) }));
  const sheetHop = (person) => {
    const tab = scenes.find((s) => s.kind === 'sheet' && peopleOf(s).includes(person));
    return tab ? [{ text: t('seeSheet'), go: () => show(tab, person, 0) }] : [];
  };

  /* ---------- From one stop to another ---------- */

  function clear(sc) {
    for (const n of sc.nodes) {
      n.to = null;
      n.el.classList.remove('is-open', 'is-main', 'is-picked');
    }
    for (const e of sc.edges) light(e, 0);
  }
  /** What the stop leaves out stays where it is, faded. */
  const rest = (sc) => {
    for (const n of sc.nodes) if (!n.to) set(n, n.x, n.y, 0, 0.5);
  };

  function show(tab, who, i = 0) {
    const was = view;
    const sc = open(tab);
    // Someone who isn't there: the whole tab, but they are still followed in the next one.
    if (who != null) followed = who;
    const here = who != null && sc.people.includes(who) ? who : sc.always ? sc.people[0] : null;
    view = { sc, who: here, i };
    zoomed = false;
    sc.root.hidden = false;
    sc.ready?.();
    view.i = Math.max(0, Math.min(sc.max(), i));
    document.body.className = `is-${sc.kind}`;
    caption();
    clear(sc);
    const { cam: to, dur, trail, dip } = sc.lay(view.i, was);
    for (const n of sc.main()) n.el.classList.add('is-main');
    rest(sc);
    const moving = [sc];
    if (was.sc && was.sc !== sc) {
      // The tab left fades where it is; the new one opens from the middle.
      const [dx, dy] = [to.x - cam.x, to.y - cam.y];
      clear(was.sc);
      for (const n of was.sc.nodes) {
        n.x += dx;
        n.y += dy;
      }
      rest(was.sc);
      cam.x = to.x;
      cam.y = to.y;
      for (const n of sc.nodes) Object.assign(n, { x: to.x + (n.to.x - to.x) * 0.15, y: to.y + (n.to.y - to.y) * 0.15, s: 0.2, o: 0 });
      sc.trail.o = 0;
      moving.push(was.sc);
    }
    // Still fading from an earlier change: gone at once.
    for (const s of scenes) if (s.scene && !moving.includes(s.scene)) s.scene.root.hidden = true;
    run(moving, to, dur, trail, dip);
    remember();
  }
  const goTo = (i) => show(view.sc.tab, view.who, i);
  function go(d, auto) {
    if (view.intro) return false;
    const { sc, i } = view;
    if (i + d < 0) return false;
    const begin = d > 0 && sc.begin?.();
    if (begin) {
      begin();
      return true;
    }
    if (d > 0 && sc.ahead && !sc.ahead(auto)) return false;
    if (i + d > sc.max()) return false;
    goTo(i + d);
    return true;
  }

  function caption() {
    const { sc, who, i } = view;
    const c = $('cap');
    c.replaceChildren();
    sc.caption(i, c);
    const n = sc.track ? sc.track() : sc.max() + 1;
    const color = who != null && sc.kind !== 'flow' ? people[who].color : ACCENT;
    $('track').classList.toggle('is-long', n > 24);
    $('track').replaceChildren(
      ...Array.from({ length: n }, (_, k) => {
        const b = tint(el('button', k <= i ? 'is-on' : ''), color);
        b.type = 'button';
        b.disabled = k > sc.max();
        b.setAttribute('aria-label', b.disabled ? t('unseen') : sc.label(k));
        if (!b.disabled) b.title = sc.label(k);
        if (k === i) b.setAttribute('aria-current', 'step');
        b.onclick = () => {
          stop();
          goTo(k);
        };
        return b;
      }),
    );
    $('prev').disabled = i === 0;
    $('next').disabled = sc.canGo ? !sc.canGo() : i >= sc.max() && !sc.begin?.();
    $('next').textContent = i === 0 ? sc.first() : t('next');
    for (const b of $('tabs').children) {
      const on = scenes[b.dataset.k] === sc.tab;
      if (on) {
        b.setAttribute('aria-current', 'page');
        reveal($('tabs'), b);
      } else b.removeAttribute('aria-current');
    }
    $('faces').hidden = sc.people.length === 0;
    for (const b of $('faces').children) {
      const p = Number(b.dataset.person);
      b.hidden = !sc.people.includes(p);
      b.setAttribute('aria-pressed', String(p === who));
      if (p === who) reveal($('faces'), b);
    }
  }
  const reveal = (box, b) => {
    box.scrollLeft = b.offsetLeft - box.offsetLeft - box.clientWidth / 2 + b.offsetWidth / 2;
  };

  /* ---------- The opening: the first tab, tilted, and who to follow ---------- */

  let openingBox = null;
  function openingCam() {
    const { x, y, w, h } = openingBox;
    const z = Math.max(0.16, Math.min(0.85, Math.max((W * 1.25) / w, (H * 0.7) / h)));
    return narrow ? { x, y, z: Math.min(z, 0.5), rx: 50, rz: -20, cx: W / 2, cy: H * 0.13 } : { x, y, z, rx: 50, rz: -24, cx: W * 0.74, cy: H * 0.5 };
  }
  function opening() {
    stop();
    const was = view;
    const sc = open(scenes[0]);
    view = { intro: true, sc, who: null, i: 0 };
    document.body.className = 'is-intro';
    sc.root.hidden = false;
    if (sc.always) view.who = sc.people[0];
    sc.ready?.();
    clear(sc);
    const { cam: whole } = sc.lay(0, was);
    rest(sc);
    const a = area();
    openingBox = { x: whole.x, y: whole.y, w: a.w / whole.z, h: a.h / whole.z };
    const moving = [sc];
    if (was.sc && was.sc !== sc) {
      clear(was.sc);
      rest(was.sc);
      moving.push(was.sc);
    }
    const to = openingCam();
    if (!was.sc) {
      for (const n of sc.nodes) Object.assign(n, { x: n.to.x, y: n.to.y, s: n.to.s, o: 0 });
      Object.assign(cam, to);
    } else if (was.sc !== sc) {
      cam.x = to.x;
      cam.y = to.y;
    }
    run(moving, to, was.sc ? 1300 : 700);
    remember();
  }
  /** Hovering a persona brings their row out on the map behind. */
  function preview(person) {
    if (!view.intro || !view.sc.preview) return;
    clear(view.sc);
    view.sc.preview(person);
    rest(view.sc);
    for (const n of view.sc.nodes) n.to.d = 0;
    run([view.sc], openingCam(), 320);
  }

  /* ---------- The address keeps the place: tab, persona, stop, path of a flow ---------- */

  let written = null;
  function remember() {
    const { intro, sc, who, i } = view;
    written = intro ? '' : [scenes.indexOf(sc.tab) + 1, who ?? '', i, sc.trailIds?.save() ?? ''].join('-').replace(/-+$/, '');
    try {
      history.replaceState(null, '', written ? `#${written}` : location.pathname + location.search);
    } catch {
      // Opened from some places, a page can't change its address: the place is just not kept.
    }
  }
  function fromAddress() {
    const [k, who, i, path] = location.hash.slice(1).split('-');
    const tab = scenes[Number(k) - 1];
    if (!tab) return opening();
    const sc = open(tab);
    sc.trailIds?.load(path ?? '');
    show(tab, who && people[Number(who)] ? Number(who) : null, Number(i) || 0);
  }

  /* ---------- Playing on its own ---------- */

  let timer = 0;
  const icon = (d, fill) => {
    const s = document.createElementNS(SVG, 'svg');
    for (const [k, v] of Object.entries({ width: 18, height: 18, viewBox: '0 0 16 16', fill: fill ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) s.setAttribute(k, v);
    svgEl(s, 'path', { d });
    return s;
  };
  function playIcon() {
    $('play').replaceChildren(timer ? icon('M5 3.5v9M11 3.5v9') : icon('M5 3.5v9l7-4.5z', true));
    $('play').setAttribute('aria-label', t(timer ? 'pause' : 'play'));
    $('play').title = t(timer ? 'pause' : 'playHint');
  }
  function stop() {
    if (!timer) return;
    clearInterval(timer);
    timer = 0;
    playIcon();
  }
  $('play').onclick = () => {
    if (timer) return stop();
    if (!go(1, true)) goTo(0);
    timer = setInterval(() => {
      if (!go(1, true)) stop();
    }, 4200);
    playIcon();
  };

  /* ---------- Buttons, keys, gestures ---------- */

  function fillPage() {
    // Everyone found in a tab, in the project's order.
    const cast = people.map((_, p) => p).filter((p) => scenes.some((s) => peopleOf(s).includes(p)));
    const maps = scenes.filter((s) => s.kind === 'map').map((s) => s.scene.sums);
    const total = (k) => maps.reduce((n, m) => n + m[k], 0);
    // "voulez-vous" stays on one line.
    $('ask').replaceChildren(...t(cast.length ? 'who' : 'what').split(/( )/).map((w) => (w.includes('-') ? el('span', 'nowrap', w) : w)));
    $('sum').textContent = [cast.length ? count('nPeople', cast.length) : '', maps.length ? count('nSteps', total('steps')) : '', maps.length ? count('nActivities', total('cards')) : ''].filter(Boolean).join(', ') + (cast.length ? `. ${t('pick')}` : '');
    $('who').classList.toggle('is-many', cast.length > 8);
    for (const p of cast) {
      const { name, role, color } = people[p];
      const b = tint(el('button', '', face(people[p], 'face'), el('b', '', name), role ? el('small', '', role) : null), color);
      b.type = 'button';
      b.onclick = () => show(scenes.find((s) => peopleOf(s).includes(p)), p, 0);
      b.addEventListener('mouseenter', () => preview(p));
      b.addEventListener('mouseleave', () => preview(null));
      $('who').append(b);
      const f = tint(el('button', people[p].system ? 'is-system' : '', face(people[p], 'face')), color);
      f.type = 'button';
      f.dataset.person = p;
      f.title = role ? `${name}, ${role}` : name;
      f.setAttribute('aria-label', name);
      f.onclick = () => {
        stop();
        const { sc, who, i } = view;
        if (who === p) {
          // Again on the one followed: back to everyone.
          if (!sc.always) followed = null;
          return show(sc.tab, sc.always ? p : null, 0);
        }
        show(sc.tab, p, sc.samePlace?.(p, i) ?? 0);
      };
      $('faces').append(f);
    }
    scenes.forEach((s, k) => {
      const start = () => {
        stop();
        open(s).restart?.();
        show(s, followed, 0);
      };
      const b = el('button', '', s.name);
      b.type = 'button';
      b.dataset.k = k;
      b.onclick = start;
      $('tabs').append(b);
      const a = el('button', 'btn', s.name);
      a.type = 'button';
      a.onclick = start;
      $('also').append(a);
    });
  }
  $('home').onclick = () => {
    followed = null;
    opening();
  };
  $('prev').onclick = () => {
    stop();
    go(-1);
  };
  $('next').onclick = () => {
    stop();
    go(1);
  };
  $('full').onclick = () => {
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    done?.catch?.(() => {});
  };
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = e.target.closest?.('button');
    const nth = Number(e.key) - 1;
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !onButton)) {
      e.preventDefault();
      $('next').click();
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      $('prev').click();
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !view.intro) {
      e.preventDefault();
      stop();
      view.sc.vertical?.(e.key === 'ArrowUp' ? -1 : 1);
    } else if ((e.key === '+' || e.key === '=' || e.key === '-') && !view.intro) {
      const a = area();
      zoomAt(e.key === '-' ? 1 / 1.4 : 1.4, a.cx, a.cy);
    } else if (e.key === '0' && !view.intro) goTo(view.i); else if (e.key === 'Escape' && !document.fullscreenElement) $('home').click();
    else if (e.key === 'f' || e.key === 'F') $('full').click();
    else if (nth >= 0) [...$(view.intro ? 'who' : 'faces').children].filter((b) => !b.hidden)[nth]?.click();
  });

  // A whole board can be moved and zoomed; elsewhere a swipe goes to the next stop.
  const free = () => !view.intro && (zoomed || (view.who == null && (view.i === 0 || view.sc.kind === 'map')));
  const touches = new Map();
  let grab = null;
  function zoomAt(k, x, y) {
    if (move) return;
    zoomed = true;
    const z = Math.max(0.05, Math.min(8, cam.z * k));
    const [wx, wy] = [cam.x + (x - cam.cx) / cam.z, cam.y + (y - cam.cy) / cam.z];
    Object.assign(cam, { z, x: wx - (x - cam.cx) / z, y: wy - (y - cam.cy) / z });
    place();
  }
  const pinch = () => {
    const [a, b] = [...touches.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  stage.addEventListener('pointerdown', (e) => {
    if (!touches.size) dragged = false;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    grab = { x: e.clientX, y: e.clientY, last: touches.size === 2 ? pinch() : null };
  });
  addEventListener('pointermove', (e) => {
    const at = touches.get(e.pointerId);
    if (!at || !grab) return;
    const [dx, dy] = [e.clientX - at.x, e.clientY - at.y];
    if (Math.hypot(e.clientX - grab.x, e.clientY - grab.y) > 8) dragged = true;
    if (!dragged && !grab.last) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if ((!free() && touches.size < 2) || move) return;
    if (touches.size === 2 && grab.last) {
      const p = pinch();
      cam.x -= (p.x - grab.last.x) / cam.z;
      cam.y -= (p.y - grab.last.y) / cam.z;
      zoomAt(p.d / grab.last.d, p.x, p.y);
      grab.last = p;
      dragged = true;
    } else if (touches.size === 1) {
      cam.x -= dx / cam.z;
      cam.y -= dy / cam.z;
      place();
    }
  });
  const drop = (e) => {
    if (!touches.delete(e.pointerId) || !grab) return;
    const dx = e.clientX - grab.x;
    if (e.type === 'pointerup' && !touches.size && !view.intro && !free() && Math.abs(dx) > 50) $(dx < 0 ? 'next' : 'prev').click();
    if (!touches.size) grab = null;
    else grab.last = null;
  };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  stage.addEventListener(
    'wheel',
    (e) => {
      if (view.intro || move) return;
      zoomAt(Math.exp(-e.deltaY / 500), e.clientX, e.clientY);
    },
    { passive: true },
  );

  function measure() {
    W = innerWidth;
    H = innerHeight;
    narrow = W <= 760;
  }
  let resizing = 0;
  addEventListener('resize', () => {
    clearTimeout(resizing);
    resizing = setTimeout(() => {
      measure();
      if (view.intro) opening();
      else goTo(view.i);
    }, 120);
  });
  addEventListener('hashchange', () => {
    if (location.hash.slice(1) !== written) fromAddress();
  });

  // Cards are measured with their texts: once the page's font is there, in every weight.
  const fonts = [400, 500, 700].map((w) => document.fonts.load(`${w} 16px Roboto`));
  Promise.allSettled(fonts).then(() => {
    measure();
    fillPage();
    playIcon();
    fromAddress();
  });
})();
