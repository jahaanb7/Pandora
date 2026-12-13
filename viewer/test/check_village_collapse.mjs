import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildVillages } from '../ui/villages3d.js';

const scene = new THREE.Scene();
const villages = buildVillages(scene, [{ name: 'Collapse test', km: 1, peak_depth_m: 10, arrival_min: 2 }], km => new THREE.Vector3(km, 0, 0), () => 0, 1);
const batches = scene.children.filter(m => m.isInstancedMesh);
const spray = batches.at(-1);
const matrix = new THREE.Matrix4(), original = new Map();
villages.update(() => 0, 0, 0, 0);
assert(villages.houses > 0);
for (const mesh of batches) original.set(mesh, { count: mesh.count, data: mesh.instanceMatrix.array.slice() });
let sawImpact = false, sawFlat = false;
const cloud = scene.children.find(m => m.isPoints);
assert(cloud, 'dust cloud exists');
for (let minute = 2; minute < 10; minute += 0.025) {
  villages.update(() => 10, minute, 0.025, minute);
  sawImpact ||= spray.count > 0;
  for (let type = 0; type < 3; type++) {
    const walls = batches[type * 9];
    assert.equal(walls.count, original.get(walls).count, 'every house is still drawn (flattened, not removed)');
    for (let i = 0; i < walls.count; i++) { walls.getMatrixAt(i, matrix); assert(matrix.elements.every(Number.isFinite)); }
  }
}
villages.update(() => 10, 20, 1, 20);
for (let type = 0; type < 3; type++) {
  const walls = batches[type * 9]; const s = new THREE.Vector3();
  for (let i = 0; i < walls.count; i++) { walls.getMatrixAt(i, matrix); matrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), s); sawFlat ||= s.y < s.x * 0.2; }
}
assert(sawImpact && sawFlat, 'houses crumble flat after the impact');
villages.update(() => 0, 21, 0, 0);
for (const mesh of batches) {
  assert.equal(mesh.count, original.get(mesh).count);
  if (mesh.count) assert.deepEqual(mesh.instanceMatrix.array, original.get(mesh).data);
}
villages.setVisible(false);
assert(batches.every(mesh => !mesh.visible));
villages.setVisible(true);
assert(batches.every(mesh => mesh.visible));
console.log('Village collapse: impact spray, flat crumble, cloud, rewind and visibility passed.');
