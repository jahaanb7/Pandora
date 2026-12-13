// Display threshold for the wet front, not an independently validated arrival rule.
export const WET_DEPTH = 0.1;
export function sampleFlood(flood, minute, result = null) {
  const { frames, path } = flood;
  let next = 0;
  while (next < frames.length && frames[next].t_min < minute) next++;
  if (next === frames.length) next = -1;
  if (next < 0) next = frames.length - 1;
  const b = frames[next], a = frames[Math.max(0, next - 1)];
  const mix = a === b ? 0 : Math.max(0, Math.min(1, (minute - a.t_min) / (b.t_min - a.t_min)));
  if (!result) result = { h: new Array(a.h.length), Q: new Array(a.Q.length), front: -1, frontF: -1, distance: 0 };
  const { h, Q } = result;
  let front = -1;
  for (let i = 0; i < h.length; i++) {
    h[i] = a.h[i] + (b.h[i] - a.h[i]) * mix;
    Q[i] = a.Q[i] + (b.Q[i] - a.Q[i]) * mix;
    if (h[i] >= WET_DEPTH) front = i;
  }
  // Continuous front: blend the two snapshots' sub-cell fronts, so the surge glides instead of stepping cell by cell.
  const fa = frontOf(a), fb = frontOf(b), frontF = fa < 0 && fb < 0 ? -1 : Math.max(0, fa) + (Math.max(0, fb) - Math.max(0, fa)) * mix;
  const k = Math.max(0, Math.floor(frontF)), u = frontF - k, dk = path.d_km;
  result.front = front; result.frontF = frontF;
  result.distance = frontF < 0 ? 0 : dk[k] + ((dk[Math.min(k + 1, dk.length - 1)] - dk[k]) * u);
  return result;
}

function frontOf(frame) {   // fractional cell index where depth falls through the wet threshold (cached per snapshot)
  if (frame._front !== undefined) return frame._front;
  const h = frame.h;
  let i = h.length - 1;
  while (i >= 0 && h[i] < WET_DEPTH) i--;
  if (i < 0) return (frame._front = -1);
  if (i >= h.length - 1) return (frame._front = i);
  return (frame._front = i + Math.min(1, Math.max(0, (h[i] - WET_DEPTH) / Math.max(1e-6, h[i] - h[i + 1]))));
}
