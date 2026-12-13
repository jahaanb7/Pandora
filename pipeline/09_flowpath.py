"""Spill/flood path from the lake down the valley on the real 60 m DEM: priority-flood (depression filling) records, for every cell, the neighbour it drained to; following that chain from the lake gives the river route.
Output: data/processed/flowpath.json with lon, lat, ground elevation (m), cumulative distance (km). Window: lat 27.45-27.95, lon 88.15-88.80. Run from pipeline/."""
import heapq, json, numpy as np, tifffile
from common import *
a = tifffile.imread(f"{RAW}/N27E088.tif").astype(np.float32); s = 1 / 3600.0
F = 2; lat1, lat0, lon0, lon1 = 27.95, 27.45, 88.15, 88.80
r0, r1 = int((28 - lat1) / s), int((28 - lat0) / s); c0, c1 = int((lon0 - 88) / s), int((lon1 - 88) / s)
w = a[r0:r1, c0:c1]; h, wd = (w.shape[0] // F) * F, (w.shape[1] // F) * F; w = w[:h, :wd].reshape(h // F, F, wd // F, F).min(axis=(1, 3))   # min-pool keeps channels
R, C = w.shape; dx = 111320 * np.cos(np.radians(27.7)) * s * F; dy = 111320 * s * F
def ll(r, c): return 28 - (r0 + r * F) * s, 88 + (c0 + c * F) * s
fill = np.full((R, C), np.inf, np.float32); recv = np.full((R, C, 2), -1, np.int32); done = np.zeros((R, C), bool); pq = []
for r in range(R):
    for c in (0, C - 1): fill[r, c] = w[r, c]; heapq.heappush(pq, (w[r, c], r, c))
for c in range(C):
    for r in (0, R - 1): fill[r, c] = w[r, c]; heapq.heappush(pq, (w[r, c], r, c))
N8 = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
while pq:
    z, r, c = heapq.heappop(pq)
    if done[r, c]: continue
    done[r, c] = True
    for dr, dc in N8:
        rr, cc = r + dr, c + dc
        if 0 <= rr < R and 0 <= cc < C and not done[rr, cc] and fill[rr, cc] == np.inf:
            fill[rr, cc] = max(w[rr, cc], z + 1e-3); recv[rr, cc] = (r, c); heapq.heappush(pq, (fill[rr, cc], rr, cc))
lr = int((a.shape[0] and (lat1 - LAKE[0]) / s) / F); lc = int(((LAKE[1] - lon0) / s) / F); print("lake cell", lr, lc, "z", w[lr, lc])
path = [(lr, lc)]; dist = [0.0]
while True:
    r, c = path[-1]; nr, nc = recv[r, c]
    if nr < 0: break
    path.append((int(nr), int(nc))); dist.append(dist[-1] + np.hypot((nc - c) * dx, (nr - r) * dy) / 1000)
out = [{"lat": ll(r, c)[0], "lon": ll(r, c)[1], "z": float(w[r, c]), "d_km": d} for (r, c), d in zip(path, dist)]
json.dump({"path": out, "note": "priority-flood receiver chain on 60 m min-pooled Copernicus GLO-30; river route, not a hydraulic result"}, open(f"{ROOT}/data/processed/flowpath.json", "w"), separators=(",", ":"))
print(len(out), "cells, length", round(dist[-1], 1), "km; ends at", [round(x, 3) for x in ll(*path[-1])], "z", w[path[-1]])
for d in (5, 10, 20, 30, 40, 50, 60, 70, 80):
    p = next((o for o in out if o["d_km"] >= d), None)
    if p: print(f"  {d:3d} km: lat {p['lat']:.3f} lon {p['lon']:.3f} z {p['z']:.0f} m")
