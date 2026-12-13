import * as THREE from 'three';
import { WET_DEPTH } from './flood.js';

// Measure the actual ribbon surface, over its entire wet length (not just the bore).
export function wetPoints(ribbon, sample) {
  const wet = sample.h.flatMap((h, i) => h >= WET_DEPTH && i <= sample.front ? [i] : []);
  const surface = ribbon.children[0].geometry.attributes.position;
  return Array.from({ length: Math.min(40, wet.length) }, (_, n) => {
    const i = wet[Math.round(n * (wet.length - 1) / Math.max(1, Math.min(40, wet.length) - 1))] * 2;
    return new THREE.Vector3((surface.getX(i) + surface.getX(i + 1)) / 2,
      surface.getY(i), (surface.getZ(i) + surface.getZ(i + 1)) / 2);
  });
}
export function visibleWetFraction(camera, meshes, points) {
  if (!points.length) return 0;
  camera.updateMatrixWorld(true);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const ray = new THREE.Raycaster(); ray.near = 0.01;
  let visible = 0;
  for (const point of points) {
    if (!frustum.containsPoint(point)) continue;
    const delta = point.clone().sub(camera.position);
    ray.far = Math.max(0.01, delta.length() - 0.02); // 20 m tolerance; scene units are km.
    ray.set(camera.position, delta.normalize());
    if (!ray.intersectObjects(meshes, false).length) visible++;
  }
  return visible / points.length;
}
export function chaseView(camera, meshes, wet, front, ahead, ground) {
  const forward = ahead.clone().sub(front); forward.y = 0; forward.normalize();
  const side = new THREE.Vector3(-forward.z, 0, forward.x);
  const probe = camera.clone();
  let best = null;
  const consider = (position, target, fov = 50) => {
    position.y = Math.max(position.y, ground(position.x, position.z) + 0.35);
    probe.position.copy(position); probe.fov = fov; probe.updateProjectionMatrix(); probe.lookAt(target);
    const score = visibleWetFraction(probe, meshes, wet);
    if (!best || score > best.score) best = { position, target, fov, score };
  };
  for (const height of [2.2, 3, 4]) {
    for (const sign of [-1, 1]) consider(front.clone().addScaledVector(forward, -3.5).addScaledVector(side, sign * 2.5).add(new THREE.Vector3(0, height, 0)), ahead);
    if (best.score >= 0.55) return best;
  }
  // A 55 km wet reach cannot fit a 50° lens 3.5 km behind the front.
  // Broaden the chase framing when that guidance hides most of the ribbon.
  if (wet.length) {
    const box = new THREE.Box3().setFromPoints(wet), center = box.getCenter(new THREE.Vector3());
    const span = box.getSize(new THREE.Vector3()).length();
    for (const fov of [75, 100, 120]) {
      for (const sign of [-1, 1]) {
        const position = center.clone().addScaledVector(side, sign * Math.max(3.5, span * 0.3)).addScaledVector(forward, -span * 0.15);
        position.y = Math.max(...wet.map(p => p.y), ground(position.x, position.z)) + 4;
        consider(position, center, fov);
      }
      if (best.score >= 0.55) break;
    }
  }
  return best;
}
