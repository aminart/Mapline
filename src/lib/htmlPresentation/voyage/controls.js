// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// Moving through the journey: buttons, address, keyboard, gestures, and when to draw.

/* ---------- Controls ---------- */
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3l15 9-15 9z"/></svg>',
  PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h5v18H5zM14 3h5v18h-5z"/></svg>';
/** Under the start button: the advice, then the sheets of those picked. */
function note() {
  const link = (p, text) => h('button', { type: 'button', onclick: (e) => openWho(p, ...mid(e.target)) }, text);
  const old = kept ? asked(kept) : null,
    at = old ? stepIds.indexOf(old.get('etape')) : -1;
  const place = at < 0 ? '' : old.has('vue') ? msg('wholeView') : crew.length || narrow ? STEPS[at].title : msg('atStep', { name: STEPS[at].title });
  const again = at < 0 ? null : h('button', { type: 'button', id: 'again', onclick: resume }, msg(crew.length || narrow ? 'resume' : 'resumeLong', { place }));
  const tip = !ROWS.length
    ? []
    : !crew.length
      ? [msg(ROWS.length < 2 ? 'goHint' : again && narrow ? 'advised' : 'advisedLong')]
      : crew.length === 1
        ? [link(crew[0], msg('seeSheet', { name: P[crew[0]].name }))]
        : crew.length < 4
          ? [msg('sheets'), ...crew.map((p) => link(p, P[p].name))]
          : again
            ? []
            : [msg('faceHint')];
  $('note').replaceChildren(...tip, ...(again ? [again] : []));
  for (const e of document.querySelectorAll('[data-site] small')) e.textContent = crew.length === 1 ? msg('seenBy', { name: P[crew[0]].name }) : msg('byPersona');
}
/** The step in one breath, for screen readers: the pictures are painted, not read. */
function told() {
  const parts = [`${phaseOf(step)}, ${STEPS[step].title}`, sceneText(step)];
  for (const l of hands)
    if (l.a.step === step && crew.includes(l.a.person) && crew.includes(l.b.person))
      parts.push(l.a.person === l.b.person ? msg('colon', { name: P[l.a.person].name }) + l.label : msg('handsOver', { a: P[l.a.person].name, b: P[l.b.person].name, label: l.label }).trim());
  for (const p of crew) {
    if (says[step][p]) parts.push(msg('colon', { name: P[p].name }) + says[step][p]);
    if (marks[step][p].length) parts.push(msg('taggedAs', { names: list(marks[step][p]) }));
    const name = says[step][p] ? '' : msg('colon', { name: P[p].name });
    if (aches) for (const text of pains(step, p)) parts.push(name + msg('painIs', { text }));
    if (wants) for (const text of needs(step, p)) parts.push(name + msg('needIs', { text }));
  }
  if (lined) for (const q of rows) if (q.cells[step]) parts.push(msg('colon', { name: q.title }) + q.cells[step]);
  return parts.filter(Boolean).join('. ');
}
function refresh() {
  if (!ready) return;
  wake();
  remember();
  const way = path(),
    i = way.indexOf(step);
  document.querySelectorAll('[data-p]').forEach((b) => b.setAttribute('aria-pressed', String(crew.includes(+b.dataset.p))));
  $('tous').setAttribute('aria-pressed', String(crew.length === ROWS.length));
  $('go').textContent = !ROWS.length
    ? msg('begin')
    : crew.length
      ? msg('goWith', { names: crew.length > 3 ? count('nPeople', crew.length) : list(crew.map((p) => P[p].name)) })
      : msg('beginWith', { name: P[BEST].name });
  note();
  $('start').classList.toggle('gone', started);
  $('top').hidden = $('ctl').hidden = !started;
  $('all').textContent = msg(whole ? 'back' : 'seeAll');
  $('prev').disabled = !whole && i <= 0;
  $('next').textContent = msg(whole ? (innerWidth < 700 ? 'follow' : 'followPath') : i === way.length - 1 ? (innerWidth < 700 ? 'seeAll' : 'seeWholePath') : 'next');
  $('visit').hidden = !whole || !SITES.length;
  $('prev').hidden = $('play').hidden = whole;
  if (layer?.id === 'site') {
    tree.refilter();
    $('top').hidden = false;
  }
  $('play').innerHTML = playing ? PAUSE : PLAY;
  $('play').setAttribute('aria-label', msg(playing ? 'pause' : 'play'));
  if (!started || layer) $('tip').hidden = true;
  $('say').textContent = !started
    ? ''
    : whole
      ? `${summary().join('. ')} ${count('nSteps', counts().n)}, ${count('nPains', counts().pain)}, ${count('nNeeds', counts().need)}.`
      : told();
  if (!whole) only = null;
  tally();
  for (const [id, on] of [['aches', aches], ['wants', wants], ['lined', lined]]) $(id).setAttribute('aria-pressed', String(on));
  $('home').hidden = !started;
}
function go(s) {
  step = s;
  whole = false;
  since = now;
  beat = 0;
  refresh();
}
function next() {
  const way = path(),
    i = way.indexOf(step);
  if (whole) go(way[0]);
  else if (i < way.length - 1) go(way[i + 1]);
  else {
    whole = true;
    playing = false;
    refresh();
  }
}
function prev() {
  const way = path(),
    i = way.indexOf(step);
  if (whole) go(step);
  else if (i > 0) go(way[i - 1]);
}
function toggle(p) {
  if (started && crew.length === 1 && crew[0] === p) return;
  // From "Everyone", touching a face keeps only that one.
  if (started && crew.length === ROWS.length) crew = [p];
  else crew = crew.includes(p) ? crew.filter((q) => q !== p) : order([...crew, p]);
  if (started) {
    const way = path();
    if (!way.includes(step)) step = way.find((s) => s > step) ?? way[way.length - 1];
    since = now;
  }
  refresh();
}
function everyone() {
  crew = [...ROWS];
}
function begin(all) {
  if (all) everyone();
  if (!N || (!crew.length && ROWS.length)) return;
  started = true;
  step = path()[0];
  pos = 0;
  since = now + 0.8;
  whole = all;
  away = 1;
  vis.fill(1);
  refresh();
}
/* What to show over the map: each its button, side by side or in a small panel when room is short. */
const flip = (id, turn) => {
  $(id).onclick = () => {
    turn();
    only = null;
    since = Math.min(since, now - 0.7);
    refresh();
  };
};
flip('aches', () => (aches = !aches));
flip('wants', () => (wants = !wants));
flip('lined', () => (lined = !lined));
const panel = (open) => {
  $('shows').classList.toggle('open', open);
  $('show').setAttribute('aria-expanded', String(open));
};
$('show').onclick = () => panel(!$('shows').classList.contains('open'));
addEventListener('pointerdown', (e) => e.target.closest?.('#shows, #show') || panel(false), { capture: true });
/** Back to the choice of personas; the current one stays ticked. */
function home() {
  if (layer) leave();
  started = whole = playing = false;
  found = null;
  away = 0;
  refresh();
  $('go').focus({ preventScroll: true });
}
$('home').onclick = home;

/* The address keeps the place: reloading the page or sending the link leads back to it. */
function slug(text) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
/** One name for the address each, "accueil-2" for the second of the same name. */
function unique(all) {
  const met = new Map();
  return all.map((text, i) => {
    const v = slug(text) || String(i + 1),
      n = (met.get(v) ?? 0) + 1;
    met.set(v, n);
    return n > 1 ? `${v}-${n}` : v;
  });
}
const whoIds = unique(P.map((q) => q.name)),
  mapIds = unique(MAPS.map((q) => q.M.name)),
  siteIds = unique(SITES.map((q) => q.name));
let written = null,
  whoOpen = 0,
  recalling = false;
const flowIds = unique(Object.values(FLOWS).map((f) => f.name)),
  cardIds = (f) => unique(f.cards.map((c) => c.text));
/** The last step seen, kept in this browser only: the home page offers to go back to it. */
let shelf = '',
  kept = null;
function keep() {
  const first = !whole && step === path()[0];
  if (first && beat === 0 && !kept) return;
  kept = first
    ? null
    : `avec=${crew.length === ROWS.length ? 'tous' : crew.map((p) => whoIds[p]).join(',')}&etape=${stepIds[step]}${whole ? '&vue=entiere' : ''}${chosen().map((v) => `&${v}`).join('')}`;
  try {
    if (kept) localStorage.setItem(shelf, shelved(kept));
    else localStorage.removeItem(shelf);
  } catch {
    /* same */
  }
}
/**
 * The browser keeps no name: other pages opened from this computer may read
 * what it keeps. The place goes in it by numbers, under a key that is a
 * fingerprint of the project and the map.
 */
function shelfOf(title, map) {
  let h = 0x811c9dc5;
  for (const c of `${title}\n${map}`) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return `mapline:${h.toString(36)}`;
}
/** The place as kept by the browser: personas and step by their numbers. */
function shelved(text) {
  const q = asked(text),
    who = q.get('avec');
  if (who && who !== 'tous') q.set('avec', who.split(',').map((v) => whoIds.indexOf(v)).filter((i) => i >= 0).join(','));
  if (q.has('etape')) q.set('etape', String(stepIds.indexOf(q.get('etape'))));
  return [...q].map(([k, v]) => `${k}=${v}`).join('&');
}
/** Back from the numbers the browser kept to the names of the address. */
function unshelved(text) {
  const q = asked(text),
    who = q.get('avec');
  if (who && who !== 'tous') q.set('avec', who.split(',').map((v) => whoIds[+v]).filter(Boolean).join(','));
  if (q.has('etape')) q.set('etape', stepIds[+q.get('etape')] ?? '');
  return [...q].map(([k, v]) => `${k}=${v}`).join('&');
}
/** What was turned on or off, for the address. */
const chosen = () => [wants && 'besoins=oui', !aches && 'irritants=non', !lined && 'lignes=non'].filter(Boolean);
const asked = (text) => new Map(text.split('&').map((v) => v.split('=')));
function resume() {
  recalling = true;
  restore(asked(kept));
  recalling = false;
  refresh();
}
/** The personas, step and view an address describes. */
function restore(q) {
  crew =
    q.get('avec') === 'tous'
      ? []
      : (q.get('avec') ?? '')
          .split(',')
          .map((v) => whoIds.indexOf(v))
          .filter((p) => ROWS.includes(p));
  order(crew);
  if (!crew.length) everyone();
  wants = q.get('besoins') === 'oui';
  aches = q.get('irritants') !== 'non';
  lined = q.get('lignes') !== 'non';
  const s = stepIds.indexOf(q.get('etape')),
    way = path();
  started = true;
  playing = false;
  whole = q.get('vue') === 'entiere';
  step = way.includes(s) ? s : way[0];
  since = now;
  vis.forEach((_, i) => {
    vis[i] = way.includes(i) ? 1 : 0;
  });
  row.forEach((_, p) => {
    row[p] = crew.includes(p) ? 1 : 0;
  });
  pos = Math.max(0, way.indexOf(step));
  away = whole ? 1 : 0;
}
function remember() {
  if (written === null || recalling) return;
  const q = [];
  if (started) keep();
  if (MAPS.length > 1 && mapAt) q.push(`map=${mapIds[mapAt]}`);
  if (started) {
    q.push(`avec=${crew.length === ROWS.length ? 'tous' : crew.map((p) => whoIds[p]).join(',')}`, `etape=${stepIds[step]}`);
    if (whole) q.push('vue=entiere');
    q.push(...chosen());
  }
  if (layer?.id === 'flow') {
    const k = Object.keys(FLOWS).find((v) => FLOWS[v] === F);
    q.push(`flow=${flowIds[Object.keys(FLOWS).indexOf(k)]}`);
    if (spot) q.push(`ecran=${cardIds(F)[F.cards.indexOf(cardOf(trail[spot]))]}`);
  } else if (layer?.id === 'who') q.push(`fiche=${whoIds[whoOpen]}`);
  else if (layer?.id === 'site') {
    if (siteAt) q.push(`site=${siteIds[siteAt]}`);
    q.push(`arborescence=${tree.here()}`);
  }
  const v = q.join('&');
  if (v === written) return;
  written = v;
  try {
    history.replaceState(null, '', v ? `#${v}` : location.pathname + location.search);
  } catch {
    /* inside another page, the address can't change */
  }
}
/** An address cut short by a mail or a chat is no reason to stop. */
function decode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return '';
  }
}
function recall() {
  const text = decode(location.hash.slice(1));
  if (written !== null && text === written) return;
  const q = asked(text);
  if (text && !['avec', 'etape', 'map', 'flow', 'fiche', 'arborescence'].some((k) => q.has(k))) {
    written ??= '';
    return;
  }
  recalling = true;
  if (layer) leave();
  const k0 = Math.max(0, mapIds.indexOf(q.get('map')));
  if (k0 !== mapAt && MAPS.length) useMap(k0);
  if (!N || (!q.has('avec') && !q.has('etape'))) {
    if (started) home();
  } else restore(q);
  const f = flowIds.indexOf(q.get('flow')),
    p = whoIds.indexOf(q.get('fiche'));
  if (f >= 0) {
    const k = Object.keys(FLOWS)[f];
    openFlow(W / 2, H / 2, k);
    const c = FLOWS[k].cards[cardIds(FLOWS[k]).indexOf(q.get('ecran'))];
    if (c) reach(c.id);
  } else if (p >= 0) openWho(p, W / 2, H / 2);
  else if (q.has('arborescence') && SITES.length) {
    openSite(W / 2, H / 2, Math.max(0, siteIds.indexOf(q.get('site'))));
    tree.find(q.get('arborescence'));
  }
  recalling = false;
  written = '#';
  refresh();
}
addEventListener('hashchange', recall);
$('go').onclick = () => {
  if (!crew.length && ROWS.length) crew = [BEST];
  begin(false);
};
$('map').onclick = () => begin(true);
$('tous').onclick = () => {
  everyone();
  refresh();
};
$('next').onclick = () => {
  playing = false;
  next();
  refresh();
};
$('prev').onclick = () => {
  playing = false;
  prev();
  refresh();
};
$('play').onclick = () => {
  playing = !playing;
  beat = whole ? 9 : 0;
  refresh();
};
$('all').onclick = () => {
  playing = false;
  whole = !whole;
  since = now;
  refresh();
};
const TOGGLES = { i: 'aches', b: 'wants', l: 'lined' };
addEventListener('keydown', (e) => {
  if (layer) return layerKey(e);
  if (!started || (e.target.closest?.('button') && (e.key === ' ' || e.key === 'Enter'))) return;
  if (e.key === 'ArrowRight') next();
  else if (e.key === 'ArrowLeft') prev();
  else if (e.key === 'Escape') {
    if ($('shows').classList.contains('open')) {
      panel(false);
      return $('show').focus();
    }
    whole = true;
    refresh();
  } else if (+e.key && M.phases[e.key - 1]) {
    const f = M.phases[e.key - 1],
      s = path().find((k) => k >= f.from && k <= f.to);
    if (s == null) return;
    go(s);
  } else if (!e.ctrlKey && !e.metaKey && !e.altKey && TOGGLES[e.key.toLowerCase()]) $(TOGGLES[e.key.toLowerCase()]).click();
  else if (e.key === 'Home') return home();
  else return;
  playing = false;
  refresh();
});
/* The journey is pulled like a strip: it follows the finger, then settles on a step. */
const stage = $('stage');
/** A word under the mouse is dragged like the rest; two clicks select it, and dragging on extends the selection. Where nothing slides, it is selected at once. */
let press = { t: 0, x: 0, y: 0 },
  late = 0;
function reading(e, click, slides) {
  if (e.pointerType !== 'mouse' || e.button || e.target.tagName !== 'SPAN') return false;
  const twice = e.timeStamp - press.t < 420 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6;
  press = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  if (twice) {
    clearTimeout(late);
    return true;
  }
  if (slides) {
    getSelection().removeAllRanges();
    return false;
  }
  e.target.onclick = (v) => {
    if (v.detail < 2 && String(getSelection()) === '') {
      clearTimeout(late);
      late = setTimeout(() => {
        if (String(getSelection()) === '') click(v.clientX, v.clientY);
      }, 240);
    }
  };
  return true;
}
/** A first press starts no selection where it is meant to drag. */
const still1 = (host, slides) =>
  host.addEventListener('mousedown', (e) => {
    if (e.detail < 2 && e.target.tagName === 'SPAN' && slides()) e.preventDefault();
  });
function tap(x, y) {
  const h = hits.find((q) => x >= q[0] && x <= q[0] + q[2] && y >= q[1] && y <= q[1] + q[3]);
  if (h) {
    playing = false;
    h[4]();
  }
}
still1(stage, () => started && !whole);
let mouse = null;
stage.addEventListener('pointermove', (e) => {
  mouse = e.pointerType === 'mouse' || (whole && drag?.far > 6) ? [e.clientX, e.clientY] : null;
});
for (const k of ['pointerup', 'pointercancel'])
  stage.addEventListener(k, (e) => {
    if (e.pointerType !== 'mouse') mouse = null;
  });
stage.addEventListener('pointerleave', () => {
  mouse = null;
});
stage.addEventListener('pointerdown', (e) => {
  if (!started || reading(e, tap, !whole)) return;
  stage.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, pos, far: 0, id: e.pointerId, v: 0, t: e.timeStamp, lx: e.clientX };
});
stage.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  drag.far = Math.max(drag.far, Math.hypot(dx, e.clientY - drag.y));
  drag.v = lerp(drag.v, (e.clientX - drag.lx) / Math.max(1, e.timeStamp - drag.t), 0.5);
  drag.lx = e.clientX;
  drag.t = e.timeStamp;
  if (drag.far > 6 && !whole) {
    playing = false;
    pos = clamp(drag.pos - dx / (narrow ? W * 0.72 : W * 0.4), -0.25, path().length - 0.75);
  }
});
const drop = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  if (d.far <= 6) {
    if (e.type === 'pointerup') {
      const { clientX: x, clientY: y } = e;
      if (e.pointerType === 'mouse' && document.elementsFromPoint(x, y).some((q) => q.tagName === 'SPAN')) {
        clearTimeout(late);
        late = setTimeout(() => tap(x, y), 240);
      } else tap(x, y);
    }
    return;
  }
  if (whole) return;
  const way = path(),
    from = way.indexOf(step),
    push = Math.abs(d.v) > 0.35 ? -Math.sign(d.v) * 0.45 : 0;
  let i = Math.round(pos + push);
  if (i === from && Math.abs(pos - from) > 0.18) i += Math.sign(pos - from);
  go(way[clamp(i, 0, way.length - 1)]);
};
stage.addEventListener('pointerup', drop);
stage.addEventListener('pointercancel', drop);
let turn = 0,
  quiet = 0;
stage.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (!started || whole || now < quiet) return;
    turn += e.deltaX + e.deltaY;
    if (Math.abs(turn) > 60) {
      (turn > 0 ? next : prev)();
      turn = 0;
      quiet = now + 0.55;
      playing = false;
      refresh();
    }
  },
  { passive: false },
);
function size() {
  W = innerWidth;
  H = innerHeight;
  narrow = W < 700;
  const d = Math.min(2, devicePixelRatio || 1);
  cv.width = W * d;
  cv.height = H * d;
  g.setTransform(d, 0, 0, d, 0, 0);
}
addEventListener('resize', size);
/* Drawn again only while something moves. Else everything stops until the next gesture or appointment (next bubble, autoplay). */
let ready = false,
  loop = 0,
  alarm = 0,
  slept = false;
function wake() {
  clearTimeout(alarm);
  alarm = 0;
  if (!loop && ready) loop = requestAnimationFrame(frame);
}
function rest() {
  const age = now - since;
  if (moving || drag || (!started && !still && !layer) || age < 3.2 || (found && now - found.t < 2.5)) return wake();
  slept = true;
  const due = [];
  if (playing && !layer) due.push(stay() + 0.02 - beat);
  if (pages > 1 && !whole && !layer) {
    const k = (Math.max(0, age - 0.75) / 3.2) % 1;
    if (k < 0.16 && !still) return wake();
    due.push((1 - k) * 3.2 + 0.01);
  }
  if (due.length) alarm = setTimeout(wake, Math.max(0.02, Math.min(...due)) * 1000);
}
for (const e of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'click', 'keydown', 'wheel', 'resize', 'focusin'])
  addEventListener(e, wake, { passive: true, capture: true });
document.addEventListener('visibilitychange', wake);
document.addEventListener('pointerleave', wake);
/** How long autoplay stays at a step: until every bubble has had its turn. */
const stay = () => Math.max(4, whole || pages < 2 ? 0 : 0.75 + pages * 3.2);
function frame(ms) {
  loop = 0;
  moving = false;
  const real = Math.max(0, (ms - last) / 1000 || 0),
    dt = Math.min(0.05, slept ? 0.016 : real),
    spent = slept ? real : dt;
  slept = false;
  last = ms;
  now += spent;
  if (playing && started && !layer) {
    beat += spent;
    if (beat > stay()) {
      beat = 0;
      next();
    }
  }
  if (!document.hidden) {
    draw(dt);
    ink0.end();
    place();
  }
  rest();
}
