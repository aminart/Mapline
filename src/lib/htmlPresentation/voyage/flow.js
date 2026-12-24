// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// The doors along the way, and the first one: a flow, screen by screen.

/* ---------- The other tabs: doors along the way ---------- */
let F = null,
  siteAt = 0;
const h = (tag, at = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at)) k.startsWith('on') ? (e[k] = v) : e.setAttribute(k, v);
  e.append(...kids.flat().filter((x) => x != null));
  return e;
};
const faceOf = (p) => {
  const e = h('span', { class: isSystem(p) ? 'face sys' : 'face', style: `--c:${P[p].color}` }, h('img', { src: heads[p].src, alt: '' }));
  return e;
};
let layer = null,
  from = null,
  quietly = false;
/** A door opens as a circle from where it was touched. */
function enter(id, x, y) {
  if (layer && layer.id !== id) {
    layer.classList.remove('on');
    layer.style.setProperty('--r', '0px');
  }
  layer = $(id);
  playing = false;
  from = document.activeElement;
  layer.style.transition = 'none';
  layer.style.setProperty('--x', `${x}px`);
  layer.style.setProperty('--y', `${y}px`);
  layer.style.setProperty('--r', '0px');
  layer.classList.add('on');
  layer.getBoundingClientRect();
  layer.style.transition = '';
  layer.style.setProperty('--r', `${Math.ceil(Math.hypot(Math.max(x, W - x), Math.max(y, H - y)))}px`);
  $('top').classList.toggle('over', id === 'site');
  if (id === 'site') $('top').hidden = false;
  for (const e of ['ctl', 'start', 'doors', 'spots', 'sum']) $(e).inert = true;
  if (id !== 'site') $('top').inert = true;
  if (!quietly) layer.querySelector('.back').focus({ preventScroll: true });
  refresh();
}
/** A sitemap opened with nobody picked: everyone is lent, and given back on leaving. */
let lent = false;
function leave() {
  if (!layer) return;
  if (lent) {
    lent = false;
    crew = [];
    setTimeout(refresh);
  }
  const l = layer;
  layer = null;
  l.style.setProperty('--r', '0px');
  setTimeout(
    () => {
      if (layer !== l) l.classList.remove('on');
    },
    still ? 0 : 650,
  );
  for (const e of ['ctl', 'start', 'doors', 'spots', 'sum', 'top']) $(e).inert = false;
  since = now;
  if (!quietly) from?.focus?.({ preventScroll: true });
  refresh();
  setTimeout(
    () => {
      if (layer?.id !== 'site') $('top').classList.remove('over');
    },
    still ? 0 : 500,
  );
}
const back = (label = msg('back')) => h('button', { type: 'button', class: 'pill back', onclick: leave }, label);
const mid = (e) => {
  const r = e.getBoundingClientRect();
  return [r.x + r.width / 2, r.y + r.height / 2];
};

/* Flow: the same journey, one step closer. */
let trail = [],
  spot = 0;
const cardOf = (id) => F.cards.find((c) => c.id === id),
  exits = (id) => F.links.filter((l) => l.from === id);
/** Where the viewer decides: a choice, or any card with several ways on. */
function asks(id) {
  const n = exits(id).length;
  return n > 1 || (n === 1 && cardOf(id).kind === 'choice');
}
function grow() {
  for (;;) {
    const id = trail[trail.length - 1],
      out = exits(id);
    if (asks(id) || !out.length || trail.includes(out[0].to)) return;
    trail.push(out[0].to);
  }
}
/** All that can be reached from a card without going through `wall` again. */
function beyond(id, wall) {
  const set = new Set([id]),
    q = [id];
  while (q.length)
    for (const l of exits(q.shift()))
      if (l.to !== wall && !set.has(l.to)) {
        set.add(l.to);
        q.push(l.to);
      }
  return set;
}
/** The answers of a choice, top to bottom as on the flow. */
const ways = (id) =>
  exits(id)
    .map((l, i) => [cardOf(l.to).row ?? 0, i, l])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map((v) => v[2]);
/** The cards of one answer only: up to the next choice, or to where the paths meet again. */
function branch(fork, to) {
  const others = exits(fork)
      .filter((l) => l.to !== to)
      .map((l) => beyond(l.to, fork)),
    out = [to];
  for (;;) {
    const id = out[out.length - 1],
      n = exits(id)[0]?.to;
    if (n == null || n === fork || out.includes(n) || asks(id) || others.some((o) => o.has(id) || o.has(n))) return out;
    out.push(n);
  }
}
/** The last choice whose other answer leads elsewhere; failing that, with `any`, the last choice met. */
function crossing(any) {
  let past = -1;
  for (let i = spot - 1; i >= 0; i--) {
    const out = ways(trail[i]);
    if (out.length < 2) continue;
    if (past < 0) past = i;
    if (out.some((l) => l.to !== trail[i + 1] && !beyond(l.to, trail[i]).has(trail[spot]))) return i;
  }
  return any ? past : -1;
}
/** Cards and passages seen, by flow, during this visit. */
const seenIn = new Map(),
  seen = () => {
    if (!seenIn.has(F)) seenIn.set(F, new Set());
    return seenIn.get(F);
  },
  hop = (a, b) => `${a}>${b}`;
/** Answers not explored yet: first on the path followed, latest first, then elsewhere. */
function unexplored() {
  const order = [...new Set([...trail.slice(0, spot + 1).reverse(), ...F.cards.map((c) => c.id)])],
    all = [];
  for (const id of order)
    if (exits(id).length > 1)
      for (const l of ways(id)) {
        const left = seen().has(hop(id, l.to)) ? 0 : branch(id, l.to).filter((v) => !seen().has(v)).length;
        if (left) all.push({ id, to: l.to, left });
      }
  return all;
}
/** The shortest way between two cards. */
function route(a, b) {
  const via = new Map([[a, null]]),
    q = [a];
  while (q.length && !via.has(b)) {
    const v = q.shift();
    for (const l of exits(v))
      if (!via.has(l.to)) {
        via.set(l.to, v);
        q.push(l.to);
      }
  }
  if (!via.has(b)) return null;
  const way = [];
  for (let v = b; v != null; v = via.get(v)) way.unshift(v);
  return way;
}
let lift = 0;
/** Takes an answer of a choice. `way`: the other branch comes in from below (1) or above (-1). */
function take(id, to, way = 0) {
  let i = trail.lastIndexOf(id, spot);
  if (i < 0) {
    trail = route(origin(), id) ?? [id];
    i = trail.length - 1;
  }
  trail = [...trail.slice(0, i + 1), to];
  grow();
  spot = i + 1;
  lift = way;
  drawFlow();
  lift = 0;
}
/** Goes to the next answer of the last choice met. */
function swap(way, any = true) {
  const i = crossing(any);
  if (i < 0) return;
  const out = ways(trail[i]),
    k = out.findIndex((l) => l.to === trail[i + 1]);
  take(trail[i], out[(k + way + out.length) % out.length].to, way);
}
/** The flows of a step, and those of its phase when it opens it. */
const flowsAt = (s) => [...new Set([...STEPS[s].flows, ...M.phases.filter((f) => f.from === s).flatMap((f) => f.flows)])].filter((k) => FLOWS[k]);
let doorsFor = '';
function hang() {
  const k = `${step}|${layer ? 1 : 0}`;
  if (k === doorsFor) return;
  doorsFor = k;
  const all = flowsAt(step),
    many = all.length > 1;
  $('doors').classList.toggle('many', many);
  $('doors').replaceChildren(
    ...all.map((id) => {
      const e = document.createElement('button');
      e.type = 'button';
      e.className = 'pill door';
      e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 1h10a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2zm1 4v13h8V5z"/></svg>';
      e.append(many ? FLOWS[id].name : msg('screenByScreen'));
      e.onclick = () => openFlow(...mid(e), id);
      return e;
    }),
  );
}
/** Where a flow begins: its start card, else one nothing leads to, else the first. */
const origin = () => (F.cards.find((c) => c.kind === 'start') ?? F.cards.find((c) => !F.links.some((l) => l.to === c.id)) ?? F.cards[0]).id;
function openFlow(x, y, id) {
  F = FLOWS[id];
  $('flowt').textContent = F.name;
  $('flow').classList.toggle('wide', F.ratio > 1);
  $('flow').style.setProperty('--ratio', F.ratio);
  trail = [origin()];
  grow();
  spot = 0;
  $('track').replaceChildren();
  $('ghost').replaceChildren();
  dots = [];
  wires = [];
  drawFlow();
  enter('flow', x, y);
  chart();
}
/** Goes straight to a card, keeping as much as possible of the path followed. */
function reach(id) {
  const k = trail.indexOf(id);
  if (k >= 0) {
    spot = k;
    drawFlow();
    return;
  }
  for (let i = spot; i >= 0; i--) {
    const way = route(trail[i], id);
    if (!way) continue;
    trail = [...trail.slice(0, i), ...way];
    spot = trail.length - 1;
    grow();
    drawFlow();
    return;
  }
  trail = route(origin(), id) ?? [id];
  spot = trail.length - 1;
  grow();
  drawFlow();
}
/** Mini-map: the flow's whole shape, a dot per card. Built on opening, coloured again at each step. */
let dots = [],
  wires = [],
  miniW = 0;
function chart() {
  const box = $('mini'),
    avail = box.clientWidth;
  miniW = avail;
  if (!avail) return;
  const rank = (key) => {
      const v = [...new Set(F.cards.map((c) => c[key] ?? 0))].sort((a, b) => a - b);
      return (c) => v.indexOf(c[key] ?? 0);
    },
    col = rank('col'),
    line = rank('row');
  const nc = Math.max(...F.cards.map(col)) + 1,
    nr = Math.max(...F.cards.map(line)) + 1,
    dx = clamp((avail - 24) / Math.max(1, nc - 1), 26, 52),
    dy = Math.min(26, 40 / Math.max(1, nr - 1)),
    w = (nc - 1) * dx + 24,
    tall = 60,
    y0 = (tall - (nr - 1) * dy) / 2;
  const at = new Map(F.cards.map((c) => [c.id, [12 + col(c) * dx, y0 + line(c) * dy]])),
    busy = (y, a, b) => [...at.values()].some((q) => Math.abs(q[1] - y) < 1 && q[0] > a + 1 && q[0] < b - 1);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', w);
  svg.setAttribute('height', tall);
  svg.setAttribute('aria-hidden', 'true');
  wires = F.links.map((l) => {
    const [x1, y1] = at.get(l.from),
      [x2, y2] = at.get(l.to),
      e = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    let d;
    if (x2 <= x1 || (y1 === y2 && busy(y1, x1, x2))) {
      const up = Math.min(y1, y2) - 17,
        k = Math.min(14, Math.abs(x2 - x1) / 3) * Math.sign(x2 - x1 || 1);
      d = `M${x1} ${y1}Q${x1} ${up} ${x1 + k} ${up}H${x2 - k}Q${x2} ${up} ${x2} ${y2}`;
    } else if (y1 === y2) d = `M${x1} ${y1}H${x2}`;
    else if (busy(y2, x1, x2)) d = `M${x1} ${y1}H${x2 - dx}L${x2} ${y2}`;
    else d = `M${x1} ${y1}L${x1 + dx} ${y2}H${x2}`;
    e.setAttribute('d', d);
    svg.append(e);
    return [e, l];
  });
  dots = F.cards.map((c) => {
    const [x, y] = at.get(c.id),
      who = c.people.map((p) => P[p].name).join(', '),
      e = h(
        'button',
        {
          type: 'button',
          class: `dot ${c.kind}`,
          title: (who ? msg('colon', { name: who }) : '') + c.text,
          'aria-label': c.text,
          style: `left:${x}px;top:${y}px;width:${Math.min(dx, 44)}px;height:${nr > 1 ? Math.min(dy, 30) : 44}px`,
          onclick: () => reach(c.id),
        },
        h('i'),
      );
    return [e, c.id];
  });
  const inner = h('div', { class: 'plan', style: `width:${w}px;height:${tall}px` }, ...dots.map((q) => q[0]));
  inner.prepend(svg);
  box.replaceChildren(inner);
  shade();
}
function shade() {
  const known = seen(),
    way = trail.slice(0, spot + 1),
    on = new Set(way.slice(1).map((id, i) => hop(way[i], id)));
  for (const [e, l] of wires) {
    const k = hop(l.from, l.to);
    e.setAttribute('class', on.has(k) ? 'on' : known.has(k) ? 'was' : '');
  }
  for (const [e, id] of dots) {
    const here = id === trail[spot];
    e.classList.toggle('on', way.includes(id));
    e.classList.toggle('was', known.has(id));
    e.classList.toggle('here', here);
    e.tabIndex = here ? 0 : -1;
    if (here) {
      e.setAttribute('aria-current', 'step');
      const b = $('mini');
      if (b.scrollWidth > b.clientWidth) b.scrollTo({ left: e.offsetLeft - b.clientWidth / 2, behavior: still ? 'auto' : 'smooth' });
    } else e.removeAttribute('aria-current');
  }
}
addEventListener('resize', () => {
  if (layer?.id === 'flow' && $('mini').clientWidth !== miniW) chart();
});
/** Says so where several answers meet again. */
function meeting(i) {
  if (F.links.filter((l) => l.to === trail[i]).length < 2) return null;
  for (let k = i - 1; k >= 0; k--) {
    const out = ways(trail[k]).filter((l) => beyond(l.to, trail[k]).has(trail[i]));
    if (out.length < 2) continue;
    const names = out.map((l) => l.label).filter(Boolean);
    return h('div', { class: 'meet' }, h('span', {}, msg('meet')), names.length === out.length ? msg('meetNamed', { names: names.join(' / ') }) : msg('meetHere'));
  }
  return null;
}
function drawFlow() {
  if (layer?.id === 'flow') remember();
  const box = $('track');
  seen().add(trail[spot]);
  if (spot) seen().add(hop(trail[spot - 1], trail[spot]));
  let same = 0;
  while (same < box.children.length && box.children[same].dataset.id === trail[same]) same++;
  const old = [...box.children].slice(same);
  old.forEach((e) => {
    if (!lift || still) return e.remove();
    $('ghost').append(e);
    e.getBoundingClientRect();
    e.style.transform += ` translateY(${-lift * 70}%)`;
    e.style.opacity = 0;
    setTimeout(() => e.remove(), 700);
  });
  trail.forEach((id, i) => {
    let e = box.children[i];
    if (!e) {
      const c = cardOf(id),
        p = c.people[0];
      const shot = c.img
        ? h(
            'button',
            {
              type: 'button',
              class: `shot${c.cover ? ' cover' : ''}`,
              title: msg('enlarge'),
              'aria-label': msg('enlargeOf', { name: c.text }),
              onclick: (ev) => {
                if (spot !== i) return;
                ev.stopPropagation();
                enlarge(c.img, c.text);
              },
            },
            h('img', { src: c.img, alt: msg('screenOf', { name: c.text }), draggable: 'false' }),
          )
        : null;
      const tags = c.tags?.length ? pills(c.tags) : null;
      const body = shot ?? (c.kind === 'choice' ? h('div', { class: 'stack' }, h('div', { class: 'dia' }, h('b', {}, c.text)), tags) : h('div', { class: 'say2' }, h('div', {}, c.text, tags)));
      // What the flow is about stands over its first card.
      const brief = !i && F.brief.trim() ? h('div', { class: 'meet brief' }) : null;
      if (brief) folded(brief, F.brief.trim());
      const under = asks(id)
        ? h(
            'div',
            { class: 'rib' },
            shot ? h('b', { class: 'asked' }, c.text) : null,
            h(
              'div',
              { class: 'ans' },
              ways(id).map((l, k) => {
                const q = [...new Set(branch(id, l.to).flatMap((v) => cardOf(v).people))];
                return h(
                  'button',
                  {
                    type: 'button',
                    title: msg('keyN', { n: k + 1 }),
                    onclick: (ev) => {
                      ev.stopPropagation();
                      take(id, l.to);
                    },
                    'data-to': l.to,
                  },
                  h('span', { class: 'top' }, h('b', {}, l.label || msg('wayN', { n: k + 1 })), h('span', { class: 'who' }, q.slice(0, 3).map(faceOf))),
                  h('small', {}, cardOf(l.to).text),
                );
              }),
            ),
          )
        : h(
            'div',
            { class: 'rib', style: `--c:${p != null ? P[p].color : '#ffffff'}` },
            p != null ? c.people.slice(0, 3).map(faceOf) : null,
            h('span', {}, p != null ? h('span', {}, list(c.people.map((v) => P[v].name))) : null, c.img || p != null ? c.text : c.kind === 'end' ? msg('endOfPath') : ''),
          );
      e = h('div', { class: `col${asks(id) ? ' ask' : ''}`, 'data-id': id }, brief, shot ? tags : null, h('div', { class: 'pic' }, body), meeting(i), under);
      e.onclick = () => {
        if (spot !== i) {
          spot = i;
          drawFlow();
        }
      };
      box.append(e);
      e.style.transition = 'none';
      e.style.transform = lift ? `translateX(${(i - spot) * 100}%) translateY(${lift * 70}%)` : `translateX(${(i - spot + 1) * 100}%)`;
      if (lift) e.style.opacity = 0;
      e.getBoundingClientRect();
      e.style.opacity = '';
      e.style.transition = '';
    }
    e.classList.toggle('now', i === spot);
    e.classList.toggle('first', i === 0 || asks(trail[i - 1]));
    e.classList.toggle('last', i === trail.length - 1 || asks(trail[i + 1]));
    e.style.transform = `translateX(${(i - spot) * 100}%)`;
    e.querySelectorAll('.ans button').forEach((b) => {
      const did = seen().has(hop(trail[i], b.dataset.to));
      b.classList.toggle('did', did);
      b.classList.toggle('mine', trail[i + 1] === b.dataset.to);
      if (did) b.setAttribute('aria-description', msg('seenAlready'));
      b.tabIndex = i === spot ? 0 : -1;
    });
  });
  const lastOne = spot === trail.length - 1,
    ask = lastOne && asks(trail[spot]),
    end = lastOne && !ask,
    more = end ? unexplored() : [];
  $('fp').disabled = !spot;
  $('fn').hidden = end || ask;
  $('fb').hidden = !end;
  $('fs').hidden = !end || !SITES.length;
  $('fb').textContent = msg(started ? 'backToJourney' : 'backHome');
  $('fm').hidden = !more.length;
  $('fb').classList.toggle('dark', !more.length);
  if (more.length) {
    const m = more[0],
      all = more.length === 1;
    $('fm').textContent = msg(all ? 'exploreLast' : 'exploreOther', { steps: count('nSteps', m.left) });
    $('fm').onclick = () => take(m.id, m.to, 1);
  }
  const i = more.length ? -1 : crossing(false);
  $('fo').hidden = i < 0;
  if (i >= 0) {
    const out = ways(trail[i]),
      k = out.findIndex((l) => l.to === trail[i + 1]),
      l = out[(k + 1) % out.length];
    $('fo').lastChild.replaceChildren(l.label ? msg('seeWay', { name: l.label }) : msg('seeOtherWay'), h('small', {}, ` (${cardOf(l.to).text})`));
    $('fo').onclick = () => swap(1, false);
  }
  shade();
}
const stepFlow = (d) => {
  spot = clamp(spot + d, 0, trail.length - 1);
  drawFlow();
};
