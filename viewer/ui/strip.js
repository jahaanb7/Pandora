export function buildStrip(blind, passes) {
  const canvas = document.querySelector('#forecast');
  const tooltip = document.querySelector('#forecast-tooltip');
  const rows = blind.results;
  const start = Date.parse('2020-03-01'), end = Date.parse('2023-10-03');
  const max = Math.max(0.001, ...rows.flatMap(row => [row.p_filter, row.p_prior])) * 1.1;
  const ink = '#202d35', accent = '#b0501e';
  let cursor = -1;
  const x = date => 48 + (Date.parse(date) - start) / (end - start) * (canvas.clientWidth - 64);
  const y = value => 144 - value / max * 48;
  const percent = value => `${Number((value * 100).toFixed(3))}%`;
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const c = canvas.getContext('2d'); c.scale(dpr, dpr);
    c.font = '10px "Plex Mono", monospace'; c.lineWidth = 1;
    const line = (x1, y1, x2, y2, color) => {
      c.strokeStyle = color; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    };
    for (const baseline of [48, 56, 96, 144]) line(48, baseline, w - 16, baseline, 'rgba(32,45,53,.18)');
    for (const [key, top, bottom, color] of [['s1', 32, 48, '#2b6f96'], ['s2_clear', 56, 72, 'rgba(32,45,53,.45)']]) {
      for (const pass of passes[key]) {
        const date = Date.parse(pass.date);
        if (date >= start && date <= end) line(x(pass.date), top, x(pass.date), bottom, color);
      }
    }
    c.fillStyle = ink; c.fillText(percent(max), 0, 100); c.fillText('0', 32, 148);
    for (const [key, color, dash] of [['p_prior', accent, [4, 4]], ['p_filter', ink, []]]) {
      c.strokeStyle = color; c.setLineDash(dash); c.beginPath();
      rows.forEach((row, i) => c[i ? 'lineTo' : 'moveTo'](x(row.issue), y(row[key]))); c.stroke();
    }
    c.setLineDash([]);
    line(w - 16, 24, w - 16, 148, accent);
    c.fillStyle = accent; c.textAlign = 'right'; c.fillText('Lake fails', w - 16, 16);
    c.fillStyle = ink;
    c.fillText('2023-10', w - 16, 168); c.textAlign = 'left'; c.fillText('2020-03', 48, 168);
    for (const year of [2021, 2022, 2023]) {
      const px = x(`${year}-01-01`); line(px, 148, px, 152, ink); c.fillText(String(year), px - 12, 168);
    }
    if (cursor >= 0) {
      const row = rows[cursor], px = x(row.issue);
      line(px, 24, px, 148, 'rgba(32,45,53,.45)');
      c.beginPath(); c.arc(px, y(row.p_filter), 3, 0, Math.PI * 2); c.fill();
    }
  }
  function select(index) {
    cursor = Math.max(0, Math.min(rows.length - 1, index));
    const row = rows[cursor];
    tooltip.hidden = false;
    tooltip.textContent = `${row.issue} · filter ${percent(row.p_filter)} · prior ${percent(row.p_prior)}`;
    draw();
  }
  canvas.addEventListener('pointermove', event => {
    const px = event.clientX - canvas.getBoundingClientRect().left;
    select(rows.reduce((best, row, i) => Math.abs(x(row.issue) - px) < Math.abs(x(rows[best].issue) - px) ? i : best, 0));
  });
  canvas.addEventListener('focus', () => select(cursor < 0 ? 0 : cursor));
  canvas.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault(); select(cursor + (event.key === 'ArrowRight' ? 1 : -1));
  });
  const clear = () => { if (document.activeElement !== canvas) { cursor = -1; tooltip.hidden = true; draw(); } };
  canvas.addEventListener('pointerleave', clear); canvas.addEventListener('blur', clear);
  new ResizeObserver(draw).observe(canvas);
  window.addEventListener('resize', draw);
  document.fonts.ready.then(draw);
  draw();
}
