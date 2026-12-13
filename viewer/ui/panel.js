export function buildPanel(blind, flood) {
  const summary = blind.summary.p_filter;
  document.querySelector('#verdict').textContent = summary.hits + summary.false_alarms === 0 ? 'No warning issued' : `${summary.hits + summary.false_alarms} warnings issued`;
  document.querySelector('#forecast-summary').textContent = `${summary.hits} / ${summary.hit_windows} event windows hit · ${summary.false_alarms} false alarms in ${summary.nonevent_windows} non-event windows.`;
  for (const km of [10, 20, 30, 40, 50, 60, 70]) {
    const row = document.createElement('tr');
    for (const value of [km, flood.stations.arrival_min[km].toFixed(1), Math.round(flood.stations.peak_Q_m3s[km]).toLocaleString('en')]) {
      const cell = document.createElement('td'); cell.textContent = value; row.append(cell);
    }
    document.querySelector('#stations').append(row);
  }
  const canvas = document.querySelector('#forecast');
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio, 2);
    canvas.width = w * dpr; canvas.height = h * dpr;
    const c = canvas.getContext('2d'); c.scale(dpr, dpr);
    const rows = blind.results, event = Date.parse('2023-10-03');
    const start = Math.min(...rows.map(r => Date.parse(r.issue))), end = Math.max(event, ...rows.map(r => Date.parse(r.issue)));
    const max = Math.max(0.01, ...rows.flatMap(r => [r.p_filter, r.p_prior])) * 1.15;
    const x = date => 39 + (Date.parse(date) - start) / (end - start) * (w - 51);
    const y = p => h - 27 - p / max * (h - 48);
    c.font = '10px system-ui';
    for (let i = 0; i <= 2; i++) {
      const p = max * i / 2; c.strokeStyle = '#2e3a44'; c.beginPath(); c.moveTo(39, y(p)); c.lineTo(w - 12, y(p)); c.stroke();
      c.fillStyle = '#a2b1be'; c.fillText(`${(p * 100).toFixed(1)}%`, 0, y(p) + 3);
    }
    for (const [key, color, dash] of [['p_prior', '#e4b87f', [4, 3]], ['p_filter', '#78d9dd', []]]) {
      c.strokeStyle = color; c.lineWidth = 2; c.setLineDash(dash); c.beginPath();
      rows.forEach((r, i) => { c[i ? 'lineTo' : 'moveTo'](x(r.issue), y(r[key])); }); c.stroke();
    }
    c.setLineDash([2, 3]); c.lineWidth = 1; c.strokeStyle = '#d7dfe6'; c.beginPath(); c.moveTo(x('2023-10-03'), 15); c.lineTo(x('2023-10-03'), h - 27); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#a2b1be'; c.fillText(rows[0].issue.slice(0, 7), 39, h - 7); c.textAlign = 'right'; c.fillText('03 Oct 2023', w - 12, h - 7); c.fillText('Event', w - 15, 11);
  }
  new ResizeObserver(draw).observe(canvas);
}
