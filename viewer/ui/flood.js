// Display threshold for the wet front, not an independently validated arrival rule.
export const WET_DEPTH = 0.1;
export function sampleFlood(flood, minute) {
  const { frames, path } = flood;
  let next = frames.findIndex(frame => frame.t_min >= minute);
  if (next < 0) next = frames.length - 1;
  const b = frames[next], a = frames[Math.max(0, next - 1)];
  const mix = a === b ? 0 : Math.max(0, Math.min(1, (minute - a.t_min) / (b.t_min - a.t_min)));
  const h = a.h.map((v, i) => v + (b.h[i] - v) * mix);
  const Q = a.Q.map((v, i) => v + (b.Q[i] - v) * mix);
  const front = h.findLastIndex(value => value >= WET_DEPTH);
  return { h, Q, front, distance: front < 0 ? 0 : path.d_km[front] };
}
