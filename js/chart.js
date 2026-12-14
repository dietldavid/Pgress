// Minimal SVG line chart: one y-axis, hairline grid, 2px lines, ringed markers,
// touch crosshair + tooltip, optional crosshair sync between charts that share a time axis.
import { h, s } from './ui.js';
import { fmtDate, fmtDateShort, fmtMonthShortYear, fmtNum, DAY } from './util.js';

function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const err = raw / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
  return { lo, hi, ticks, step };
}

const live = new Set();
document.addEventListener('pointerdown', (e) => {
  for (const c of live) {
    if (!c.root.isConnected) live.delete(c);
    else if (!c.root.contains(e.target)) c.hide(true);
  }
});

export const syncGroup = () => new Set();

// Validated categorical pair for the dark surface (#191919): slot 1 blue, slot 2 orange.
export const COLORS = ['#338ced', '#e76624'];

/**
 * series: [{ name, color, points: [{x, y, label?}], line = true, dots?, r?, opacity? }]
 * opts: height, yFmt(v) for tooltip values, tickFmt(v, step), yMinZero, xDomain [x0, x1],
 *       group (syncGroup), syncTol (ms), label (a11y), emptyText
 */
export function lineChart(series, opts = {}) {
  const height = opts.height || 190;
  const yFmt = opts.yFmt || ((v) => fmtNum(v, 1));
  const root = h('div', { class: 'chart' });
  if (series.length > 1 && !opts.noLegend) {
    root.append(h('div', { class: 'legend' }, series.map((se) =>
      h('span', { class: 'legend-item' },
        h('span', { class: 'key ' + (se.line === false ? 'dot' : 'line'), style: { background: se.color, opacity: se.opacity ?? 1 } }),
        se.name))));
  }
  const plot = h('div', { class: 'chart-plot', style: { height: height + 'px' }, role: 'img', 'aria-label': opts.label || '' });
  const tip = h('div', { class: 'chart-tip' });
  plot.append(tip);
  root.append(plot);

  const all = series.flatMap((se) => se.points);
  if (!all.length) {
    plot.append(h('div', { class: 'chart-empty' }, opts.emptyText || 'Noch keine Daten'));
    return root;
  }
  const sorted = series.map((se) => ({ ...se, points: [...se.points].sort((a, b) => a.x - b.x) }));

  const PAD = { l: 42, r: 12, t: 10, b: 24 };
  let W = 0, g = null, svgEl = null;

  function draw() {
    W = plot.clientWidth;
    if (!W) return;
    const H = height;
    let x0 = opts.xDomain ? opts.xDomain[0] : Math.min(...all.map((p) => p.x));
    let x1 = opts.xDomain ? opts.xDomain[1] : Math.max(...all.map((p) => p.x));
    if (x1 - x0 < DAY) { x0 -= 3 * DAY; x1 += 3 * DAY; }
    let y0 = Math.min(...all.map((p) => p.y));
    let y1 = Math.max(...all.map((p) => p.y));
    if (opts.yMinZero) y0 = Math.min(0, y0);
    if (y1 - y0 < 1e-9) { y0 -= Math.max(1, Math.abs(y0) * 0.05); y1 += Math.max(1, Math.abs(y1) * 0.05); }
    const pad = (y1 - y0) * 0.08;
    const nt = niceTicks(opts.yMinZero && y0 === 0 ? 0 : y0 - pad, y1 + pad, 4);
    const xs = (x) => PAD.l + ((x - x0) / (x1 - x0)) * (W - PAD.l - PAD.r);
    const ys = (y) => PAD.t + (1 - (y - nt.lo) / (nt.hi - nt.lo)) * (H - PAD.t - PAD.b);
    const tickFmt = opts.tickFmt || ((v) => fmtNum(v, nt.step < 1 ? 1 : 0));

    const svg = s('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'chart-svg' });
    for (const t of nt.ticks) {
      const y = ys(t);
      svg.append(s('line', { x1: PAD.l, x2: W - PAD.r, y1: y, y2: y, class: 'grid' }));
      svg.append(s('text', { x: PAD.l - 7, y: y + 4, class: 'tick', 'text-anchor': 'end' }, tickFmt(t, nt.step)));
    }
    svg.append(s('line', { x1: PAD.l, x2: W - PAD.r, y1: H - PAD.b, y2: H - PAD.b, class: 'axis' }));
    const span = x1 - x0;
    const n = Math.max(2, Math.min(5, Math.floor((W - PAD.l) / 78)));
    for (let i = 0; i < n; i++) {
      const x = x0 + (span * (i + 0.5)) / n;
      svg.append(s('text', { x: xs(x), y: H - 6, class: 'tick', 'text-anchor': 'middle' }, span > 270 * DAY ? fmtMonthShortYear(x) : fmtDateShort(x)));
    }
    for (const se of sorted) {
      const p = se.points;
      if (se.line !== false && p.length > 1) {
        const d = p.map((q, i) => (i ? 'L' : 'M') + xs(q.x).toFixed(1) + ' ' + ys(q.y).toFixed(1)).join(' ');
        svg.append(s('path', { d, class: 'series-line', stroke: se.color, 'stroke-opacity': se.opacity ?? 1 }));
      }
      const dots = se.line === false || (se.dots ?? p.length <= 40) ? p : p.slice(-1);
      for (const q of dots) {
        svg.append(s('circle', { cx: xs(q.x), cy: ys(q.y), r: se.r ?? 4, fill: se.color, 'fill-opacity': se.opacity ?? 1, class: 'series-dot' }));
      }
    }
    const cross = s('line', { class: 'crosshair', y1: PAD.t, y2: H - PAD.b, visibility: 'hidden' });
    const hl = s('g');
    svg.append(cross, hl);
    if (svgEl) svgEl.replaceWith(svg);
    else plot.prepend(svg);
    svgEl = svg;
    g = { xs, ys, cross, hl, H };
  }

  const nearestIn = (pts, x) => {
    let best = null, bd = Infinity;
    for (const q of pts) {
      const d = Math.abs(q.x - x);
      if (d < bd) { bd = d; best = q; }
    }
    return best ? { q: best, d: bd } : null;
  };

  function showAt(x, own) {
    if (!g) return;
    let at = x;
    if (own) {
      const n = nearestIn(all, x);
      if (!n) return;
      at = n.q.x;
    }
    const tol = own ? DAY / 2 : opts.syncTol ?? 4 * DAY;
    const hits = [];
    for (const se of sorted) {
      const n = nearestIn(se.points, at);
      if (n && n.d <= tol) hits.push({ se, q: n.q });
    }
    const px = g.xs(own ? at : hits[0]?.q.x ?? at);
    g.cross.setAttribute('x1', px);
    g.cross.setAttribute('x2', px);
    g.cross.setAttribute('visibility', 'visible');
    g.hl.replaceChildren(...hits.map(({ se, q }) => s('circle', { cx: g.xs(q.x), cy: g.ys(q.y), r: 5.5, fill: se.color, class: 'series-dot hl-dot' })));
    if (hits.length) {
      const title = opts.tipTitle ? opts.tipTitle(hits[0].q.x, hits) : fmtDate(hits[0].q.x);
      tip.replaceChildren(
        h('div', { class: 'tip-title' }, title),
        ...hits.map(({ se, q }) => h('div', { class: 'tip-row' },
          h('span', { class: 'key ' + (se.line === false ? 'dot' : 'line'), style: { background: se.color } }),
          h('span', { class: 'tip-name' }, se.name),
          h('b', null, yFmt(q.y, se)),
          q.label && h('span', { class: 'tip-sub' }, q.label))),
      );
    } else {
      tip.replaceChildren(h('div', { class: 'tip-title' }, opts.noDataText || 'Keine Daten an diesem Tag'));
    }
    tip.classList.add('show');
    const tw = tip.offsetWidth;
    tip.style.left = (px > W / 2 ? Math.max(0, px - tw - 10) : Math.min(W - tw, px + 10)) + 'px';
    if (own && opts.group) opts.group.forEach((o) => o !== api && o.showAt(at, false));
  }

  function hide(propagate) {
    if (!g) return;
    g.cross.setAttribute('visibility', 'hidden');
    g.hl.replaceChildren();
    tip.classList.remove('show');
    if (propagate && opts.group) opts.group.forEach((o) => o !== api && o.hide(false));
  }

  const xFromEvent = (e) => {
    const r = plot.getBoundingClientRect();
    const px = e.clientX - r.left;
    const x0 = opts.xDomain ? opts.xDomain[0] : Math.min(...all.map((p) => p.x));
    const x1 = opts.xDomain ? opts.xDomain[1] : Math.max(...all.map((p) => p.x));
    return x0 + ((px - PAD.l) / (W - PAD.l - PAD.r)) * (x1 - x0 || 1);
  };
  let pressed = false;
  plot.addEventListener('pointerdown', (e) => { pressed = true; showAt(xFromEvent(e), true); });
  plot.addEventListener('pointermove', (e) => { if (pressed || e.pointerType === 'mouse') showAt(xFromEvent(e), true); });
  plot.addEventListener('pointerup', () => { pressed = false; });
  plot.addEventListener('pointercancel', () => { pressed = false; hide(true); });
  plot.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(true); });

  const api = { root, showAt, hide };
  live.add(api);
  opts.group?.add(api);
  new ResizeObserver(() => { if (plot.clientWidth && plot.clientWidth !== W) draw(); }).observe(plot);
  return root;
}
