// Runs the 1-D flood router off the main thread. Same code as the page used before (lib/cascade.js), so results
// are identical; only where it runs changes. Messages: {init: {d_km, ground_m}} once, then {id, params, want, ...}.
import { loadProfile, route } from '../lib/cascade.js';

let profile = null, dKm = null;
const nearest = km => { let b = 0; for (let k = 1; k < dKm.length; k++) if (Math.abs(dKm[k] - km) < Math.abs(dKm[b] - km)) b = k; return b; };

self.onmessage = ({ data }) => {
  if (data.init) { dKm = data.init.d_km; profile = loadProfile({ path: data.init }); return; }
  const { id, params, want } = data;
  const r = route(profile, params);
  if (want === 'frames') {            // full replay: every snapshot
    const t = new Float32Array(r.snapshots.length), H = [], Q = [];
    r.snapshots.forEach((s, k) => { t[k] = s.t_min; H.push(s.h); Q.push(s.Q); });
    self.postMessage({ id, t, H, Q }, [...H.map(a => a.buffer), ...Q.map(a => a.buffer)]);
  } else if (want === 'arrivals') {   // first minute each cell reaches 0.5 m
    const out = data.cells.map(c => { const s = r.snapshots.find(s => s.h[c] >= 0.5); return s ? s.t_min : null; });
    self.postMessage({ id, arrivals: out });
  } else {                            // ensemble member: peak depth per cell, focus hydrograph, scored metrics
    const S = r.snapshots, N = S[0].h.length, peak = new Float32Array(N);
    for (const s of S) for (let k = 0; k < N; k++) if (s.h[k] > peak[k]) peak[k] = s.h[k];
    const t = S.map(s => s.t_min), q = S.map(s => s.Q[data.focusCell]);
    const metrics = data.scorers.map(c => {
      const i = nearest(c.km);
      if (c.metric === 'peak_Q_m3s') { let m = -Infinity; for (const s of S) if (s.Q[i] > m) m = s.Q[i]; return m; }
      const w = S.find(s => s.h[i] >= 0.5);
      if (c.metric === 'arrival_min') return w ? w.t_min : null;
      if (c.metric === 'front_speed_m_s') return w && w.t_min > 0 ? (c.km * 1000) / (w.t_min * 60) : null;
      return null;
    });
    self.postMessage({ id, peak, t, q, metrics }, [peak.buffer]);
  }
};
