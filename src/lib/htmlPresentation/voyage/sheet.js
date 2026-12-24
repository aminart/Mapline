// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// A persona: their sheet, and those around them.

const pills = (all) =>
  h(
    'p',
    { class: 'tags' },
    all.map((v) => h('i', {}, v)),
  );
/** A link in words: what it is, who it goes from and to, and how strong it is. */
const bond = (t) =>
  h(
    'span',
    { class: 'bond' },
    t.label.trim() ? h('span', {}, t.label.trim()) : null,
    h(
      'small',
      {},
      h(
        'span',
        { class: 'force', style: `--t:${t.color}`, role: 'img', 'aria-label': msg(`strength${t.strength}`), title: msg(`strength${t.strength}`) },
        [1, 2, 3].map((n) => h('i', { class: n <= t.strength ? 'on' : '' })),
      ),
      [t.type, t.dir === 'none' ? '' : `${P[t.a].name} ${t.dir === 'both' ? '↔' : '→'} ${P[t.b].name}`].filter(Boolean).join(' · '),
    ),
  );
/* Sheet and links: the persona introduces themselves, with those around them. */
function openWho(p, x, y) {
  whoOpen = p;
  const q = P[p],
    mine = SHEETS.filter((v) => v.person === p),
    all = mine.flatMap((v) => v.blocks),
    lists = all.filter((b) => b.view === 'list' || b.view === 'text' || b.view === 'tags'),
    bars = all.filter((b) => b.view === 'gauges'),
    box = h('div', { class: 'in' });
  const said = mine.find((v) => v.quote)?.quote,
    fields = mine.flatMap((v) => v.fields),
    tags = mine.flatMap((v) => v.tags);
  const linesOf = (b) => (b.view === 'text' ? b.text.split('\n').filter((v) => v.trim()) : b.items.map((i) => i.text));
  const ties = [];
  for (const t of TIES) {
    if (t.a === t.b || (t.a !== p && t.b !== p)) continue;
    const o = t.a === p ? t.b : t.a,
      had = ties.find((v) => v.o === o);
    if (had) had.all.push(t);
    else ties.push({ o, all: [t] });
  }
  const long = lists.some((b) => b.view !== 'tags' && linesOf(b).length > 3) || bars.length;
  box.append(
    h(
      'div',
      { class: 'hello' },
      faceOf(p),
      h(
        'div',
        { class: 't' },
        h('div', {}, h('h2', {}, q.name), q.role ? h('div', { class: 'role' }, q.role) : null),
        fields.length
          ? h(
              'p',
              { class: 'facts' },
              fields.map((f) => h('span', {}, f.label.trim() ? h('small', {}, msg('colon', { name: f.label.trim() })) : null, f.value)),
            )
          : null,
        said ? h('q', {}, said) : null,
        tags.length ? pills(tags) : null,
      ),
    ),
  );
  if (lists.length)
    box.append(
      h(
        'div',
        { class: 'two' },
        lists.map((b) =>
          h(
            'div',
            {},
            h('h3', {}, b.title),
            b.view === 'tags'
              ? pills(linesOf(b))
              : h(
                  'ul',
                  {},
                  linesOf(b).map((text, k) => {
                    const li = h('li', {}, text);
                    if (k > 2) li.hidden = true;
                    return li;
                  }),
                ),
          ),
        ),
      ),
    );
  const extra = bars.map((b) => {
    const e = h(
      'div',
      { class: 'bars' },
      h('h3', {}, b.title),
      b.items.map((i) => h('p', {}, i.text, h('i', { style: `--v:${i.level}%` }))),
    );
    e.hidden = true;
    return e;
  });
  if (long)
    box.append(
      h(
        'div',
        {},
        h(
          'button',
          {
            type: 'button',
            class: 'more',
            onclick: (e) => {
              box.querySelectorAll('li[hidden],.bars[hidden]').forEach((v) => {
                v.hidden = false;
              });
              e.target.remove();
            },
          },
          msg('wholeSheet'),
        ),
      ),
    );
  box.append(...extra);
  if (ties.length)
    box.append(
      h(
        'div',
        { class: 'around' },
        h('h3', {}, msg('around', { name: q.name })),
        h(
          'div',
          { class: 'kin' },
          ties.map((t) => {
            const { o } = t,
              inn = crew.includes(o),
              can = N > 0 && ROWS.includes(o) && ROWS.includes(p);
            return h(
              'button',
              {
                type: 'button',
                style: '--t:#4b5170',
                onclick: (e) => {
                  if (!can) return openWho(o, ...mid(e.currentTarget));
                  lent = false;
                  if (!crew.includes(p)) crew.push(p);
                  if (!crew.includes(o)) crew.push(o);
                  order(crew);
                  if (!started) begin(false);
                  leave();
                },
              },
              faceOf(o),
              h(
                'span',
                {},
                h('b', {}, P[o].name),
                t.all.map(bond),
                !can || !inn ? h('small', { class: 'way' }, msg(can ? 'takeAlong' : 'hisSheet')) : null,
              ),
            );
          }),
        ),
      ),
    );
  const alone = started && crew.length === 1 && crew[0] === p;
  // Off this map but on another one: that is where they are followed.
  const on = ROWS.includes(p) && N ? mapAt : MAPS.findIndex((m) => m.ROWS.includes(p));
  if (on >= 0)
    box.append(
      h(
        'div',
        { class: 'act' },
        h(
          'button',
          {
            type: 'button',
            class: 'pill dark',
            onclick: () => {
              if (!alone) {
                lent = false;
                if (on !== mapAt) {
                  started = false;
                  useMap(on);
                }
                crew = [p];
                if (!started) begin(false);
                else {
                  whole = false;
                  const w = path();
                  if (!w.includes(step)) step = w.find((v) => v > step) ?? w[w.length - 1];
                }
              }
              leave();
            },
          },
          alone ? msg('goOn') : msg('followOnly', { name: q.name }),
        ),
      ),
    );
  $('who').style.setProperty('--c', q.color);
  $('who').replaceChildren(back(), box);
  enter('who', x, y);
}
