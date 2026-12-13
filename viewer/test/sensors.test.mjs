import assert from 'node:assert/strict';
import { tripTime, warning, suggest } from '../ui/sensors.js';

// Synthetic flood: front moves 1 km per minute down a 20 km river, depth 3 m behind the front.
const d_km = Array.from({ length: 41 }, (_, i) => i * 0.5);
const frames = Array.from({ length: 31 }, (_, t) => ({ t_min: t, h: d_km.map(d => (d <= t ? 3 : 0)) }));
const flood = { path: { d_km }, frames };
const places = [{ name: 'A', km: 5, arrival_min: 5 }, { name: 'B', km: 12, arrival_min: 12 }, { name: 'C', km: 18, arrival_min: 18 }];

{ const t = tripTime(flood, 2); assert(t > 1 && t <= 2, 'trips between the dry and wet snapshots'); }
assert.equal(warning(places[1], []), 0, 'no sensor, no warning');
assert.equal(warning(places[1], [{ km: 2, trip: 2 }]), 0, 'one sensor alone never confirms the alarm');
assert.equal(warning(places[1], [{ km: 2, trip: 2 }, { km: 4, trip: 4 }]), 7, 'warning = arrival - (second trip + 1 min signal)');
assert.equal(warning(places[0], [{ km: 1, trip: 1 }, { km: 8, trip: 8 }]), 0, 'a sensor downstream does not count');
const best = suggest(flood, places, 2);
assert(best.length === 3 && best[0].km <= 1, 'pair near the source plus a backup');
assert(places.every(p => warning(p, best) >= 2), 'suggested sensors give every village enough warning');
assert(best.every((_, k) => places.filter(p => p.km > 6).every(p => warning(p, best.filter((__, m) => m !== k)) >= 3)), 'losing any one station still warns the villages below');
console.log('sensors: trip time, warning, upstream rule, suggestion passed');
