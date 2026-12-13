// High-resolution terrain strip along the flood path only. Large-scale heights come from the DEM (bicubic, so no
// 30-120 m facets); inside the strip a slope-scaled ridged-noise detail adds gullies and rock ribs. The detail is
// zero in the river channel and fades out at the strip edge, so the strip meets the base terrain without a seam.
// heightAt(x, z) returns the drawn height inside the strip (or null outside), so water, houses and camera match it.
import * as THREE from 'three';

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function ridged(x, z) {   // 0..~1, sharp crests: rock ribs and gullies
  let s = 0, amp = 0.55, f = 1;
  for (let o = 0; o < 4; o++) { const n = 1 - Math.abs(vnoise(x * f, z * f) * 2 - 1); s += n * n * amp; amp *= 0.5; f *= 2.07; }
  return s;
}

export function buildCorridor({ pathX, pathZ, pathD, endKm, smoothHeight, Y, VE, material, colorFor, halfW = 1.4, ds = 0.02, across = 91 }) {
  // Resample the centreline at ds km, then smooth the tangent so the strip does not fold at tight bends.
  const cx = [], cz = [];
  for (let d = 0, j = 0; d <= endKm; d += ds) {
    while (j < pathD.length - 2 && pathD[j + 1] < d) j++;
    const u = Math.min(1, Math.max(0, (d - pathD[j]) / Math.max(1e-6, pathD[j + 1] - pathD[j])));
    cx.push(pathX[j] + (pathX[j + 1] - pathX[j]) * u); cz.push(pathZ[j] + (pathZ[j + 1] - pathZ[j]) * u);
  }
  const N = cx.length, tx = new Float32Array(N), tz = new Float32Array(N), W = Math.round(0.6 / ds);
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - W), b = Math.min(N - 1, i + W), dx = cx[b] - cx[a], dz = cz[b] - cz[a], l = Math.hypot(dx, dz) || 1;
    tx[i] = dx / l; tz[i] = dz / l;
  }
  const H = new Float32Array(N * across), pos = new Float32Array(N * across * 3), col = new Float32Array(N * across * 3);
  const amp = 34 * VE / 1000;   // up to ~34 m of synthetic relief on steep slopes, two octaves
  for (let i = 0; i < N; i++) for (let k = 0; k < across; k++) {
    const t = (k / (across - 1) * 2 - 1) * halfW, x = cx[i] - tz[i] * t, z = cz[i] + tx[i] * t, at = Math.abs(t);
    const base = smoothHeight(x, z), e = 0.03;
    const slope = Math.hypot(smoothHeight(x + e, z) - smoothHeight(x - e, z), smoothHeight(x, z + e) - smoothHeight(x, z - e)) / (2 * e);
    const mask = THREE.MathUtils.smoothstep(at, 0.16, 0.42) * (1 - THREE.MathUtils.smoothstep(at, halfW * 0.72, halfW));
    const h = base + ((ridged(x * 7, z * 7) - 0.45) + 0.5 * (ridged(x * 19 + 3.1, z * 19 - 1.7) - 0.45)) * amp * Math.min(1, slope * 1.6) * mask;
    const n = i * across + k; H[n] = h; pos[n * 3] = x; pos[n * 3 + 1] = h; pos[n * 3 + 2] = z;
  }
  const idx = new Uint32Array((N - 1) * (across - 1) * 6); let w = 0;
  for (let i = 0; i < N - 1; i++) for (let k = 0; k < across - 1; k++) {
    const a = i * across + k, b = a + across;
    idx[w++] = a; idx[w++] = a + 1; idx[w++] = b; idx[w++] = a + 1; idx[w++] = b + 1; idx[w++] = b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  // Orientation can flip per bend; force normals upward.
  const nrm = g.attributes.normal.array;
  for (let n = 0; n < N * across; n++) if (nrm[n * 3 + 1] < 0) { nrm[n * 3] *= -1; nrm[n * 3 + 1] *= -1; nrm[n * 3 + 2] *= -1; }
  for (let n = 0; n < N * across; n++) {
    const c = colorFor(pos[n * 3], pos[n * 3 + 1], pos[n * 3 + 2], nrm[n * 3 + 1], Math.abs((n % across) / (across - 1) * 2 - 1) * halfW);
    col[n * 3] = c.r; col[n * 3 + 1] = c.g; col[n * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  const mat = material.clone(); mat.onBeforeCompile = material.onBeforeCompile; mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4; mat.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'river corridor'; mesh.renderOrder = 1;

  // Spatial hash of centreline samples (0.5 km cells) for heightAt.
  const CELL = 0.5, grid = new Map(), key = (a, b) => a * 73856093 ^ b * 19349663;
  for (let i = 0; i < N; i++) { const k = key(Math.floor(cx[i] / CELL), Math.floor(cz[i] / CELL)); (grid.get(k) ?? grid.set(k, []).get(k)).push(i); }
  function heightAt(x, z) {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL); let best = -1, bd = Infinity;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) for (const i of grid.get(key(gx + a, gz + b)) ?? []) { const d = (cx[i] - x) ** 2 + (cz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    if (best < 0) return null;
    const px = x - cx[best], pz = z - cz[best], along = (px * tx[best] + pz * tz[best]) / ds, t = -px * tz[best] + pz * tx[best];
    if (Math.abs(t) > halfW * 0.98) return null;
    const fi = THREE.MathUtils.clamp(best + along, 0, N - 1.001), fk = (t / halfW * 0.5 + 0.5) * (across - 1);
    const i0 = Math.floor(fi), k0 = Math.min(Math.floor(fk), across - 2), u = fi - i0, v = fk - k0, r0 = i0 * across + k0, r1 = Math.min(i0 + 1, N - 1) * across + k0;
    return (1 - u) * ((1 - v) * H[r0] + v * H[r0 + 1]) + u * ((1 - v) * H[r1] + v * H[r1 + 1]);
  }
  return { mesh, heightAt, triangles: idx.length / 3 };
}
