// 3D settlements, flood water over them, and the dash-dot route line. Scene units are km.
// Houses are placed on low terrain near each settlement's river point (positions are illustrative, not surveyed).
// The water disc is a schematic: its height follows the modelled channel depth at that point, drawn 2x exaggerated.
import * as THREE from 'three';

const rng = seed => { let s = 2166136261; for (const c of seed) s = Math.imul(s ^ c.charCodeAt(0), 16777619); return () => (s = Math.imul(s ^ (s >>> 15), 2246822507) >>> 0, (s >>> 0) / 4294967296); };

export function buildVillages(scene, places, pathAt, terrainHeight, VE) {
  const wallG = new THREE.BoxGeometry(0.1, 0.06, 0.07).translate(0, 0.03, 0);
  const roofShape = new THREE.Shape([new THREE.Vector2(-0.06, 0), new THREE.Vector2(0.06, 0), new THREE.Vector2(0, 0.045)]);
  const roofG = new THREE.ExtrudeGeometry(roofShape, { depth: 0.085, bevelEnabled: false }).translate(0, 0.06, -0.0425).rotateY(Math.PI / 2).scale(1, 1, 1.0);
  const wallM = new THREE.MeshStandardMaterial({ roughness: 0.9, color: '#ffffff' }), roofM = new THREE.MeshStandardMaterial({ roughness: 0.7, color: '#ffffff' });
  const out = [];
  for (const place of places) {
    const p = pathAt(place.km), rand = rng(place.name), depth = Math.max(place.peak_depth_m, 3), reach = (depth * VE / 1000) * 2;
    const pts = [];
    for (let k = 0; k < 900 && pts.length < 16; k++) {
      const a = rand() * Math.PI * 2, r = 0.06 + rand() * 0.5, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = terrainHeight(x, z);
      const rise = y - p.y; if (rise < -0.004 || rise > reach * 0.9) continue;
      const slope = Math.abs(terrainHeight(x + 0.04, z) - y) + Math.abs(terrainHeight(x, z + 0.04) - y); if (slope > 0.03) continue;
      if (pts.some(q => Math.hypot(q.x - x, q.z - z) < 0.15)) continue;
      pts.push({ x, y, z, yaw: Math.atan2(p.z - z, p.x - x) + (rand() < .5 ? 0 : Math.PI / 2), s: 0.85 + rand() * 0.5, r: Math.hypot(x - p.x, z - p.z), dur: 1.6 + rand() * 1.6, spin: 2 + rand() * 4, tilt: 0.7 + rand() * 0.9, side: rand() - 0.5 });
    }
    const walls = new THREE.InstancedMesh(wallG, wallM, pts.length), roofs = new THREE.InstancedMesh(roofG, roofM, pts.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const wallDry = new THREE.Color('#e8e2d4'), roofDry = [new THREE.Color('#b9533a'), new THREE.Color('#4f7d98'), new THREE.Color('#8e9a9a')];
    pts.forEach((h, i) => { q.setFromAxisAngle(up, h.yaw); m.compose(new THREE.Vector3(h.x, h.y, h.z), q, new THREE.Vector3(h.s, h.s, h.s)); walls.setMatrixAt(i, m); roofs.setMatrixAt(i, m); walls.setColorAt(i, wallDry); roofs.setColorAt(i, roofDry[i % 3]); });
    walls.instanceMatrix.needsUpdate = roofs.instanceMatrix.needsUpdate = true; scene.add(walls, roofs);
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#b86a35', transparent: true, opacity: 0.8, roughness: 0.18, metalness: 0.15, depthWrite: false, side: THREE.DoubleSide }));
    water.visible = false; water.renderOrder = 3; scene.add(water);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd9a8', transparent: true, opacity: 0, depthWrite: false })); ring.renderOrder = 4; scene.add(ring);
    const ahead = pathAt(place.km + 0.6), behind = pathAt(Math.max(0, place.km - 0.6)), flowDir = new THREE.Vector3(ahead.x - behind.x, 0, ahead.z - behind.z).normalize();
    const debris = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.012, 0.018), new THREE.MeshStandardMaterial({ color: '#7a5a3c', roughness: 1 }), pts.length * 3); debris.frustumCulled = false; debris.count = pts.length * 3; scene.add(debris);
    out.push({ flowDir, debris, key: '', place, p, walls, roofs, water, ring, pts, wallDry, roofDry, wet: false, ringT: -1, level: 0 });
  }
  const mud = new THREE.Color('#9a6a44'), mudRoof = new THREE.Color('#5a3f2c');
  let show = true;
  return {
    setVisible(b) { show = b; for (const v of out) { v.walls.visible = v.roofs.visible = v.ring.visible = v.debris.visible = b; if (!b) v.water.visible = false; } },
    houses: out.reduce((n, v) => n + v.pts.length, 0),
    update(depthAt, time, dt, minute = 0) {   // depthAt(place) = modelled channel depth now, in metres
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), ease = x => x * x * (3 - 2 * x);
      for (const v of out) {
        const arrival = v.place.arrival_min ?? 1e9, key = `${Math.round(minute * 12)}|${arrival}`;
        if (key !== v.key) {
          v.key = key;
          v.pts.forEach((h, i) => {
            const u = Math.min(1, Math.max(0, (minute - (arrival + h.r * 7 + h.side * 0.4)) / h.dur)), e = ease(u);
            if (u <= 0) { Q.setFromAxisAngle(UP, h.yaw); M.compose(P.set(h.x, h.y, h.z), Q, S.setScalar(h.s)); }
            else {
              const travel = e ** 1.4 * 0.55;
              P.set(h.x + v.flowDir.x * travel - v.flowDir.z * h.side * travel * 0.6, h.y + Math.sin(u * Math.PI) * 0.012 - e * 0.012, h.z + v.flowDir.z * travel + v.flowDir.x * h.side * travel * 0.6);
              E.set(h.tilt * e * (h.side > 0 ? 1 : -1), h.yaw + h.spin * e, h.tilt * e * 0.6); Q.setFromEuler(E); S.setScalar(h.s * (1 - ease(Math.max(0, (u - 0.7) / 0.3))));
              M.compose(P, Q, S);
            }
            v.walls.setMatrixAt(i, M); v.roofs.setMatrixAt(i, M);
            for (let k = 0; k < 3; k++) {   // three pieces of debris per house, released as it breaks up
              const du = Math.min(1, Math.max(0, (minute - (arrival + h.r * 7 + h.side * 0.4) - h.dur * 0.25) / 5)), sc = du > 0 && du < 1 ? Math.sin(du * Math.PI) ** 0.5 : 0, tr = (0.1 + du * (0.7 + k * 0.25));
              P.set(h.x + v.flowDir.x * tr + (k - 1) * 0.02, h.y + 0.006 + Math.sin(du * 9 + k) * 0.004, h.z + v.flowDir.z * tr + (h.side * 0.4 + (k - 1) * 0.03)); Q.setFromAxisAngle(UP, du * 8 + k * 2); M.compose(P, Q, S.setScalar(sc)); v.debris.setMatrixAt(i * 3 + k, M);
            }
          });
          v.walls.instanceMatrix.needsUpdate = v.roofs.instanceMatrix.needsUpdate = v.debris.instanceMatrix.needsUpdate = true;
        }
        const d = depthAt(v.place), on = d >= 0.4;
        v.level += (Math.max(d, 0) - v.level) * Math.min(1, dt * 4);
        v.water.visible = show && (on || v.level > 0.3);
        if (v.water.visible) {
          const r = Math.min(0.62, 0.22 + v.level * 0.028);
          v.water.scale.set(r, 1, r); v.water.position.set(v.p.x, v.p.y + (v.level * VE / 1000) * 2 + 0.002 * Math.sin(time * 2 + v.p.x * 30), v.p.z);
        }
        if (on !== v.wet) {
          v.wet = on; if (on) v.ringT = time;
          v.pts.forEach((_, i) => { v.walls.setColorAt(i, on ? mud : v.wallDry); v.roofs.setColorAt(i, on ? mudRoof : v.roofDry[i % 3]); });
          v.walls.instanceColor.needsUpdate = v.roofs.instanceColor.needsUpdate = true;
        }
        const k = v.ringT < 0 ? 2 : (time - v.ringT) / 1.6;
        if (k < 1) { v.ring.position.set(v.p.x, v.p.y + 0.02, v.p.z); v.ring.scale.set(0.15 + k * 0.9, 1, 0.15 + k * 0.9); v.ring.material.opacity = 0.9 * (1 - k); } else v.ring.material.opacity = 0;
      }
    },
  };
}

// Dash-dot line along the river path: long dash, gap, dot, gap. Flat quads so it keeps a width at distance.
export function buildRoute(scene, pathAt, lengthKm, lift = 0.03) {
  const pos = [], idx = [], W = 0.07;
  const quad = (d0, d1, w) => {
    const a = pathAt(d0), b = pathAt(d1), t = b.clone().sub(a).setY(0); if (t.lengthSq() < 1e-8) return; t.normalize();
    const n = new THREE.Vector3(-t.z, 0, t.x).multiplyScalar(w), i = pos.length / 3;
    for (const [P, s] of [[a, 1], [a, -1], [b, 1], [b, -1]]) pos.push(P.x + n.x * s, P.y + lift, P.z + n.z * s);
    idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  };
  for (let d = 0.2; d < lengthKm - 0.5; d += 0.9) { quad(d, d + 0.45, W); quad(d + 0.62, d + 0.7, W * 1.15); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#d6f06b', transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }));
  mesh.renderOrder = 2; scene.add(mesh); return mesh;
}
