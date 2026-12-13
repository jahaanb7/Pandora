// Small hand-written SVG charts. No library: each draws from plain arrays and can be redrawn on every scenario change.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.append(e); return e; };
const txt = (parent, x, y, s, cls = '', anchor = 'start') => { const t = el('text', { x, y, class: cls, 'text-anchor': anchor }, parent); t.textContent = s; return t; };
export const nice = max => { const p = 10 ** Math.floor(Math.log10(max || 1)), m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
const fmt = n => n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : `${Math.round(n)}`;
function start(host, W, H, label) { host.replaceChildren(); return el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label, class: 'chart' }, host); }
export const COLORS = ['#8fd0ff', '#ffb36b', '#8fd3e8', '#f0a8ff', '#ffffff', '#9fe0a8'];
const DASH = ['', '6 3', '2 3', '10 3 2 3', '', '6 3'];

// Warning clocks: one dial per village. The full ring is the time until the flood arrives; it fills with the
// alert delay, then the time to move, and what is left is spare. A dial that runs out turns dark blue.
export function budget(host, rows, alert, evac, label) {
  const n = rows.length, cols = n <= 3 ? n : n <= 6 ? 3 : 4, cw = 640 / cols, R = Math.min(64, cw / 2 - 22), cellH = R * 2 + 96, H = Math.ceil(n / cols) * cellH + 34;
  const svg = start(host, 640, H, label), C = 2 * Math.PI * R;
  rows.forEach((r, i) => {
    const cx = cw * (i % cols) + cw / 2, cy = Math.floor(i / cols) * cellH + R + 8, g = el('g', { class: 'dial' }, svg);
    g.style.animationDelay = `${i * 70}ms`;
    el('circle', { cx, cy, r: R, fill: 'none', stroke: 'rgba(255,255,255,.1)', 'stroke-width': 16 }, g);
    const arrival = r.arrival == null ? null : (r.warn ?? r.arrival), need = alert + evac;
    if (arrival == null) { txt(g, cx, cy + 6, '—', 'dn', 'middle'); }
    else {
      const seg = (from, len, color) => { if (len <= 0) return; const s = el('circle', { cx, cy, r: R, fill: 'none', stroke: color, 'stroke-width': 16, 'stroke-dasharray': `${(len / arrival) * C} ${C}`, 'stroke-dashoffset': `${-(from / arrival) * C}`, transform: `rotate(-90 ${cx} ${cy})` }, g); return s; };
      const short = need > arrival;
      if (short) { if (arrival > 0) seg(0, arrival, '#2f7be0'); else el('circle', { cx, cy, r: R, fill: 'none', stroke: '#2f7be0', 'stroke-width': 16 }, g); }
      else { seg(0, alert, 'rgba(255,255,255,.75)'); seg(alert, evac, 'rgba(255,255,255,.35)'); seg(need, arrival - need, '#8fd0ff'); }
      const spare = Math.round(arrival - need);
      txt(g, cx, cy + 8, `${short ? -spare : spare}`, 'dn', 'middle'); txt(g, cx, cy + 28, short ? 'min short' : 'min spare', 'ds', 'middle');
    }
    txt(g, cx, cy + R + 26, r.name, 'cn', 'middle');
    txt(g, cx, cy + R + 44, r.arrival == null ? 'not reached' : r.warn != null ? `${Math.round(r.warn)} min warning` : `flood at ${Math.round(r.arrival)} min`, 'ct', 'middle');
    if (arrival != null && arrival - need > 0) txt(g, cx, cy + R + 62, `▲ ${Math.round((arrival - need) * 10)} m more climb`, 'dc', 'middle');
  });
  [['rgba(255,255,255,.75)', 'Raise alert'], ['rgba(255,255,255,.35)', 'Move'], ['#8fd0ff', 'Spare'], ['#2f7be0', 'Too late']].reduce((x, [fill, name]) => { el('rect', { x, y: H - 16, width: 12, height: 12, rx: 3, fill }, svg); txt(svg, x + 18, H - 6, name, 'ct'); return x + 30 + name.length * 7; }, 0);
}

export function hydro(host, series, tmax, label) {
  const W = 640, H = 270, m = { l: 58, r: 14, t: 52, b: 44 }, ymax = nice(Math.max(...series.flatMap(s => s.q)) * 1.05);
  const X = t => m.l + (t / tmax) * (W - m.l - m.r), Y = q => H - m.b - (q / ymax) * (H - m.t - m.b), svg = start(host, W, H, label);
  series.reduce((x, s, i) => { el('line', { x1: x, x2: x + 22, y1: 32, y2: 32, stroke: COLORS[i % 6], 'stroke-width': 2.5, 'stroke-dasharray': DASH[i % 6] }, svg); txt(svg, x + 28, 36, s.name, 'ct'); return x + 40 + s.name.length * 6.4; }, m.l);
  for (const f of [0, 0.5, 1]) { const q = ymax * f; txt(svg, m.l - 8, Y(q) + 4, fmt(q), 'ct', 'end'); }
  el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: 'rgba(255,255,255,.3)' }, svg);
  for (let t = 0; t <= tmax; t += 60) txt(svg, X(t), H - m.b + 16, `${t}`, 'ct', 'middle');
  txt(svg, m.l, 12, 'Flow, m³/s', 'ct', 'start'); txt(svg, (m.l + W - m.r) / 2, H - 6, 'Minutes after the breach', 'ct', 'middle');
  series.forEach((s, i) => {
    el('polyline', { points: s.q.map((q, k) => `${X(s.t[k]).toFixed(1)},${Y(q).toFixed(1)}`).join(' '), fill: 'none', stroke: COLORS[i % 6], 'stroke-width': 2.2, 'stroke-dasharray': DASH[i % 6], 'stroke-linejoin': 'round' }, svg);
    const k = s.q.indexOf(Math.max(...s.q)); el('circle', { cx: X(s.t[k]), cy: Y(s.q[k]), r: 3.5, fill: COLORS[i % 6] }, svg);
  });
  const cur = el('line', { x1: X(0), x2: X(0), y1: m.t, y2: H - m.b, stroke: '#fff', 'stroke-width': 1.5, 'stroke-dasharray': '2 4' }, svg);
  return { setMinute: t => { const x = X(Math.min(t, tmax)); cur.setAttribute('x1', x); cur.setAttribute('x2', x); } };
}

// Peak flow down the river, villages marked, optional recorded range overlaid.
export function peaks(host, km, peakQ, marks, observed, label) {
  const W = 640, H = 270, m = { l: 58, r: 14, t: 52, b: 44 }, k0 = km[0], kmax = km.at(-1), ymax = nice(Math.max(...peakQ, ...observed.map(o => o.hi)) * 1.1);
  const X = d => m.l + ((d - k0) / (kmax - k0)) * (W - m.l - m.r), Y = q => H - m.b - (q / ymax) * (H - m.t - m.b), svg = start(host, W, H, label);
  const pts = km.map((d, i) => `${X(d).toFixed(1)},${Y(peakQ[i]).toFixed(1)}`);
  el('polygon', { points: `${X(0)},${Y(0)} ${pts.join(' ')} ${X(kmax)},${Y(0)}`, fill: 'rgba(47,123,224,.28)' }, svg);
  el('polyline', { points: pts.join(' '), fill: 'none', stroke: '#2f7be0', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, svg);
  for (const f of [0, 0.5, 1]) txt(svg, m.l - 8, Y(ymax * f) + 4, fmt(ymax * f), 'ct', 'end');
  el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: 'rgba(255,255,255,.3)' }, svg);
  for (let d = 0; d <= kmax; d += kmax > 100 ? 25 : 10) if (d >= k0) txt(svg, X(d), H - m.b + 16, `${d}`, 'ct', 'middle');
  txt(svg, m.l, 12, 'Peak flow, m³/s', 'ct', 'start'); txt(svg, (m.l + W - m.r) / 2, H - 6, 'Distance from the lake, km', 'ct', 'middle');
  marks.forEach((p, i) => {
    const x = X(p.km), y = Y(p.q), ty = 30 + (i % 2) * 13;
    el('line', { x1: x, x2: x, y1: ty + 4, y2: y, stroke: 'rgba(255,255,255,.55)', 'stroke-dasharray': '2 3' }, svg); el('circle', { cx: x, cy: y, r: 4, fill: '#fff' }, svg); txt(svg, x, ty, p.name, 'ct', 'middle');
  });
  observed.forEach(o => { const x = X(o.km); el('line', { x1: x, x2: x, y1: Y(o.lo), y2: Y(o.hi), stroke: '#8fd0ff', 'stroke-width': 6, 'stroke-linecap': 'round', opacity: .9 }, svg); txt(svg, x + 9, Y(o.hi) + 4, 'recorded', 'cl'); });
}

// Ensemble fan: every scenario's flow at one village (thin), the chosen one (bold).
export function fan(host, runs, best, tmax, label) {
  const W = 640, H = 240, m = { l: 58, r: 14, t: 26, b: 44 }, ymax = nice(Math.max(...runs.flatMap(r => r.q)) * 1.05);
  const X = t => m.l + (t / tmax) * (W - m.l - m.r), Y = q => H - m.b - (q / ymax) * (H - m.t - m.b), svg = start(host, W, H, label);
  for (const f of [0, 0.5, 1]) txt(svg, m.l - 8, Y(ymax * f) + 4, fmt(ymax * f), 'ct', 'end');
  el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: 'rgba(255,255,255,.3)' }, svg);
  for (let t = 0; t <= tmax; t += 60) txt(svg, X(t), H - m.b + 16, `${t}`, 'ct', 'middle');
  txt(svg, m.l, 12, 'Flow, m³/s', 'ct', 'start'); txt(svg, (m.l + W - m.r) / 2, H - 6, 'Minutes after the breach', 'ct', 'middle');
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
