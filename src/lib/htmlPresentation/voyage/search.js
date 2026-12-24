// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// Finding a word: the browser's search and the page's own.

/* Ctrl+F: all the contents wait in the page, folded. When the browser finds a word there, we go to it.
   The passage found stays unfolded while the search goes on: it folds at the next result, or back on the page. The focus stays put. */
let shut = null;
for (const e of ['pointerdown', 'keydown'])
  addEventListener(
    e,
    () => {
      shut?.();
      shut = null;
    },
    { capture: true },
  );
/* ---------- Search: the index's texts, in a small window ---------- */
const plain = (v) =>
    v
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/œ/g, 'oe')
      .toLowerCase(),
  entries = [];
/** Marks the words searched, even typed without accents. */
function shine(text, words) {
  let flat = '';
  const from = [];
  [...text].forEach((c, i) => {
    for (const k of plain(c)) {
      flat += k;
      from.push(i);
    }
  });
  const chars = [...text],
    on = new Set();
  for (const w of words) for (let i = flat.indexOf(w); i >= 0; i = flat.indexOf(w, i + 1)) for (let k = i; k < i + w.length; k++) on.add(from[k]);
  const out = [];
  let run = '',
    lit = false;
  chars.forEach((c, i) => {
    if (on.has(i) !== lit) {
      if (run) out.push(lit ? h('mark', {}, run) : run);
      run = '';
      lit = on.has(i);
    }
    run += c;
  });
  if (run) out.push(lit ? h('mark', {}, run) : run);
  return out;
}
function seek() {
  const words = plain($('q').value).split(/\s+/).filter(Boolean),
    box = $('res');
  box.scrollTop = 0;
  const jump = (open) => () => {
    $('find').close();
    open();
  };
  if (!words.length) {
    $('hits').textContent = N ? msg('orStep') : '';
    box.replaceChildren(
      h(
        'div',
        { class: 'jump' },
        STEPS.map((q, s) => h('button', { type: 'button', onclick: jump(() => visit(mapAt, s)) }, q.title)),
      ),
    );
    return;
  }
  // First what the text itself says, then what only its place's name does; the start of a word goes before its middle.
  const rank = (e) => {
    const t = ` ${plain(e.text).replace(/[^a-z0-9]+/g, ' ')}`;
    return words.reduce((n, w) => n + (t.includes(` ${w}`) ? 0 : t.includes(w) ? 1 : 2), 0);
  };
  const list0 = entries
    .filter((e) => words.every((w) => e.flat.includes(w)))
    .map((e, i) => [rank(e), i, e])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map((e) => e[2]);
  $('hits').textContent = list0.length ? count('nHits', list0.length) : msg('noHit');
  box.replaceChildren(
    ...list0
      .slice(0, 60)
      .map((e) =>
        h(
          'button',
          { type: 'button', class: 'hit', onclick: jump(e.open) },
          e.who == null ? h('span', { class: `dotless ${e.kind}` }, e.img ? h('img', { src: e.img, alt: '' }) : null) : faceOf(e.who),
          h('span', {}, h('small', {}, e.where), ...shine(e.text, words)),
        ),
      ),
  );
}
function search() {
  if ($('find').open) return;
  $('q').value = '';
  seek();
  $('find').showModal();
  $('q').focus();
}
$('loupe').onclick = search;
$('q').oninput = seek;
$('shutq').onclick = () => $('find').close();
$('find').onclick = (e) => {
  if (e.target === $('find')) $('find').close();
};
$('find').onkeydown = (e) => {
  e.stopPropagation();
  const all = [...$('res').querySelectorAll('button')],
    i = all.indexOf(document.activeElement);
  if (e.key === 'Escape') {
    $('find').close();
    e.preventDefault();
  } else if (e.key === 'Enter' && document.activeElement === $('q')) {
    if ($('q').value.trim()) all[0]?.click();
    e.preventDefault();
  } else if (e.key === 'ArrowDown' && i < all.length - 1) {
    all[i + 1].focus();
    e.preventDefault();
  } else if (e.key === 'ArrowUp' && i >= 0) {
    (all[i - 1] ?? $('q')).focus();
    e.preventDefault();
  }
};
addEventListener('keydown', (e) => {
  if (e.key === '/' && !layer && !$('find').open && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    search();
  }
});
/** Goes to a step of a map, on someone's ribbon when `p` is given. */
function visit(k, s, p) {
  if (layer) leave();
  if (k !== mapAt) {
    started = false;
    useMap(k);
  }
  lent = false;
  if (p != null && !crew.includes(p)) crew = order([...crew, p]);
  if (!crew.length) everyone();
  if (!started) begin(false);
  playing = false;
  if (!path().includes(s)) everyone();
  go(s);
  found = p == null ? null : { s, p, t: now + 0.7 };
  refresh();
}
function shelve() {
  const box = $('index');
  const add = (text, open, at) => {
    text = flatText(text ?? '');
    if (!text) return;
    entries.push({ text, open, flat: plain(`${text} ${at.where}`), ...at });
    const e = h('p', {}, text),
      fold = () => e.setAttribute('hidden', 'until-found');
    fold();
    e.addEventListener('beforematch', () => {
      shut?.();
      shut = fold;
      quietly = true;
      open();
      quietly = false;
    });
    box.append(e);
  };
  /** Back on the home page, on that map. */
  const atHome = (k) => () => {
    if (layer) leave();
    if (started) $('home').click();
    if (k !== mapAt) {
      useMap(k);
      refresh();
    }
  };
  MAPS.forEach((m, k) => {
    add(m.M.objective && msg('objective', { text: m.M.objective }), atHome(k), { where: m.M.name, kind: 'step' });
    m.STEPS.forEach((q, s) => {
      const at = { where: (MAPS.length > 1 ? `${m.M.name} · ` : '') + msg('stepName', { name: q.title }), kind: 'step', img: q.scene?.img };
      add([q.title, q.scene?.text].filter(Boolean).join('. '), () => visit(k, s), at);
      for (const p of m.ROWS) {
        const { needs = [], pains = [] } = m.M.needs[p]?.[s] ?? {},
          name = P[p].name;
        if (m.says[s][p]) add([msg('colon', { name }) + m.says[s][p], ...m.marks[s][p]].join(' · '), () => visit(k, s, p), { ...at, who: p });
        for (const text of pains)
          add(
            msg('painIs', { text }),
            () => {
              aches = true;
              visit(k, s, p);
            },
            { ...at, who: p },
          );
        for (const text of needs)
          add(
            msg('needIs', { text }),
            () => {
              wants = true;
              visit(k, s, p);
            },
            { ...at, who: p },
          );
      }
      for (const v of m.rows)
        if (v.cells[s])
          add(
            msg('colon', { name: v.title }) + v.cells[s],
            () => {
              lined = true;
              visit(k, s);
            },
            at,
          );
      for (const l of m.hands)
        if (l.a.step === s && l.label)
          add(
            msg('colon', { name: [...new Set([P[l.a.person].name, P[l.b.person].name])].join(' → ') }) + l.label,
            () => {
              visit(k, s, l.a.person);
              if (!crew.includes(l.b.person)) crew = order([...crew, l.b.person]);
              refresh();
            },
            at,
          );
    });
  });
  for (const q of SHEETS) {
    const open = () => openWho(q.person, W / 2, H / 2),
      at = { where: msg('sheetOf', { name: P[q.person].name }), kind: 'sheet', who: q.person };
    add(q.quote, open, at);
    for (const f of q.fields) add([f.label, f.value].filter(Boolean).join(' '), open, at);
    for (const b of q.blocks)
      for (const text of b.view === 'text' ? b.text.split('\n') : b.items.map((i) => i.text)) if (text.trim()) add(msg('colon', { name: b.title }) + text, open, at);
  }
  for (const [k, f] of Object.entries(FLOWS)) {
    add(f.brief, () => openFlow(W / 2, H / 2, k), { where: msg('flowNamed', { name: f.name }), kind: 'flow' });
    for (const c of f.cards)
      add(
        [c.text, ...(c.tags ?? [])].join(' · '),
        () => {
          openFlow(W / 2, H / 2, k);
          reach(c.id);
        },
        { where: msg('flowNamed', { name: f.name }), kind: 'flow' },
      );
  }
  tree.each((n, k) =>
    add(
      [n.name, n.note, ...n.extras].filter(Boolean).join('. '),
      () => {
        openSite(W / 2, H / 2, k);
        tree.to(n);
      },
      { where: SITES[k].name, kind: 'tree' },
    ),
  );
}
