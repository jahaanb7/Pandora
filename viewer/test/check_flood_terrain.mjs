import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../node_modules/three/build/three.module.js';
import { build } from '../models/floodfront.js';

// Exercise the actual viewer sampler without starting its DOM/WebGL setup.
const source = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
const sampler = source.slice(source.indexOf('function terrainHeight('), source.indexOf('\nconst skip ='));
const grid = { rows: 2, cols: 2, dx_m: 1000, dy_m: 1000 };
const terrainHeight = vm.runInNewContext(`${sampler}; terrainHeight`, {
  THREE, C: grid, O: grid, crop0: [0.25, 0.25],
  crH: [0, 10, 20, 50], ovH: [100, 200, 300, 400], Y: h => h * 0.0014,
});
assert.ok(Math.abs(terrainHeight(0.75, 0.75) - 20 * 0.0014) < 1e-12, 'crop bilinear centre');
assert.ok(Math.abs(terrainHeight(0.1, 0.1) - 130 * 0.0014) < 1e-12, 'overview outside crop');
assert.equal(terrainHeight(1.25, 1.25), 50 * 0.0014, 'crop boundary');

const lift = 0.008;
for (const terrain of [() => 0.2, (x, z) => z === 0 ? 0.3 : 0.1, (x, z) => z > 0 ? 0.4 : 0.1]) {
  const path = [0, 1, 2].map(x => new THREE.Vector3(x, 0.05 + lift, 0));
  const ribbon = build(THREE, path, 0.18, (x, z) => terrain(x, z) + lift);
  const positions = ribbon.children[0].geometry.attributes.position;
  for (const depths of [[0, 0, 0], [1, 2, 3], [0, 0, 0]]) {
    ribbon.userData.setDepths(depths, 0.0014);
    for (let i = 0; i < path.length; i++) {
      const expected = Math.max(0.05, terrain(i, 0), terrain(i, -0.09), terrain(i, 0.09)) + lift + depths[i] * 0.0014;
      for (const side of [0, 1]) assert.ok(Math.abs(positions.getY(i * 2 + side) - expected) < 1e-7);
    }
  }
}
console.log('PASS: bilinear crop/overview sampling; centre and bank clearance; depth updates reset without drift.');
