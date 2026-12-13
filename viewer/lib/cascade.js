export function loadProfile(floodJson) {
  const x = Float64Array.from(floodJson.path.d_km, d => d * 1000);
  const z = Float64Array.from(floodJson.path.ground_m);
  return { x, z, dx: x[1] - x[0] };
}

// Match numpy.gradient's central interior and one-sided endpoint differences.
function gradient(a, i, dx) {
  if (i === 0) return (a[1] - a[0]) / dx;
  if (i === a.length - 1) return (a[i] - a[i - 1]) / dx;
  return (a[i + 1] - a[i - 1]) / (2 * dx);
}

export function route(profile, {
  V_w, T_s, n = 0.07, Cv = 0.4, widthScale = 1,
  tEnd = 14400, snapEvery = null, stations = [10, 20, 30, 40, 50, 60, 70],
}) {
  const { x, z } = profile;
  const dx = x[1] - x[0], N = x.length;
  const B = new Float64Array(N), S0 = new Float64Array(N);
  const h = new Float64Array(N).fill(1e-3);
  const Q = new Float64Array(N), Qf = new Float64Array(N + 1);
  let initialStorage = 0;
  for (let i = 0; i < N; i++) {
    const zz = z[i];
    B[i] = (zz <= 1000 ? 60 : zz < 3000 ? 60 + (zz - 1000) * (-20 / 2000)
      : zz < 5200 ? 40 + (zz - 3000) * (-15 / 2200) : 25) * widthScale;
    S0[i] = Math.max(-gradient(z, i, dx), 1e-4);
    initialStorage += 1e-3 * B[i] * dx;
  }
  const arrival_min = {}, peak_Q_m3s = {}, peak_h_m = {}, peak_Q_bulked = {};
  const indices = [];
  for (const s of stations) {
    arrival_min[s] = null;
    const i = Math.trunc(s * 1000 / dx);
    if (i < N) {
      indices.push([s, i]);
      peak_Q_m3s[s] = 0;
      peak_h_m[s] = 0;
    }
  }
  const Qp = 2 * V_w / T_s, halfT = T_s / 2;
  const invN = 1 / n, TWO_THIRDS = 2 / 3;
  const snapshots = [];
  let t = 0, nextSnap = 0, inflow = 0, outflow = 0;
  while (t < tEnd) {
    let c = 0;
    // Same arithmetic as gradient() and the Manning formula, inlined for speed (parity-tested against Python).
    for (let i = 0; i < N; i++) {
      const hi = h[i], g = i === 0 ? (h[1] - h[0]) / dx : i === N - 1 ? (hi - h[i - 1]) / dx : (h[i + 1] - h[i - 1]) / (2 * dx);
      let Sf = S0[i] - g; if (Sf < 1e-5 || Sf !== Sf) Sf = Sf !== Sf ? NaN : 1e-5;
      const bh = B[i] * hi, q = bh * invN * Math.pow(hi, TWO_THIRDS) * Math.sqrt(Sf);
      Q[i] = q;
      const cc = q / (bh > 1e-6 ? bh : 1e-6) * 5 / 3; if (cc > c) c = cc;
    }
    // CFL precedes the boundary override; the final step may pass tEnd.
    const dt = Math.min(0.4 * dx / Math.max(c, 0.5), 20);
    Q[0] = Qp * (t < halfT ? t / halfT : Math.max(0, 2 - t / halfT));
    Qf[0] = Q[0];
    for (let i = 1; i < N; i++) {
      Qf[i] = Math.min(Q[i - 1], h[i - 1] * B[i - 1] * dx / dt);
    }
    Qf[N] = Q[N - 1];
    for (let i = 0; i < N; i++) {
      const v = h[i] + dt * (Qf[i] - Qf[i + 1]) / (B[i] * dx); h[i] = v > 1e-3 ? v : 1e-3;
    }
    inflow += Qf[0] * dt;
    outflow += Qf[N] * dt;
    t += dt;
    // Python records updated depths alongside pre-update discharges.
    if (snapEvery && t >= nextSnap) {
      snapshots.push({ t_min: t / 60, h: new Float32Array(h), Q: new Float32Array(Q) });
      nextSnap += snapEvery;
    }
    for (const [s, i] of indices) {
      if (Q[i] > 1 && arrival_min[s] === null) arrival_min[s] = t / 60;
      peak_Q_m3s[s] = Math.max(peak_Q_m3s[s], Q[i]);
      peak_h_m[s] = Math.max(peak_h_m[s], h[i]);
    }
  }
  let stored = 0;
  for (let i = 0; i < N; i++) stored += h[i] * B[i] * dx;
  stored -= initialStorage;
  for (const [s] of indices) peak_Q_bulked[s] = peak_Q_m3s[s] / (1 - Cv);
  return {
    arrival_min, peak_Q_m3s, peak_h_m, peak_Q_bulked,
    mass_balance_rel_error: (inflow - outflow - stored) / Math.max(inflow, 1),
    inflow_Mm3: inflow / 1e6, snapshots,
  };
}
