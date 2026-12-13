import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import { build as sentinel1 } from './sentinel1.js';
import { build as sentinel2 } from './sentinel2.js';
import { build as beam } from './beam.js';
import { build as floodfront } from './floodfront.js';

assert.equal(THREE.REVISION, '186', 'These models target Three.js r186.');
const path = [
  new THREE.Vector3(-0.10, 0.012, -0.07),
  new THREE.Vector3(-0.06, 0.008, -0.025),
  new THREE.Vector3(0.005, 0.003, 0.015),
  new THREE.Vector3(0.10, 0, 0.07),
];
const models = [sentinel1(THREE), sentinel2(THREE), beam(THREE), floodfront(THREE, path, 0.024)];
const format = vector => vector.toArray().map(n => Number(n.toFixed(6)));
for (const model of models) {
  assert.ok(model.isGroup);
  let vertices = 0, triangles = 0;
  model.traverse(object => {
    if (!object.isMesh) return;
    const geometry = object.geometry;
    const position = geometry.getAttribute('position');
    vertices += position.count;
    triangles += (geometry.index?.count ?? position.count) / 3;
    for (const attribute of Object.values(geometry.attributes)) {
      assert.ok(Array.from(attribute.array).every(Number.isFinite), `${object.name}: finite attributes`);
    }
    if (geometry.index) {
      for (const index of geometry.index.array) assert.ok(index >= 0 && index < position.count);
    }
    const indexAt = i => geometry.index ? geometry.index.getX(i) : i;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < (geometry.index?.count ?? position.count); i += 3) {
      a.fromBufferAttribute(position, indexAt(i));
      b.fromBufferAttribute(position, indexAt(i + 1));
      c.fromBufferAttribute(position, indexAt(i + 2));
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-24, `${object.name}: nondegenerate triangles`);
    }
  });
  const bounds = new THREE.Box3().setFromObject(model);
  assert.ok(!bounds.isEmpty());
  if (model.name.startsWith('Sentinel')) {
    assert.ok(bounds.getCenter(new THREE.Vector3()).length() < 1e-7, 'Satellite centred at origin');
    const span = Math.max(...bounds.getSize(new THREE.Vector3()).toArray());
    assert.ok(span >= 0.24 && span <= 0.26, 'Satellite span approximately 0.25 km');
    model.traverse(object => { if (object.isMesh) assert.ok(object.material.isMeshStandardMaterial); });
  }
  model.userData.update?.(2);
  console.log(`${model.name}: ${vertices} vertices, ${triangles} triangles; bounds km ${JSON.stringify(format(bounds.min))} → ${JSON.stringify(format(bounds.max))}`);
}
const radar = models[2];
const radarMaterial = radar.children[0].material;
const firstOpacity = radarMaterial.opacity;
radar.userData.update(0);
assert.notEqual(radarMaterial.opacity, firstOpacity);
assert.equal(radarMaterial.depthWrite, false);
assert.equal(radarMaterial.blending, THREE.AdditiveBlending);
const flood = models[3];
const uniforms = flood.children[0].material.uniforms;
assert.equal(uniforms.uFront.value, 0);
for (const [input, expected] of [[0.5, 0.5], [-1, 0], [2, 1]]) {
  flood.userData.setFront(input);
  assert.equal(uniforms.uFront.value, expected);
}
flood.userData.update(7.25);
assert.equal(uniforms.uTime.value, 7.25);
assert.throws(() => flood.userData.setFront(NaN), TypeError);
assert.throws(() => floodfront(THREE, path, 0), TypeError);
assert.throws(() => floodfront(THREE, [path[0], path[0]], 0.01), RangeError);
const uv = flood.children[0].geometry.getAttribute('uv');
assert.equal(uv.getY(0), 0);
assert.equal(uv.getY(uv.count - 1), 1);
for (let i = 2; i < uv.count; i += 2) assert.ok(uv.getY(i) > uv.getY(i - 2));
flood.userData.setDepths([0, 1, 2, 3], 0.0014);
const pos = flood.children[0].geometry.attributes.position;
for (let i = 0; i < path.length; i++) {
  assert.ok(Math.abs(pos.getY(i * 2) - (path[i].y + i * 0.0014)) < 1e-8);
  assert.equal(flood.children[0].geometry.attributes.depth.getX(i * 2), i);
}
assert.throws(() => flood.userData.setDepths([1], 0.0014), TypeError);
assert.equal(flood.userData.frontAtCell(-1), 0);
assert.equal(flood.userData.frontAtCell(path.length - 1), 1);
for (const group of models) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  group.traverse(object => {
    if (!object.isMesh) return;
    geometries.add(object.geometry);
    materials.add(object.material);
    for (const value of Object.values(object.material)) if (value?.isTexture) textures.add(value);
  });
  for (const resource of [...geometries, ...materials, ...textures]) resource.dispose();
}
console.log('PASS: geometry, bounds, animation hooks, and front controls. Node does not compile WebGL shaders or render visuals.');
