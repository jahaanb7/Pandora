// 12 storyboard frames for the 2-minute video. Each returns a THREE.Group for sketch-to-3d.
// Real: terrain, lake outline (flood-filled from the DEM), radar shadow/layover (local test), flood path (spill route, minimax search).
// ILLUSTRATIVE (marked in STORYBOARD.md): slab location, arrows, particle clouds, probability colours, bars, board.
import * as L from './lib.js';

const slabPose = () => { const s = L.slabSpot(); const p = L.pt(s.r, s.q, 0.07); return { s, p }; };
const ramp = (p) => (p < 0.02 ? null : p < 0.3 ? '#f2d16b' : p < 0.7 ? '#ef8a3a' : '#d9261c');

function slabMesh(THREE, tilt = 0) {
  const { p } = slabPose(); const m = L.box(THREE, 0.5, 0.16, 0.34, '#bcd4e6', p); m.rotation.z = tilt; m.name = 'slab'; return m;
}
function cloud(THREE, n, spread, color, seed) {
  const g = new THREE.Group(), rnd = L.rng(seed), { p } = slabPose();
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), L.mat(THREE, color));
    s.position.set(p[0] + (rnd() - 0.5) * spread * 2, p[1] + 0.25 + rnd() * spread * 1.4, p[2] + (rnd() - 0.5) * spread * 2); g.add(s);
  }
  return g;
}
const withBase = (THREE, opts = {}) => { const g = new THREE.Group(); g.add(L.terrain(THREE, opts), L.lake(THREE, opts.win)); return g; };
const CW = () => ({ win: L.closeWin() });

const F = {
  // 1 hook: the real valley
  f01: (THREE) => withBase(THREE),
  // 2 the failure: slab tips into the lake, rings spread
  f02: (THREE) => {
    const g = withBase(THREE, CW()); g.add(slabMesh(THREE, 0.45));
    const [lr, lq] = L.lakeCentre, c = L.pt(lr, lq, 0.02);
    [0.18, 0.34, 0.52].forEach((rad) => { const t = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.008, 8, 48), L.mat(THREE, '#ffffff')); t.rotation.x = Math.PI / 2; t.position.set(c[0] - 0.15, c[1] + 0.01, c[2]); g.add(t); });
    return g;
  },
  // 3 satellites overhead
  f03: (THREE) => {
    const g = withBase(THREE), s1 = L.satellite(THREE, 1.1); s1.position.set(-2.4, 4.2, -0.8); s1.rotation.y = 0.3; g.add(s1);
    const gx = 1.8, gz = 1.5, yg = 1.0;
    [[-gx, -gz], [gx, -gz], [gx, gz], [-gx, gz]].forEach(([x, z]) => g.add(L.beam(THREE, [-2.4, 4.1, -0.8], [x, yg, z], '#444', 0.01)));
    const s2 = L.satellite(THREE, 0.8, '#d9d2c0'); s2.position.set(2.6, 4.6, 1.6); g.add(s2); g.add(L.beam(THREE, [2.6, 4.5, 1.6], [0.3, 1.0, 0.2], '#c07a1a', 0.01));
    return g;
  },
  // 4 blind spots: real layover / shadow for an ascending Sentinel-1 style look (az 78 deg, incidence 39 deg)
  f04: (THREE) => withBase(THREE, { color: (r, q, z) => { if (L.isLake(r, q)) return '#2f78b5'; const c = L.radarClass(r, q, 78, 39); return c === 1 ? '#d9261c' : c === 2 ? '#2b3042' : L.baseColor(r, q, z); } }),
  // 5 motion visible in the data (illustrative arrows on the slope)
  f05: (THREE) => {
    const g = withBase(THREE, CW()); g.add(slabMesh(THREE, 0)); const { s } = slabPose(), rnd = L.rng(3);
    for (let i = 0; i < 9; i++) {
      const r = s.r + Math.round((rnd() - 0.5) * 5), q = s.q + Math.round((rnd() - 0.5) * 5), [e, n] = L.grad(r, q), sl = Math.hypot(e, n) || 1e-6, a = L.pt(r, q, 0.1);
      const len = 0.3 + 0.08 * i, d = [-e / sl, -sl * L.VE * 0.5, n / sl], m = Math.hypot(...d);
      g.add(L.arrow(THREE, a, [a[0] + (d[0] / m) * len, a[1] + (d[1] / m) * len, a[2] + (d[2] / m) * len], '#d9261c', 0.03));
    }
    return g;
  },
  // 6 hundreds of possible valleys (illustrative cloud)
  f06: (THREE) => { const g = withBase(THREE, CW()); g.add(slabMesh(THREE, 0), cloud(THREE, 70, 1.1, '#3b6fb0', 11)); return g; },
  // 7 each pass prunes them
  f07: (THREE) => { const g = withBase(THREE, CW()); g.add(slabMesh(THREE, 0), cloud(THREE, 9, 0.25, '#d9261c', 5)); return g; },
  // 8 where: illustrative prior probability map from real slopes
  // 8 ILLUSTRATIVE: uncalibrated generic prior on real slopes (steep rock/ice faces light up); replace with real model output before any public use
  f08: (THREE) => withBase(THREE, { color: (r, q, z) => (L.isLake(r, q) ? '#2f78b5' : ramp(L.failProb(r, q)) || L.baseColor(r, q, z)) }),
  // 9 blind test: timeline with a wall at the data cutoff
  f09: (THREE) => {
    const g = new THREE.Group(); g.add(L.box(THREE, 4.2, 0.06, 0.7, '#5b8fc2', [-1.1, 0, 0]), L.box(THREE, 1.9, 0.06, 0.7, '#b9b9b9', [2.05, 0, 0]));
    for (let i = 0; i <= 80; i++) g.add(L.box(THREE, 0.012, i % 12 === 0 ? 0.2 : 0.09, 0.02, '#222', [-3.2 + i * 0.0925, 0.1, 0.4]));
    g.add(L.box(THREE, 0.06, 1.1, 0.95, '#e9eef2', [1.0, 0.55, 0])); const flag = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.4, 16), L.mat(THREE, '#d9261c')); flag.position.set(3.0, 0.3, 0); g.add(flag);
    return g;
  },
  // 10 scorecard (PLACEHOLDER: equal bars until real scores exist)
  // 10 PLACEHOLDER: equal bars; never ship without real scores
  f10: (THREE) => {
    const g = new THREE.Group(); g.add(L.box(THREE, 4.2, 0.1, 1.6, '#cfc7b6', [0, -0.05, 0]));
    ['#3b6fb0', '#9a9a9a', '#9a9a9a'].forEach((c, k) => [0, 1, 2].forEach((j) => g.add(L.box(THREE, 0.28, 0.8, 0.28, c, [-1.4 + j * 1.4 + (k - 1) * 0.36, 0.4, 0]))));
    return g;
  },
  // 11 the flood: real spill route from the lake over its lowest pass (village markers ILLUSTRATIVE)
  f11: (THREE) => {
    const g = withBase(THREE), path = L.floodPath(), pts = path.map(([r, q]) => new THREE.Vector3(...L.pt(r, q, 0.02)));
    if (pts.length > 3) {
      const curve = new THREE.CatmullRomCurve3(pts); g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, pts.length * 2), 0.07, 8, false), L.mat(THREE, '#3b9de0')));
      [0.45, 0.7, 0.92].forEach((f) => { const p = curve.getPoint(f); g.add(L.box(THREE, 0.16, 0.12, 0.16, '#c9473a', [p.x, p.y + 0.06, p.z])); });
    }
    return g;
  },
  // 12 triage board (PLACEHOLDER: staircase = rank order only, no values)
  // 12 PLACEHOLDER: staircase = rank order only, no values
  f12: (THREE) => {
    const g = new THREE.Group(); g.add(L.box(THREE, 4.6, 0.1, 1.4, '#cfc7b6', [0, -0.05, 0]));
    for (let i = 0; i < 6; i++) { const h = 1.2 - i * 0.18; g.add(L.box(THREE, 0.55, h, 0.7, i === 0 ? '#d9261c' : '#8d8679', [-1.95 + i * 0.78, h / 2, 0])); }
    return g;
  },

  // 13 (storyboard beat 6) monsoon: optical beam stops at the cloud deck, radar beam goes through. Cloud and beam geometry ILLUSTRATIVE; the Jun-Sep gap is from our own STAC counts (PLAN 3A).
  n06: (THREE) => {
    const g = withBase(THREE), rnd = L.rng(21), [lr, lq] = L.lakeCentre, c = L.pt(lr, lq, 0);
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 2.4, s = 0.28 + rnd() * 0.34;
      const m = new THREE.Mesh(new THREE.SphereGeometry(s, 14, 10), L.mat(THREE, '#f4f6f8', { roughness: 1 }));
      m.scale.set(1.5, 0.5, 1.2); m.position.set(c[0] + Math.cos(a) * d * 1.2, 2.55 + rnd() * 0.25, c[2] + Math.sin(a) * d); g.add(m);
    }
    const so = L.satellite(THREE, 0.9, '#d9d2c0'); so.position.set(-2.2, 5.0, 1.4); g.add(so);
    g.add(L.beam(THREE, [-2.2, 4.9, 1.4], [c[0] - 0.9, 2.78, c[2] + 0.3], '#c07a1a', 0.014));
    const x = L.box(THREE, 0.5, 0.03, 0.05, '#c07a1a', [c[0] - 0.9, 2.82, c[2] + 0.3]); x.rotation.y = 0.78; const x2 = x.clone(); x2.rotation.y = -0.78; g.add(x, x2);
    const sr = L.satellite(THREE, 0.9); sr.position.set(2.4, 5.0, -1.2); g.add(sr);
    g.add(L.beam(THREE, [2.4, 4.9, -1.2], [c[0] + 0.1, c[1] + 0.05, c[2]], '#3b6fb0', 0.02));
    return g;
  },
  // 16 close: the same lake as the opening, calm, with a gauge post beside it (needle height is a PLACEHOLDER until the real scorecard exists)
  n16: (THREE) => {
    const g = withBase(THREE, CW()); g.add(slabMesh(THREE, 0));
    const [lr, lq] = L.lakeCentre, c = L.pt(lr, lq, 0), gx = c[0] + 0.95, gz = c[2] + 0.5, gy = c[1] + 0.02;
    g.add(L.box(THREE, 0.1, 1.1, 0.1, '#e9eef2', [gx, gy + 0.55, gz]));
    for (let i = 0; i <= 10; i++) g.add(L.box(THREE, i % 5 === 0 ? 0.3 : 0.18, 0.012, 0.03, '#222', [gx + 0.12, gy + 0.05 + i * 0.1, gz]));
    const needle = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 16), L.mat(THREE, '#d9261c')); needle.rotation.z = -Math.PI / 2; needle.position.set(gx + 0.3, gy + 0.45, gz); g.add(needle);
    return g;
  },
};
export const build = (THREE, id) => F[id](THREE);
