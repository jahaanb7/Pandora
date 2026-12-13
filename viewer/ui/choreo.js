// Watch-mode director. The speed is a smooth bell curve in log space around each arrival, so the replay eases
// from fast to slow and back with no corners. All times are model minutes; rates are model minutes per real second.
export const FAST = 10, SLOW = 1.2;
export function director(places) {
  const arr = places.filter(p => p.arrival_min != null).map((p, i) => ({ p, t: p.arrival_min, i })).sort((a, b) => a.t - b.t);
  const SIG = 6, PRE = 2, POST = 5;
  const weight = m => { let w = 0; for (const a of arr) w = Math.max(w, Math.exp(-(((m - (a.t + 2)) / SIG) ** 2))); return w; };
  return {
    rate: m => FAST * Math.pow(SLOW / FAST, weight(m)),
    active: m => { for (const a of arr) if (m >= a.t - PRE && m <= a.t + POST) return a.p; return null; },
    index: p => arr.findIndex(a => a.p === p),
    end: arr.length ? arr.at(-1).t + POST + 2 : 0,
  };
}
