// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// A sitemap as an upside-down pyramid to zoom into.

/** A sitemap as one tree: several home screens stand under its name, the global screens are a branch of their own. */
function grove(site) {
  const everywhere =
    site.globals.length && site.roots.length ? [{ name: msg('globals'), group: true, seen: [], note: '', extras: [], flows: [], children: site.globals }] : [];
  const top =
    site.roots.length === 1
      ? site.roots[0]
      : { name: site.name, group: true, seen: [], note: '', extras: [], flows: [], children: site.roots.length ? site.roots : site.globals };
  const root = { ...top, children: [...top.children, ...everywhere] },
    all = [];
  (function walk(n, up, depth) {
    n.name = flatText(n.name);
    n.note = flatText(n.note);
    n.up = up;
    n.depth = depth;
    n.r = null;
    all.push(n);
    n.children.forEach((k) => walk(k, n, depth + 1));
  })(root, null, 0);
  const byId = new Map(all.map((n) => [n.id, n]));
  return { root, all, ids: unique(all.map((n) => n.name)), alsoTies: site.also.map((l) => ({ a: byId.get(l.from), b: byId.get(l.to) })).filter((l) => l.a && l.b) };
}
/* Sitemap: the home screen on top, each level opens below. Entering a screen zooms in. */
const tree = (() => {
  const T = $('tstage'),
    c = $('treecv'),
    t = c.getContext('2d'),
    GROVE = SITES.map(grove);
  let all = [],
    root = null,
    ids = [],
    alsoTies = [],
    focus = null,
    kids = new Map(),
    born = 0,
    raf = 0,
    before = 0,
    w0 = 0,
    h0 = 0,
    bg = [223, 241, 232],
    shift = 0,
    boxes = [];
  const who = () => (crew.length && crew.length < ROWS.length ? crew : P.map((_, p) => p));
  /** Who sees a screen: its own list, else those of the screens below, else everyone. */
  const eyes = (n) => (n.seen.length ? n.seen : n.children.length ? [...new Set(n.children.flatMap(eyes))] : P.map((_, p) => p));
  const seen = (n) => who().filter((p) => eyes(n).includes(p));
  const under1 = (n) => (kids.get(n) ?? []).reduce((a, k) => a + (k.group ? 0 : 1) + under1(k), 0);
  /** What one persona reads there instead, when only they are followed. */
  const noteOf = (n) => [(crew.length === 1 && n.noteBy?.[crew[0]]) || n.note, n.extras.join(', ')].filter(Boolean).join(' · ');
  function filter() {
    kids = new Map();
    for (const n of all) {
      const own = who();
      kids.set(
        n,
        n.children.filter((k) => !P.length || own.some((p) => eyes(k).includes(p))),
      );
    }
    while (focus.up && !kids.get(focus.up).includes(focus)) focus = focus.up;
  }
  const levels = (n) => {
    const k = kids.get(n);
    return k.length ? 1 + Math.max(...k.map(levels)) : 0;
  };
  /** Lays the whole tree around the screen visited: its parents above, its children below. */
  function aim() {
    const small = w0 < 700,
      chain = [];
    for (let n = focus; n; n = n.up) chain.unshift(n);
    const top = small ? 142 : 92,
      bottom = h0 - (small ? 84 : 92),
      rowH = [],
      rowY = [];
    let y = top;
    chain.slice(0, -1).forEach((_, i) => {
      rowY[i] = y;
      rowH[i] = small ? 44 : 46;
      y += rowH[i] + (small ? 16 : 20);
    });
    const d = focus.depth,
      deep = levels(focus),
      fh = deep ? (small ? 78 : 92) : Math.min(300, bottom - y - 20);
    rowY[d] = y;
    rowH[d] = fh;
    y += fh;
    const parts = [
        [0.17, 0.36],
        [0.13, 0.24],
        [0.07, 0.13],
      ].slice(0, deep),
      sum = parts.reduce((a, v) => a + v[0] + v[1], 0),
      R = bottom - y;
    parts.forEach(([gap, h], i) => {
      const k = R / Math.max(sum, 0.55);
      y += Math.min(gap * k, 110);
      rowY[d + 1 + i] = y;
      rowH[d + 1 + i] = Math.min(h * k, [small ? 168 : 178, small ? 118 : 140, 84][i]);
      y += rowH[d + 1 + i];
    });
    for (let i = d + deep + 1; i < 9; i++) {
      rowY[i] = Math.max(y + 60, h0 + 40);
      rowH[i] = 60;
      y = rowY[i] + 60;
    }
    // The width of each place: the one of the screen visited is the page's.
    const pad = small ? 10 : 34,
      base = deep ? w0 - 2 * pad : Math.min(w0 * 0.86, 520);
    let slot = base;
    for (let n = focus; n.up; n = n.up) slot *= kids.get(n.up).length;
    let x = w0 / 2;
    {
      let s = base;
      for (let n = focus; n.up; n = n.up) {
        const k = kids.get(n.up);
        x -= (k.indexOf(n) - (k.length - 1) / 2) * s;
        s *= k.length;
      }
    }
    for (const n of all) n.goal = null;
    (function put(n, cx, s) {
      const i = n.depth,
        on = chain.includes(n),
        wide =
          n === focus
            ? deep
              ? Math.min(small ? 250 : 400, s)
              : s - 16
            : on
              ? Math.min(small ? 190 : 260, w0 - 40)
              : Math.min(s - Math.min(14, s * 0.12), i === d + 1 ? 330 : 250, i < d ? 260 : 1e9);
      n.goal = {
        x: on ? w0 / 2 : cx,
        y: rowY[i],
        w: Math.max(3, wide),
        h: rowH[i],
        k: on || i > d ? 1 : 0,
        o: i < d && !on ? 0 : i > d && Math.abs(cx - w0 / 2) > w0 * 1.6 ? 0 : 1,
      };
      const k = kids.get(n);
      k.forEach((q, j) => put(q, cx + (j - (k.length - 1) / 2) * (s / k.length), s / k.length));
    })(root, x, slot);
  }
  const ink2 = words($('ink2')),
    put2 = (s, x, y) => ink2.put(t, s, x, y);
  const line = (s, w) => {
    t.font = `${w} ${s}px Roboto, sans-serif`;
  };
  function sized(text, w, h, max, min) {
    for (let px = max; px >= min; px--) {
      line(px, 700);
      const ls = [];
      let l = '';
      for (const q of text.split(/ |(?<=-)/)) {
        const v = l ? (l.endsWith('-') ? l + q : `${l} ${q}`) : q;
        if (l && t.measureText(v).width > w) {
          ls.push(l);
          l = q;
        } else l = v;
      }
      ls.push(l);
      if (ls.length * px * 1.14 <= h && ls.every((v) => t.measureText(v).width <= w)) return { px, ls };
    }
    return null;
  }
  /** Same rule as the journey: the tree is only drawn again while it moves. */
  function stir() {
    if (!raf && c.closest('.on')) raf = requestAnimationFrame(paint);
  }
  for (const e of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'wheel', 'resize']) addEventListener(e, stir, { passive: true, capture: true });
  function paint(ms) {
    raf = 0;
    moving = false;
    const dt = Math.min(0.05, (ms - before) / 1000 || 0);
    before = ms;
    born += dt;
    boxes = [];
    const k = Math.min(2, devicePixelRatio || 1);
    if (w0 !== innerWidth || h0 !== innerHeight) {
      w0 = innerWidth;
      h0 = innerHeight;
      c.width = w0 * k;
      c.height = h0 * k;
      aim();
    }
    t.setTransform(k, 0, 0, k, 0, 0);
    // The further down, the deeper the water.
    const tone = [
      [223, 241, 232],
      [190, 226, 214],
      [150, 207, 193],
      [118, 189, 176],
    ][Math.min(3, focus.depth)];
    bg = bg.map((v, i) => soft(v, tone[i], dt, 4));
    t.fillStyle = css(bg);
    t.fillRect(0, 0, w0, h0);
    for (const n of all) {
      const g0 = n.goal;
      if (!n.r) {
        if (!g0) continue;
        const u = n.up?.r ?? n.up?.goal ?? g0;
        n.r = still ? { ...g0 } : { x: u.x, y: u.y, w: Math.min(u.w, 40), h: 20, o: 0, k: 0 };
      }
      if (!still && born < 0.35 + n.depth * 0.22) {
        if (n.up?.r) {
          n.r.x = n.up.r.x;
          n.r.y = n.up.r.y;
        }
        continue;
      }
      const to = g0 ?? { ...n.r, o: 0, w: n.r.w * 0.6 };
      for (const q of ['x', 'y', 'w', 'h', 'o', 'k']) n.r[q] = soft(n.r[q], to[q], dt, 5.2);
    }
    t.save();
    t.translate(shift, 0);
    // A coloured thread per persona, from the home screen to those they see.
    t.lineCap = 'round';
    for (const n of all)
      if (n.up && n.r && n.up.r && n.r.o > 0.02 && n.up.r.o > 0.02) {
        const a = n.up.r,
          b = n.r,
          ps = seen(n),
          y1 = a.y + a.h - 6,
          y2 = b.y + 6;
        if (y2 <= y1) continue;
        const lw = clamp(Math.min((b.w / (ps.length + 1.5)) * 0.6, 7), 1.2, 7),
          g1 = Math.min(lw * 1.45, (b.w - 8) / ps.length),
          up = seen(n.up),
          sib = kids.get(n.up),
          j = sib.indexOf(n),
          spread = sib.length > 1 && j >= 0 ? (j / (sib.length - 1) - 0.5) * a.w * 0.72 : 0;
        ps.forEach((p, i) => {
          const xa = a.x + spread + (up.indexOf(p) - (up.length - 1) / 2) * Math.min(3, lw),
            xb = b.x + (i - (ps.length - 1) / 2) * g1,
            m = (y1 + y2) / 2;
          if (Math.max(xa, xb) < -200 || Math.min(xa, xb) > w0 + 200) return;
          t.globalAlpha = Math.min(a.o, b.o) * b.k;
          t.strokeStyle = P[p].color;
          t.lineWidth = lw;
          t.beginPath();
          t.moveTo(xa, y1);
          t.bezierCurveTo(xa, m, xb, m, xb, y2);
          t.stroke();
        });
      }
    for (const n of all) if (n.r && n.r.o > 0.02) card(n);
    shortcuts();
    t.restore();
    t.globalAlpha = 1;
    ink2.end();
    if (moving || born < 2.2 || ptr.size) stir();
  }
  /** "Also reached from": dotted, from one screen to the other, underneath. */
  const on = (n) => {
    for (let q = n; q.up; q = q.up) if (!kids.get(q.up).includes(q)) return false;
    return true;
  };
  const crossing = (n) =>
    alsoTies
      .filter((l) => (l.a === n || l.b === n) && on(l.a) && on(l.b))
      .map((l) => (l.a === n ? { n: l.b, text: msg('leadsTo', { name: l.b.name }) } : { n: l.a, text: msg('reachedFrom', { name: l.a.name }) }));
  function shortcuts() {
    for (const { a, b } of alsoTies) {
      if (!a.r || !b.r || !on(a) || !on(b)) continue;
      const o = Math.min(a.r.o, b.r.o);
      if (o < 0.05 || a.depth < focus.depth || b.depth < focus.depth) continue;
      const lean = Math.sign(b.r.x - a.r.x) || 1,
        xa = a.r.x + lean * a.r.w * 0.22,
        xb = b.r.x - lean * b.r.w * 0.22,
        ya = a.r.y + a.r.h,
        yb = b.r.y + b.r.h,
        dip = Math.max(ya, yb) + clamp(Math.abs(xb - xa) * 0.22, 26, 64);
      t.globalAlpha = o;
      t.strokeStyle = t.fillStyle = '#14172a';
      t.lineWidth = 2.5;
      t.setLineDash([1, 7]);
      t.lineCap = 'round';
      t.beginPath();
      t.moveTo(xa, ya + 4);
      t.bezierCurveTo(xa, dip, xb, dip, xb, yb + 12);
      t.stroke();
      t.setLineDash([]);
      t.beginPath();
      t.moveTo(xb, yb + 2);
      t.lineTo(xb - 6, yb + 13);
      t.lineTo(xb + 6, yb + 13);
      t.closePath();
      t.fill();
    }
  }
  function card(n) {
    const { x, y, w, h, o } = n.r,
      l = x - w / 2;
    if (l > w0 + 40 || l + w < -40 || y > h0) return;
    const chain = n === focus || (n.depth < focus.depth && n.goal?.x === w0 / 2 && n.goal.o),
      dark = chain && !(n === focus && !kids.get(n).length),
      ps = seen(n);
    t.globalAlpha = o;
    t.fillStyle = dark ? '#14172a' : '#fff';
    t.beginPath();
    t.roundRect(l, y, w, h, Math.min(w / 3, h / 2, dark ? 24 : 20));
    t.fill();
    if (n.goal) boxes.push([l + shift, y, w, h, n]);
    t.textBaseline = 'middle';
    const ink = dark ? '#fff' : '#14172a',
      leaf = n === focus && !dark;
    const upright = () => {
      if (h < 74 || w < 17) return;
      let px = Math.min(14, w * 0.62),
        s = n.name;
      line(px, 700);
      while (px > 11 && t.measureText(s).width > h - 16) line(--px, 700);
      while (s.length > 3 && t.measureText(s).width > h - 16) s = `${s.slice(0, -2).trimEnd()}…`;
      t.fillStyle = ink;
      t.save();
      t.translate(x, y + h - 9);
      t.rotate(-Math.PI / 2);
      t.textAlign = 'left';
      put2(s, 0, 1);
      t.restore();
    };
    if (w < 50) return upright();
    const pad = leaf ? 28 : Math.min(18, w * 0.09),
      inn = w - 2 * pad,
      more = under1(n),
      faces = !dark && h > 86,
      fs = leaf ? 44 : w < 100 ? 24 : 30,
      per = Math.max(1, Math.floor((inn + 5) / (fs + 5))),
      lines = Math.ceil(ps.length / per),
      foot = faces ? lines * (fs + 4) + pad * 0.8 : 0;
    const f = sized(
      n.name,
      inn,
      Math.max(16, dark ? h - (n === focus && h > 70 ? 34 : 8) : Math.min(h - foot - 10, h * 0.5)),
      dark ? (n === focus ? 30 : 17) : leaf ? 34 : Math.min(23, 12 + w / 18),
      10,
    );
    if (!f) return upright();
    line(f.px, 700);
    t.fillStyle = ink;
    t.textAlign = dark ? 'center' : 'left';
    const tx = dark ? x : l + pad,
      sub = dark && n === focus && h > 70 && more;
    let ty = dark ? y + h / 2 - (sub ? 11 : 0) - (f.ls.length - 1) * f.px * 0.57 : y + pad + f.px * 0.5;
    f.ls.forEach((v, i) => put2(v, tx, ty + i * f.px * 1.14));
    ty += (f.ls.length - 1) * f.px * 1.14;
    if (sub) {
      line(16, 500);
      put2(count('nBelow', more), x, ty + f.px * 0.5 + 15);
    }
    if (dark) return;
    const note1 = noteOf(n);
    if (note1 && w > 120) {
      const px = leaf ? 21 : 15,
        room = y + h - foot - (ty + f.px * 0.6) - 6;
      line(px, 500);
      const ls = [];
      let v = '';
      for (const q of note1.split(' ')) {
        const s = v ? `${v} ${q}` : q;
        if (v && t.measureText(s).width > inn) {
          ls.push(v);
          v = q;
        } else v = s;
      }
      ls.push(v);
      if (ls.length * px * 1.25 <= room) {
        t.fillStyle = '#3e4462';
        ls.forEach((s, i) => put2(s, l + pad, ty + f.px * 0.6 + 6 + px * 0.6 + i * px * 1.25));
      }
    }
    if (faces) {
      ps.forEach((p, i) => {
        const fx = l + pad + fs / 2 + (i % per) * (fs + 5),
          fy = y + h - pad * 0.8 - fs / 2 - (lines - 1 - Math.floor(i / per)) * (fs + 4);
        t.fillStyle = P[p].color;
        shape(t, p, fx, fy, fs / 2);
        t.fill();
        t.save();
        shape(t, p, fx, fy, fs / 2);
        t.clip();
        t.drawImage(heads[p].canvas, fx - fs / 2, fy - fs / 2, fs, fs);
        t.restore();
      });
    }
    const tag = n.status === 'new' || n.status === 'redo' ? msg(`status_${n.status}`) : n.modal ? msg('modal') : '';
    line(14, 500);
    if (tag && faces && lines <= 1 && inn > ps.length * (fs + 5) + t.measureText(tag).width + 24) {
      line(14, 500);
      const tw = t.measureText(tag).width + 18,
        bx = l + w - pad - tw,
        by = y + h - pad * 0.8 - fs / 2 - 13;
      t.fillStyle = n.status === 'new' ? '#ffe39b' : n.status === 'redo' ? '#ffd0c2' : '#dfe4fb';
      t.beginPath();
      t.roundRect(bx, by, tw, 26, 10);
      t.fill();
      t.fillStyle = '#14172a';
      t.textAlign = 'left';
      put2(tag, bx + 9, by + 13.5);
    }
  }
  function tell() {
    if (layer?.id === 'site') remember();
    const total = under1(root) + (root.group ? 0 : 1),
      some = crew.length > 0 && crew.length < ROWS.length;
    $('sites').textContent = some ? msg('seenByAll', { screens: count('nScreens', total), names: list(crew.map((p) => P[p].name)) }) : count('nScreens', total);
    $('tup').hidden = !focus.up;
    $('tup').textContent = focus.up ? msg('upTo', { name: focus.up.name }) : '';
    const x = crossing(focus)[0],
      f = (focus.flows ?? []).find((k) => FLOWS[k]);
    $('tlinks').replaceChildren(
      ...(f != null ? [h('button', { type: 'button', class: 'pill', onclick: (e) => openFlow(...mid(e.target), f) }, msg('openFlow', { name: FLOWS[f].name }))] : []),
      ...(x ? [h('button', { type: 'button', class: 'pill', onclick: () => to(x.n) }, x.text)] : []),
    );
    $('thint').hidden = !!focus.up;
    $('say').textContent = [
      focus.name,
      noteOf(focus),
      kids.get(focus).length ? msg('belowAre', { names: list(kids.get(focus).map((k) => k.name)) }) : '',
      P.length ? msg('seenBy', { name: list(seen(focus).map((p) => P[p].name)) }) : '',
      ...crossing(focus).map((q) => q.text),
    ]
      .filter(Boolean)
      .join('. ');
  }
  function to(n) {
    focus = n;
    aim();
    tell();
    stir();
  }
  const at = (x, y) =>
    boxes
      .slice()
      .reverse()
      .find((b) => x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + Math.max(b[3], 44))?.[4];
  /** The direct child of the screen visited that is under the finger. */
  const under = (x, y) => {
    let n = at(x, y);
    if (!n)
      n = kids
        .get(focus)
        .slice()
        .sort((a, b) => Math.abs(a.r.x - x) - Math.abs(b.r.x - x))[0];
    while (n && n.up !== focus && n.up) n = n.up;
    return n?.up === focus ? n : null;
  };
  const near = (d) => {
    if (!focus.up) return;
    const k = kids.get(focus.up),
      n = k[k.indexOf(focus) + d];
    if (n) to(n);
  };
  const ptr = new Map();
  let far = 0,
    sx = 0,
    pinch = 0,
    quiet = 0,
    roll = 0;
  T.addEventListener('pointerdown', (e) => {
    if (
      reading(
        e,
        (x, y) => {
          const n = at(x, y);
          if (n) to(n === focus && n.up ? n.up : n);
        },
        !!focus.up,
      )
    )
      return;
    T.setPointerCapture(e.pointerId);
    ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 1) {
      far = 0;
      sx = e.clientX;
    } else {
      const [a, b] = [...ptr.values()];
      pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
      far = 99;
      shift = 0;
    }
  });
  T.addEventListener('pointermove', (e) => {
    if (!ptr.has(e.pointerId)) return;
    ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 2 && pinch) {
      const [a, b] = [...ptr.values()],
        q = Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch;
      if (q > 1.3) {
        const n = under((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        if (n) to(n);
        pinch = 0;
      } else if (q < 0.77) {
        if (focus.up) to(focus.up);
        pinch = 0;
      }
      return;
    }
    if (ptr.size === 1) {
      far = Math.max(far, Math.abs(e.clientX - sx));
      if (far > 8 && far < 99 && focus.up) shift = (e.clientX - sx) * 0.8;
    }
  });
  const end = (e) => {
    if (!ptr.delete(e.pointerId)) return;
    const s = shift;
    shift = 0;
    if (e.type === 'pointercancel' || ptr.size) return;
    if (far <= 8) {
      const n = at(e.clientX, e.clientY);
      if (n) to(n === focus && n.up ? n.up : n);
    } else if (Math.abs(s) > 50) {
      for (const n of all) if (n.r) n.r.x += s;
      near(s > 0 ? -1 : 1);
    } else for (const n of all) if (n.r) n.r.x += s;
  };
  T.addEventListener('pointerup', end);
  T.addEventListener('pointercancel', end);
  T.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const n0 = performance.now();
      if (n0 < quiet) return;
      roll += e.deltaY;
      if (Math.abs(roll) < 50) return;
      if (roll < 0) {
        const n = under(e.clientX, e.clientY);
        if (n) to(n);
      } else if (focus.up) to(focus.up);
      roll = 0;
      quiet = n0 + 500;
    },
    { passive: false },
  );
  still1(T, () => !!focus.up);
  $('tup').onclick = () => {
    if (focus.up) to(focus.up);
  };
  return {
    use(k) {
      siteAt = k;
      ({ all, root, ids, alsoTies } = GROVE[k]);
    },
    open() {
      focus = root;
      born = 0;
      shift = 0;
      for (const n of all) n.r = null;
      w0 = 0;
      filter();
      before = performance.now();
      w0 = 0;
      tell();
      requestAnimationFrame(stir);
    },
    refilter() {
      if (!root) return;
      filter();
      if (w0) aim();
      tell();
      stir();
    },
    key(k) {
      if (k === 'ArrowUp') {
        if (focus.up) to(focus.up);
      } else if (k === 'ArrowDown') {
        const n = kids.get(focus)[0];
        if (n) to(n);
      } else if (k === 'ArrowLeft') near(-1);
      else if (k === 'ArrowRight') near(1);
    },
    to: (n) => {
      if (n.up && !eyes(n).some((p) => who().includes(p))) {
        everyone();
        refresh();
      }
      to(n);
    },
    each: (f) =>
      GROVE.forEach((q, k) =>
        q.all.forEach((n) => {
          if (!n.group) f(n, k);
        }),
      ),
    here: () => ids[all.indexOf(focus)],
    find: (v) => {
      const n = all[ids.indexOf(v)];
      if (n) {
        for (let q = n; q.up; q = q.up) if (!kids.get(q.up).includes(q)) return;
        to(n);
      }
    },
  };
})();
function openSite(x, y, k = siteAt) {
  if (!crew.length) {
    everyone();
    lent = !started;
  }
  tree.use(k);
  $('sitet').textContent = SITES[k].name;
  $('thint').textContent = msg('touchScreen');
  tree.open();
  enter('site', x, y);
}

$('fp').onclick = () => stepFlow(-1);
$('fn').onclick = () => stepFlow(1);
$('fb').onclick = leave;
$('fs').onclick = () => openSite(...mid($('fs')));
$('visit').onclick = () => openSite(...mid($('visit')));
$('flow').prepend(back());
$('site').prepend(back());
let sw = null;
$('track').addEventListener('pointerdown', (e) => {
  sw = [e.clientX, e.clientY];
});
$('track').addEventListener('pointerup', (e) => {
  if (!sw) return;
  const dx = e.clientX - sw[0],
    dy = e.clientY - sw[1];
  sw = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 45) return;
  slid = e.timeStamp;
  if (Math.abs(dy) > Math.abs(dx)) return swap(dy < 0 ? 1 : -1);
  if (dx > 0 || spot < trail.length - 1) stepFlow(dx > 0 ? -1 : 1);
});
/* A gesture doesn't count as a click too. */
let slid = -1e9;
$('track').addEventListener(
  'click',
  (e) => {
    if (e.timeStamp - slid < 80) {
      e.stopPropagation();
      e.preventDefault();
    }
  },
  true,
);
/** The keyboard inside an open door. */
function layerKey(e) {
  if (e.key === 'Escape') leave();
  else if (layer.id === 'site') tree.key(e.key);
  else if (layer.id === 'flow') flowKey(e);
}
function flowKey(e) {
  if (e.key === 'ArrowRight') return stepFlow(1);
  if (e.key === 'ArrowLeft') return stepFlow(-1);
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const fork = asks(trail[spot]),
    all = fork ? [...$('track').children[spot].querySelectorAll('.ans button')] : [],
    i = all.indexOf(document.activeElement),
    way = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
  if (way) {
    e.preventDefault();
    if (all.length) all[i < 0 ? (way > 0 ? 0 : all.length - 1) : (i + way + all.length) % all.length].focus({ preventScroll: true });
    else swap(way);
  } else if (all[e.key - 1]) all[e.key - 1].click();
  // At a choice, when nothing has the focus, Tab goes straight to the answers.
  else if (e.key === 'Tab' && !e.shiftKey && all.length && (document.activeElement === document.body || !document.activeElement.checkVisibility?.())) {
    e.preventDefault();
    all[0].focus({ preventScroll: true });
  }
}
