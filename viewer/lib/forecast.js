// Faithful discrete model and tempered SMC from sim/model.py and sim/smc.py.
const DAY = 86400000;
const dayIndex = (date, start) => (Date.parse(date) - Date.parse(start)) / DAY;

export class Forcing {
  constructor(temp, start = '2016-10-01') {
    if (!temp.length || !Array.from(temp).every(Number.isFinite)) throw new Error('Expected finite daily temperatures');
    this.temp = Float64Array.from(temp);
    this.start = start;
  }
  day(date) { return dayIndex(date, this.start); }
  series(k) {
    const t = this.temp.slice();
    if (!Number.isInteger(k) || k < 0 || k >= t.length) throw new Error('Issue day outside temperature series');
    let mean = 0;
    const sums = new Float64Array(365), counts = new Uint32Array(365);
    for (let d = 0; d <= k; d++) {
      mean += t[d]; sums[d % 365] += t[d]; counts[d % 365]++;
    }
    mean /= k + 1;
    // Python uses indices modulo 365, including across leap years.
    for (let d = k + 1; d < t.length; d++) t[d] = counts[d % 365] ? sums[d % 365] / counts[d % 365] : mean;
    const sm = new Float64Array(t.length);
    for (let d = 0; d < t.length; d++) {
      for (let j = d - 29; j <= d; j++) sm[d] += t[Math.max(0, j)] / 30;
    }
    mean = 0;
    for (let d = 0; d <= k; d++) mean += sm[d];
    mean /= k + 1;
    let variance = 0;
    for (let d = 0; d <= k; d++) variance += (sm[d] - mean) ** 2;
    const sd = Math.sqrt(variance / (k + 1)) + 1e-9;
    return sm.map(v => (v - mean) / sd);
  }
}

function random(seed) {
  let state = seed >>> 0, spare;
  const uniform = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => {
    if (spare !== undefined) { const v = spare; spare = undefined; return v; }
    const r = Math.sqrt(-2 * Math.log(1 - uniform())), a = 2 * Math.PI * uniform();
    spare = r * Math.sin(a);
    return r * Math.cos(a);
  };
  return { uniform, normal };
}

function trajectory(theta, z, vCrit = 2, x = null) {
  const inv0 = Math.exp(-theta[0]), A = Math.exp(theta[1]);
  let G = 0, total = 0, first = 0;
  for (let d = 0; d < z.length; d++) {
    G += Math.exp(theta[2] * z[d]);
    const inv = inv0 - A * (G - 1);
    if (inv <= 1 / vCrit) {
      if (x) x.fill(NaN, d);
      return d;
    }
    if (x) {
      const v = 1 / inv;
      total += v;
      if (d === 0) first = v;
      x[d] = total - first;
    }
  }
  return Infinity;
}

// failDay optionally censors synthetic observations; it does not change theta.
export function simulate({ temp, start, theta, failDay = Infinity }) {
  if (theta.length !== 3 || !Array.from(theta).every(Number.isFinite)) throw new Error('Expected three finite theta values');
  const z = new Forcing(temp, start).series(temp.length - 1);
  const x = new Float64Array(z.length);
  const failure = Math.min(failDay, trajectory(theta, z, 2, x));
  if (Number.isFinite(failure)) x.fill(NaN, failure);
  return { days: Array.from(z, (_, d) => d), x: Array.from(x), failDay: failure };
}

function choleskyCov(theta) {
  const n = theta.length, mean = [0, 0, 0], L = Array.from({ length: 3 }, () => [0, 0, 0]);
  for (const t of theta) for (let j = 0; j < 3; j++) mean[j] += t[j] / n;
  for (let i = 0; i < 3; i++) for (let j = 0; j <= i; j++) {
    let c = 0;
    for (const t of theta) c += (t[i] - mean[i]) * (t[j] - mean[j]);
    c *= 0.5 * (2.38 ** 2 / 3) / (n - 1);
    if (i === j) c += 1e-9;
    for (let k = 0; k < j; k++) c -= L[i][k] * L[j][k];
    L[i][j] = i === j ? Math.sqrt(c) : c / L[j][j];
  }
  return L;
}

function median(values) {
  values.sort((a, b) => a - b);
  return (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
}

export function forecast({ temp, start, issueDate, obs, sigma, n = 1500, seed = 0, priors = {} }) {
  const { v0Median = 0.04, v0Sd = 0.6, logA = [Math.log(1e-4), 0], gamma = [0, 1], vCrit = 2 } = priors;
  if (!Number.isInteger(n) || n < 2 || !(sigma > 0) || !Number.isFinite(sigma) ||
      !(v0Median > 0) || !Number.isFinite(v0Median) || !(v0Sd > 0) || !Number.isFinite(v0Sd) ||
      !(vCrit > 0) || !Number.isFinite(vCrit) ||
      ![logA, gamma].every(b => b.length === 2 && b.every(Number.isFinite) && b[0] <= b[1])) throw new Error('Invalid SMC settings');
  const forcing = new Forcing(temp, start), issue = forcing.day(issueDate), z = forcing.series(issue);
  const data = obs.map(o => ({ day: forcing.day(o.date), x: o.x })).filter(o => o.day <= issue).sort((a, b) => a.day - b.day);
  if (!data.length || data.some(o => !Number.isInteger(o.day) || o.day < 0 || !Number.isFinite(o.x))) throw new Error('Expected observations on or before issue day');
  const last = data[data.length - 1].day;
  const constant = Math.log(3 / 8) - Math.log(sigma); // Student-t nu=4 normalisation.
  const likelihood = theta => {
    const inv0 = Math.exp(-theta[0]), A = Math.exp(theta[1]), gam = theta[2], threshold = 1 / vCrit;
    let G = 0, total = 0, baseline = 0, ll = 0, observation = 0;
    // Only displacement differences are needed, so omit the common first velocity.
    for (let d = 0; d <= last; d++) {
      G += Math.exp(gam * z[d]);
      const inv = inv0 - A * (G - 1);
      if (inv <= threshold) return -Infinity;
      total += 1 / inv;
      if (d === data[0].day) baseline = total;
      while (observation < data.length && d === data[observation].day) {
        const r = (data[observation].x - data[0].x - (total - baseline)) / sigma;
        ll += constant - 2.5 * Math.log1p(r * r / 4);
        observation++;
      }
    }
    return Number.isFinite(ll) ? ll : -Infinity;
  };
  const rng = random(seed), mu = Math.log(v0Median);
  let theta = Array.from({ length: n }, () => [mu + v0Sd * rng.normal(), logA[0] + (logA[1] - logA[0]) * rng.uniform(), gamma[0] + (gamma[1] - gamma[0]) * rng.uniform()]);
  let ll = theta.map(likelihood);
  if (!ll.some(Number.isFinite)) throw new Error('No prior particle explains the data; widen the priors or check units');
  const w = new Float64Array(n), ess = [], betas = [0];
  let beta = 0;
  while (beta < 1) {
    const maxLL = Math.max(...ll);
    const weights = delta => {
      let sum = 0, squares = 0;
      for (let i = 0; i < n; i++) { w[i] = Math.exp(delta * (ll[i] - maxLL)); sum += w[i]; }
      for (let i = 0; i < n; i++) { w[i] /= sum; squares += w[i] * w[i]; }
      return 1 / squares;
    };
    let lo = 0, hi = 1 - beta, delta = hi;
    if (weights(hi) < n / 2) {
      for (let j = 0; j < 40; j++) {
        const mid = (lo + hi) / 2;
        if (weights(mid) >= n / 2) lo = mid; else hi = mid;
      }
      delta = Math.max(lo, 1e-12);
    }
    beta = Math.min(1, beta + delta); betas.push(beta); ess.push(weights(delta));
    const cdf = new Float64Array(n);
    let cumulative = 0;
    for (let i = 0; i < n; i++) cdf[i] = cumulative += w[i];
    const indices = Array.from({ length: n }, () => {
      const u = rng.uniform(); let low = 0, high = n - 1;
      while (low < high) { const mid = (low + high) >>> 1; if (u < cdf[mid]) high = mid; else low = mid + 1; }
      return low;
    });
    theta = indices.map(i => theta[i].slice()); ll = indices.map(i => ll[i]);
    const L = choleskyCov(theta);
    for (let move = 0; move < 4; move++) for (let i = 0; i < n; i++) {
      const noise = [rng.normal(), rng.normal(), rng.normal()];
      const prop = theta[i].map((v, j) => v + L[j].reduce((s, l, k) => s + l * noise[k], 0));
      let llp = -Infinity;
      if (prop[1] >= logA[0] && prop[1] <= logA[1] && prop[2] >= gamma[0] && prop[2] <= gamma[1]) llp = likelihood(prop);
      const priorRatio = -0.5 * (((prop[0] - mu) / v0Sd) ** 2 - ((theta[i][0] - mu) / v0Sd) ** 2);
      if (Math.log(rng.uniform()) < beta * (llp - ll[i]) + priorRatio && Number.isFinite(llp)) { theta[i] = prop; ll[i] = llp; }
    }
  }
  const failures = theta.map(t => trajectory(t, z, vCrit));
  const alive = failures.filter(d => d > issue);
  const probability = days => alive.filter(d => d <= issue + days).length / Math.max(alive.length, 1);
  return { p7: probability(7), p14: probability(14), p30: probability(30), ess, betas,
    medianLogA: median(theta.map(t => t[1])), medianLogV0: median(theta.map(t => t[0])) };
}
