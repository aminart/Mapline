// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// The journey: the map followed step by step, painted on a canvas, its words real ones on top.

/* ---------- The map shown ---------- */

let mapAt = 0;
let M = { name: '', phases: [], cards: [], links: [], needs: {} };
let STEPS = [];
let N = 0;
let ROWS = P.map((_, p) => p);
let says = [];
let firsts = [];
let bits = [];
let rows = [];
let hands = [];
let marks = [];
let bare = true;
let stepIds = [];
let BEST = 0;
const order = (all) => all.sort((x, y) => ROWS.indexOf(x) - ROWS.indexOf(y));
const sceneText = (s) => STEPS[s].scene?.text ?? '';
const badge = (op, px) => px * (op === 'or' ? 1.55 : 1.3);
/** One line per piece when there is room, else one after the other. */
function rich(parts, w, h, max, min) {
  const key = `*${parts.map((q) => q.op + q.text).join('|')}|${Math.round(w)}|${Math.round(h)}|${max}`;
  if (fitted.has(key)) return fitted.get(key);
  const lay = (px, split) => {
    font(px, 700);
    const sp = px * 0.28,
      out = [];
    let l = null,
      x = 0;
    const open = (x0) => {
      l = [];
      x = x0;
      out.push(l);
    };
    open(0);
    for (const q of parts) {
      let lead = 0;
      if (q.op) {
        const b = badge(q.op, px);
        if (split || x + b + sp * 2 > w) open(0);
        else if (x) x += sp * 1.6;
        l.push({ op: q.op, x, w: b });
        x += b + sp * 1.4;
        if (split) lead = x;
      }
      let run = null;
      for (const word of q.text.split(' ')) {
        const ww = g.measureText(word).width;
        if (x + (run ? sp : 0) + ww > w && (run || x > lead)) {
          open(lead);
          run = null;
        }
        if (run) {
          run.t += ` ${word}`;
          x = run.x + g.measureText(run.t).width;
        } else {
          run = { t: word, x };
          l.push(run);
          x += ww;
        }
      }
    }
    return { px, ls: out, ok: out.length * px * 1.2 <= h + 2.5 && out.every((v) => v.every((u) => u.x + (u.w ?? g.measureText(u.t).width) <= w + 1)) };
  };
  const best = (split) => {
    for (let px = max; px >= min; px--) {
      const v = lay(px, split);
      if (v.ok) return v;
    }
    return null;
  };
  const A = best(true),
    B = parts.length > 1 ? best(false) : null,
    v = (A && (!B || A.px >= B.px * 0.72) ? A : B) ?? (parts.length > 1 ? rich([{ op: '', text: `${parts[0].text}…` }], w, h, max, min) : null);
  fitted.set(key, v);
  return v;
}
function flag(op, x, y, px) {
  const w = badge(op, px),
    h = px * 0.92;
  g.fillStyle = '#10132a';
  g.beginPath();
  g.roundRect(x, y - h / 2, w, h, h / 2);
  g.fill();
  if (op === 'or') {
    const word = msg('or');
    font(px * 0.6, 700);
    g.fillStyle = '#fff';
    put(word, x + (w - g.measureText(word).width) / 2, y + 0.5);
  } else {
    g.strokeStyle = '#fff';
    g.lineWidth = Math.max(1.6, px * 0.1);
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(x + w * 0.26, y);
    g.lineTo(x + w * 0.74, y);
    g.moveTo(x + w * 0.56, y - h * 0.22);
    g.lineTo(x + w * 0.74, y);
    g.lineTo(x + w * 0.56, y + h * 0.22);
    g.stroke();
  }
  g.fillStyle = '#10132a';
}
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** A small screen: this step opens on a flow. */
function screenMark(x, y, z) {
  g.fillStyle = '#14172a';
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, z / 2, 0, 7);
  g.stroke();
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.roundRect(x - z * 0.15, y - z * 0.27, z * 0.3, z * 0.54, z * 0.07);
  g.fill();
  g.fillStyle = '#14172a';
  g.fillRect(x - z * 0.09, y - z * 0.18, z * 0.18, z * 0.3);
}
function enterFlow(s, x, y) {
  const all = flowsAt(s);
  step = s;
  if (all.length === 1) openFlow(x, y, all[0]);
  else go(s);
}
const pains = (s, p) => M.needs[p]?.[s]?.pains ?? [],
  needs = (s, p) => M.needs[p]?.[s]?.needs ?? [];
/* What the viewer chose to see over the map: the pains, the needs, the free rows. */
let aches = true,
  wants = false,
  lined = true,
  acheK = 1,
  linedK = 1;
/** The pains to show: also those the counter brings out while they are hidden. */
const sore = () => aches || (only === 'pain' && whole);
/** Whether a persona has something at a step: an activity, or only a pain or a need. */
const there = (s, p) => !!says[s][p] || pains(s, p).length > 0 || needs(s, p).length > 0;
/** How tense a step is for a persona, read from their pains only: about 1 when something hurts, negative when all goes well. */
const strain = (s, p) => {
  const n = pains(s, p).length;
  return acheK * (n ? Math.min(1.25, 0.9 + n * 0.12) : says[s][p] ? -0.55 : 0);
};
/* What the counters bring out: nothing, the pains or the needs. */
let only = null,
  lastOnly = 'pain',
  dim = 0,
  hot = null,
  DT = 0;
const lits = (s, p) => (lastOnly === 'pain' ? pains(s, p) : needs(s, p)).length > 0,
  fade = (on) => (on ? 1 : 1 - 0.82 * dim);
/** The free rows that say something at a step: on two columns beyond three, then by turns when there are still too many. */
function grid(s) {
  const all = rows.filter((q) => q.cells[s]),
    across = !narrow && all.length > 3 ? 2 : 1,
    most = narrow ? 4 : 3,
    lines = Math.min(most, Math.ceil(all.length / across));
  return { all, across, lines, turns: Math.max(1, Math.ceil(all.length / (across * most))) };
}
let lanes = [],
  lanesFor = '';
/** Two handovers of one step share a lane only when they don't cross. */
function plan() {
  const k = `${mapAt}:${crew.join()}`;
  if (k === lanesFor) return;
  lanesFor = k;
  lanes = STEPS.map(() => []);
  for (const l of hands) {
    l.self = l.a.person === l.b.person;
    l.on = crew.includes(l.a.person) && crew.includes(l.b.person);
    if (!l.on || l.a.step !== l.b.step) continue;
    const at = [ROWS.indexOf(l.a.person), ROWS.indexOf(l.b.person)],
      lo = Math.min(...at),
      hi = Math.max(...at),
      t = lanes[l.a.step];
    let i = t.findIndex((u) => u.every(([x, y]) => hi <= x || lo >= y));
    if (i < 0) {
      i = t.length;
      t.push([]);
    }
    t[i].push([lo, hi]);
    l.lane = i;
  }
}
let found = null;
const phaseAt = (s) => M.phases.findIndex((f) => s >= f.from && s <= f.to),
  phaseOf = (s) => M.phases[phaseAt(s)]?.title ?? '';

let W = 0,
  H = 0,
  narrow = false,
  crew = [],
  step = 0,
  whole = false,
  started = false,
  playing = false,
  beat = 0,
  now = 0,
  last = 0,
  since = 0,
  hits = [];
let vis = [],
  row = P.map(() => 0),
  pic = [],
  tone = [];
let pages = 1,
  spots = [],
  pos = 0,
  away = 0,
  drift = 0,
  drag = null,
  geo;
const shown = (s) => crew.some((p) => there(s, p));
const path = () => {
  const all = STEPS.map((_, s) => s),
    mine = crew.length < ROWS.length && crew.length ? all.filter(shown) : all;
  return mine.length ? mine : all;
};

/** Everything comes from three things: the steps shown, where the journey is, and how far back we stand. */
function layout() {
  const flat = !narrow && H < 720,
    top = narrow ? 68 : flat ? 76 : 84,
    bottom = H - lerp(narrow ? 104 : flat ? 110 : 116, narrow ? 106 : flat ? 114 : 118, ease(away)),
    side = narrow ? 34 : 134;
  const idx = [];
  let n = 0;
  vis.forEach((v, s) => {
    idx[s] = n;
    n += v;
  });
  n = Math.max(1, n);
  const headH = narrow ? 104 : flat ? lerp(98, 108, ease(away)) : 122,
    o = ease(away);
  // Whoever acts at this step takes the room, whoever waits makes themselves small.
  const near = (p) => {
    let t = 0;
    STEPS.forEach((_, s) => {
      if (there(s, p)) t += vis[s] * clamp(1 - Math.abs(idx[s] - pos));
    });
    return clamp(t);
  };
  const weight = P.map((_, p) => (row[p] < 0.01 ? 0 : row[p] * lerp(lerp(0.4, 1, near(p)), 1, o))),
    total = Math.max(
      0.4,
      weight.reduce((x, y) => x + y, 0),
    );
  // Free rows only take room at the steps where they say something; from afar, all of them are there, closer when they are many.
  const told = STEPS.reduce((k, _, s) => k + vis[s] * clamp(1 - Math.abs(idx[s] - pos)) * grid(s).lines, 0),
    free = bottom - top - headH,
    // The words of a path's own arrow hang under its ribbon: the rows leave them room.
    hang = 14 * (1 - o) * STEPS.reduce((k, _, s) => k + (hands.some((l) => l.self && l.on && l.a.step === s) ? vis[s] * clamp(1 - Math.abs(idx[s] - pos)) : 0), 0),
    toolsH = lerp(hang + told * linedK * (narrow ? 26 : 30), Math.min(rows.length * (narrow ? 26 : flat ? 32 : 38), free * (narrow ? 0.3 : 0.4)) * linedK, o),
    space = free - toolsH,
    wide = narrow ? 0.66 : 0.82,
    strip = (space * (1 - wide) - 14) * (narrow ? 0.52 : 0.62) >= 38 || total < 4,
    rowMax = narrow ? 104 : 128,
    rowsH = bare
      ? Math.min(total * (narrow ? 132 : 170), space - lerp(wants || aches ? 122 : 100, narrow ? 112 : 66, o))
      : Math.min(total * rowMax, space * lerp(0.42, lerp(0.58, strip ? wide : (space - (narrow || flat ? 16 : 40)) / space, o), clamp((total - 1.5) / 5.5))),
    room = space - rowsH - 14;
  const picH = bare ? 0 : narrow ? Math.min(room, (W - 44) * 0.84) : room,
    low = bare ? lerp((room - 70) * 0.35, narrow ? 104 : 56, o) : (room - picH) * 0.35;
  const big = narrow ? W - 44 : Math.min(W * 0.64, Math.max(picH * 1.4, 640)),
    small = narrow ? W * 0.42 : Math.min(300, W * 0.2);
  const one = (W - side - (narrow ? 12 : 40)) / n;
  let x = 0;
  const cols = STEPS.map((_, s) => {
    const f = ease(1 - Math.abs(idx[s] - pos)) * (1 - o);
    const w = vis[s] * lerp(lerp(small, big, f), one, o);
    const c = { x, w, f };
    x += w;
    return c;
  });
  // The camera's centre slides from one step to the next.
  const mid = (i) => {
    let a = null;
    for (let s = 0; s < N; s++) {
      if (vis[s] < 0.02) continue;
      const c = cols[s],
        m = c.x + c.w / 2;
      if (idx[s] >= i) {
        if (!a) return m;
        const t = (i - a.i) / Math.max(1e-6, idx[s] - a.i);
        return lerp(a.m, m, t);
      }
      a = { i: idx[s], m };
    }
    return a ? a.m : 0;
  };
  const cam = lerp(mid(pos), x / 2, o);
  for (const c of cols) c.x += W / 2 - cam + o * (side / 2 - (narrow ? 0 : 14));
  let y = top + headH + low + picH + 14;
  const ry = P.map(() => ({ y, h: 0 }));
  for (const p of ROWS) {
    const h = (rowsH / total) * weight[p];
    ry[p] = { y, h };
    y += h;
  }
  return { flat, top, bottom, headH, picH, cols, idx, n, o, ry, picBottom: top + headH + low + picH, rowsH, toolsH, hang };
}
const mixc = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const css = (c, a = 1) => `rgba(${c.map(Math.round)},${a})`;
function cover(im, x, y, w, h, k = 1, ox = 0.5) {
  const q = Math.max(w / im.width, h / im.height) * k,
    sw = w / q,
    sh = h / q;
  g.drawImage(im, (im.width - sw) * ox, (im.height - sh) * 0.62, sw, sh, x, y, w, h);
}

function draw(dt) {
  hits = [];
  spots = [];
  const goal = path();
  vis.forEach((v, s) => {
    vis[s] = soft(v, goal.includes(s) ? 1 : 0, dt, 6);
  });
  row.forEach((v, p) => {
    row[p] = soft(v, crew.includes(p) ? 1 : 0, dt, 6);
  });
  DT = dt;
  if (only) lastOnly = only;
  dim = soft(dim, only && whole ? 1 : 0, dt, 9);
  acheK = soft(acheK, sore() ? 1 : 0, dt, 6);
  linedK = soft(linedK, lined ? 1 : 0, dt, 6);
  away = soft(away, whole ? 1 : 0, dt, 3.6);
  let k = 0;
  const at =
    vis.map((v) => {
      const i = k;
      k += v;
      return i;
    })[step] ?? 0;
  if (!started) {
    drift = N > 1 ? (drift + dt * (still ? 0 : 0.16)) % (N - 1) : 0;
    pos = drift;
  } else if (!drag) pos = soft(pos, at, dt, 4.2);
  geo = layout();
  plan();
  const { cols, idx, o, ry } = geo;
  // The step's mood fills the whole screen.
  let near = [0, 0, 0],
    sum = 0;
  cols.forEach((c, s) => {
    const w = vis[s] * clamp(1 - Math.abs(idx[s] - pos));
    if (w > 0) {
      near = near.map((v, i) => v + tone[s][i] * w);
      sum += w;
    }
  });
  let bg = sum > 0.01 ? near.map((v) => v / sum) : [46, 58, 110];
  if (!started) bg = [46, 58, 110];
  bg = mixc(bg, [240, 242, 251], started ? o : 0);
  const night = 1 - ease((bg[0] * 0.3 + bg[1] * 0.59 + bg[2] * 0.11 - 90) / 70),
    ink = mixc([20, 23, 42], [255, 255, 255], night);
  g.fillStyle = css(bg);
  g.fillRect(0, 0, W, H);
  if (!started) {
    $('doors').classList.add('off');
    return opening();
  }
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  let shot = null;
  // Pictures and titles.
  cols.forEach((c, s) => {
    if (vis[s] < 0.02 || c.x > W || c.x + c.w < 0) return;
    const gap = lerp(narrow ? 6 : 12, narrow ? 1.5 : 5, o),
      x = c.x + gap,
      f = c.f,
      a = vis[s],
      h = geo.picH * lerp(lerp(0.62, 1, f), narrow ? 0.52 : 0.62, o),
      full = Math.max(0.5, c.w - 2 * gap),
      w = narrow ? full : Math.min(full, Math.max(h * 1.4, 120));
    if (f > 0.9) shot = { x, w, y: geo.picBottom - h, h, full };
    const name = STEPS[s].title,
      y = geo.picBottom - h,
      lit0 = o > 0.5 ? fade(crew.some((p) => lits(s, p))) : 1,
      r = Math.min(w / 2, lerp(16, 28, f) * (o > 0.5 && narrow ? 0.35 : 1));
    g.save();
    g.globalAlpha = a;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.clip();
    // The picture shifts a little on the way: the scenery looks deep.
    const par = clamp(0.5 + ((x + w / 2 - W / 2) / W) * 0.55);
    if (!bare) {
      g.globalAlpha = a * lit0 * (o > 0.05 ? clamp((h - 16) / 16) : 1);
      if (pic[s]) cover(pic[s], x, y, w, h, 1 + 0.06 * f, par);
      else blank(s, x, y, w, h);
    }
    g.restore();
    hits.push(
      bare
        ? [x, y - 34, full, geo.bottom - y + 34, () => go(s)]
        : [x, y - 30, w, h + 30, () => (s === step && !whole && STEPS[s].scene?.img ? enlarge(STEPS[s].scene.img, name) : go(s))],
    );
    if (o > 0.9) spots.push([s, msg('stepName', { name }), x + w / 2, bare ? y - 14 : y + h / 2, w, bare ? 28 : h, () => go(s)]);
    const big = narrow ? 31 : geo.flat ? 42 : 52;
    if (f > 0.02) {
      const px = lerp(15, Math.min(big, fit(name, full - 8, big * 1.3, big, 18).px), f);
      font(px, 700);
      g.fillStyle = css(ink);
      g.globalAlpha = a * clamp(f * 1.6);
      put(name, x + (narrow ? 2 : 4), y - (narrow ? 58 : geo.flat ? 54 : 66));
      const t = sceneText(s) || (bare ? phaseOf(s) : '');
      font(narrow ? 16 : 20, 500);
      g.globalAlpha = a * clamp(f * 3 - 2);
      wrap(t, full - 8)
        .slice(0, 2)
        .forEach((l, i, all) => put(l, x + (narrow ? 2 : 4), y - (all.length > 1 ? 34 : geo.flat ? 19 : 24) + i * (narrow ? 20 : 25)));
    }
    const opens = flowsAt(s).length > 0,
      thinPic = bare || h < 34,
      mark = opens && thinPic && c.w > 62 ? 24 : 0;
    if (f < 0.6 && c.w > 62) {
      font(narrow ? 13 : 15, 700);
      g.globalAlpha = a * lit0 * clamp(1 - f * 2) * (o > 0.05 ? 1 : 0.75);
      g.fillStyle = css(ink);
      let short = name;
      if (o > 0.5) {
        font(fit(name, full - 2 - mark, 18, narrow ? 13 : 15, 11).px, 700);
        while (short.length > 4 && g.measureText(short).width > full + 3 - mark) short = `${short.slice(0, -2).trimEnd()}…`;
      }
      put(o > 0.5 ? short : wrap(name, w)[0], x + 3, y - 14);
    }
    if (opens && o > 0.3) {
      const z = narrow ? 17 : 22,
        mx = c.w > 62 ? x + w - z / 2 - (thinPic ? 0 : 5) : x + w / 2,
        my = c.w <= 62 && thinPic ? y + 5 : thinPic ? y - 14 : y + h - z / 2 - 4;
      g.globalAlpha = a * o;
      screenMark(mx, my, c.w <= 62 && thinPic ? 13 : z);
      hits.unshift([mx - 14, my - 14, 28, 28, () => enterFlow(s, mx, my)]);
      if (o > 0.9) spots.push([100 + s, msg('screensOfStep', { name }), mx, my, z + 8, z + 8, () => enterFlow(s, mx, my)]);
    }
    if (o > 0.05 && c.w <= 62) {
      font(13, 500);
      g.save();
      g.globalAlpha = a * o * lit0;
      g.fillStyle = css(ink);
      g.translate(x + w / 2 + 2, y - 8);
      g.rotate(-1.05);
      put(name, 0, 0);
      g.restore();
    }
    g.globalAlpha = 1;
  });
  // A ribbon per persona: wide where they act, a thread where they only pass.
  P.forEach((q, p) => {
    if (row[p] < 0.02) return;
    const { y, h } = ry[p],
      mid = y + h / 2,
      full = Math.max(3, h / 2 - (narrow ? 3 : 4)),
      thin = lerp(3.5, 2.5, o),
      seg = [];
    cols.forEach((c, s) => {
      if (vis[s] > 0.02) seg.push({ s, x0: c.x, x1: c.x + c.w, on: !!says[s][p], there: there(s, p), f: c.f });
    });
    const a = seg.findIndex((v) => v.there),
      b =
        seg.length -
        1 -
        seg
          .slice()
          .reverse()
          .findIndex((v) => v.there);
    if (a < 0) return;
    const use = seg.slice(a, b + 1),
      up = [],
      bend = lerp(narrow ? 13 : 26, narrow ? 2 : 9, o);
    // From afar, the ribbon sinks where it hurts and rises where all goes well.
    use.forEach((v, i) => {
      v.dy = v.on ? o * h * 0.13 * strain(v.s, p) : 0;
      const t = v.on ? full * lerp(lerp(0.72, 1, v.f), 0.74, o) * clamp(vis[v.s] * 1.2) + thin : thin,
        g0 = v.on ? Math.min(lerp(bend, narrow ? 5 : 17, o), (v.x1 - v.x0) / 3) : 0;
      up.push([v.x0 + (i ? g0 : Math.min(g0, bend)), t, i > 0, v.dy], [v.x1 - (i < use.length - 1 ? g0 : Math.min(g0, bend)), t, false, v.dy]);
      v.red = v.on && strain(v.s, p) > 0 ? o * Math.max(4, (full * 0.74 + thin) * 0.3 * strain(v.s, p)) : 0;
    });
    const R = Math.min(up[0][1], 22, (up[1][0] - up[0][0]) / 2),
      E0 = up[0],
      E1 = up[up.length - 1],
      Y = (e, sg) => mid + e[3] + sg * e[1];
    const curve = (A, B, sg) => {
      const m = (A[0] + B[0]) / 2;
      g.bezierCurveTo(m, Y(A, sg), m, Y(B, sg), B[0], Y(B, sg));
    };
    g.beginPath();
    g.moveTo(E0[0], Y(E0, -1) + R);
    g.quadraticCurveTo(E0[0], Y(E0, -1), E0[0] + R, Y(E0, -1));
    for (let i = 1; i < up.length; i++) {
      if (i === up.length - 1) {
        g.lineTo(E1[0] - R, Y(E1, -1));
        g.quadraticCurveTo(E1[0], Y(E1, -1), E1[0], Y(E1, -1) + R);
        g.lineTo(E1[0], Y(E1, 1) - R);
        g.quadraticCurveTo(E1[0], Y(E1, 1), E1[0] - R, Y(E1, 1));
      } else if (up[i][2]) curve(up[i - 1], up[i], -1);
      else g.lineTo(up[i][0], Y(up[i], -1));
    }
    for (let i = up.length - 2; i >= 0; i--) {
      if (up[i + 1][2]) curve(up[i + 1], up[i], 1);
      else g.lineTo(i ? up[i][0] : E0[0] + R, Y(up[i], 1));
    }
    g.quadraticCurveTo(E0[0], Y(E0, 1), E0[0], Y(E0, 1) - R);
    g.closePath();
    // Whoever doesn't act at this step steps back: their colour melts into the mood.
    const here = clamp(seg.reduce((k, v) => k + (v.on ? vis[v.s] * clamp(1 - Math.abs(idx[v.s] - pos)) : 0), 0)),
      hush = (1 - here) * (1 - o),
      base = rgb(q.color),
      grey = base[0] * 0.3 + base[1] * 0.59 + base[2] * 0.11;
    g.globalAlpha = row[p];
    g.fillStyle = css(mixc(mixc(base, [grey, grey, grey], hush * 0.45), bg, hush * 0.5));
    g.fill();
    if (o > 0.05) {
      g.save();
      g.clip();
      use.forEach((v) => {
        if (!v.on) return;
        const n = strain(v.s, p),
          half = full * 0.74 + thin,
          y0 = mid + v.dy - half;
        g.globalAlpha = o * row[p];
        if (n > 0) {
          const e = v.red / o;
          g.fillStyle = '#e0193c';
          g.fillRect(v.x0, mid + v.dy + half - e, v.x1 - v.x0, e + h);
        } else {
          const G = g.createLinearGradient(0, y0, 0, y0 + 2 * half);
          G.addColorStop(0, 'rgba(255,255,255,.36)');
          G.addColorStop(0.7, 'rgba(255,255,255,0)');
          g.fillStyle = G;
          g.fillRect(v.x0, y0, v.x1 - v.x0, 2 * half);
        }
      });
      g.restore();
    }
    // The texts. Only the current step is written large.
    const face = clamp(full * 1.5, 26, narrow ? 54 : 78);
    use.forEach((v) => {
      if (!v.on || v.x1 < 0 || v.x0 > W) return;
      const gutter = lanes[v.s].length * lerp(lerp(0, narrow ? 17 : 26, v.f), narrow ? 0 : 6, o),
        w0 = v.x1 - v.x0 - 2 * bend - gutter,
        room = w0 - face * v.f - 26;
      if (w0 < 50) return;
      const fh = full * 2 * lerp(0.72, 1, v.f) - 8 - Math.max(0, v.red - 4) * 0.8,
        big1 = v.f > 0.5,
        t = big1
          ? rich(bits[v.s][p], w0 - face - 34, fh, narrow ? 21 : 30, 12)
          : fit(
              o > 0.5 ? firsts[v.s][p] : says[v.s][p],
              Math.max(48, lerp(w0 - lerp(16, 4, o), w0 - face - 34, v.f > 0.5 ? 1 : 0)),
              fh,
              v.f > 0.5 ? (narrow ? 21 : 30) : lerp(narrow ? 13 : 16, 14, o),
              o > 0.5 ? 11 : 12,
            );
      const show = v.f > 0.5 ? clamp(v.f * 4 - 2.6) : clamp(1 - v.f * 4) * 0.8;
      if (
        show <= 0 ||
        !t ||
        (!big1 &&
          t.ls.some((l) => {
            font(t.px, 700);
            return g.measureText(l).width > w0 + bend;
          })) ||
        t.ls.length * t.px * 1.16 > fh + 6
      )
        return;
      g.globalAlpha = row[p] * show * vis[v.s] * (1 - hush * 0.45) * (o > 0.5 ? fade(lits(v.s, p)) : 1);
      g.fillStyle = '#10132a';
      font(t.px, 700);
      const tx = v.x0 + bend + (v.f > 0.5 ? face + 24 : 8);
      const tagged = v.f > 0.5 && fh > 62 && t.ls.length * t.px * 1.16 + 22 < fh,
        dy = tagged ? 10 : 0;
      t.ls.forEach((l, i) => {
        const ly = mid + v.dy - v.red / 2 + dy + (i - (t.ls.length - 1) / 2) * t.px * 1.18;
        if (big1)
          l.forEach((u) => {
            if (u.op) flag(u.op, tx + u.x, ly, t.px);
            else {
              font(t.px, 700);
              put(u.t, tx + u.x, ly);
            }
          });
        else put(l, tx, ly);
      });
      if (tagged) {
        font(narrow ? 14 : 16, 500);
        const ny = mid + dy - t.ls.length * t.px * 0.58 - 10;
        put(q.name, tx, ny);
        labels(marks[v.s][p], tx + g.measureText(q.name).width + 14, ny, v.x1 - bend - gutter - 8);
      } else if (big1) {
        // No line to spare for them: after the last words.
        const last = t.ls.at(-1).at(-1);
        font(t.px, 700);
        const x = tx + last.x + (last.op ? last.w : g.measureText(last.t).width) + 14;
        labels(marks[v.s][p], x, mid + v.dy - v.red / 2 + ((t.ls.length - 1) / 2) * t.px * 1.18, v.x1 - bend - gutter - 8);
      }
    });
    if (o > 0.05) {
      g.globalAlpha = o * row[p];
      g.fillStyle = css(bg);
      use.forEach((v, i) => {
        if (i && v.on && use[i - 1].on) g.fillRect(v.x0 - 1, y, 2, h);
      });
      g.globalAlpha = 1;
    }
    if (o > 0.5)
      use.forEach((v) => {
        if (v.on) hits.push([v.x0, y, v.x1 - v.x0, h, () => go(v.s)]);
      });
    if (dim > 0.01 && o > 0.5)
      use.forEach((v) => {
        if (v.on && !lits(v.s, p)) {
          g.globalAlpha = 0.8 * dim * o;
          g.fillStyle = css(bg);
          g.fillRect(v.x0 + 1, y, v.x1 - v.x0 - 2, h);
        }
      });
    g.globalAlpha = 1;
    if (found?.p === p && now - found.t < 2.4) {
      const v = use.find((u) => u.s === found.s);
      if (v?.on) {
        g.globalAlpha = Math.min(1, (2.4 - (now - found.t)) * 1.5);
        g.strokeStyle = '#14172a';
        g.lineWidth = 5;
        g.beginPath();
        g.roundRect(v.x0 + 6, mid - full + 1, v.x1 - v.x0 - 12, 2 * full - 2, 18);
        g.stroke();
        g.globalAlpha = 1;
      }
    }
    // The persona travels on their ribbon.
    const i0 = clamp(pos, 0, idx[N - 1] + vis[N - 1]),
      A = seg.findIndex((v, i) => i === seg.length - 1 || idx[seg[i + 1].s] > i0 + 1e-6),
      va = seg[Math.max(0, A)],
      vb = seg[Math.min(seg.length - 1, A + 1)];
    const ft = clamp((i0 - idx[va.s]) / Math.max(1e-6, idx[vb.s] - idx[va.s] || 1)),
      hx = (v) => v.x0 + bend + 12 + face / 2,
      fx = lerp(hx(va), hx(vb), ft);
    const alive = ease(i0 - idx[seg[a].s] + 1) * ease(1 + (idx[seg[b].s] - i0)),
      active = lerp(va.on ? 1 : 0, vb.on ? 1 : 0, ft);
    const size = face * lerp(0.62, 1, active),
      hop = still ? 0 : Math.abs(Math.sin(pos * Math.PI)) * (active > 0.02 ? 5 : 0);
    g.globalAlpha = row[p] * alive * (1 - o) * (1 - hush * 0.35);
    if (g.globalAlpha > 0.02) {
      disc(p, fx, mid - hop, size, active < 0.6);
      if (o < 0.5 && active > 0.6) spots.push([1000 + p * 100, msg('sheetOf', { name: q.name }), fx, mid, size + 6, size + 6, () => openWho(p, fx, mid)]);
      if (o < 0.5) hits.unshift([fx - 26, mid - 26, 52, 52, () => openWho(p, fx, mid)]);
    }
    // From afar, the persona stands at the start of their ribbon.
    if (o > 0.02) {
      const s = clamp(full * 1.3, 22, narrow ? 34 : 54);
      g.globalAlpha = row[p] * o;
      disc(p, up[0][0] - s / 2 - 4, mid + up[0][3], s, true);
      if (!narrow) {
        font(14, 700);
        g.fillStyle = css(ink);
        let v = q.name;
        const max = up[0][0] - s - 24;
        while (v.length > 3 && g.measureText(v).width > max) v = `${v.slice(0, -2).trimEnd()}…`;
        put(v, up[0][0] - s - 12 - g.measureText(v).width, mid + up[0][3]);
      }
      if (o > 0.9) spots.push([1000 + p * 100, msg('sheetOf', { name: q.name }), up[0][0] - s / 2 - 4, mid, s + 6, s + 6, () => openWho(p, up[0][0] - s / 2, mid)]);
      if (o > 0.5) hits.unshift([up[0][0] - s / 2 - 26, mid - Math.min(22, h / 2), 48, Math.min(44, h), () => openWho(p, up[0][0] - s / 2, mid)]);
    }
    g.globalAlpha = 1;
  });
  hot = started ? aim(o) : null;
  if (started) {
    handovers();
    alerts();
    phases(css(ink));
  }
  // The free rows of a step may take turns too.
  const rounds = started && lined && o < 0.3 ? grid(step).turns : 1;
  pages = 1;
  // What hurts: the persona says it, beside the picture when there is room.
  const age = now - since;
  if (o < 0.3 && shot) {
    const beside = !bare && shot.full - shot.w > 270;
    let by = bare ? geo.picBottom + 14 + geo.rowsH + geo.toolsH + 94 : beside ? shot.y + shot.h - 6 : shot.y + shot.h - 14;
    const said = [
        ...(aches ? crew.flatMap((p) => pains(step, p).map((text) => [p, text, true])) : []),
        ...(wants ? crew.flatMap((p) => needs(step, p).map((text) => [p, text, false])) : []),
      ],
      turn = turnOf();
    // One bubble at a time on a phone, two or three elsewhere; the next ones take turns.
    const fits = Math.floor((shot.h + 26) / 83),
      per = narrow || bare || (wants && !beside) ? 1 : clamp(fits, 1, beside || wants ? 3 : 2);
    pages = Math.ceil(said.length / per);
    const page = pages > 1 ? Math.floor(turn) % pages : 0;
    said
      .slice(page * per, page * per + per)
      .reverse()
      .forEach(([p, text, hurts], i) => {
        const t = still ? 1 : pages > 1 && turn >= 1 ? ease((turn % 1) * 9 - i * 0.6) : ease((age - 0.75 - i * 0.4) / 0.35);
        if (t <= 0) return;
        const px = narrow ? 17 : 19,
          title = msg(hurts ? 'pain' : 'need');
        font(px, 700);
        const max = beside ? shot.full - shot.w - 110 : Math.min((bare ? shot.full : shot.w) - 110, bare ? 520 : 360),
          ls = wrap(text, max);
        let bw = Math.max(...ls.map((l) => g.measureText(l).width));
        font(15, 700);
        bw = Math.max(bw, g.measureText(title).width) + 82;
        const bh = Math.max(56, ls.length * px * 1.2 + 43),
          bx = beside ? shot.x + shot.w + 18 : shot.x + 14;
        by -= bh;
        g.save();
        g.globalAlpha = t;
        g.translate(bx, by + (1 - t) * 14);
        g.beginPath();
        g.roundRect(0, 0, bw, bh, 26);
        g.fillStyle = hurts ? '#ffdcd8' : '#c4ecd9';
        g.fill();
        disc(p, 32, bh / 2, 42);
        g.textAlign = 'left';
        g.fillStyle = hurts ? '#a30d25' : '#0a5a46';
        font(15, 700);
        put(title, 62, 21);
        g.fillStyle = '#14172a';
        font(px, 700);
        ls.forEach((l, j) => put(l, 62, bh / 2 + 9.5 + (j - (ls.length - 1) / 2) * px * 1.2));
        g.restore();
        by -= 8;
      });
    // More to come: which ones these are.
    if (pages > 1 && age > 0.75) {
      const text = msg('pageOf', { n: page + 1, total: pages });
      font(14, 700);
      const w = g.measureText(text).width + 20,
        x = beside ? shot.x + shot.w + 18 : shot.x + 14;
      g.fillStyle = '#14172a';
      g.beginPath();
      g.roundRect(x, by - 26, w, 26, 13);
      g.fill();
      g.fillStyle = '#fff';
      put(text, x + 10, by - 12.5);
    }
  }
  pages = Math.max(pages, rounds);
  if (started) tools(css(ink));
  // The door to the flow detailing the step.
  hang();
  const flowHere = flowsAt(step).length > 0 && !!shot && o < 0.2 && now - since > 0.5 && !layer;
  $('doors').classList.toggle('off', !flowHere);
  if (flowHere) {
    const d = $('doors');
    const low = !bare && shot.h < 250 && d.classList.contains('many');
    d.classList.toggle('flat', (bare && narrow) || low);
    const w = d.offsetWidth;
    d.style.transform = bare
      ? `translate(${narrow ? shot.x : shot.x + shot.full - w}px, ${Math.max(geo.top, geo.picBottom - (narrow ? 98 : 38) - d.offsetHeight)}px)`
      : low && !narrow
        ? `translate(${shot.x + shot.full - w}px, ${shot.y - 76}px)`
        : `translate(${shot.x + shot.w - w - 14}px, ${shot.y + 14}px)`;
  }
  // The whole view's title.
  if (o > 0.3) {
    const [t, u] = summary();
    g.globalAlpha = ease((o - 0.3) / 0.6);
    g.fillStyle = '#14172a';
    const f = fit(t, W - (narrow ? 32 : 540), narrow ? 72 : 60, narrow ? 28 : geo.flat ? 38 : 50, 18);
    font(f.px, 700);
    const x = narrow ? 14 : 34,
      y0 = geo.top + (narrow ? 24 : geo.flat ? 22 : 32);
    f.ls.forEach((l, i) => put(l, x, y0 + i * f.px * 1.1));
    font(narrow ? 16 : 20, 500);
    {
      const e = $('sum');
      e.style.transform = `translate(${narrow ? 12 : W - e.offsetWidth - 18}px,${y0 + (narrow ? f.ls.length * f.px * 1.1 - 12 : -24)}px)`;
    }
    (narrow ? [] : wrap(u, W - 2 * x)).forEach((l, i) => put(l, x, y0 + f.ls.length * f.px * 1.1 + (narrow ? 2 : geo.flat ? 0 : 8) + i * 22));
    g.globalAlpha = 1;
  }
  // Progress.
  if (o < 0.9) {
    const w = Math.min(W - 36, 620),
      x0 = (W - w) / 2,
      one = w / geo.n;
    let i = 0;
    STEPS.forEach((_, s) => {
      if (vis[s] < 0.02) return;
      g.globalAlpha = (1 - o) * (idx[s] <= pos + 0.5 ? 0.9 : 0.25);
      g.fillStyle = css(ink);
      g.beginPath();
      g.roundRect(x0 + idx[s] * one + 2, geo.bottom + (narrow ? 25 : 28), Math.max(1, one * vis[s] - 4), 5, 2.5);
      g.fill();
      hits.push([x0 + idx[s] * one, geo.bottom + 18, one, 20, () => go(s)]);
      if (flowsAt(s).length) {
        g.globalAlpha = (1 - o) * vis[s];
        screenMark(x0 + (idx[s] + 0.5) * one, geo.bottom + (narrow ? 27.5 : 30.5), narrow ? 15 : 17);
      }
    });
    g.globalAlpha = 1;
  }
}
/** What is pointed at in the whole view: a persona on their ribbon, or a step on its picture. With the keyboard, what has the focus. */
function aim(o) {
  if (o < 0.9) return null;
  const e = document.activeElement?.parentElement === $('spots') && document.activeElement.matches(':focus-visible') ? +document.activeElement.dataset.k : NaN;
  if (!Number.isNaN(e)) return e >= 1000 ? { p: Math.floor((e - 1000) / 100) } : { s: e % 100 };
  if (!mouse) return null;
  const [x, y] = mouse,
    s = geo.cols.findIndex((c, i) => vis[i] > 0.5 && x >= c.x && x < c.x + c.w),
    top0 = geo.picBottom - Math.max(20, geo.picH * 0.62) - 24;
  if (y >= top0 && y < geo.picBottom + 6 && s >= 0) return { s };
  const p = crew.find((q) => y >= geo.ry[q].y && y < geo.ry[q].y + geo.ry[q].h);
  return p == null ? null : { p };
}
/** Tags, side by side as far as there is room; then how many are left. */
function labels(all, x, y, end) {
  if (!all.length) return;
  const px = narrow ? 12 : 14,
    h = px + 8,
    base = g.globalAlpha,
    ink = g.fillStyle;
  font(px, 500);
  const wide = (text) => g.measureText(text).width + 16;
  for (let i = 0; i < all.length; i++) {
    const left = all.length - i - 1;
    let text = all[i];
    if (x + wide(text) + (left ? wide(`+${left}`) + 5 : 0) > end) text = `+${left + 1}`;
    const w = wide(text);
    if (x + w > end) return;
    g.globalAlpha = base * 0.62;
    g.fillStyle = '#fff';
    g.beginPath();
    g.roundRect(x, y - h / 2, w, h, h / 2);
    g.fill();
    g.globalAlpha = base;
    g.fillStyle = ink;
    put(text, x + 8, y);
    if (text !== all[i]) return;
    x += w + 5;
  }
}
/** The size of an arrow's words on their white tab. */
function tab(text) {
  const px = geo.o > 0.3 || narrow ? 14 : 16;
  font(px, 500);
  return [g.measureText(text).width + 22, narrow ? 26 : 30, px];
}
/** An arrow's words. The ground goes with the word, so that it lies over the ribbons' texts. */
function sticker(text, left, y, alpha) {
  const [, h, px] = tab(text);
  g.globalAlpha = alpha;
  g.fillStyle = '#14172a';
  put(text, left + 11, y, `;z-index:1;background:#fff;border-radius:${h / 2}px;box-shadow:0 0 0 ${(h - px * 1.2) / 2}px #fff;padding:0 4px;margin-left:-4px`);
}
/** The words of an arrow from one step to another: on its line where it is in sight, clear of the others. */
function wordsBetween(l, m, ya, yb, alpha, taken) {
  if (alpha < 0.05) return;
  const [full, h] = tab(l.label);
  // Cut only when it is wider than the screen.
  let text = l.label;
  while (text.length > 4 && tab(text)[0] > W - 12) text = `${text.slice(0, -2).trimEnd()}…`;
  const w = Math.min(full, W - 12),
    left = clamp(m - w / 2, 6, W - w - 6);
  let y = l.self ? ya + geo.ry[l.a.person].h / 2 + 2 : (ya + yb) / 2;
  for (let n = 0; n < 6 && taken.some((q) => Math.abs(q[1] - y) < h + 2 && left < q[0] + q[2] && q[0] < left + w); n++) y += h + 3;
  taken.push([left, y, w]);
  sticker(text, left, y, alpha);
}
/** Handovers: a line from whoever acts to whoever takes over. */
function handovers() {
  const { cols, o, ry } = geo,
    age = now - since,
    taken = [];
  for (const l of [...hands].sort((x, y) => (x.lit ? 1 : 0) - (y.lit ? 1 : 0))) {
    if (!l.on) continue;
    l.lit = !!hot && (hot.p != null ? l.a.person === hot.p || l.b.person === hot.p : l.a.step === hot.s || l.b.step === hot.s);
    l.k = soft(l.k ?? 0, l.lit ? 0.95 : (hot ? 0.07 : crew.length <= 3 ? 0.45 : crew.length > 8 ? 0.13 : 0.2) * (only ? 0.5 : 1), DT, 12);
    const s = l.a.step,
      z = l.b.step,
      A = ry[l.a.person],
      B = ry[l.b.person],
      C = cols[s],
      E = cols[z],
      f = Math.max(C.f, z === s || l.self ? 0 : E.f),
      a = Math.min(vis[s], vis[z], row[l.a.person], row[l.b.person]) * Math.max(o * l.k, ease(f * 3 - 2));
    if (a < 0.03) continue;
    const bold = clamp((l.k - 0.5) * 2.5) * o;
    const down = B.y > A.y ? 1 : -1,
      half = (r) => Math.max(3, r.h / 2 - 4),
      ya = A.y + A.h / 2,
      yb = B.y + B.h / 2,
      gap = lerp(narrow ? 17 : 26, narrow ? 5 : 7, o),
      t = still || o > 0.4 ? 1 : ease((age - 0.5 - (l.lane ?? 0) * 0.18) / 0.6);
    if (t <= 0) continue;
    const x = C.x + C.w - lerp(narrow ? 24 : 46, narrow ? 6 : 10, o) - (l.lane ?? 0) * gap,
      r = lerp(narrow ? 4.5 : 6, narrow ? 2 : 2.8, o) + bold * 1.6,
      lw = lerp(3, narrow ? 1.3 : 1.7, o) + bold;
    g.globalAlpha = a;
    g.strokeStyle = g.fillStyle = '#14172a';
    g.lineWidth = lw;
    g.lineCap = 'round';
    let tip, dir, at;
    if (l.self) at = (z > s ? C.x + C.w : C.x) - 0.5;
    else if (z === s) {
      const y0 = ya + down * half(A) * 0.45,
        y1 = yb - down * half(B) * 0.5,
        y = lerp(y0, y1, t);
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(x, y);
      g.stroke();
      g.beginPath();
      g.arc(x, y0, r, 0, 7);
      g.fill();
      tip = [x, y];
      dir = (down * Math.PI) / 2;
    } else {
      const fw = z > s,
        x0 = fw ? C.x + C.w - (narrow ? 14 : lerp(34, 12, o)) : C.x + (narrow ? 14 : lerp(34, 12, o)),
        x1 = fw ? E.x + lerp(narrow ? 16 : 30, 9, o) : E.x + E.w - lerp(narrow ? 16 : 30, 9, o),
        m = (x0 + x1) / 2;
      g.beginPath();
      g.moveTo(x0, ya);
      g.bezierCurveTo(m, ya, m, yb, x1, yb);
      g.stroke();
      g.beginPath();
      g.arc(x0, ya, r, 0, 7);
      g.fill();
      tip = [x1, yb];
      dir = fw ? 0 : Math.PI;
      at = m;
    }
    if (at != null && l.label) wordsBetween(l, at, ya, yb, a * (o < 0.3 ? 1 - o * 3 : bold), taken);
    if (l.self) {
      g.globalAlpha = 1;
      continue;
    }
    const k = r * 1.9;
    g.save();
    g.translate(...tip);
    g.rotate(dir);
    g.beginPath();
    g.moveTo(k * 0.7, 0);
    g.lineTo(-k * 0.7, -k * 0.8);
    g.lineTo(-k * 0.7, k * 0.8);
    g.closePath();
    g.fill();
    g.restore();
    if (l.label && z === s && t === 1 && (o < 0.3 || bold > 0.6)) {
      const w = tab(l.label)[0];
      sticker(l.label, clamp(x - w / 2 - (narrow ? w / 2 - 14 : 0), 6, W - w - 6), down > 0 ? A.y + A.h : A.y, a * (o < 0.3 ? 1 - o * 3 : bold));
    }
    g.globalAlpha = 1;
  }
}
/** Where it hurts, from afar: a small closed bubble. Touching it leads there, hovering makes it speak. */
function alerts() {
  const { cols, o, ry } = geo;
  let talk = null;
  const say1 = (kind, text) => msg(kind ? 'needIs' : 'painIs', { text });
  crew.forEach((p) =>
    STEPS.forEach((_, s) => {
      const texts = [(only === 'need' && o > 0.5) || !sore() ? [] : pains(s, p), (only ? (only === 'need' && o > 0.5) || (wants && o < 0.5) : wants) ? needs(s, p) : []];
      if (!texts.some((all) => all.length) || vis[s] < 0.5) return;
      const c = cols[s],
        R = ry[p],
        a = row[p] * vis[s] * Math.max(o, clamp(1 - c.f * 4));
      if (a < 0.03 || c.x > W || c.x + c.w < 0) return;
      // A mark never overflows its cell: it shrinks with it, and two become one in a narrow column.
      const two = texts.every((all) => all.length),
        full = lerp(narrow ? 20 : 24, narrow ? 17 : 22, o),
        z = Math.max(7, Math.min(full, R.h * lerp(1, 0.78, o), o > 0.5 ? c.w * 0.8 : 99)),
        beside = two && (o < 0.5 || c.w > 2 * z + 14),
        merged = two && !beside,
        tight = R.h < 44 || z < 15,
        mid = o > 0.5 && (narrow || c.w < 50);
      const y = tight ? R.y + Math.min(R.h / 2, z / 2 + 2) : R.y + Math.max(z * 0.42, R.h * 0.08) + o * R.h * 0.1,
        x0 = mid ? c.x + c.w / 2 - (beside ? (z + 4) / 2 : 0) : c.x + lerp(narrow ? 12 : 18, tight ? z / 2 + 3 : 7, o);
      (merged ? [2] : texts[0].length ? (two ? [0, 1] : [0]) : [1]).forEach((kind, i) => {
        const x = x0 + i * (z + 4),
          small = z < 14;
        g.globalAlpha = a;
        g.strokeStyle = '#fff';
        g.lineWidth = small ? 1.5 : 2;
        g.fillStyle = kind ? '#0b6e55' : '#c8102e';
        g.beginPath();
        g.arc(x, y, z / 2, ...(kind || small ? [0, 7] : [Math.PI * 0.86, Math.PI * 2.64]));
        if (!kind && !small) g.lineTo(x - z * 0.5, y + z * 0.62);
        g.closePath();
        g.stroke();
        g.fill();
        if (kind === 2) {
          g.fillStyle = '#fff';
          g.beginPath();
          g.arc(x, y, z * 0.36, 0, 7);
          g.fill();
          g.fillStyle = '#c8102e';
          g.beginPath();
          g.arc(x, y, z * 0.27, 0, 7);
          g.fill();
        } else if (!small && texts[kind].length > 1) {
          // Several: how many.
          const n = String(texts[kind].length);
          font(z * 0.62, 700);
          g.fillStyle = '#fff';
          g.fillText(n, x - g.measureText(n).width / 2, y + 0.5);
        } else if (kind) {
          g.fillStyle = '#fff';
          g.beginPath();
          g.arc(x, y, z * 0.27, 0, 7);
          g.fill();
          g.fillStyle = '#0b6e55';
          if (!small) {
            g.beginPath();
            g.arc(x, y, z * 0.13, 0, 7);
            g.fill();
          }
        } else if (!small) {
          g.fillStyle = '#fff';
          g.beginPath();
          g.roundRect(x - z * 0.065, y - z * 0.27, z * 0.13, z * 0.31, z * 0.065);
          g.fill();
          g.beginPath();
          g.arc(x, y + z * 0.2, z * 0.08, 0, 7);
          g.fill();
        }
        g.globalAlpha = 1;
        const mine = kind === 2 ? [0, 1] : [kind],
          hw = beside ? (z + 4) / 2 : Math.min(14, Math.max(z / 2, c.w / 2)),
          hh = Math.min(14, Math.max(z / 2, R.h / 2));
        hits.unshift([x - hw, y - hh, 2 * hw, 2 * hh, () => go(s)]);
        if (a > 0.5 && x > 0 && x < W)
          spots.push([
            1000 + p * 100 + s * 2 + 1 + (kind === 1 ? 1 : 0),
            mine.map((k) => msg(k ? 'needOf' : 'painOf', { name: P[p].name, step: STEPS[s].title, text: texts[k].join(' ; ') })).join('. '),
            x,
            y,
            z + 8,
            z + 8,
            () => go(s),
          ]);
        if (o > 0.9 && mouse && Math.abs(mouse[0] - x) < hw && Math.abs(mouse[1] - y) < hh) talk = [x, y, mine.flatMap((k) => texts[k].map((text) => say1(k, text))).join('\n')];
      });
    }),
  );
  stage.style.cursor = talk ? 'pointer' : '';
  const e = $('tip');
  e.hidden = !talk;
  if (talk) {
    if (e.textContent !== talk[2]) e.textContent = talk[2];
    e.style.transform = `translate(${clamp(talk[0] - 24, 10, W - e.offsetWidth - 10)}px,${talk[1] - e.offsetHeight - 18}px)`;
  }
}
/** Under the personas, the map's free rows: in full at the step; from afar, a cell per step. */
const turnOf = () => Math.max(0, now - since - 0.75) / 3.2;
function tools(color) {
  const { cols, o, ry, toolsH } = geo;
  if (!rows.length || linedK < 0.02) return;
  const y0 = geo.picBottom + 14 + geo.rowsH,
    h = toolsH / rows.length;
  g.textAlign = 'left';
  // At a step: its own rows, large.
  cols.forEach((c, s) => {
    if (vis[s] < 0.02 || c.f <= 0.02 || o >= 0.6 || c.x > W || c.x + c.w < 0) return;
    const { all, across, lines, turns } = grid(s),
      page = Math.floor(turnOf()) % turns,
      per = across * lines,
      px = narrow ? 14 : 17,
      lh = narrow ? 26 : 30,
      cw = (c.w - (narrow ? 16 : 32)) / across;
    g.globalAlpha = linedK * vis[s] * clamp(c.f * 3 - 2) * clamp(1 - o * 2);
    g.fillStyle = color;
    font(px, 500);
    const mark = turns > 1 ? msg('pageOf', { n: page + 1, total: turns }) : '',
      markW = mark ? g.measureText(mark).width + 14 : 0,
      yOf = (k) => y0 + geo.hang + k * lh + lh / 2 + 2;
    const cut = (text, w) => {
      let v = text;
      while (v.length > 2 && g.measureText(v).width > w) v = `${v.slice(0, -2).trimEnd()}…`;
      return v;
    };
    all.slice(page * per, page * per + per).forEach((q, i) => {
      const col = i % across,
        line = Math.floor(i / across),
        x = c.x + (narrow ? 8 : 16) + col * cw,
        room = cw - 14 - (col === across - 1 && line === lines - 1 ? markW : 0);
      font(px, 700);
      const t = q.title ? cut(msg('colon', { name: q.title }), room * 0.5) : '',
        w = t ? g.measureText(`${t} `).width : 0;
      put(t, x, yOf(line));
      font(px, 500);
      put(cut(q.cells[s], room - w), x + w, yOf(line));
    });
    if (mark) put(mark, c.x + c.w - (narrow ? 8 : 16) - markW + 14, yOf(lines - 1));
  });
  // From afar: every row, step by step.
  const small = Math.min(12, h - 3);
  rows.forEach((q, i) => {
    const y = y0 + i * h + h / 2 + 2;
    let first = null;
    cols.forEach((c, s) => {
      if (vis[s] < 0.02) return;
      first ??= c.x;
      const text = q.cells[s];
      if (!text || c.x > W || c.x + c.w < 0) return;
      if (o > 0.1) {
        const w = Math.max(0.5, c.w - 4);
        g.globalAlpha = linedK * vis[s] * o;
        g.fillStyle = '#fff';
        g.beginPath();
        const gap = h < 26 ? 1 : 3;
        g.roundRect(c.x + 2, y - h / 2 + gap, w, h - 2 * gap, Math.min(9, w / 3, h / 3));
        g.fill();
        g.fillStyle = '#14172a';
        const f = w > 50 && h >= 20 ? fit(text, w - 10, h - 6, 13, 11) : null;
        if (
          f &&
          f.ls.length * f.px * 1.16 <= h - 4 &&
          f.ls.every((l) => {
            font(f.px, 700);
            return g.measureText(l).width <= w - 4;
          })
        ) {
          font(f.px, 500);
          f.ls.forEach((l, k) => put(l, c.x + 7, y + (k - (f.ls.length - 1) / 2) * f.px * 1.16));
        } else {
          let v = text;
          font(small, 500);
          if (w > 50 && small >= 9) {
            while (v.length > 4 && g.measureText(v).width > w - 10) v = `${v.slice(0, -2).trimEnd()}…`;
            put(v, c.x + 7, y);
          } else {
            g.beginPath();
            g.arc(c.x + 2 + w / 2, y, Math.min(3, h / 5), 0, 7);
            g.fill();
          }
        }
        hits.push([c.x, y - h / 2, c.w, h, () => go(s)]);
        if (o > 0.9 && mouse && Math.abs(mouse[1] - y) < h / 2 && mouse[0] > c.x && mouse[0] < c.x + c.w) {
          const e = $('tip');
          e.hidden = false;
          const v = msg('colon', { name: q.title }) + text;
          if (e.textContent !== v) e.textContent = v;
          e.style.transform = `translate(${clamp(c.x, 10, W - e.offsetWidth - 10)}px,${y - e.offsetHeight - 24}px)`;
        }
      }
    });
    if (o > 0.5 && first != null) {
      g.globalAlpha = o * linedK;
      g.fillStyle = color;
      let px = Math.min(narrow ? 12 : 14, h - 2);
      font(px, 700);
      while (px > 11 && g.measureText(q.title).width > first - 6) font(--px, 700);
      let v = q.title;
      while (v.length > 2 && g.measureText(v).width > first - 4) v = `${v.slice(0, -2).trimEnd()}…`;
      put(v, Math.max(2, first - g.measureText(v).width - (narrow ? 1 : 8)), y);
    }
  });
  g.globalAlpha = 1;
}
/* Tab reaches what is painted too: a real button, unseen, lies over each face, each mark and each step. */
const spotEls = new Map();
function place() {
  const list0 = !started || layer ? [] : spots.sort((x, y) => x[0] - y[0]),
    keep = new Set(list0.map((q) => q[0])),
    box = $('spots');
  for (const [k, e] of spotEls)
    if (!keep.has(k)) {
      const had = e === document.activeElement;
      e.remove();
      spotEls.delete(k);
      if (had && !layer) $('next').focus({ preventScroll: true });
    }
  let prev0 = null;
  for (const [k, name, x, y, w, h, run] of list0) {
    let e = spotEls.get(k);
    if (!e) {
      e = document.createElement('button');
      e.type = 'button';
      e.dataset.k = k;
      spotEls.set(k, e);
      if (prev0) prev0.after(e);
      else box.prepend(e);
    }
    e.onclick = () => {
      playing = false;
      run();
    };
    if (e.getAttribute('aria-label') !== name) e.setAttribute('aria-label', name);
    const st = `width:${Math.round(w)}px;height:${Math.round(h)}px;transform:translate(${Math.round(x - w / 2)}px,${Math.round(y - h / 2)}px)`;
    if (e.dataset.st !== st) {
      e.style.cssText = st;
      e.dataset.st = st;
    }
    prev0 = e;
  }
  spots = [];
}
/** Where we are: the current phase in bold, above the progress. */
function phases(color) {
  const { cols, o, idx, n, bottom } = geo,
    w = Math.min(W - 36, 620),
    x0 = (W - w) / 2,
    one = w / n,
    cur = phaseOf(step),
    here = phaseAt(step);
  const parts = M.phases
    .map((f, i) => {
      const s = STEPS.map((_, k) => k).filter((k) => k >= f.from && k <= f.to && vis[k] > 0.02);
      return s.length
        ? { i, f, s, a: x0 + idx[s[0]] * one, b: x0 + (idx[s.at(-1)] + vis[s.at(-1)]) * one, l: cols[s[0]].x, r: cols[s.at(-1)].x + cols[s.at(-1)].w }
        : null;
    })
    .filter(Boolean);
  g.fillStyle = color;
  g.textAlign = 'left';
  if (o < 0.9) {
    const px = narrow ? 14 : 16,
      y = bottom + (narrow ? 13 : 15),
      now0 = parts.find((q) => q.i === here);
    font(px, 700);
    const cw = g.measureText(cur).width,
      cx = now0 ? clamp(now0.a + 2, x0, x0 + w - cw) : 0;
    if (now0) {
      g.globalAlpha = 1 - o;
      put(cur, cx, y);
    }
    font(px, 500);
    for (const q of parts) {
      if (q !== now0) {
        const t = g.measureText(q.f.title).width;
        if (t < q.b - q.a - 6 && (q.a + 2 > cx + cw + 8 || q.a + 2 + t < cx - 8)) {
          g.globalAlpha = (1 - o) * 0.75;
          put(q.f.title, q.a + 2, y);
        }
      }
      hits.push([q.a, bottom - 6, q.b - q.a, 30, () => go(q.s[0])]);
    }
  }
  if (o > 0.1) {
    const y = bottom + 7;
    for (const q of parts) {
      g.globalAlpha = o;
      g.beginPath();
      g.roundRect(q.l + 3, y, Math.max(2, q.r - q.l - 6), 3, 1.5);
      g.fill();
      const r = q.r - q.l - 6;
      let px = narrow ? 14 : 16;
      font(px, 700);
      while (px > 12 && g.measureText(q.f.title).width > r) font(--px, 700);
      if (g.measureText(q.f.title).width <= r + 4) put(q.f.title, q.l + 3, y + 16);
      hits.push([q.l, y - 4, q.r - q.l, 34, () => go(q.s[0])]);
    }
  }
  g.globalAlpha = 1;
}
const TINT = [
  [221, 228, 255],
  [255, 229, 214],
  [217, 240, 228],
  [250, 224, 236],
];
/** A system (software, a machine…) is told by its rounded square; a person keeps their circle. */
const isSystem = (p) => Boolean(P[p].system);
function shape(c, p, x, y, r) {
  c.beginPath();
  if (isSystem(p)) c.roundRect(x - r * 0.94, y - r * 0.94, r * 1.88, r * 1.88, r * 0.526);
  else c.arc(x, y, r, 0, 7);
}
function disc(p, x, y, size, ring = false) {
  shape(g, p, x, y, size / 2);
  g.fillStyle = ring ? P[p].color : '#fff';
  g.fill();
  g.save();
  shape(g, p, x, y, size / 2 - (ring ? 2 : 0));
  g.clip();
  g.fillStyle = ring ? '#fff' : '#ffffff';
  g.fillRect(x - size, y - size, 2 * size, 2 * size);
  g.drawImage(heads[p].canvas, x - size / 2, y - size / 2, size, size);
  g.restore();
  if (!ring) {
    shape(g, p, x, y, size / 2);
    g.lineWidth = 3;
    g.strokeStyle = '#fff';
    g.stroke();
  }
}
/** Without a storyboard, the map itself goes by, tilted. */
function mapOpening() {
  const h = roof() + 10,
    cw = narrow ? 118 : 190,
    ch = narrow ? 44 : 62,
    gx = cw + 10,
    gy = ch + 12,
    off = N ? (still ? 0 : now * 26) % (gx * N) : 0;
  g.save();
  g.beginPath();
  g.rect(0, 0, W, h);
  g.clip();
  g.translate(W * 0.5, narrow ? 18 : 6);
  g.transform(0.97, -0.2, 0.42, 0.86, 0, 0);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const x0 = -W * 0.95 - (narrow ? 60 : 160),
    line = (p, r, a, b) => {
      g.globalAlpha = 0.5;
      g.fillStyle = P[p].color;
      g.fillRect(a, r * gy + 40 + ch / 2 - 2, b - a, 4);
      g.globalAlpha = 1;
    };
  if (!N) return g.restore();
  ROWS.forEach((p, r) => {
    for (let i = 0; i < N * 3; i++) {
      const s = i % N,
        x = x0 + i * gx - off;
      if (x > W * 1.3) break;
      if (says[s][p] && x > x0 - gx) {
        let e = 1;
        while (e < N && !says[(s + e) % N][p]) e++;
        if (s + e < N) line(p, r, x + cw - 4, x + e * gx + 4);
      }
    }
  });
  for (let i = 0; i < N * 3; i++) {
    const s = i % N,
      x = x0 + i * gx - off;
    if (x > W * 1.3) break;
    font(narrow ? 13 : 17, 700);
    g.fillStyle = '#c9d2ff';
    g.fillText(STEPS[s].title, x + 4, 20);
    ROWS.forEach((p, r) => {
      if (!says[s][p]) return;
      g.fillStyle = P[p].color;
      g.beginPath();
      g.roundRect(x, r * gy + 40, cw, ch, 14);
      g.fill();
      const f = fit(firsts[s][p], cw - 20, ch - 8, narrow ? 12 : 16, 9);
      font(f.px, 700);
      g.fillStyle = '#10132a';
      f.ls.forEach((l, j) => g.fillText(l, x + 10, r * gy + 40 + ch / 2 + (j - (f.ls.length - 1) / 2) * f.px * 1.16));
    });
  }
  g.restore();
  const v = g.createLinearGradient(0, h * 0.55, 0, h);
  v.addColorStop(0, 'rgba(46,58,110,0)');
  v.addColorStop(1, 'rgb(46,58,110)');
  g.fillStyle = v;
  g.fillRect(0, h * 0.55, W, h * 0.45 + 1);
}
/** Where the home page's title starts: the pictures stop above it. */
function roof() {
  return $('over').offsetTop;
}
/** A step without a picture on a storyboard: its number, on its phase's tint. */
function blank(s, x, y, w, h) {
  g.fillStyle = css(TINT[phaseAt(s) % 4] ?? TINT[0]);
  g.fillRect(x, y, w, h);
  font(Math.max(10, Math.min(h * 0.42, w * 0.5)), 700);
  g.textBaseline = 'middle';
  g.fillStyle = '#14172a26';
  const n = String(s + 1);
  g.fillText(n, x + (w - g.measureText(n).width) / 2, y + h / 2);
}
/** Behind the choice of personas, the storyboard goes by. */
function opening() {
  if (!N || roof() < 80) return;
  if (bare) return mapOpening();
  const h = Math.min(roof() - (narrow ? 30 : H * 0.05 + 22), 360),
    w = (h * 4) / 3,
    step0 = w + 14,
    off = (still ? 0 : now * 34) % (step0 * N),
    y = narrow ? 16 : H * 0.05;
  // A strip too thin says nothing.
  if (h < 56) return;
  for (let i = -1; i < N + W / step0 + 1; i++) {
    const x = i * step0 - off;
    if (x > W || x + w < 0) continue;
    g.save();
    g.beginPath();
    g.roundRect(x, y, w, h, 24);
    g.clip();
    const s = ((i % N) + N) % N;
    if (pic[s]) cover(pic[s], x, y, w, h);
    else blank(s, x, y, w, h);
    g.restore();
  }
}
function counts() {
  const way = path(),
    tot = (f) => way.reduce((k, s) => k + crew.reduce((n, p) => n + f(s, p).length, 0), 0);
  return { n: way.length, both: way.filter((s) => crew.every((p) => there(s, p))).length, pain: tot(pains), need: tot(needs) };
}
function summary() {
  const { n, both } = counts(),
    all = crew.length === ROWS.length;
  const more = all
    ? count('nPeople', ROWS.length)
    : crew.length === 1
      ? msg('stepsOf', { steps: count('nSteps', n), total: N })
      : both
        ? count('together', both)
        : msg('neverTogether');
  return [all ? msg('wholeMap') : msg('pathOf', { names: list(crew.map((p) => P[p].name)) }), ROWS.length ? `${more}. ${msg('touchStep')}` : msg('touchStep')];
}
/** Three counters that filter too. */
function tally() {
  const c = counts();
  $('sum').hidden = !whole;
  if (!whole) return;
  for (const [id, text, on, none] of [
    ['cs', count('nSteps', c.n), !only, false],
    ['cp', count('nPains', c.pain), only === 'pain', !c.pain],
    ['cn', count('nNeeds', c.need), only === 'need', !c.need],
  ]) {
    const e = $(id);
    e.lastChild.textContent = text;
    e.setAttribute('aria-pressed', String(on));
    e.disabled = none;
  }
}
$('cs').onclick = () => {
  only = null;
  refresh();
};
$('cp').onclick = () => {
  only = only === 'pain' ? null : 'pain';
  refresh();
};
$('cn').onclick = () => {
  only = only === 'need' ? null : 'need';
  refresh();
};
