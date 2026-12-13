// Small hand-written SVG charts. No library: each draws from plain arrays and can be redrawn on every scenario change.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.append(e); return e; };
const txt = (parent, x, y, s, cls = '', anchor = 'start') => { const t = el('text', { x, y, class: cls, 'text-anchor': anchor }, parent); t.textContent = s; return t; };
export const nice = max => { const p = 10 ** Math.floor(Math.log10(max || 1)), m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
const fmt = n => n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : `${Math.round(n)}`;
function start(host, W, H, label) { host.replaceChildren(); return el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label, class: 'chart' }, host); }
export const COLORS = ['#8fd0ff', '#ffb36b', '#8fd3e8', '#f0a8ff', '#ffffff', '#9fe0a8'];
const DASH = ['', '6 3', '2 3', '10 3 2 3', '', '6 3'];

// Time budget: alert delay + time to move, against modelled arrival (with whiskers for the sensitivity range).
export function budget(host, rows, alert, evac, label) {
  const W = 640, rowH = 40, top = 34, left = 112, right = 138, H = top + rows.length * rowH + 28;
  const xmax = nice(Math.max(...rows.map(r => r.hi ?? r.arrival ?? 0), alert + evac) * 1.05), X = v => left + (v / xmax) * (W - left - right);
  const svg = start(host, W, H, label), id = `h${Math.random().toString(36).slice(2, 7)}`;
  const defs = el('defs', {}, svg), pat = el('pattern', { id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs); el('rect', { width: 6, height: 6, fill: '#2f7be0' }, pat); el('rect', { width: 3, height: 6, fill: 'rgba(0,0,0,.35)' }, pat);
  [['rgba(255,255,255,.6)', 'Raise alert'], ['rgba(255,255,255,.3)', 'Move to safe ground'], ['#8fd0ff', 'Time to spare'], [`url(#${id})`, 'Too late']].reduce((x, [fill, name]) => { el('rect', { x, y: 4, width: 12, height: 12, rx: 3, fill }, svg); txt(svg, x + 18, 14, name, 'ct'); return x + 30 + name.length * 6.6; }, left);
  rows.forEach((r, i) => {
    const y = top + i * rowH, cy = y + 7;
    txt(svg, left - 12, cy + 5, r.name, 'cn', 'end');
    el('rect', { x: X(0), y, width: X(xmax) - X(0), height: 14, rx: 7, fill: 'rgba(255,255,255,.07)' }, svg);
    el('rect', { x: X(0), y, width: Math.max(0, X(alert) - X(0)), height: 14, rx: 7, fill: 'rgba(255,255,255,.6)' }, svg);
    el('rect', { x: X(alert), y, width: Math.max(0, X(alert + evac) - X(alert)), height: 14, fill: 'rgba(255,255,255,.3)' }, svg);
    if (r.arrival == null) { txt(svg, W - right + 12, cy + 5, 'not reached', 'cv'); return; }
    const need = alert + evac, m = Math.round(r.arrival - need);
    if (m >= 0) el('rect', { x: X(need), y, width: X(r.arrival) - X(need), height: 14, fill: '#8fd0ff' }, svg);
    else el('rect', { x: X(r.arrival), y, width: X(need) - X(r.arrival), height: 14, fill: `url(#${id})` }, svg);
    el('line', { x1: X(r.arrival), x2: X(r.arrival), y1: y - 6, y2: y + 20, stroke: '#2f7be0', 'stroke-width': 2.5 }, svg);
    if (r.lo != null && r.hi != null && r.hi - r.lo > 0.5) { el('line', { x1: X(r.lo), x2: X(r.hi), y1: cy + 17, y2: cy + 17, stroke: '#8db8ee', 'stroke-width': 1.5 }, svg); for (const v of [r.lo, r.hi]) el('line', { x1: X(v), x2: X(v), y1: cy + 13, y2: cy + 21, stroke: '#8db8ee', 'stroke-width': 1.5 }, svg); }
    txt(svg, W - right + 12, cy + 5, m >= 0 ? `✓ ${m} min to spare` : `▲ ${-m} min too late`, 'cv');
    txt(svg, X(r.arrival) + 6, y - 8, `${Math.round(r.arrival)}`, 'ca');
  });
  const ay = H - 16; el('line', { x1: X(0), x2: X(xmax), y1: ay, y2: ay, stroke: 'rgba(255,255,255,.3)' }, svg);
  for (let v = 0; v <= xmax + 1e-9; v += xmax / 5) { el('line', { x1: X(v), x2: X(v), y1: ay, y2: ay + 4, stroke: 'rgba(255,255,255,.4)' }, svg); txt(svg, X(v), ay + 15, `${Math.round(v)}`, 'ct', 'middle'); }
  txt(svg, X(xmax), ay - 5, 'minutes after the breach', 'ct', 'end');
}

// Hydrographs: flow past each village against time, with a cursor tied to the playback clock.
export function hydro(host, series, tmax, label) {
  const W = 640, H = 250, m = { l: 54, r: 14, t: 34, b: 34 }, ymax = nice(Math.max(...series.flatMap(s => s.q)) * 1.05);
  const X = t => m.l + (t / tmax) * (W - m.l - m.r), Y = q => H - m.b - (q / ymax) * (H - m.t - m.b), svg = start(host, W, H, label);
  series.reduce((x, s, i) => { el('line', { x1: x, x2: x + 22, y1: 10, y2: 10, stroke: COLORS[i % 6], 'stroke-width': 2.5, 'stroke-dasharray': DASH[i % 6] }, svg); txt(svg, x + 28, 14, s.name, 'ct'); return x + 40 + s.name.length * 6.4; }, m.l);
  for (const f of [0, 0.5, 1]) { const q = ymax * f; txt(svg, m.l - 8, Y(q) + 4, fmt(q), 'ct', 'end'); }
  el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: 'rgba(255,255,255,.3)' }, svg);
  for (let t = 0; t <= tmax; t += 60) txt(svg, X(t), H - m.b + 16, `${t}`, 'ct', 'middle');
  txt(svg, W - m.r, H - m.b - 6, 'minutes after the breach', 'ct', 'end');
  series.forEach((s, i) => {
    el('polyline', { points: s.q.map((q, k) => `${X(s.t[k]).toFixed(1)},${Y(q).toFixed(1)}`).join(' '), fill: 'none', stroke: COLORS[i % 6], 'stroke-width': 2.2, 'stroke-dasharray': DASH[i % 6], 'stroke-linejoin': 'round' }, svg);
    const k = s.q.indexOf(Math.max(...s.q)); el('circle', { cx: X(s.t[k]), cy: Y(s.q[k]), r: 3.5, fill: COLORS[i % 6] }, svg);
  });
  const cur = el('line', { x1: X(0), x2: X(0), y1: m.t, y2: H - m.b, stroke: '#fff', 'stroke-width': 1.5, 'stroke-dasharray': '2 4' }, svg);
  return { setMinute: t => { const x = X(Math.min(t, tmax)); cur.setAttribute('x1', x); cur.setAttribute('x2', x); } };
}

// Peak flow down the river, villages marked, optional recorded range overlaid.
export function peaks(host, km, peakQ, marks, observed, label) {
  const W = 640, H = 250, m = { l: 54, r: 14, t: 30, b: 34 }, k0 = km[0], kmax = km.at(-1), ymax = nice(Math.max(...peakQ, ...observed.map(o => o.hi)) * 1.1);
  const X = d => m.l + ((d - k0) / (kmax - k0)) * (W - m.l - m.r), Y = q => H - m.b - (q / ymax) * (H - m.t - m.b), svg = start(host, W, H, label);
  const id = `g${Math.random().toString(36).slice(2, 7)}`, defs = el('defs', {}, svg), g = el('linearGradient', { id, x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
  [[0, .5], [.25, .36], [.5, .2], [.75, .07], [1, 0]].forEach(([o, a]) => el('stop', { offset: o, 'stop-color': '#2f7be0', 'stop-opacity': a }, g));
  const pts = km.map((d, i) => `${X(d).toFixed(1)},${Y(peakQ[i]).toFixed(1)}`);
  el('polygon', { points: `${X(0)},${Y(0)} ${pts.join(' ')} ${X(kmax)},${Y(0)}`, fill: `url(#${id})` }, svg);
  el('polyline', { points: pts.join(' '), fill: 'none', stroke: '#2f7be0', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, svg);
  for (const f of [0, 0.5, 1]) txt(svg, m.l - 8, Y(ymax * f) + 4, fmt(ymax * f), 'ct', 'end');
  el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: 'rgba(255,255,255,.3)' }, svg);
  for (let d = 0; d <= kmax; d += kmax > 100 ? 25 : 10) if (d >= k0) txt(svg, X(d), H - m.b + 16, `${d}`, 'ct', 'middle');
  txt(svg, W - m.r, H - m.b - 6, 'km from the lake', 'ct', 'end');
  marks.forEach((p, i) => {
    const x = X(p.km), y = Y(p.q), ty = m.t + 2 + (i % 2) * 13;
    el('line', { x1: x, x2: x, y1: ty + 4, y2: y, stroke: 'rgba(255,255,255,.55)', 'stroke-dasharray': '2 3' }, svg); el('circle', { cx: x, cy: y, r: 4, fill: '#fff' }, svg); txt(svg, x, ty, p.name, 'ct', 'middle');
  });
  observed.forEach(o => { const x = X(o.km); el('line', { x1: x, x2: x, y1: Y(o.lo), y2: Y(o.hi), stroke: '#8fd0ff', 'stroke-width': 6, 'stroke-linecap': 'round', opacity: .9 }, svg); txt(svg, x + 9, Y(o.hi) + 4, 'recorded', 'cl'); });
}

// Ensemble fan: every scenario's flow at one village (thin), the chosen one (bold).
export function fan(host, runs, best, tmax, label) {
  const W = 640, H = 220, m = { l: 54, r: 14, t: 14, b: 32 }, ymax = nice(Math.max(...runs.flatMap(r => r.q)) * 1.05);
  const X = t => m.l + (t / tmax) * (W - m.l - m.r), Y = q => H - m.b - (q / ymax) * (H - m.t - m.b), svg = start(host, W, H, label);
  for (const f of [0, 0.5, 1]) txt(svg, m.l - 8, Y(ymax * f) + 4, fmt(ymax * f), 'ct', 'end');
  el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: 'rgba(255,255,255,.3)' }, svg);
  for (let t = 0; t <= tmax; t += 60) txt(svg, X(t), H - m.b + 16, `${t}`, 'ct', 'middle');
  txt(svg, W - m.r, H - m.b - 6, 'minutes after the breach', 'ct', 'end');
  const line = (r, attrs) => el('polyline', { points: r.q.map((q, k) => `${X(r.t[k]).toFixed(1)},${Y(q).toFixed(1)}`).join(' '), fill: 'none', 'stroke-linejoin': 'round', ...attrs }, svg);
  runs.forEach((r, i) => { if (r !== best) { const p = line(r, { stroke: 'rgba(255,255,255,.28)', 'stroke-width': 1.2, class: 'fanline' }); p.style.animationDelay = `${i * 12}ms`; } });
  const b = line(best, { stroke: '#8fd0ff', 'stroke-width': 3, class: 'fanbest' });
}

// Small flow-over-time chart with a moving cursor, for the impact box.
export function spark(host, t, q, tmax) {
  const W = 340, H = 110, m = { l: 8, r: 8, t: 8, b: 18 }, ymax = Math.max(...q, 1), X = v => m.l + (v / tmax) * (W - m.l - m.r), Y = v => H - m.b - (v / ymax) * (H - m.t - m.b);
  const svg = start(host, W, H, 'Flow at this village over time');
  const pts = t.map((v, i) => `${X(v).toFixed(1)},${Y(q[i]).toFixed(1)}`).join(' ');
  el('polygon', { points: `${X(0)},${Y(0)} ${pts} ${X(tmax)},${Y(0)}`, fill: 'rgba(47,123,224,.35)' }, svg);
  el('polyline', { points: pts, fill: 'none', stroke: '#8fd0ff', 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
  el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: 'rgba(255,255,255,.3)' }, svg);
  txt(svg, m.l, H - 4, '0', 'ct', 'start'); txt(svg, W - m.r, H - 4, `${Math.round(tmax)} min`, 'ct', 'end');
  const cur = el('line', { x1: X(0), x2: X(0), y1: m.t, y2: H - m.b, stroke: '#fff', 'stroke-width': 1.5 }, svg), dot = el('circle', { cx: X(0), cy: Y(0), r: 4, fill: '#fff' }, svg);
  return minute => { const x = X(Math.min(minute, tmax)); cur.setAttribute('x1', x); cur.setAttribute('x2', x); let k = 0; while (k < t.length - 1 && t[k + 1] <= minute) k++; dot.setAttribute('cx', x); dot.setAttribute('cy', Y(q[k])); };
}
