// Shared helpers for the 12 video frames. Terrain = real Copernicus GLO-30 crop (see terrain-data.js).
// Scene units: kilometres. x = east, z = south, y = up (vertical exaggeration VE).
import { META, H } from './terrain-data.js';
export const { rows, cols, dx, dy, zmin, zmax, lakeZ, lakeSeed } = META;
export const VE = 1.6;
export const X = (q) => (q - cols / 2) * dx;
export const Z = (r) => (r - rows / 2) * dy;
export const Y = (z) => ((z - zmin) * VE) / 1000;
export const pt = (r, q, lift = 0) => [X(q), Y(H[r][q]) + lift, Z(r)];
export function rng(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// local gradient: [dz/deast, dz/dnorth] in m/m (row index grows southward)
export function grad(r, q) {
  const r1 = Math.max(r - 1, 0), r2 = Math.min(r + 1, rows - 1), q1 = Math.max(q - 1, 0), q2 = Math.min(q + 1, cols - 1);
  return [(H[r][q2] - H[r][q1]) / ((q2 - q1) * dx * 1000), -(H[r2][q] - H[r1][q]) / ((r2 - r1) * dy * 1000)];
}
export const slopeDeg = (r, q) => { const [e, n] = grad(r, q); return (Math.atan(Math.hypot(e, n)) * 180) / Math.PI; };
// 0 = seen, 1 = layover (slope faces sensor more steeply than incidence), 2 = shadow (back-slope steeper than 90-incidence)
// az = ground-range azimuth, degrees clockwise from north, sensor -> target. Local test only (no long-range horizon).
export function radarClass(r, q, az, inc) {
  const [e, n] = grad(r, q), a = (az * Math.PI) / 180, s = e * Math.sin(a) + n * Math.cos(a), th = (inc * Math.PI) / 180;
  if (s > 0 && Math.atan(s) >= Math.PI / 2 - th) return 2;
  if (s < 0 && Math.atan(-s) >= th) return 1;
  return 0;
}

// lake = flood fill of flat cells near lake level, starting from the seed found in the DEM
export const lakeSet = (() => {
  const set = new Set(), st = [lakeSeed.slice()], key = (r, q) => r * cols + q;
  while (st.length) {
    const [r, q] = st.pop();
    if (r < 0 || q < 0 || r >= rows || q >= cols || set.has(key(r, q))) continue;
    if (Math.abs(H[r][q] - lakeZ) > 10 || slopeDeg(r, q) > 4) continue;
    set.add(key(r, q)); st.push([r + 1, q], [r - 1, q], [r, q + 1], [r, q - 1]);
  }
  return set;
})();
export const isLake = (r, q) => lakeSet.has(r * cols + q);
export const lakeCentre = (() => { let sr = 0, sq = 0, n = 0; for (const k of lakeSet) { sr += Math.floor(k / cols); sq += k % cols; n++; } return [Math.round(sr / Math.max(n, 1)), Math.round(sq / Math.max(n, 1))]; })();
export const lakeCells = lakeSet.size;

export const baseColor = (r, q, z) => (isLake(r, q) ? '#2f78b5' : z > 6000 ? '#dfe8f0' : z > 5650 ? '#8d8679' : z > 5350 ? '#7d6f5c' : '#72795a');

export function terrain(THREE, { color = baseColor, skirt = true, win = [0, rows - 1, 0, cols - 1] } = {}) {
  const [r0, r1, q0, q1] = win, nc = q1 - q0 + 1, g = new THREE.Group(), pos = [], idx = [];
  for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) pos.push(...pt(r, q));
  for (let r = 0; r < r1 - r0; r++) for (let q = 0; q < nc - 1; q++) { const i = r * nc + q; idx.push(i, i + nc, i + 1, i + 1, i + nc, i + nc + 1); }
  const tmp = new THREE.BufferGeometry(); tmp.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tmp.setIndex(idx); tmp.computeVertexNormals();
  const nrm = tmp.getAttribute('normal').array, buckets = new Map();
  for (let r = r0; r < r1; r++) for (let q = q0; q < q1; q++) {
    const col = color(r, q, H[r][q]) || baseColor(r, q, H[r][q]); if (!buckets.has(col)) buckets.set(col, { p: [], n: [] }); const B = buckets.get(col), a = (r - r0) * nc + (q - q0);
    for (const v of [a, a + nc, a + 1, a + 1, a + nc, a + nc + 1]) { B.p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); B.n.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]); }
  }
  for (const [col, B] of buckets) { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.95 })); m.name = 'terrain-' + col; g.add(m); }
  if (skirt) {
    const floor = -0.25, edges = [], sp = [], si = [];
    for (let q = q0; q <= q1; q++) edges.push([r0, q]);
    for (let r = r0 + 1; r <= r1; r++) edges.push([r, q1]);
    for (let q = q1 - 1; q >= q0; q--) edges.push([r1, q]);
    for (let r = r1 - 1; r > r0; r--) edges.push([r, q0]);
    edges.push([r0, q0]);
    edges.forEach(([r, q]) => { const p = pt(r, q); sp.push(p[0], p[1], p[2], p[0], floor, p[2]); });
    for (let i = 0; i < edges.length - 1; i++) { const a = i * 2; si.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setIndex(si); sg.computeVertexNormals();
    const sm = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#b8a98c', roughness: 1, side: THREE.DoubleSide })); sm.name = 'strata'; g.add(sm);
  }
  return g;
}

export function lake(THREE, win = [0, rows - 1, 0, cols - 1]) {
  const [r0, r1, q0, q1] = win, pos = [], idx = [], y = Y(lakeZ) + 0.006;
  for (let r = r0; r < r1; r++) for (let q = q0; q < q1; q++) {
    if (isLake(r, q) && isLake(r + 1, q) && isLake(r, q + 1) && isLake(r + 1, q + 1)) {
      const i = pos.length / 3;
      pos.push(X(q), y, Z(r), X(q + 1), y, Z(r), X(q), y, Z(r + 1), X(q + 1), y, Z(r + 1)); idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#2f78b5', roughness: 0.2, side: THREE.DoubleSide })); m.name = 'lake'; return m;
}
// close-up window around the lake (about 3 km x 3.5 km)
export const closeWin = () => { const [lr, lq] = lakeCentre; return [Math.max(lr - 26, 0), Math.min(lr + 26, rows - 1), Math.max(lq - 32, 0), Math.min(lq + 32, cols - 1)]; };

export const mat = (THREE, color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
export function box(THREE, w, h, d, color, p = [0, 0, 0]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(THREE, color)); m.position.set(...p); return m; }
export function beam(THREE, a, b, color = '#222', r = 0.012) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 8), mat(THREE, color));
  m.position.copy(A.clone().add(B).multiplyScalar(0.5)); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m;
}
export function arrow(THREE, from, to, color = '#d9261c', r = 0.018) {
  const g = new THREE.Group(), A = new THREE.Vector3(...from), B = new THREE.Vector3(...to), d = B.clone().sub(A), L = d.length(), dir = d.clone().normalize();
  const shaft = beam(THREE, from, A.clone().add(dir.clone().multiplyScalar(L * 0.78)).toArray(), color, r);
  const head = new THREE.Mesh(new THREE.ConeGeometry(r * 3, L * 0.22, 12), mat(THREE, color));
  head.position.copy(A.clone().add(dir.clone().multiplyScalar(L * 0.89))); head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  g.add(shaft, head); return g;
}
export function satellite(THREE, s = 1, body = '#c9ced6') {
  const g = new THREE.Group();
  g.add(box(THREE, 0.32 * s, 0.22 * s, 0.5 * s, body), box(THREE, 1.0 * s, 0.02 * s, 0.38 * s, '#1f3a6b', [0.68 * s, 0, 0]), box(THREE, 1.0 * s, 0.02 * s, 0.38 * s, '#1f3a6b', [-0.68 * s, 0, 0]));
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.16 * s, 0.03 * s, 24), mat(THREE, '#e8e8e8')); dish.position.set(0, -0.14 * s, 0); g.add(dish); return g;
}
// spill route over the real DEM: where the lake overflows its lowest pass, then down the valley floor to the tile edge (minimax path, not steepest descent)
export function floodPath() {
  // spill route: expand from the lake in order of (highest elevation passed so far, then own elevation), like water filling and overflowing.
  // The first tile-edge cell reached is where the lake spills over its lowest pass; trace parents back to the lake.
  const N = rows * cols, key = new Float64Array(N).fill(Infinity), par = new Int32Array(N).fill(-1), done = new Uint8Array(N), heap = [];
  const less = (x, y) => x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]);
  const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && less(heap[l], heap[m])) m = l; if (r < heap.length && less(heap[r], heap[m])) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
  for (const k of lakeSet) { key[k] = lakeZ; push([lakeZ, lakeZ, k]); }
  while (heap.length) {
    const [kk, , i] = pop(); if (done[i]) continue; done[i] = 1; const r = Math.floor(i / cols), q = i % cols;
    if (!lakeSet.has(i) && (r === 0 || q === 0 || r === rows - 1 || q === cols - 1)) {
      const path = []; let c = i; while (c >= 0 && !lakeSet.has(c)) { path.push([Math.floor(c / cols), c % cols]); c = par[c]; } return path.reverse();
    }
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const rr = r + a, qq = q + b; if (rr < 0 || qq < 0 || rr >= rows || qq >= cols) continue;
      const j = rr * cols + qq; if (done[j]) continue; const nk = Math.max(kk, H[rr][qq]); if (nk < key[j]) { key[j] = nk; par[j] = i; push([nk, H[rr][qq], j]); } }
  }
  return [];
}
// steepest cell within `rad` cells of the lake centre on the west side (illustrative slab location, NOT the surveyed failure site)
export function slabSpot(rad = 14) {
  let best = null; const [lr, lq] = lakeCentre;
  for (let r = lr - rad; r <= lr + rad; r++) for (let q = lq - rad; q <= lq; q++) {
    if (r < 1 || q < 1 || r >= rows - 1 || q >= cols - 1 || isLake(r, q)) continue;
    const d = Math.hypot(r - lr, q - lq); if (d < 6) continue; const s = slopeDeg(r, q);
    if (!best || s > best.s) best = { r, q, s };
  }
  return best;
}
// illustrative prior: infinite-slope factor of safety, share of random members with FS<1 (not calibrated)
export function failProb(r, q, members = 120, seed = 7) {
  const rnd = rng(seed + r * 977 + q * 131), b = (slopeDeg(r, q) * Math.PI) / 180; if (b < 0.05) return 0; let n = 0;
  for (let i = 0; i < members; i++) {
    const c = 2 + 28 * rnd(), phi = ((24 + 14 * rnd()) * Math.PI) / 180, zz = 2 + 6 * rnd(), ru = 0.6 * rnd(), gam = 17;
    const fs = (c + (gam * zz * Math.cos(b) ** 2 * (1 - ru)) * Math.tan(phi)) / (gam * zz * Math.sin(b) * Math.cos(b)); if (fs < 1) n++;
  }
  return n / members;
}
