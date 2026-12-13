import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { loadProfile, route } from '../lib/cascade.js';

const flood = JSON.parse(await readFile(new URL('../data/flood.json', import.meta.url), 'utf8'));
const fixtures = JSON.parse(await readFile(new URL('./fixtures/parity.json', import.meta.url), 'utf8'));
const profile = loadProfile(flood);
assert.equal(profile.dx, 200);
assert.deepEqual(Array.from(profile.z), flood.path.ground_m);
assert.deepEqual(Array.from(profile.x), flood.path.d_km.map(d => d * 1000));
assert.ok(fixtures.cascade.length > 0);
let timed50 = false;
for (const fixture of fixtures.cascade) {
  const { wscale, ...params } = fixture.params;
  const start = performance.now();
  const result = route(profile, { ...params, widthScale: wscale });
  const elapsed = performance.now() - start;
  for (const station of [10, 30, 50, 70]) {
    const label = `${params.V_w / 1e6} Mm3, station ${station}`;
    const arrival = result.arrival_min[station];
    assert.notEqual(arrival, null, `${label}: missing arrival`);
    const arrivalError = Math.abs(arrival - fixture.arrival_min[station]);
    assert.ok(arrivalError <= 1, `${label}: arrival error ${arrivalError} min`);
    assert.ok(arrivalError / fixture.arrival_min[station] <= 0.02, `${label}: arrival error >2%`);
    for (const field of ['peak_Q_m3s', 'peak_h_m']) {
      const error = Math.abs(result[field][station] / fixture[field][station] - 1);
      assert.ok(error <= 0.02, `${label}: ${field} relative error ${error}`);
    }
    assert.equal(result.peak_Q_bulked[station], result.peak_Q_m3s[station] / (1 - params.Cv));
  }
  assert.ok(Math.abs(result.mass_balance_rel_error) < 0.02);
  assert.ok(Math.abs(result.inflow_Mm3 / (params.V_w / 1e6) - 1) < 0.02);
  assert.deepEqual(result.snapshots, []);
  if (params.V_w === 50e6) {
    assert.ok(elapsed < 1500, `50 Mm3 run took ${elapsed.toFixed(1)} ms`);
    timed50 = true;
  }
  console.log(`${params.V_w / 1e6} Mm3: parity and mass balance passed (${elapsed.toFixed(1)} ms)`);
}
assert.ok(timed50, 'Missing 50 Mm3 performance case');

const options = { V_w: 50e6, T_s: 5400, tEnd: 100, stations: [0, 1000] };
const sampled = route(profile, { ...options, snapEvery: 20 });
assert.ok(sampled.snapshots.length > 1);
let previous = 0;
for (const snap of sampled.snapshots) {
  assert.ok(snap.t_min > previous);
  previous = snap.t_min;
  assert.ok(snap.h instanceof Float32Array && snap.Q instanceof Float32Array);
  assert.equal(snap.h.length, profile.x.length);
  assert.equal(snap.Q.length, profile.x.length);
  assert.ok(snap.h.every(v => Number.isFinite(v) && v >= 1e-3));
  assert.ok(snap.Q.every(v => Number.isFinite(v) && v >= 0));
}
assert.notEqual(sampled.snapshots[0].h.buffer, sampled.snapshots[1].h.buffer);
assert.notEqual(sampled.snapshots[0].Q.buffer, sampled.snapshots[1].Q.buffer);
const { snapshots, ...sampledMetrics } = sampled;
const { snapshots: unused, ...plainMetrics } = route(profile, options);
assert.deepEqual(sampledMetrics, plainMetrics);
assert.equal(sampled.arrival_min[1000], null);
assert.equal(sampled.peak_Q_m3s[1000], undefined);
console.log('Snapshot and station checks passed');
