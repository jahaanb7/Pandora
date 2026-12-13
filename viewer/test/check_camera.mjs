import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../node_modules/three/build/three.module.js';
import { build } from '../models/floodfront.js';
import { sampleFlood } from '../ui/flood.js';
import { prepareTerrainRaycast } from '../ui/terrain-raycast.js';
import { chaseView, wetPoints, visibleWetFraction } from '../ui/camera-rig.js';
const read = name => readFileSync(new URL(`../data/${name}`, import.meta.url));
const meta = JSON.parse(read('terrain_meta.json')), flood = JSON.parse(read('flood.json'));
const heights = name => { const b = read(name); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const C = meta.crop, O = meta.overview, VE = 1.4, LZ = meta.lake.z, Y = h => (h - LZ) * VE / 1000;
const crop0 = [C.tile_col0 * C.dx_m / 1000, C.tile_row0 * C.dy_m / 1000], ov0 = [0,0];
const ovH = heights('terrain_overview.bin'), crH = heights('terrain_crop.bin');
const source = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
const meshFunctions = source.slice(source.indexOf('function colorFor('), source.indexOf('\nconst renderer'));
const terrainFunctions = source.slice(source.indexOf('function terrainHeight('), source.indexOf('\nscene.add(overview, crop)'));
const { overview, crop, terrainHeight } = vm.runInNewContext(`${meshFunctions}\n${terrainFunctions}\n({ overview, crop, terrainHeight })`, { THREE, C, O, VE, Y, crop0, ov0, ovH, crH });
const meshes = [overview,crop]; meshes.forEach(prepareTerrainRaycast); meshes.forEach(m => { m.geometry.computeBoundingBox(); m.updateMatrixWorld(true); });
const points = flood.path.x_km.map((x,i) => new THREE.Vector3(x,Math.max(Y(flood.path.ground_m[i]),terrainHeight(x,flood.path.z_km[i])),flood.path.z_km[i]));
const ribbon = build(THREE, points.map(p=>p.clone().add(new THREE.Vector3(0,.008,0))), .32, (x,z)=>terrainHeight(x,z)+.008);
const camera = new THREE.PerspectiveCamera(50, 1088/740, .02, 600);
for (const minute of [20,40,60]) {
  const sample = sampleFlood(flood,minute); ribbon.userData.setDepths(sample.h,VE/1000);
  const wet = wetPoints(ribbon,sample), front = points[sample.front], ahead = points[Math.min(sample.front+5,points.length-1)];
  const before = performance.now();
  const view = chaseView(camera,meshes,wet,front,ahead,terrainHeight);
  camera.position.copy(view.position);camera.fov=view.fov;camera.updateProjectionMatrix();camera.lookAt(view.target);
  const fraction = visibleWetFraction(camera,meshes,wet);
  console.log(`minute ${minute}: visibleWetFraction=${fraction.toFixed(3)}, fov=${view.fov}, solve=${Math.round(performance.now()-before)}ms`);
  assert.ok(fraction >= .5, `minute ${minute}: at least half the wet ribbon visible`);
  assert.ok(camera.position.y-terrainHeight(camera.position.x,camera.position.z)>=.3);
}
console.log('PASS: real terrain raycasts and frustum visibility at minutes 20, 40, 60.');

// The tiling acceleration must preserve native triangle intersections exactly.
const plane = new THREE.Mesh(new THREE.PlaneGeometry(8, 8, 16, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
const ray = new THREE.Raycaster(new THREE.Vector3(.3, 2, .7), new THREE.Vector3(0,-1,0), .01, 10);
const native = ray.intersectObject(plane).map(hit => hit.distance);
prepareTerrainRaycast(plane);
assert.deepEqual(ray.intersectObject(plane).map(hit => hit.distance), native);
assert.equal(visibleWetFraction(camera, meshes, []), 0);
