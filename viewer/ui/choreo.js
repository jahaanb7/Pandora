// Watch-mode director. The speed is a smooth bell curve in log space around each arrival, so the replay eases
// from fast to slow and back with no corners. All times are model minutes; rates are model minutes per real second.
export const FAST = 10, SLOW = 0.8;
export function director(places) {
  const arr = places.filter(p => p.arrival_min != null).map((p, i) => ({ p, t: p.arrival_min, i })).sort((a, b) => a.t - b.t);
  const SIG = 5.5, PRE = 2.2, POST = 7;
  const weight = m => arr.reduce((w, a) => Math.max(w, Math.exp(-(((m - (a.t + 1.2)) / SIG) ** 2))), 0);
  return {
    rate: m => FAST * Math.pow(SLOW / FAST, weight(m)),
    active: m => arr.find(a => m >= a.t - PRE && m <= a.t + POST)?.p ?? null,
    index: p => arr.findIndex(a => a.p === p),
    end: arr.length ? arr.at(-1).t + POST + 2 : 0,
  };
}
