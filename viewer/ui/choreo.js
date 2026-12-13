// Watch-mode director: fast between villages, slow motion around each one. All times are model minutes.
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
export const FAST = 10, SLOW = 0.9;                       // model minutes per real second
export function director(places) {
  const arr = places.filter(p => p.arrival_min != null).map(p => ({ p, t: p.arrival_min })).sort((a, b) => a.t - b.t);
  const PRE = 1.4, POST = 5.5, BLEND = 1.6;
  const weight = m => arr.reduce((w, a) => Math.max(w, smooth((m - (a.t - PRE - BLEND)) / BLEND) * (1 - smooth((m - (a.t + POST)) / BLEND))), 0);
  return {
    rate: m => FAST + (SLOW - FAST) * weight(m),
    active: m => arr.find(a => m >= a.t - PRE && m <= a.t + POST)?.p ?? null,
    end: arr.length ? arr.at(-1).t + POST + 2 : 0,
  };
}
