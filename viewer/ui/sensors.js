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

// The alarm is confirmed only when AGREE sensors upstream of a place have tripped, so one faulty or knocked-over
// gauge cannot sound it. Minutes of warning = arrival - (AGREE-th earliest upstream trip + signal delay);
// 0 if fewer than AGREE sensors sit upstream; null if the flood never arrives.
export const AGREE = 2;
export function warning(place, sensors, agree = AGREE) {
  if (place.arrival_min == null) return null;
  const trips = [];
  for (const s of sensors) if (s.trip != null && s.km < place.km) trips.push(s.trip);
  if (trips.length < agree) return 0;
  trips.sort((a, b) => a - b);
  return Math.max(0, place.arrival_min - (trips[agree - 1] + SIGNAL_MIN));
}

// Placement: the best pair first (every pair of candidate spots at least `gap` km apart, scored by how many villages
// get enough warning, ties by total spare minutes), then greedily a third as a backup if it changes the result
// or, when it does not, one placed just downstream of the pair so a single lost station still leaves two working.
export function suggest(flood, places, need, max = 3, step = 0.5, gap = 1) {
  const lastKm = Math.max(...places.map(p => p.km)), cands = [];
  for (let km = step; km < lastKm; km += step) cands.push({ km: Math.round(km * 10) / 10, trip: tripTime(flood, km) });
  const score = set => {
    let ok = 0, spare = 0;
    for (const p of places) { const w = warning(p, set); if (w == null) continue; if (w >= need) ok++; spare += Math.max(0, w - need); }
    return ok * 1e6 + spare;
  };
  let best = null, bestScore = -1;
  for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) {
    if (cands[j].km - cands[i].km < gap) continue;
    const sc = score([cands[i], cands[j]]); if (sc > bestScore + 1e-6) { bestScore = sc; best = [cands[i], cands[j]]; }
  }
  if (!best) return [];
  const chosen = [...best];
  if (max > 2) {
    let third = null, thirdScore = -1;
    for (const c of cands) { if (chosen.some(s => Math.abs(s.km - c.km) < gap)) continue;
      // with three stations, score the worst case of losing any one of them
      const set = [...chosen, c], worst = Math.min(...set.map((_, k) => score(set.filter((__, m) => m !== k))));
      if (worst > thirdScore + 1e-6) { thirdScore = worst; third = c; } }
    if (third) chosen.push(third);
  }
  return chosen.sort((a, b) => a.km - b.km);
}
