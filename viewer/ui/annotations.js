// Labelled 3D callouts for the pipeline walkthrough: a dot on the scene point, a leader line, and a short label.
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
      el.style.animationDelay = `${0.25 + i * 0.12}s`; el.style.setProperty('--stem', `${46 + i * 52}px`);
      const dot = document.createElement('i'), stem = document.createElement('u'), tag = document.createElement('b');
      tag.textContent = a.text;
      if (a.sub) { const s = document.createElement('small'); s.textContent = a.sub; tag.append(s); }
      el.append(dot, stem, tag);
      layer.append(el);
      return { ...a, el, x: -1, y: -1, on: true };
    });
  }

  function update(camera, w, h) {
    for (const a of items) {
      const p = a.get();
      if (!p) { if (a.on) { a.el.style.opacity = '0'; a.on = false; } continue; }
      v.copy(p).project(camera);
      const vis = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      if (vis !== a.on) { a.el.style.visibility = vis ? 'visible' : 'hidden'; a.on = vis; }
      if (!vis) continue;
      const x = Math.round((v.x * 0.5 + 0.5) * w), y = Math.round((-v.y * 0.5 + 0.5) * h);
      if (x !== a.x || y !== a.y) { a.el.style.transform = `translate3d(${x}px,${y}px,0)`; a.x = x; a.y = y; }
    }
  }

  return { show, update, clear: () => show([]) };
}
