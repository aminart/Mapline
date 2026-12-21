// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// The presentation of a Mapline project, exported as one HTML page that works
// without the app and without a network: every picture is in the page. It
// moves through the project as the app's presentation mode does: each
// document in turn, a map as its overview and then each step (the others
// dimmed), a flow as its overview and then column by column, a sitemap as its
// overview and then branch by branch.
(function () {
  'use strict';
  var data = JSON.parse(document.getElementById('mapline-data').textContent);
  var docs = data.docs;
  var S = data.strings;
  var SVG = 'http://www.w3.org/2000/svg';
  var BAR = 120;

  var stage = document.querySelector('.stage');
  var bar = document.querySelector('.present-bar');
  var prevBtn = bar.querySelector('[data-go="prev"]');
  var nextBtn = bar.querySelector('[data-go="next"]');
  var fullBtn = bar.querySelector('[data-go="full"]');
  var kicker = bar.querySelector('.present-kicker');
  var name = bar.querySelector('.present-name');
  var flows = bar.querySelector('.present-flows');
  var shotsPanel = document.querySelector('.present-shots');

  var state = { doc: 0, step: -1 };
  var built = null;
  var urls = {};

  /** A picture as a blob URL: the page holds it once, however many pieces show it. */
  function url(dataUrl) {
    if (urls[dataUrl]) return urls[dataUrl];
    var comma = dataUrl.indexOf(',');
    var mime = dataUrl.slice(5, dataUrl.indexOf(';'));
    var bin = atob(dataUrl.slice(comma + 1));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    urls[dataUrl] = URL.createObjectURL(new Blob([bytes], { type: mime }));
    return urls[dataUrl];
  }

  function el(tag, cls) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    return n;
  }

  function place(n, r) {
    n.style.left = r[0] + 'px';
    n.style.top = r[1] + 'px';
    n.style.width = r[2] + 'px';
    n.style.height = r[3] + 'px';
  }

  function lastStep(d) {
    if (d.kind === 'map' || d.kind === 'sitemap') return d.steps.length - 1;
    if (d.kind === 'flow') return d.columns.length - 1;
    return -1;
  }

  /** A copy of the picture cut to `rect`: the part of a step or column that stands out. */
  function piece(d, src, rect, index) {
    var p = el('div', 'piece is-off');
    place(p, rect);
    p.style.backgroundImage = 'url("' + src + '")';
    p.style.backgroundSize = d.width + 'px ' + d.height + 'px';
    p.style.backgroundPosition = -rect[0] + 'px ' + -rect[1] + 'px';
    p.dataset.i = index;
    return p;
  }

  function img(src, w, h, cls) {
    var i = el('img', cls);
    i.src = src;
    i.alt = '';
    i.draggable = false;
    i.width = w;
    i.height = h;
    return i;
  }

  /** Draws a document: its pictures, the pieces of its steps or columns, its arrows and their labels. */
  function build(index) {
    var d = docs[index];
    var root = el('div', 'doc');
    root.style.width = d.width + 'px';
    root.style.height = d.height + 'px';
    var normal = url(d.image);
    var layers = { root: root, base: null, normal: null, pieces: [], arrows: [], labels: [] };
    if (d.base) {
      layers.base = img(url(d.base), d.width, d.height, 'layer');
      root.appendChild(layers.base);
    }
    layers.normal = img(normal, d.width, d.height, 'layer');
    root.appendChild(layers.normal);
    var parts = d.kind === 'map' || d.kind === 'sitemap' ? d.steps : d.kind === 'flow' ? d.columns : [];
    parts.forEach(function (part, i) {
      part.rects.forEach(function (r) {
        var p = piece(d, normal, r, i);
        layers.pieces.push(p);
        root.appendChild(p);
      });
    });
    if (d.arrows.length) {
      var svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('width', d.width);
      svg.setAttribute('height', d.height);
      var defs = document.createElementNS(SVG, 'defs');
      svg.appendChild(defs);
      var g = document.createElementNS(SVG, 'g');
      g.setAttribute('transform', 'translate(' + d.layer.x + ' ' + d.layer.y + ')');
      svg.appendChild(g);
      d.arrows.forEach(function (a, i) {
        var id = 'm' + index + '-' + i;
        var marker = document.createElementNS(SVG, 'marker');
        marker.setAttribute('id', id);
        marker.setAttribute('viewBox', '0 0 10 10');
        marker.setAttribute('refX', '9');
        marker.setAttribute('refY', '5');
        marker.setAttribute('markerUnits', 'userSpaceOnUse');
        marker.setAttribute('markerWidth', '12');
        marker.setAttribute('markerHeight', '12');
        marker.setAttribute('orient', 'auto-start-reverse');
        var tip = document.createElementNS(SVG, 'path');
        tip.setAttribute('d', 'M0 0 L10 5 L0 10 z');
        tip.setAttribute('fill', a.color);
        marker.appendChild(tip);
        defs.appendChild(marker);
        var group = document.createElementNS(SVG, 'g');
        group.setAttribute('class', 'arrow');
        var halo = document.createElementNS(SVG, 'path');
        halo.setAttribute('d', a.d);
        halo.setAttribute('fill', 'none');
        halo.setAttribute('stroke', '#FFFFFF');
        halo.setAttribute('stroke-width', '5');
        halo.setAttribute('stroke-linecap', 'round');
        halo.setAttribute('stroke-linejoin', 'round');
        var line = document.createElementNS(SVG, 'path');
        line.setAttribute('d', a.d);
        line.setAttribute('fill', 'none');
        line.setAttribute('stroke', a.color);
        line.setAttribute('stroke-width', String(a.width));
        line.setAttribute('stroke-linecap', 'round');
        line.setAttribute('stroke-linejoin', 'round');
        if (a.dash) line.setAttribute('stroke-dasharray', a.dash);
        if (a.head !== 'none') line.setAttribute('marker-end', 'url(#' + id + ')');
        if (a.head === 'both') line.setAttribute('marker-start', 'url(#' + id + ')');
        group.appendChild(halo);
        group.appendChild(line);
        g.appendChild(group);
        layers.arrows.push(group);
      });
      root.appendChild(svg);
    }
    d.labels.forEach(function (l) {
      var n = el('div', 'label');
      n.textContent = l.text;
      n.style.left = d.layer.x + l.x + 'px';
      n.style.top = d.layer.y + l.y + 'px';
      n.style.color = l.color;
      n.style.borderColor = l.border;
      root.appendChild(n);
      layers.labels.push(n);
    });
    return layers;
  }

  function setClass(n, shown) {
    n.classList.toggle('is-off', shown === 'off');
    n.classList.toggle('is-faded', shown === 'faded');
  }

  /** What shows at the current step: as in the app, the rest dims or waits its turn. */
  function paint() {
    var d = docs[state.doc];
    var b = built;
    var step = state.step;
    var overview = step < 0;
    if (b.base) setClass(b.base, overview ? 'off' : 'on');
    setClass(b.normal, overview ? 'on' : 'off');
    var shownOf;
    if (d.kind === 'map') {
      var id = overview ? null : d.steps[step].id;
      shownOf = function (item) {
        if (overview) return 'on';
        return item.steps && item.steps.indexOf(id) >= 0 ? 'on' : 'off';
      };
      b.pieces.forEach(function (p) {
        setClass(p, !overview && Number(p.dataset.i) === step ? 'on' : 'off');
      });
    } else if (d.kind === 'sitemap') {
      shownOf = function () {
        return 'on';
      };
      b.pieces.forEach(function (p) {
        setClass(p, !overview && Number(p.dataset.i) === step ? 'on' : 'off');
      });
    } else if (d.kind === 'flow') {
      var cur = overview ? null : d.columns[step].col;
      var byCol = function (col) {
        if (overview) return 'on';
        return col > cur ? 'off' : col < cur ? 'faded' : 'on';
      };
      shownOf = function (item) {
        return item.reveal == null ? 'on' : byCol(item.reveal);
      };
      b.pieces.forEach(function (p) {
        setClass(p, overview ? 'off' : byCol(d.columns[Number(p.dataset.i)].col));
      });
    } else {
      shownOf = function () {
        return 'on';
      };
    }
    d.arrows.forEach(function (a, i) {
      setClass(b.arrows[i], shownOf(a));
    });
    d.labels.forEach(function (l, i) {
      setClass(b.labels[i], shownOf(l));
    });
  }

  /** The captures of the flow's column shown, if any. */
  function shotsShown() {
    var d = docs[state.doc];
    if (d.kind !== 'flow' || state.step < 0) return [];
    return d.columns[state.step].shots || [];
  }

  /** Width the column's captures take on the right of the window. */
  function shotsWidth() {
    return shotsShown().length ? Math.min(window.innerWidth * 0.44, 760) : 0;
  }

  /** The column's captures, large, beside the flow. */
  function paintShots() {
    if (!shotsPanel) return;
    var shots = shotsShown();
    shotsPanel.textContent = '';
    shotsPanel.hidden = !shots.length;
    shotsPanel.style.width = shots.length ? shotsWidth() - 32 + 'px' : '';
    shots.forEach(function (s) {
      var fig = el('figure', 'present-shot');
      var img = el('img');
      img.src = url(s.src);
      img.alt = s.name;
      var cap = el('figcaption');
      cap.textContent = s.name;
      fig.appendChild(img);
      fig.appendChild(cap);
      shotsPanel.appendChild(fig);
    });
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /** Along one axis: centred when it fits, else `want` kept within the margins. */
  function offset(size, room, want, before, after) {
    if (size + before + after <= room) return (before + room - after - size) / 2;
    return clamp(want, room - after - size, before);
  }

  /** Zoom and position, as the app shows the document in its window. */
  function frame(animate) {
    var d = docs[state.doc];
    // A flow's column with captures: they take the right of the window.
    var vw = window.innerWidth - shotsWidth();
    var vh = window.innerHeight;
    var step = state.step;
    var z;
    var cx = d.width / 2;
    var cy = d.height / 2;
    if (step < 0) {
      // The whole document, never larger than life.
      z = Math.min(1, (vw - 64) / d.width, (vh - BAR - 20) / d.height);
    } else if (d.kind === 'sitemap') {
      // A branch as large as fits, up to a bit larger than life, in the middle.
      var part = d.steps[step].box;
      z = Math.max(0.3, Math.min(1.6, (vw - 64) / (part[2] + 32), (vh - BAR - 40) / (part[3] + 32)));
      cx = part[0] + part[2] / 2;
      cy = part[1] + part[3] / 2;
    } else if (d.kind === 'map') {
      // The map's whole height, the step in the middle.
      z = Math.min(1, (vh - BAR - 20) / d.height);
      var box = d.steps[step].box;
      cx = box[0] + box[2] / 2;
    } else {
      // A flow's column, larger, in the middle.
      var f = d.flowBox;
      z = Math.max(0.8, Math.min(1.6, (vh - 160) / f[3], (vw - 64) / 640));
      var col = d.columns[step].box;
      cx = col[0] + col[2] / 2;
      cy = col[1] + col[3] / 2;
    }
    z = Math.max(z, 0.05);
    var w = d.width * z;
    var h = d.height * z;
    var x = offset(w, vw, vw / 2 - cx * z, 32, 32);
    var y = offset(h, vh, (vh - BAR) / 2 - cy * z, 32, BAR);
    var root = built.root;
    root.classList.toggle('is-moving', !!animate);
    root.style.transform = 'translate(' + x + 'px, ' + y + 'px) scale(' + z + ')';
  }

  function label() {
    var d = docs[state.doc];
    var at = state.step < 0 ? d.overview : d.kind === 'map' || d.kind === 'sitemap' ? d.steps[state.step] : d.columns[state.step];
    kicker.textContent = at.kicker;
    name.textContent = at.name;
    prevBtn.disabled = state.doc <= 0 && state.step < 0;
    nextBtn.disabled = state.doc >= docs.length - 1 && state.step >= lastStep(d);
    flows.textContent = '';
    var links = d.kind === 'map' && state.step >= 0 ? d.steps[state.step].flows : [];
    links.forEach(function (f) {
      var btn = el('button', 'present-flow');
      btn.type = 'button';
      btn.innerHTML = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="2" width="5" height="4" rx="1"/><rect x="9.5" y="10" width="5" height="4" rx="1"/><path d="M4 6v3.5a1.5 1.5 0 0 0 1.5 1.5H9.5"/></svg>';
      btn.appendChild(document.createTextNode(' ' + f.text));
      btn.addEventListener('click', function () {
        show(f.doc, -1);
      });
      flows.appendChild(btn);
    });
  }

  /** Shows a document at a step (-1: its overview). */
  function show(doc, step) {
    var changed = !built || doc !== state.doc;
    state.doc = doc;
    state.step = step;
    if (changed) {
      stage.textContent = '';
      built = build(doc);
      stage.appendChild(built.root);
      paint();
      frame(false);
    } else {
      paint();
      frame(true);
    }
    label();
    paintShots();
    try {
      history.replaceState(null, '', '#' + (doc + 1) + '-' + (step + 1));
    } catch (e) {
      // Remembering the place is a nicety.
    }
  }

  /** Moves through the project, as the app's presentation does. */
  function go(delta) {
    var d = docs[state.doc];
    if (delta === 'overview') return show(state.doc, -1);
    var next = state.step + delta;
    if (next > lastStep(d)) {
      if (state.doc < docs.length - 1) show(state.doc + 1, -1);
    } else if (next < -1) {
      if (state.doc > 0) show(state.doc - 1, lastStep(docs[state.doc - 1]));
    } else {
      show(state.doc, next);
    }
  }

  var fullscreen = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
  function toggleFullscreen() {
    var on = document.fullscreenElement || document.webkitFullscreenElement;
    try {
      if (on) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else fullscreen.call(document.documentElement);
    } catch (e) {
      // Presenting still works in a normal window.
    }
  }
  if (!fullscreen) fullBtn.hidden = true;

  prevBtn.addEventListener('click', function () {
    go(-1);
  });
  nextBtn.addEventListener('click', function () {
    go(1);
  });
  fullBtn.addEventListener('click', toggleFullscreen);

  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var keys = {
      ArrowRight: 1,
      ArrowDown: 1,
      PageDown: 1,
      ' ': 1,
      ArrowLeft: -1,
      ArrowUp: -1,
      PageUp: -1,
      Home: 'overview',
    };
    if (e.key in keys) {
      // Space on a focused button presses it: the button already moves.
      if (e.key === ' ' && e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      go(keys[e.key]);
    } else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      toggleFullscreen();
    }
  });

  // A swipe on a touch screen.
  var touch = null;
  stage.addEventListener('touchstart', function (e) {
    touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  stage.addEventListener('touchend', function (e) {
    if (!touch) return;
    var t = e.changedTouches[0];
    var dx = t.clientX - touch.x;
    var dy = t.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  });

  var resizing = 0;
  window.addEventListener('resize', function () {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(function () {
      frame(false);
    });
  });

  // Back where it was after a reload.
  var at = /^#(\d+)-(\d+)$/.exec(location.hash);
  var doc = at ? clamp(Number(at[1]) - 1, 0, docs.length - 1) : 0;
  var step = at ? clamp(Number(at[2]) - 1, -1, lastStep(docs[doc])) : -1;
  document.title = S.title;
  show(doc, step);
})();
