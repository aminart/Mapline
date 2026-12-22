// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { DYNAMIC_KEYS, translate, type Lang } from '../i18n';
import { boundsOf, dynamicHtml, outerRects, presentationHtml, scriptJson, type HtmlPresentation } from './exportHtml';

const sample: HtmlPresentation = {
  title: 'Projet </script><b>',
  lang: 'fr',
  strings: { title: 'Projet', bar: 'Présenter', prev: 'Précédent', next: 'Suivant', fullscreen: 'Plein écran', hint: '← →', noscript: 'JS', shots: 'Captures' },
  docs: [
    {
      kind: 'page',
      width: 10,
      height: 10,
      image: 'data:image/png;base64,AAAA',
      layer: { x: 0, y: 0 },
      arrows: [],
      labels: [],
      overview: { kicker: 'Fiche', name: '</script><script>alert(1)</script>' },
      steps: [],
      flowBox: [0, 0, 10, 10],
      columns: [],
    },
  ],
};

describe('presentationHtml', () => {
  const html = presentationHtml(sample);

  it('is one page that loads nothing from elsewhere', () => {
    expect(html).toContain('Content-Security-Policy');
    expect(html).toContain("default-src 'none'");
    // No address of any server: fonts and pictures are in the page.
    expect(html).not.toMatch(/(src|href)=["']?https?:/i);
    expect(html).not.toMatch(/url\(["']?https?:/i);
    expect(html).toContain("font-family:'Roboto'");
    expect(html).toContain('url(data:font/woff2;base64,');
  });

  it('keeps texts from closing its scripts', () => {
    const data = html.slice(html.indexOf('id="mapline-data">'));
    expect(data.slice(0, data.indexOf('</script>'))).not.toContain('<');
    expect(html).toContain('<title>Projet</title>');
    expect(html).toContain('aria-label="Projet &lt;/script&gt;&lt;b&gt;"');
  });

  it('carries its data as JSON', () => {
    const json = html.slice(html.indexOf('id="mapline-data">') + 'id="mapline-data">'.length, html.indexOf('</script>', html.indexOf('id="mapline-data">')));
    expect(JSON.parse(json)).toEqual(sample);
    expect(JSON.parse(scriptJson({ a: ' <>' }))).toEqual({ a: ' <>' });
  });
});

describe('dynamicHtml', () => {
  const strings = (lang: Lang) => Object.fromEntries(DYNAMIC_KEYS.map((k) => [k.slice('dyn.'.length), translate(lang, k)]));
  const html = dynamicHtml({ title: '</script><b>', people: [], docs: [] }, 'fr', { ...strings('fr'), noscript: 'JS' });

  it('is one page that loads nothing from elsewhere, its texts kept from closing its scripts', () => {
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/(src|href)=["']?https?:/i);
    expect(html).not.toMatch(/url\(["']?https?:/i);
    const data = html.slice(html.indexOf('id="mapline-data">'));
    expect(data.slice(0, data.indexOf('</script>'))).not.toContain('<');
    expect(html).toContain('<title>&lt;/script&gt;&lt;b&gt;</title>');
  });

  it('has a text for each one the page asks for, in both languages', () => {
    const asked = [...html.matchAll(/\b(?:t|count)\('(\w+)'/g)].map((m) => m[1]);
    expect(asked.length).toBeGreaterThan(50);
    for (const lang of ['fr', 'en'] as const) for (const key of asked) expect(strings(lang)).toHaveProperty(key);
  });
});

describe('outerRects', () => {
  it('drops boxes inside another, keeps one of two equal', () => {
    expect(
      outerRects([
        [0, 0, 100, 300],
        [10, 10, 50, 50],
        [0, 320, 100, 40],
        [0, 320, 100, 40],
        [5, 5, 0, 10],
      ]),
    ).toEqual([
      [0, 0, 100, 300],
      [0, 320, 100, 40],
    ]);
  });
  it('bounds', () => {
    expect(boundsOf([[0, 10, 10, 10], [20, 0, 5, 5]])).toEqual([0, 0, 25, 20]);
    expect(boundsOf([])).toEqual([0, 0, 0, 0]);
  });
});
