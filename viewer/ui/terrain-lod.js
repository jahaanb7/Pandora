// Render-only level of detail for the grid terrain and the river corridor. The original meshes stay in the scene,
// hidden, so raycasts and height lookups see every triangle; only what the GPU draws changes.
//  - Grid terrain is cut into square tiles. Each tile is a THREE.LOD whose levels draw every 1st, 2nd, 4th or 8th
//    grid vertex. A coarse level keeps its tile edge at full resolution and zips it to the coarse interior, so two
//    neighbouring tiles at different levels always share the same edge vertices: no cracks.
//  - Every level shares the original vertex buffers (positions, normals, colours), so nothing is uploaded twice.
//  - Tiles and corridor segments get their own bounding spheres, so the renderer's frustum culling skips them.
import * as THREE from 'three';

const orient = (out, P, a, b, c) => {   // keep the original winding (clockwise in grid col/row space)
  const cr = (P[b * 2] - P[a * 2]) * (P[c * 2 + 1] - P[a * 2 + 1]) - (P[b * 2 + 1] - P[a * 2 + 1]) * (P[c * 2] - P[a * 2]);
  if (cr > 0) out.push(a, c, b); else out.push(a, b, c);
};

function sphereOf(pos, idx) {
  const box = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < idx.length; i++) box.expandByPoint(v.fromBufferAttribute(pos, idx[i]));
  return { box, sphere: box.getBoundingSphere(new THREE.Sphere()) };
}

function levelMesh(src, idx, center) {
  const g = new THREE.BufferGeometry();
  for (const k in src.geometry.attributes) g.setAttribute(k, src.geometry.attributes[k]);
  const arr = src.geometry.attributes.position.count > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  g.setIndex(new THREE.BufferAttribute(arr, 1));
  const { box, sphere } = sphereOf(src.geometry.attributes.position, idx); g.boundingBox = box; g.boundingSphere = sphere;
  const m = new THREE.Mesh(g, src.material); m.position.copy(center).negate(); m.renderOrder = src.renderOrder;
  m.matrixAutoUpdate = false; m.updateMatrix(); return m;
}

// mesh: grid mesh built row-major (rows x cols vertices); cellKm: grid spacing in km (for LOD distances).
export function lodGrid(mesh, rows, cols, cellKm, { tile = 64, steps = [1, 2, 4, 8], k = 55 } = {}) {
  const index = mesh.geometry.index.array, present = new Uint8Array((rows - 1) * (cols - 1));
  for (let t = 0; t < index.length; t += 3) {
    const a = Math.min(index[t], index[t + 1], index[t + 2]);
    present[Math.floor(a / cols) * (cols - 1) + (a % cols)] = 1;
  }
  const P = new Float32Array(rows * cols * 2);                      // grid coords for winding checks
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { P[(r * cols + q) * 2] = q; P[(r * cols + q) * 2 + 1] = r; }
  const pos = mesh.geometry.attributes.position, group = new THREE.Group(); group.name = `${mesh.name || 'terrain'} LOD`;
  const v = (r, q) => r * cols + q;
  for (let r0 = 0; r0 < rows - 1; r0 += tile) for (let q0 = 0; q0 < cols - 1; q0 += tile) {
    const r1 = Math.min(rows - 1, r0 + tile), q1 = Math.min(cols - 1, q0 + tile);
    let full = true, any = false;
    const fine = [];
    for (let r = r0; r < r1; r++) for (let q = q0; q < q1; q++) {
      if (!present[r * (cols - 1) + q]) { full = false; continue; }
      any = true; const a = v(r, q); fine.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
    }
    if (!any) continue;
    const { sphere } = sphereOf(pos, fine), center = sphere.center.clone();
    const lod = new THREE.LOD(); lod.position.copy(center); lod.name = 'terrain tile';
    lod.addLevel(levelMesh(mesh, fine, center), 0);
    if (full) for (const s of steps) {
      if (s === 1 || (r1 - r0) % s || (q1 - q0) % s || r1 - r0 < 2 * s + s || q1 - q0 < 2 * s + s) continue;
      const out = [];
      for (let r = r0 + s; r < r1 - s; r += s) for (let q = q0 + s; q < q1 - s; q += s) {   // coarse interior
        const a = v(r, q), b = v(r + s, q), c = v(r, q + s), d = v(r + s, q + s); orient(out, P, a, b, c); orient(out, P, c, b, d);
      }
      // four edge strips: full-resolution outer line zipped to the coarse inner line (mitred at the corners)
      const zip = (F, G) => { let i = 0, j = 0; while (i < F.length - 1 || j < G.length - 1) {
        const fNext = i < F.length - 1 ? F[i + 1][1] : Infinity, gNext = j < G.length - 1 ? G[j + 1][1] : Infinity;
        if (fNext <= gNext) { orient(out, P, F[i][0], F[i + 1][0], G[j][0]); i++; } else { orient(out, P, F[i][0], G[j][0], G[j + 1][0]); j++; } } };
      const line = (fixed, isRow, from, to, step) => { const L = []; for (let t = from; t <= to; t += step) L.push([isRow ? v(fixed, t) : v(t, fixed), t]); return L; };
      zip(line(r0, true, q0, q1, 1), line(r0 + s, true, q0 + s, q1 - s, s));
      zip(line(r1, true, q0, q1, 1), line(r1 - s, true, q0 + s, q1 - s, s));
      zip(line(q0, false, r0, r1, 1), line(q0 + s, false, r0 + s, r1 - s, s));
      zip(line(q1, false, r0, r1, 1), line(q1 - s, false, r0 + s, r1 - s, s));
      lod.addLevel(levelMesh(mesh, out, center), s * cellKm * k);
    }
    group.add(lod);
  }
  mesh.visible = false;          // kept for raycasting; the tiles draw it
  return group;
}

// Corridor strip: vertices are laid out `across` per row along the river. Split into segments of `rowsPer` rows;
// beyond `farKm` a segment is hidden and the base terrain underneath (same colours, no fine detail) shows through.
export function lodStrip(mesh, across, { rowsPer = 80, farKm = 16 } = {}) {
  const index = mesh.geometry.index.array, buckets = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const key = Math.floor(Math.floor(index[t] / across) / rowsPer);
    let b = buckets.get(key); if (!b) buckets.set(key, b = []); b.push(index[t], index[t + 1], index[t + 2]);
  }
  const group = new THREE.Group(); group.name = 'river corridor LOD';
  for (const idx of buckets.values()) {
    const { sphere } = sphereOf(mesh.geometry.attributes.position, idx), center = sphere.center.clone();
    const lod = new THREE.LOD(); lod.position.copy(center);
    lod.addLevel(levelMesh(mesh, idx, center), 0); lod.addLevel(new THREE.Object3D(), farKm + sphere.radius);
    group.add(lod);
  }
  mesh.visible = false;
  return group;
}
