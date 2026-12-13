import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formatArrival } from '../ui/panel.js';
import { sampleFlood } from '../ui/flood.js';
const [flood, blind, passes, weather] = await Promise.all(['flood', 'blind_results', 'passes', 'weather'].map(async name => JSON.parse(await readFile(new URL(`../data/${name}.json`, import.meta.url)))));
const n = flood.path.x_km.length;
assert.ok(n > 1);
for (const values of Object.values(flood.path)) {
  assert.equal(values.length, n); assert.ok(values.every(Number.isFinite));
}
assert.ok(flood.path.d_km.every((d, i, values) => i === 0 || d > values[i - 1]));
for (const [i, frame] of flood.frames.entries()) {
  assert.ok(Number.isFinite(frame.t_min));
  if (i) assert.ok(frame.t_min > flood.frames[i - 1].t_min);
  for (const key of ['h', 'Q']) { assert.equal(frame[key].length, n); assert.ok(frame[key].every(v => Number.isFinite(v) && v >= 0)); }
}
assert.ok(flood.frames.some(frame => frame.t_min < 240 && sampleFlood(flood, frame.t_min).distance >= 70), 'Wet front reaches 70 km before 240 min');
assert.equal(sampleFlood(flood, 0).front, -1);
const a = flood.frames[10], b = flood.frames[11], mid = sampleFlood(flood, (a.t_min + b.t_min) / 2);
for (let i = 0; i < n; i++) { assert.ok(Math.abs(mid.h[i] - (a.h[i] + b.h[i]) / 2) < 1e-8); assert.ok(Math.abs(mid.Q[i] - (a.Q[i] + b.Q[i]) / 2) < 1e-8); }
assert.equal(sampleFlood(flood, 240).h.length, n);
for (const km of [10, 20, 30, 40, 50, 60, 70]) for (const field of ['arrival_min', 'peak_Q_m3s', 'peak_h_m']) assert.ok(Number.isFinite(flood.stations[field][km]));
assert.ok(blind.results.length > 0);
for (const row of blind.results) {
  assert.ok(Number.isFinite(Date.parse(row.issue)));
  for (const key of ['p_filter', 'p_prior', 'p_invvel', 'p_threshold']) assert.ok(row[key] >= 0 && row[key] <= 1);
}
assert.equal(blind.results.length, blind.summary.p_filter.hit_windows + blind.summary.p_filter.nonevent_windows);
for (const key of ['s1', 's2_clear']) { assert.ok(passes[key].length > 0); assert.ok(passes[key].every(pass => Number.isFinite(Date.parse(pass.date)))); }
assert.ok(Number.isFinite(Date.parse(weather.start)));
assert.ok(weather.temp_c.length > 0);
for (const key of ['temp_c', 'precip_mm', 'snowfall_cm']) { assert.equal(weather[key].length, weather.temp_c.length); assert.ok(weather[key].every(Number.isFinite)); }
console.log('PASS: four data contracts, frame interpolation, stations, and front reaches 70 km before 240 minutes.');

assert.equal(formatArrival(null), '—');
assert.equal(formatArrival(0), '0.0');
assert.equal(formatArrival(12.345), '12.3');
console.log('PASS: null, zero and numeric station arrivals.');
