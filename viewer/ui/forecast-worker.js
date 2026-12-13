import { forecast, simulate } from '../lib/forecast.js';

// A two-year synthetic experiment uses the supplied daily weather, not future observations.
export function runSandbox(p, weather, progress = () => {}) {
  const temp = weather.temp_c.slice(-730), start = new Date(Date.parse(weather.start) + (weather.temp_c.length - temp.length) * 86400000).toISOString().slice(0, 10);
  const date = d => new Date(Date.parse(start) + d * 86400000).toISOString().slice(0, 10);
  const truth = simulate({ temp, start, theta: [Math.log(p.speed / 365.25), p.logA, .5] });
  const natural = Number.isFinite(truth.failDay) ? truth.failDay : temp.length - 31;
  const failure = Math.min(natural, Math.max(120, Math.min(temp.length - 31, natural + p.offset)));
  if (failure < 120) throw Error('Precursor fails too early. Lower its strength or initial speed.');
  let state = p.seed >>> 0;
  const uniform = () => { state = (Math.imul(1664525, state) + 1013904223) >>> 0; return (state + 1) / 4294967297; };
  const noise = temp.map(() => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform()));
  function run(sigma, cadence, report = false) {
    const obs = [];
    for (let d = 0; d < failure; d += cadence) obs.push({ date: date(d), x: truth.x[d] + sigma * noise[d] });
    const cells = [];
    for (let lead = 112; lead >= 7; lead -= 7) {
      const result = forecast({ temp, start, issueDate: date(failure - lead), obs, sigma, n: 160, seed: p.seed,
        priors: { v0Median: p.speed / 365.25, v0Sd: p.prior, logA: [p.logA - p.prior, p.logA + p.prior], gamma: [0, 1] } });
      cells.push({ lead, p30: result.p30 });
      if (report) progress(cells.length);
    }
    return { cells, crossing: cells.find(c => c.p30 >= .25)?.lead ?? null };
  }
  const result = run(p.noise, p.cadence, true);
  let requirements = 'This synthetic run already crosses 25 percent at least a week ahead; no improvement tested.';
  const trials = [];
  if (result.crossing === null) {
    for (const [sigma, cadence] of [[p.noise / 2, p.cadence], [p.noise / 4, p.cadence], [p.noise, 6], [p.noise, 5]]) {
      if (cadence > p.cadence) continue;
      const trial = run(sigma, cadence); trials.push({ sigma, cadence, crossing: trial.crossing });
      if (trial.crossing !== null) { requirements = sigma < p.noise ? `Noise must fall to ${sigma.toFixed(3)} m (${(p.noise / sigma).toFixed(0)} times lower) in the tested runs for a week of lead time.` : `Cadence must shorten from ${p.cadence} to ${cadence} days in the tested runs for a week of lead time.`; break; }
    }
    if (!trials.some(t => t.crossing !== null)) requirements = 'Neither four times lower noise nor a 5-day cadence gave a week of lead time in the tested runs. No sufficient requirement found.';
  }
  return { ...result, requirements, trials, failureDate: date(failure), naturalFailureDay: Number.isFinite(truth.failDay) ? truth.failDay : null, start, particles: 160, gamma: .5, vCrit: 2 };
}
if (typeof self !== 'undefined') self.onmessage = ({ data }) => {
  try { self.postMessage({ result: runSandbox(data.params, data.weather, done => self.postMessage({ done })) }); }
  catch (error) { self.postMessage({ error: error.message }); }
};
