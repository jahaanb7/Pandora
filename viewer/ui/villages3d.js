// 3D settlements, flood water over them, and the dash-dot route line. Scene units are km.
// Houses are placed on low terrain near each settlement's river point (positions are illustrative, not surveyed).
// The water disc is a schematic: its height follows the modelled channel depth at that point, drawn 2x exaggerated.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { damp, smooth01, createPoolMaterial } from './water.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), QH = new THREE.Quaternion(), E = new THREE.Euler();
const S = new THREE.Vector3(), P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

const rng = seed => { let s = 2166136261; for (const c of seed) s = Math.imul(s ^ c.charCodeAt(0), 16777619); return () => (s = Math.imul(s ^ (s >>> 15), 2246822507) >>> 0, (s >>> 0) / 4294967296); };

export function buildVillages(scene, places, pathAt, terrainHeight, VE) {
  const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g.index ? g.toNonIndexed() : g; };
  const box = (w, h, d, x, y, z, hex) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
  const merge = parts => { const geometry = mergeGeometries(parts); for (const part of parts) part.dispose(); return geometry; };
  const house = type => {
    const height = type === 2 ? 0.10 : 0.05, top = 0.014 + height;
    const foundation = box(0.108, 0.014, 0.078, 0, 0.007, 0, '#77796f');
    const walls = [];
    for (let k = 0; k < 4; k++) walls.push(box(0.025, height, 0.064, -0.0375 + k * 0.025, 0.014 + height / 2, -0.003, '#ffffff'));
    const openings = [[-0.036, -0.020, 0.014, 0.048], [0.002, 0.016, 0.035, 0.051], [0.028, 0.042, 0.035, 0.051]];
    if (type === 2) openings.push([-0.032, -0.012, 0.076, 0.096], [0.010, 0.028, 0.070, 0.099]);
    // Split the front wall around openings; dark back panels sit inside real recesses.
    const xs = [...new Set([-0.05, 0.05, ...openings.flatMap(o => [o[0], o[1]])])].sort((a, b) => a - b);
    const ys = [...new Set([0.014, top, ...openings.flatMap(o => [o[2], o[3]])])].sort((a, b) => a - b);
    for (let x = 1; x < xs.length; x++) for (let y = 1; y < ys.length; y++) {
      const cx = (xs[x - 1] + xs[x]) / 2, cy = (ys[y - 1] + ys[y]) / 2;
      if (!openings.some(o => cx > o[0] && cx < o[1] && cy > o[2] && cy < o[3]))
        walls.push(box(xs[x] - xs[x - 1], ys[y] - ys[y - 1], 0.006, cx, cy, 0.032, '#ffffff'));
    }
    for (const [x0, x1, y0, y1] of openings) {
      const x = (x0 + x1) / 2, y = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0;
      walls.push(box(w, h, 0.001, x, y, 0.0295, '#293136'),
        box(w + 0.004, 0.003, 0.010, x, y0, 0.034, '#82715a'),
        box(w + 0.004, 0.003, 0.008, x, y1, 0.034, '#82715a'),
        box(0.002, h, 0.008, x0, y, 0.034, '#82715a'),
        box(0.002, h, 0.008, x1, y, 0.034, '#82715a'));
      if (y0 > 0.02) walls.push(box(0.0015, h, 0.003, x, y, 0.033, '#baaa8b'));
    }
    // Sparse stone courses and a doorstep read at map scale without individual stones.
    for (const y of [0.008, 0.025, 0.052]) walls.push(box(0.001, 0.0015, 0.068, -0.0505, y, 0, '#96958a'));
    walls.push(box(0.026, 0.006, 0.016, -0.028, 0.003, 0.043, '#929184'));
    const roofs = [];
    if (type === 0) {
      for (const side of [-1, 1]) roofs.push(box(0.056, 0.007, 0.082, side * 0.028, top + 0.0035, 0, '#b8b3a0'));
      for (const x of [-0.053, 0.053]) roofs.push(box(0.005, 0.009, 0.082, x, top + 0.011, 0, '#d5d0bf'));
      for (const z of [-0.038, 0.038]) roofs.push(box(0.102, 0.009, 0.005, 0, top + 0.011, z, '#d5d0bf'));
    } else {
      for (const side of [-1, 1]) {
        const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(side * 0.06, 0), new THREE.Vector2(0, 0.033)]);
        roofs.push(paint(new THREE.ExtrudeGeometry(shape, { depth: 0.088, bevelEnabled: false }).translate(0, top, -0.044), '#ffffff'));
      }
      roofs.push(box(0.004, 0.003, 0.092, 0, top + 0.033, 0, '#b0b9b6'));
      for (const side of [-1, 1]) {
        const seam = box(0.067, 0.0015, 0.0015, 0, 0, 0, '#a4aeac');
        seam.rotateZ(-side * Math.atan2(0.033, 0.06)).translate(side * 0.03, top + 0.017, 0);
        roofs.push(seam);
      }
    }
    roofs.push(box(0.006, 0.027, 0.006, -0.032, top + 0.028, -0.017, '#444645'),
      box(0.010, 0.003, 0.010, -0.032, top + 0.042, -0.017, '#333735'));
    if (type === 2) {
      walls.push(box(0.106, 0.005, 0.026, 0, 0.067, 0.046, '#77634b'),
        box(0.106, 0.003, 0.003, 0, 0.086, 0.058, '#594d3b'));
      for (let x = -0.048; x < 0.051; x += 0.016) walls.push(box(0.0025, 0.019, 0.0025, x, 0.0765, 0.058, '#594d3b'));
      for (const x of [-0.048, 0.048]) walls.push(box(0.004, 0.065, 0.004, x, 0.034, 0.055, '#77634b'));
    }
    const groups = Array.from({ length: 6 }, () => []);
    for (const g of walls) {
      g.computeBoundingBox();
      const x = (g.boundingBox.min.x + g.boundingBox.max.x) / 2;
      groups[Math.max(0, Math.min(3, Math.floor((x + 0.05) / 0.025)))].push(g.clone());
    }
    for (const g of roofs) {
      g.computeBoundingBox();
      groups[g.boundingBox.min.x + g.boundingBox.max.x < 0 ? 4 : 5].push(g.clone());
    }
    const chunks = groups.map(parts => {
      const geometry = merge(parts);
      geometry.computeBoundingBox();
      const center = geometry.boundingBox.getCenter(new THREE.Vector3());
      geometry.translate(-center.x, -center.y, -center.z);
      geometry.computeBoundingSphere();
      return { geometry, center, radius: geometry.boundingSphere.radius };
    });
    return { walls: merge(walls), roofs: merge(roofs), foundation, chunks };
  };
  const types = [house(0), house(1), house(2)];
  const wallM = new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true });
  const roofM = new THREE.MeshStandardMaterial({ roughness: 0.78, vertexColors: true });
  const detailM = new THREE.MeshStandardMaterial({ roughness: 0.94, vertexColors: true, side: THREE.DoubleSide });
  const segment = (a, b, thickness, color) => {
    const delta = new THREE.Vector3().subVectors(b, a), g = box(thickness, delta.length(), thickness, 0, 0, 0, color);
    Q.setFromUnitVectors(UP, delta.normalize()); g.applyQuaternion(Q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return g;
  };
  const out = [];
  for (const place of places) {
    const p = pathAt(place.km), rand = rng(place.name), depth = Math.max(place.peak_depth_m, 3), reach = (depth * VE / 1000) * 2;
    const pts = [];
    for (let k = 0; k < 900 && pts.length < 26; k++) {
      const a = rand() * Math.PI * 2, r = 0.06 + rand() * 0.5, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = terrainHeight(x, z);
      const rise = y - p.y; if (rise < -0.004 || rise > reach * 0.9) continue;
      const slope = Math.abs(terrainHeight(x + 0.04, z) - y) + Math.abs(terrainHeight(x, z + 0.04) - y); if (slope > 0.03) continue;
      if (pts.some(q => Math.hypot(q.x - x, q.z - z) < 0.15)) continue;
      pts.push({ x, y, z, yaw: Math.atan2(p.z - z, p.x - x) + (rand() < .5 ? 0 : Math.PI / 2), s: 0.85 + rand() * 0.5, r: Math.hypot(x - p.x, z - p.z), dur: 1.6 + rand() * 1.6, spin: 2 + rand() * 4, tilt: 0.7 + rand() * 0.9, side: rand() - 0.5 });
    }
    const counts = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) { const h = pts[i]; h.type = i % 3; h.slot = counts[h.type]++; }
    const batches = types.map((g, i) => {
      const walls = new THREE.InstancedMesh(g.walls, wallM, counts[i]);
      const roofs = new THREE.InstancedMesh(g.roofs, roofM, counts[i]);
      const foundation = new THREE.InstancedMesh(g.foundation, wallM, counts[i]);
      const chunks = g.chunks.map((c, k) => new THREE.InstancedMesh(c.geometry, k < 4 ? wallM : roofM, counts[i]));
      for (const chunk of chunks) chunk.count = 0;
      return { walls, roofs, foundation, chunks, meshes: [walls, roofs, foundation, ...chunks] };
    });
    const wallDry = new THREE.Color('#e8e2d4'), roofDry = [new THREE.Color('#b9b09a'), new THREE.Color('#71858a'), new THREE.Color('#626c72')];
    for (const h of pts) {
      Q.setFromAxisAngle(UP, h.yaw); M.compose(P.set(h.x, h.y, h.z), Q, S.setScalar(h.s));
      const batch = batches[h.type];
      batch.walls.setMatrixAt(h.slot, M); batch.roofs.setMatrixAt(h.slot, M); batch.foundation.setMatrixAt(h.slot, M);
      batch.walls.setColorAt(h.slot, wallDry); batch.roofs.setColorAt(h.slot, roofDry[h.type]);
      batch.foundation.setColorAt(h.slot, wallDry);
      for (let k = 0; k < batch.chunks.length; k++) batch.chunks[k].setColorAt(h.slot, k < 4 ? wallDry : roofDry[h.type]);
      h.chunks = types[h.type].chunks.map(() => ({ phase: rand() * Math.PI * 2, spin: rand() - 0.5, spread: rand() - 0.5, speed: 0.75 + rand() * 0.5 }));
      h.spray = Array.from({ length: 8 }, () => ({ side: rand() - 0.5, lift: 0.015 + rand() * 0.025, speed: 0.01 + rand() * 0.035 }));
      h.phase = rand() * Math.PI * 2;
    }
    for (const batch of batches) for (const mesh of batch.meshes) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), createPoolMaterial(THREE));
    water.visible = false; water.renderOrder = 3; scene.add(water);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd9a8', transparent: true, opacity: 0, depthWrite: false })); ring.renderOrder = 4; scene.add(ring);
    const ahead = pathAt(place.km + 0.6), behind = pathAt(Math.max(0, place.km - 0.6)), flowDir = new THREE.Vector3(ahead.x - behind.x, 0, ahead.z - behind.z).normalize();
    const details = [];
    for (let i = 0; i < pts.length; i += 3) {
      const h = pts[i];
      for (const offset of [0.09, 0.14]) {
        const x = h.x - 0.10, z = h.z - offset;
        const a = new THREE.Vector3(x, terrainHeight(x, z) + 0.006, z);
        const b = new THREE.Vector3(x + 0.20, terrainHeight(x + 0.20, z) + 0.006, z);
        details.push(segment(a, b, 0.009, '#858276'));
      }
    }
    const buddhist = place.buddhist === true || /buddhis/i.test(place.religion ?? '') || /^(Lachen|Chungthang|Thame|Namche Baza[ar]+)$/i.test(place.name);
    if (buddhist && pts.length) {
      const h = pts[0], colors = ['#3c6aa2', '#eee7d2', '#b55042', '#4d8a65', '#d9bb58'];
      for (const x of [-0.09, 0.09]) details.push(box(0.003, 0.10, 0.003, h.x + x, h.y + 0.05, h.z - 0.08, '#807057'));
      details.push(segment(new THREE.Vector3(h.x - 0.09, h.y + 0.095, h.z - 0.08), new THREE.Vector3(h.x + 0.09, h.y + 0.095, h.z - 0.08), 0.001, '#ada58d'));
      for (let i = 0; i < 10; i++) {
        const flag = paint(new THREE.PlaneGeometry(0.012, 0.019), colors[i % 5]);
        flag.rotateY((i % 3 - 1) * 0.25).translate(h.x - 0.081 + i * 0.018, h.y + 0.084, h.z - 0.08);
        details.push(flag);
      }
    }
    // A schematic suspension footbridge crosses the channel at the river point.
    const bridge = [], span = 0.38, deckY = Math.max(p.y, terrainHeight(p.x - flowDir.z * span / 2, p.z + flowDir.x * span / 2), terrainHeight(p.x + flowDir.z * span / 2, p.z - flowDir.x * span / 2)) + 0.025;
    for (let i = 0; i < 24; i++) bridge.push(box(span / 24 * 0.90, 0.003, 0.023, -span / 2 + (i + 0.5) * span / 24, 0, 0, '#8b7960'));
    for (const x of [-span / 2, span / 2]) for (const z of [-0.016, 0.016]) bridge.push(box(0.006, 0.075, 0.006, x, 0.0225, z, '#666a65'));
    for (const z of [-0.016, 0.016]) for (let i = 0; i < 16; i++) {
      const x0 = -span / 2 + i * span / 16, x1 = x0 + span / 16;
      const y0 = 0.018 + 0.042 * (2 * x0 / span) ** 2, y1 = 0.018 + 0.042 * (2 * x1 / span) ** 2;
      bridge.push(segment(new THREE.Vector3(x0, y0, z), new THREE.Vector3(x1, y1, z), 0.0016, '#505957'),
        box(0.0012, y0, 0.0012, x0, y0 / 2, z, '#686f68'));
    }
    details.push(merge(bridge).rotateY(Math.atan2(-flowDir.x, -flowDir.z)).translate(p.x, deckY, p.z));
    const fixtures = new THREE.Mesh(merge(details), detailM); fixtures.name = `${place.name} terraces, flags and footbridge`; scene.add(fixtures);
    const debris = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.0015, 0), new THREE.MeshStandardMaterial({ color: '#7a5a3c', roughness: 1 }), pts.length * 8);
    debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage); debris.frustumCulled = false; debris.count = 0; scene.add(debris);
    const cloud = buildCloud(THREE, p, flowDir, pts, rand, Math.min(0.9, 0.36 + depth * VE / 1000 * 3 * 1.4)); scene.add(cloud);
    out.push({ flowDir, debris, fixtures, batches, cloud, lastMinute: NaN, place, p, water, ring, pts, wallDry, roofDry, wet: false, ringT: -1, level: 0 });
  }
  const mud = new THREE.Color('#9a6a44'), mudRoof = new THREE.Color('#5a3f2c');
  let show = true;
  return {
    setVisible(b) { show = b; for (const v of out) { for (const batch of v.batches) for (const mesh of batch.meshes) mesh.visible = b; v.fixtures.visible = v.ring.visible = v.debris.visible = b; if (!b) { v.water.visible = false; v.cloud.visible = false; } } },
    houses: out.reduce((n, v) => n + v.pts.length, 0),
    update(depthAt, time, dt, minute = 0) {   // depthAt(place) = modelled channel depth now, in metres
      for (const v of out) {
        const arrival = v.place.arrival_min ?? 1e9;
        const d = depthAt(v.place), on = d >= 0.4;
        const rewind = minute < v.lastMinute;
        v.lastMinute = minute;
        v.level = rewind ? Math.max(d, 0) : damp(v.level, Math.max(d, 0), 4, dt);
        const waterY = v.p.y + (v.level * VE / 1000) * 2 + 0.002 * Math.sin(time * 2 + v.p.x * 30);
        for (const batch of v.batches) {
          batch.walls.count = batch.roofs.count = 0;
          for (const chunk of batch.chunks) chunk.count = 0;
        }
        v.debris.count = 0;
        for (const h of v.pts) {
          const batch = v.batches[h.type];
          const u = Math.min(1, Math.max(0, (minute - (arrival + h.r * 7)) / h.dur));
          const wet = u > 0;
          batch.foundation.setColorAt(h.slot, wet ? mud : v.wallDry);
          if (u < 0.15) {
            const impact = u / 0.15, envelope = (1 - impact) ** 2;
            // Scene units are kilometres: 0.00003 is a three-centimetre shudder.
            const jitter = u > 0 ? 0.00003 * envelope : 0;
            Q.setFromAxisAngle(UP, h.yaw);
            M.compose(P.set(h.x + Math.sin(impact * 95 + h.phase) * jitter, h.y, h.z + Math.cos(impact * 113 + h.phase) * jitter), Q, S.setScalar(h.s));
            const slot = batch.walls.count++;
            batch.roofs.count++;
            batch.walls.setMatrixAt(slot, M); batch.roofs.setMatrixAt(slot, M);
            batch.walls.setColorAt(slot, wet ? mud : v.wallDry); batch.roofs.setColorAt(slot, wet ? mudRoof : v.roofDry[h.type]);
            if (u > 0) {
              const burst = 1 - (1 - impact) ** 3;
              const localX = v.flowDir.x * Math.cos(h.yaw) - v.flowDir.z * Math.sin(h.yaw);
              const localZ = v.flowDir.x * Math.sin(h.yaw) + v.flowDir.z * Math.cos(h.yaw);
              const wallDistance = h.s * Math.min(0.05 / Math.max(Math.abs(localX), 1e-6), 0.035 / Math.max(Math.abs(localZ), 1e-6));
              for (const particle of h.spray) {
                const along = -wallDistance - particle.speed * burst, across = particle.side * 0.07 * h.s;
                P.set(h.x + v.flowDir.x * along - v.flowDir.z * across, h.y + 0.014 + particle.lift * 4 * impact * (1 - impact), h.z + v.flowDir.z * along + v.flowDir.x * across);
                M.compose(P, Q, S.setScalar(h.s)); v.debris.setMatrixAt(v.debris.count++, M);
              }
            }
          } else {
            // Crumble: the house slumps flat onto its foundation, leaning a little downstream, hidden by the cloud at its peak.
            const fall = smooth01((u - 0.15) / 0.55), sink = smooth01((u - 0.55) / 0.45);
            E.set(v.flowDir.z * fall * 0.22 * h.tilt, 0, -v.flowDir.x * fall * 0.22 * h.tilt);
            Q.setFromEuler(E); M.makeRotationY(h.yaw); Q.multiply(QH.setFromRotationMatrix(M));
            const spread = 1 + fall * 0.25;
            M.compose(P.set(h.x + v.flowDir.x * fall * 0.02, h.y - sink * 0.004, h.z + v.flowDir.z * fall * 0.02), Q, S.set(h.s * spread, h.s * (1 - fall * 0.93), h.s * spread));
            const slot = batch.walls.count++;
            batch.roofs.count++;
            batch.walls.setMatrixAt(slot, M); batch.roofs.setMatrixAt(slot, M);
            batch.walls.setColorAt(slot, mud); batch.roofs.setColorAt(slot, mudRoof);
          }
        }
        for (const batch of v.batches) for (const mesh of batch.meshes) {
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
        v.debris.instanceMatrix.needsUpdate = true;
        { const cu = v.cloud.material.uniforms; cu.uAge.value = minute - arrival; cu.uViewH.value = (globalThis.innerHeight ?? 900) * Math.min(globalThis.devicePixelRatio ?? 1, 1.5); v.cloud.visible = show && minute > arrival - 0.5 && minute < arrival + 12; }
        v.water.visible = show && (on || v.level > 0.3);
        if (v.water.visible) {
          v.water.material.uniforms.uTime.value = time;
          v.water.material.uniforms.uDepth.value = v.level;
          const r = Math.min(0.62, 0.22 + v.level * 0.028);
          v.water.scale.set(r, 1, r); v.water.position.set(v.p.x, v.p.y + (v.level * VE / 1000) * 2 + 0.002 * Math.sin(time * 2 + v.p.x * 30), v.p.z);
        }
        if (on !== v.wet) {
          v.wet = on; v.ringT = on ? time : -1;

        }
        const k = v.ringT < 0 ? 2 : (time - v.ringT) / 1.6;
        if (k >= 0 && k < 1) { v.ring.position.set(v.p.x, v.p.y + 0.02, v.p.z); v.ring.scale.set(0.15 + k * 0.9, 1, 0.15 + k * 0.9); v.ring.material.opacity = 0.9 * (1 - k); } else v.ring.material.opacity = 0;
      }
    },
  };
}

// Dash-dot line along the river path: long dash, gap, dot, gap. Flat quads so it keeps a width at distance.
export function buildRoute(scene, pathAt, lengthKm, lift = 0.004) {
  const pos = [], idx = [], W = 0.07;
  const quad = (d0, d1, w) => {
    const a = pathAt(d0), b = pathAt(d1), t = b.clone().sub(a).setY(0); if (t.lengthSq() < 1e-8) return; t.normalize();
    const n = new THREE.Vector3(-t.z, 0, t.x).multiplyScalar(w), i = pos.length / 3;
    for (const [P, s] of [[a, 1], [a, -1], [b, 1], [b, -1]]) pos.push(P.x + n.x * s, P.y + lift, P.z + n.z * s);
    idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  };
  for (let d = 0.2; d < lengthKm - 0.5; d += 0.9) { quad(d, d + 0.45, W); quad(d + 0.62, d + 0.7, W * 1.15); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#8fd0ff', transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2, side: THREE.DoubleSide }));
  mesh.renderOrder = 0; scene.add(mesh); return mesh;
}

// Dust and spray cloud: one Points object per village, animated entirely in the vertex shader from uAge (minutes since the flood arrived).
function buildCloud(THREE, p, flowDir, pts, rand, height) {
  const N = 140, base = new Float32Array(N * 3), seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const h = pts.length ? pts[i % pts.length] : p, a = rand() * Math.PI * 2, r = rand() * 0.09;
    base[i * 3] = h.x + Math.cos(a) * r; base[i * 3 + 1] = h.y; base[i * 3 + 2] = h.z + Math.sin(a) * r;
    seed[i * 4] = rand(); seed[i * 4 + 1] = rand(); seed[i * 4 + 2] = rand(); seed[i * 4 + 3] = (h.r ?? 0) * 7;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(base, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uAge: { value: -99 }, uViewH: { value: 900 }, uFlow: { value: new THREE.Vector3(flowDir.x, 0, flowDir.z) }, uHeight: { value: height } },
    vertexShader: `
      attribute vec4 seed; uniform float uAge, uViewH, uHeight; uniform vec3 uFlow;
      varying float vA; varying float vT; varying float vS;
      void main() {
        float delay = seed.w + seed.x * 0.8, life = 5.0 + seed.y * 4.0;
        float t = clamp((uAge - delay) / life, 0.0, 1.0);
        float rise = 1.0 - pow(1.0 - t, 2.2);
        vec3 out2 = normalize(vec3(seed.z - 0.5, 0.0, seed.x - 0.5) + 1e-4);
        vec3 pos = position
          + vec3(0.0, uHeight * rise * (0.25 + 0.75 * seed.y), 0.0)
          + out2 * t * (0.06 + 0.12 * seed.z)
          + uFlow * t * (0.10 + 0.25 * seed.x);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = 0.05 + 0.16 * t + 0.05 * seed.z;
        gl_PointSize = size * projectionMatrix[1][1] * uViewH * 0.5 / max(0.05, -mv.z);
        vA = (uAge > delay ? 1.0 : 0.0) * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.45, 1.0, t)) * (0.55 + 0.35 * seed.y);
        vT = t; vS = seed.x;
      }`,
    fragmentShader: `
      varying float vA; varying float vT; varying float vS;
      void main() {
        vec2 c = gl_PointCoord - 0.5; float d = length(c);
        float puff = smoothstep(0.5, 0.0, d);
        float lumps = 0.75 + 0.25 * sin((c.x + vS) * 19.0) * sin((c.y - vS) * 17.0);
        vec3 mud = vec3(0.42, 0.34, 0.26), dust = vec3(0.74, 0.71, 0.66);
        vec3 col = mix(mud, dust, smoothstep(0.0, 0.6, vT)) * (0.85 + 0.25 * (0.5 - c.y));
        float a = vA * puff * puff * lumps;
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
      }`,
  });
  const cloud = new THREE.Points(g, m); cloud.frustumCulled = false; cloud.renderOrder = 6; cloud.visible = false;
  return cloud;
}
