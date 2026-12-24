// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// Pictures, full screen, the home page, and the start.

/* ---------- A picture, full screen ---------- */

/** Fits the screen first; a click, the wheel, a pinch or + and − bring it closer, a drag moves it about. */
const enlarge = (() => {
  const box = $('big'),
    img = $('bigimg'),
    MAX = 8;
  let z = 1,
    x = 0,
    y = 0,
    far = 0,
    gap = 0;
  const down = new Map();
  const place1 = () => {
    const mx = Math.max(0, (img.offsetWidth * z - innerWidth) / 2),
      my = Math.max(0, (img.offsetHeight * z - innerHeight) / 2);
    x = clamp(x, -mx, mx);
    y = clamp(y, -my, my);
    img.style.transform = `translate(${x}px,${y}px) scale(${z})`;
    box.classList.toggle('in', z > 1);
  };
  /** Zooms while what is under (cx, cy) stays there. */
  const zoom = (to, cx = innerWidth / 2, cy = innerHeight / 2) => {
    const k = clamp(to, 1, MAX) / z,
      dx = cx - innerWidth / 2,
      dy = cy - innerHeight / 2;
    x = dx - (dx - x) * k;
    y = dy - (dy - y) * k;
    z *= k;
    place1();
  };
  const spread = () => {
    const [a, b] = [...down.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  box.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(z * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY);
    },
    { passive: false },
  );
  img.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    img.setPointerCapture(e.pointerId);
    down.set(e.pointerId, [e.clientX, e.clientY]);
    if (down.size === 1) far = 0;
    else {
      far = 99;
      gap = spread();
    }
  });
  img.addEventListener('pointermove', (e) => {
    const was = down.get(e.pointerId);
    if (!was) return;
    down.set(e.pointerId, [e.clientX, e.clientY]);
    if (down.size === 2) {
      const [a, b] = [...down.values()],
        d = spread();
      zoom((z * d) / (gap || d), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      gap = d;
      return;
    }
    far += Math.hypot(e.clientX - was[0], e.clientY - was[1]);
    if (far > 6 && z > 1) {
      x += e.clientX - was[0];
      y += e.clientY - was[1];
      place1();
    }
  });
  const up = (e) => {
    if (down.delete(e.pointerId) && e.type === 'pointerup' && far <= 6) zoom(z > 1 ? 1 : 2.5, e.clientX, e.clientY);
  };
  img.addEventListener('pointerup', up);
  img.addEventListener('pointercancel', up);
  box.onclick = (e) => {
    if (e.target === box) box.close();
  };
  $('bigx').onclick = () => box.close();
  box.onkeydown = (e) => {
    e.stopPropagation();
    const by = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] }[e.key];
    if (e.key === '+' || e.key === '=') zoom(z * 1.5);
    else if (e.key === '-') zoom(z / 1.5);
    else if (e.key === '0') zoom(1);
    else if (by) {
      x += by[0];
      y += by[1];
      place1();
    } else return;
    e.preventDefault();
  };
  addEventListener('resize', () => {
    if (box.open) place1();
  });
  return (src, name) => {
    img.src = src;
    img.alt = name;
    z = 1;
    x = y = 0;
    down.clear();
    img.style.transform = '';
    box.classList.remove('in');
    playing = false;
    box.setAttribute('aria-label', name);
    box.showModal();
    refresh();
  };
})();

/* ---------- Full screen ---------- */

const fullscreen = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
};
for (const e of document.querySelectorAll('.full')) {
  e.hidden = !document.fullscreenEnabled;
  e.onclick = fullscreen;
}
addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey && document.fullscreenEnabled && !document.querySelector('dialog[open]')) fullscreen();
});

/* ---------- Pictures ---------- */

function picture(src) {
  return new Promise((ok) => {
    const i = new Image();
    i.onload = () => ok(i.naturalWidth ? i : null);
    i.onerror = () => ok(null);
    i.src = src;
  });
}
function board(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** A storyboard picture in its 4:3 frame, framed as in the app; whole on a plain ground when cropping would lose too much of it. */
function framed(img, scene) {
  const c = board(1200, 900),
    x = c.getContext('2d'),
    iw = img.naturalWidth,
    ih = img.naturalHeight,
    k = Math.max(1200 / iw, 900 / ih),
    kept0 = (1200 * 900) / (iw * ih * k * k);
  const edge = edgeColor(img);
  x.fillStyle = css(edge);
  x.fillRect(0, 0, 1200, 900);
  if (scene.whole || kept0 < 0.6) {
    const q = Math.min(1200 / iw, 900 / ih);
    x.drawImage(img, (1200 - iw * q) / 2, (900 - ih * q) / 2, iw * q, ih * q);
    return [c, edge];
  }
  const v = scene.view ?? { x: 50, y: 50, zoom: 1 },
    w = 1200 / (k * v.zoom),
    h1 = 900 / (k * v.zoom);
  x.drawImage(img, ((iw - w) * v.x) / 100, ((ih - h1) * v.y) / 100, w, h1, 0, 0, 1200, 900);
  return [c, edge];
}
/** The colour around a picture, on white where it is see-through. */
function edgeColor(img) {
  const c = board(8, 8),
    x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 8, 8);
  x.imageSmoothingQuality = 'high';
  try {
    x.drawImage(img, 0, 0, 8, 8);
    const px = x.getImageData(0, 0, 8, 8).data,
      sum = [0, 0, 0];
    for (let i = 0; i < 64; i++) if (i < 8 || i > 55 || i % 8 === 0 || i % 8 === 7) for (let k = 0; k < 3; k++) sum[k] += px[i * 4 + k] / 28;
    return sum;
  } catch {
    return [235, 238, 250];
  }
}
/** What fills the screen at a step: taken from its picture, dark or light enough for its texts, never plain white. */
function moodOf(edge, tint) {
  const light = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11,
    l = light(edge);
  if (l > 238) return tint;
  if (l < 120) {
    const c = edge.map((v) => v * 0.72);
    return l * 0.72 > 72 ? c.map((v) => (v * 72) / (l * 0.72)) : c;
  }
  let c = mixc(edge, [255, 255, 255], 0.18);
  while (light(c) < 178) c = mixc(c, [255, 255, 255], 0.12);
  return c;
}
/** Pictures come in as they are read; meanwhile a step shows its number. */
function paint(k) {
  const m = MAPS[k];
  if (m.pics) return;
  m.pics = m.STEPS.map(() => null);
  m.tones = m.STEPS.map((_, s) => TINT[m.M.phases.findIndex((f) => s >= f.from && s <= f.to) % 4] ?? TINT[0]);
  m.loading = Promise.all(
    m.STEPS.map(async ({ scene }, s) => {
      const img = scene?.img ? await picture(scene.img) : null;
      if (!img) return;
      const [c, edge] = framed(img, scene);
      m.pics[s] = c;
      m.tones[s] = moodOf(edge, m.tones[s]);
      wake();
    }),
  );
}
/** A photo cut square, or the initials on the persona's colour. */
async function headOf(q) {
  const c = board(200, 200),
    x = c.getContext('2d'),
    img = q.photo ? await picture(q.photo) : null;
  if (img) {
    const m = Math.min(img.naturalWidth, img.naturalHeight);
    x.fillStyle = '#fff';
    x.fillRect(0, 0, 200, 200);
    x.drawImage(img, (img.naturalWidth - m) / 2, (img.naturalHeight - m) / 2, m, m, 0, 0, 200, 200);
    return { canvas: c, src: q.photo };
  }
  x.fillStyle = css(mixc(rgb(q.color), [255, 255, 255], 0.2));
  x.fillRect(0, 0, 200, 200);
  x.fillStyle = '#10132a';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `700 ${q.initials.length > 1 ? 82 : 96}px Roboto, sans-serif`;
  x.fillText(q.initials, 100, 106);
  return { canvas: c, src: c.toDataURL() };
}

/** Initials are drawn with the page's own font: once it is there, in every weight. */
await Promise.all([500, 700].map((w) => document.fonts.load(`${w} 16px Roboto`)));
const heads = await Promise.all(P.map(headOf));

/* ---------- Home ---------- */

/** Takes a map as the one shown, everything back to its start. */
function useMap(k) {
  mapAt = k;
  const m = MAPS[k];
  ({ M, STEPS, ROWS, says, firsts, bits, hands, bare, marks, stepIds } = m);
  N = STEPS.length;
  rows = m.rows;
  // Where to start from: whoever is at the most steps.
  const at = (p) => says.filter((of) => of[p]).length;
  BEST = ROWS.reduce((b, p) => (at(p) > at(b) ? p : b), ROWS[0] ?? 0);
  paint(k);
  pic = m.pics;
  tone = m.tones;
  vis = STEPS.map(() => 1);
  row = P.map(() => 0);
  crew = [];
  step = 0;
  pos = drift = away = 0;
  whole = playing = false;
  only = null;
  found = null;
  hot = null;
  doorsFor = '';
  lent = false;
  shelf = shelfOf(data.title, M.name);
  kept = null;
  try {
    // Kept by earlier exports, names in clear: let go of it.
    localStorage.removeItem(`voyage:${data.title}:${M.name}`);
    const text = localStorage.getItem(shelf);
    kept = text ? unshelved(text) : null;
  } catch {
    /* storage refused: the way back only lasts for this visit */
  }
  people();
  welcome();
}
/** The faces: on the home page to choose from, on top to change on the way. */
function people() {
  const home1 = N ? ROWS : P.map((_, p) => p);
  $('crew').replaceChildren(
    ...home1.map((p) => {
      const q = P[p],
        sheet = (e) => openWho(p, ...mid(e.currentTarget));
      return h(
        'div',
        { class: 'one' },
        h(
          'button',
          { type: 'button', ...(N ? { 'data-p': p } : { class: 'solo' }), onclick: N ? () => toggle(p) : sheet },
          faceOf(p),
          h('b', {}, q.name),
          h('small', {}, q.role),
        ),
        N
          ? h(
              'button',
              { type: 'button', class: 'info', title: msg('sheetHint', { name: q.name }), 'aria-label': msg('sheetOf', { name: q.name }), onclick: sheet },
              msg('sheet'),
            )
          : null,
      );
    }),
  );
  $('faces').replaceChildren(
    $('tous'),
    ...ROWS.map((p) => {
      const e = faceOf(p),
        b = h(
          'button',
          { type: 'button', 'data-p': p, class: e.className, style: `--c:${P[p].color}`, title: P[p].name, 'aria-label': P[p].name, onclick: () => toggle(p) },
          ...e.childNodes,
        );
      return b;
    }),
  );
  $('tous').hidden = ROWS.length < 2;
}
/** A text of a few lines at most; the button that unfolds it only shows when it is cut. */
function folded(box, text) {
  box.hidden = !text;
  if (!text) return;
  const p = h('p', { class: 'cut' }, text),
    b = h(
      'button',
      {
        type: 'button',
        'aria-expanded': 'false',
        onclick: (e) => {
          e.stopPropagation();
          const open = p.classList.toggle('cut');
          b.textContent = msg(open ? 'readMore' : 'readLess');
          b.setAttribute('aria-expanded', String(!open));
        },
      },
      msg('readMore'),
    );
  box.replaceChildren(p, b);
  new ResizeObserver(() => {
    if (p.classList.contains('cut')) b.hidden = p.scrollHeight <= p.clientHeight + 2;
  }).observe(p);
}
/** Over the title where we are, under it what there is; then the doors. */
function welcome() {
  const flows = Object.keys(FLOWS),
    where = [data.title, data.over].filter(Boolean).join(' · ');
  $('over').replaceChildren(where, ...(N && M.name !== data.title ? [h('span', {}, ' — '), h('br'), M.name] : []));
  $('ask').textContent = msg(N && ROWS.length ? 'withWhom' : 'what');
  $('gist').textContent = [
    N && count('nSteps', N),
    (ROWS.length || 0) && count('nPeople', ROWS.length),
    flows.length && count('nFlows', flows.length),
    SITES.length && count('nSites', SITES.length),
  ]
    .filter(Boolean)
    .join(' · ');
  folded($('aim'), M?.objective && msg('objective', { text: flatText(M.objective) }));
  $('maps').hidden = MAPS.length < 2;
  $('maps').replaceChildren(
    ...MAPS.map((m, k) =>
      h(
        'button',
        {
          type: 'button',
          class: 'fcard',
          'aria-pressed': String(k === mapAt),
          onclick: () => {
            if (k !== mapAt) {
              useMap(k);
              refresh();
              $('maps').children[k].focus({ preventScroll: true });
            }
          },
        },
        m.M.name,
      ),
    ),
  );
  // Those with a sheet or links who aren't on this map.
  const others = N ? P.map((_, p) => p).filter((p) => !ROWS.includes(p) && (SHEETS.some((v) => v.person === p) || TIES.some((v) => v.a === p || v.b === p))) : [];
  $('others').hidden = !others.length;
  $('others').replaceChildren(msg('others'), ...others.slice(0, 6).map((p) => h('button', { type: 'button', onclick: (e) => openWho(p, ...mid(e.target)) }, P[p].name)));
  $('start').classList.toggle('plain', !N);
  const some = (kind) => Object.values(M.needs).some((of) => Object.values(of).some((v) => v[kind].length));
  $('aches').hidden = !some('pains');
  $('wants').hidden = !some('needs');
  $('lined').hidden = !rows.length;
  $('show').hidden = $('aches').hidden && $('wants').hidden && $('lined').hidden;
  $('tipface').hidden = !ROWS.length;
  $('ways').hidden = $('map').hidden = $('tips').hidden = !N;
  $('map').querySelector('small').textContent = count(narrow ? 'allSteps' : 'allStepsLong', N);
  for (const e of document.querySelectorAll('.tip-phase')) {
    e.hidden = M.phases.length < 2;
    e.querySelector('.last').textContent = String(Math.min(9, M.phases.length));
  }
}
for (const [id, f] of Object.entries(FLOWS)) {
  const n = f.cards.filter((c) => c.img).length,
    shot = f.cards.find((c) => c.img)?.img;
  $('flist').append(
    h(
      'button',
      { type: 'button', class: 'fcard', title: n ? count('nScreens', n) : msg('noShot'), onclick: (e) => openFlow(...mid(e.currentTarget), id) },
      h('span', { class: `thumb${f.ratio > 1 ? ' wide' : ''}` }, shot ? h('img', { src: shot, alt: '' }) : null),
      f.name,
    ),
  );
}
$('flowsHome').hidden = !Object.keys(FLOWS).length;
$('flowsHome').firstElementChild.textContent = count('flowsHome', Object.keys(FLOWS).length);
SITES.forEach((site, k) =>
  $('gates').append(
    h(
      'button',
      { type: 'button', class: 'gate', 'data-site': k, onclick: (e) => openSite(...mid(e.currentTarget), k) },
      $('treeicon').content.cloneNode(true),
      h('span', {}, h('b', {}, site.name), h('small', {})),
    ),
  ),
);
const label = () => {
  if (SITES.length) $('visit').textContent = $('fs').textContent = innerWidth < 700 ? SITES[0].name : msg('visitSite', { name: SITES[0].name });
  if (N) $('map').querySelector('small').textContent = count(innerWidth < 700 ? 'allSteps' : 'allStepsLong', N);
};

size();
if (MAPS.length) useMap(0);
else {
  people();
  welcome();
}
label();
addEventListener('resize', label);
// Not before the first pictures are in: the home page opens complete.
await Promise.race([MAPS[0]?.loading, new Promise((ok) => setTimeout(ok, 1500))]);
ready = true;
last = performance.now();
refresh();
shelve();
recall();
wake();
