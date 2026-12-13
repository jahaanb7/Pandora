// Labelled 3D callouts: a map pin drops onto the scene point, then a rounded card unfolds from its head.
// show([{ get: () => Vector3, text, sub }]) replaces the set; update(camera, w, h) projects them once per frame.
import * as THREE from 'three';

export function annotations(root = document.body) {
  const layer = document.createElement('div');
  layer.className = 'annos';
  root.append(layer);
  const v = new THREE.Vector3();
  let items = [];

  function show(list) {
    layer.replaceChildren();
    items = list.map((a, i) => {
      const el = document.createElement('div');
      el.className = 'anno';
      el.style.setProperty('--d', `${0.2 + i * 0.18}s`);
      const dot = document.createElement('i'), stem = document.createElement('u'), tag = document.createElement('b');
      dot.innerHTML = '<svg viewBox="0 0 28 36" aria-hidden="true"><path d="M14 35C14 35 2 21.500 2 13.500a12 12 0 0 1 24 0C26 21.500 14 35 14 35Z"/><circle cx="14" cy="13.500" r="4.500"/></svg>';
      tag.textContent = a.text;
      if (a.sub) { const s = document.createElement('small'); s.textContent = a.sub; tag.append(s); }
      el.append(dot, stem, tag);
      layer.append(el);
      return { ...a, el, x: -1, y: -1, on: true };
    });
  }

  // Project every pin, then lift cards that would overlap a card already placed and flip cards near the right edge.
  const boxes = [];
  function update(camera, w, h) {
    boxes.length = 0;
    const live = [];
    for (const a of items) {                         // pass 1: project, and reserve every pin's own footprint
      const p = a.get();
      if (!p) { if (a.on) { a.el.style.visibility = 'hidden'; a.on = false; } continue; }
      v.copy(p).project(camera);
      const vis = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      if (vis !== a.on) { a.el.style.visibility = vis ? 'visible' : 'hidden'; a.on = vis; }
      if (!vis) continue;
      const x = Math.round((v.x * 0.5 + 0.5) * w), y = Math.round((-v.y * 0.5 + 0.5) * h);
      if (x !== a.x || y !== a.y) { a.el.style.transform = `translate3d(${x}px,${y}px,0)`; a.x = x; a.y = y; }
      boxes.push({ l: x - 14, r: x + 14, t: y - 38, b: y }); live.push(a);
    }
    for (const a of live) {                          // pass 2: lift each card until it clears pins and placed cards
      const x = a.x, y = a.y;
      a.cw ??= a.el.querySelector('b').offsetWidth || 180; a.ch ??= a.el.querySelector('b').offsetHeight || 44;
      const flip = x + a.cw > w - 16; if (flip !== a.flip) { a.el.classList.toggle('flip', flip); a.flip = flip; }
      const left = flip ? x + 8 - a.cw : x - 8; let stem = 0;
      for (let k = 0; k < 16; k++) { const bot = y - 42 - stem, top = bot - a.ch;
        if (!boxes.some(b => left < b.r + 6 && left + a.cw > b.l - 6 && top < b.b + 6 && bot > b.t - 6)) break; stem += 20; }
      boxes.push({ l: left, r: left + a.cw, t: y - 42 - stem - a.ch, b: y - 42 - stem });
      if (stem !== a.stem) { a.el.style.setProperty('--stem', `${stem}px`); a.stem = stem; }
    }
  }

  return { show, update, clear: () => show([]), layer };
}
