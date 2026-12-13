// Watch-mode director. The speed is a smooth bell curve in log space around each arrival, so the replay eases
// from fast to slow and back with no corners. All times are model minutes; rates are model minutes per real second.
export const FAST = 10, SLOW = 1.2;
export function director(places) {
  const arr = places.filter(p => p.arrival_min != null).map((p, i) => ({ p, t: p.arrival_min, i })).sort((a, b) => a.t - b.t);
  const SIG = 6, PRE = 2, POST = 5;
  const weight = m => { let w = 0; for (const a of arr) w = Math.max(w, Math.exp(-(((m - (a.t + 2)) / SIG) ** 2))); return w; };
  const DWELL = 3; let cur = -1, since = 0;
  return {
    rate: m => FAST * Math.pow(SLOW / FAST, weight(m)),
    // Each village holds the camera for at least DWELL real seconds, then hands off to the next one that has started,
    // so two villages hit within a minute of each other are both shown in turn instead of one being skipped.
    active: (m, now = performance.now()) => {
      let cand = -1; for (let k = arr.length - 1; k >= 0; k--) if (m >= arr[k].t - PRE) { cand = k; break; }
      if (cur >= 0 && (m < arr[cur].t - PRE - 0.01)) cur = -1;                     // rewound
      if (cand > cur && (cur < 0 || (now - since) / 1000 >= DWELL)) { cur = cur < 0 ? cand : cur + 1; since = now; }
      if (cur < 0) return null;
      const a = arr[cur]; if (cur === cand && m > a.t + POST) return null;
      return a.p;
    },
    index: p => arr.findIndex(a => a.p === p),
    end: arr.length ? arr.at(-1).t + POST + 2 : 0,
  };
}
