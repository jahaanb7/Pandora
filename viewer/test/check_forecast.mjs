import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { forecast, simulate, Forcing } from '../lib/forecast.js';

const fixture = JSON.parse(await readFile(new URL('./fixtures/parity.json', import.meta.url))).forecast;
const date = d => new Date(Date.parse(fixture.start) + d * 86400000).toISOString().slice(0, 10);
const close = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, `${a} vs ${b} (tolerance ${tolerance})`);

const constant = simulate({ temp: Array(2600).fill(0), start: fixture.start, theta: [Math.log(0.04), Math.log(0.01), 0.5] });
const expectedFailure = Math.ceil((1 / 0.04 - 1 / 2) / 0.01);
assert.equal(constant.failDay, expectedFailure);
let displacement = 0;
for (let d = 0; d < expectedFailure; d++) {
  if (d) displacement += 1 / (25 - 0.01 * d);
  close(constant.x[d], displacement);
  assert.equal(constant.days[d], d);
}
assert.ok(constant.x.slice(expectedFailure).every(Number.isNaN));
const truth = simulate({ temp: fixture.temp_c, start: fixture.start, theta: fixture.truth_log });
assert.equal(truth.failDay, fixture.failure_day);
assert.ok(truth.x.slice(truth.failDay).every(Number.isNaN));
const censored = simulate({ temp: Array(20).fill(0), start: fixture.start, theta: fixture.truth_log, failDay: 10 });
assert.equal(censored.failDay, 10);
assert.ok(censored.x.slice(10).every(Number.isNaN));

// Check all z values, including forecast days, with and without previous years.
for (const issue of [10, 400, ...fixture.runs.map(r => r.issue_day)]) {
  const changed = fixture.temp_c.map((v, d) => d > issue ? 10000 + d : v);
  assert.deepEqual(new Forcing(changed).series(issue), new Forcing(fixture.temp_c).series(issue));
}
// Independent reference for padding, climatology, and population standard deviation.
const temps = Array.from({ length: 800 }, (_, d) => Math.sin(d / 20) + d / 100);
for (const issue of [10, 740]) {
  const t = temps.slice(), mean = t.slice(0, issue + 1).reduce((a, b) => a + b) / (issue + 1);
  for (let d = issue + 1; d < t.length; d++) {
    const past = [];
    for (let j = d % 365; j <= issue; j += 365) past.push(t[j]);
    t[d] = past.length ? past.reduce((a, b) => a + b) / past.length : mean;
  }
  const sm = t.map((_, d) => Array.from({ length: 30 }, (_, j) => t[Math.max(0, d - j)]).reduce((a, b) => a + b) / 30);
  const m = sm.slice(0, issue + 1).reduce((a, b) => a + b) / (issue + 1);
  const sd = Math.sqrt(sm.slice(0, issue + 1).reduce((a, b) => a + (b - m) ** 2, 0) / (issue + 1));
  new Forcing(temps).series(issue).forEach((z, d) => close(z, (sm[d] - m) / (sd + 1e-9)));
}

const obs = fixture.obs_days.map((d, i) => ({ date: date(d), x: fixture.obs_x[i] }));
let lastArgs, lastResult;
for (const reference of fixture.runs) {
  const args = { temp: fixture.temp_c, start: fixture.start, issueDate: date(reference.issue_day), obs, sigma: fixture.sigma, n: 1500, seed: 1 };
  const before = performance.now(), result = forecast(args), elapsed = performance.now() - before;
  console.log(`day ${reference.issue_day}: p30=${result.p30.toFixed(4)}, median log A=${result.medianLogA.toFixed(4)}, ${elapsed.toFixed(0)} ms`);
  close(result.p30, reference.p30, 0.15);
  close(result.medianLogA, reference.median_log_A, 0.7);
  assert.ok(elapsed < 3000, `1500 particles took ${elapsed} ms`);
  assert.equal(result.betas[0], 0);
  assert.equal(result.betas.at(-1), 1);
  assert.equal(result.ess.length, result.betas.length - 1);
  assert.ok(result.ess.every(e => Number.isFinite(e) && e > 0 && e <= 1500 + 1e-8));
  assert.ok(result.betas.every((b, i, a) => i === 0 || b > a[i - 1]));
  assert.ok(0 <= result.p7 && result.p7 <= result.p14 && result.p14 <= result.p30 && result.p30 <= 1);
  lastArgs = args; lastResult = result;
}
assert.deepEqual(forecast(lastArgs), lastResult, 'seeded runs are reproducible');
const noFuture = { ...lastArgs, temp: lastArgs.temp.map((v, d) => d > fixture.runs.at(-1).issue_day ? v + 9999 : v), obs: obs.filter(o => o.date <= lastArgs.issueDate) };
assert.deepEqual(forecast(noFuture), lastResult, 'future temperatures and observations cannot affect forecast');
assert.throws(() => forecast({ ...lastArgs, obs: [] }), /observations/);
assert.throws(() => forecast({ ...lastArgs, sigma: 0 }), /settings/);
// Fixed narrow priors isolate the survival conditioning and interval endpoints.
const fixed = { temp: Array(2600).fill(0), start: fixture.start,
  obs: [{ date: date(0), x: 0 }], sigma: 1, n: 100, seed: 2,
  priors: { v0Median: 0.04, v0Sd: 1e-12, logA: [Math.log(0.01), Math.log(0.01)], gamma: [0, 0], vCrit: 2 } };
assert.equal(forecast({ ...fixed, issueDate: date(2449) }).p7, 1);
assert.equal(forecast({ ...fixed, issueDate: date(2451) }).p30, 0);
// A different failure threshold must move the failure window.
assert.equal(forecast({ ...fixed, issueDate: date(2440), priors: { ...fixed.priors, vCrit: 1 } }).p30, 0);
console.log('Forecast checks passed.');
