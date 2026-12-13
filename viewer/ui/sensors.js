// Water-level sensors on the river. A sensor trips when the simulated flood first raises the water there by TRIP_M,
// and the alarm reaches people SIGNAL_MIN later. A village's warning is the time between that alarm and the flood
// reaching the village; with no sensor upstream it has no warning at all (people find out when the water arrives).
export const TRIP_M = 0.5, SIGNAL_MIN = 1;

export function cellAt(flood, km) {
  const d = flood.path.d_km; let c = 0;
  while (c < d.length - 1 && d[c] < km) c++;
  return c;
}

// First minute the depth at river km `km` reaches TRIP_M, interpolated between snapshots; null if never.
export function tripTime(flood, km) {
  const c = cellAt(flood, km), F = flood.frames;
  for (let j = 0; j < F.length; j++) if (F[j].h[c] >= TRIP_M) {
    if (j === 0) return F[0].t_min;
    const a = F[j - 1], b = F[j], u = (TRIP_M - a.h[c]) / Math.max(1e-9, b.h[c] - a.h[c]);
    return a.t_min + (b.t_min - a.t_min) * Math.min(1, Math.max(0, u));
  }
  return null;
}

// Minutes of warning a place gets from the earliest upstream sensor; 0 with none; null if the flood never arrives.
export function warning(place, sensors) {
  if (place.arrival_min == null) return null;
  let alarm = null;
  for (const s of sensors) if (s.trip != null && s.km < place.km) { const t = s.trip + SIGNAL_MIN; if (alarm == null || t < alarm) alarm = t; }
  return alarm == null ? 0 : Math.max(0, place.arrival_min - alarm);
}

// Greedy placement: add up to `max` sensors, each time the river km that gives the most villages enough warning
// (warning >= need), ties broken by total spare minutes. Candidates every `step` km from the source to the last village.
export function suggest(flood, places, need, max = 3, step = 0.5) {
  const lastKm = Math.max(...places.map(p => p.km)), cands = [];
  for (let km = step; km < lastKm; km += step) cands.push({ km: Math.round(km * 10) / 10, trip: tripTime(flood, km) });
  const score = set => {
    let ok = 0, spare = 0;
    for (const p of places) { const w = warning(p, set); if (w == null) continue; if (w >= need) ok++; spare += Math.max(0, w - need); }
    return ok * 1e6 + spare;
  };
  const chosen = [];
  for (let r = 0; r < max; r++) {
    let best = null, bestScore = score(chosen);
    for (const c of cands) { if (chosen.some(s => Math.abs(s.km - c.km) < 1)) continue; const sc = score([...chosen, c]); if (sc > bestScore + 1e-6) { bestScore = sc; best = c; } }
    if (!best) break;
    chosen.push(best);
  }
  return chosen.sort((a, b) => a.km - b.km);
}
