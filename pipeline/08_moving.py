"""Find genuinely moving ground near the lake, using ONLY pre-cutoff data and a reproducibility test: velocity maps from winter 2019-20 and winter 2020-21 are built separately;
a 240 m cell counts as moving if both maps show > 10 m/yr in the same direction (within 45 degrees). Noise does not repeat; real creep does. Writes data/processed/moving_cells.json."""
import json, numpy as np, importlib
from common import *
from track import track
V = importlib.import_module("05_velocity"); px, py = V.pix(*LAKE)
def field(pairs):
    acc = {}
    for a, b, g in pairs:
        t = track(V.load(a), V.load(b), patch=48, stride=24); t = t[t[:, 4] > 0.5]; med = np.median(t[:, 2:4], axis=0)
        for x, y, dx, dy, c in t: acc.setdefault((int(x // 24), int(y // 24)), []).append(((dx - med[0]) * 10 / g, (dy - med[1]) * 10 / g))
    return {k: np.median(v, axis=0) for k, v in acc.items() if len(v) >= 3}
P = V.pairs(); h1 = [p for p in P if p[0] < "2020-07" and p[1] <= CUTOFF]; h2 = [p for p in P if "2020-07" <= p[0] and p[1] <= CUTOFF]   # explicit pre-cutoff guard
print(len(h1), "pairs winter 2019-20,", len(h2), "pairs winter 2020-21 (pre-cutoff)")
A, B = field(h1), field(h2); out = []
for k in set(A) & set(B):
    a, b = A[k] * 365, B[k] * 365; sa, sb = np.hypot(*a), np.hypot(*b)
    if sa > 10 and sb > 10 and (a @ b) / (sa * sb) > np.cos(np.radians(45)):
        x, y = k[0] * 24 + 24, k[1] * 24 + 24
        if np.hypot(x - px, y - py) < 300: out.append({"x": x, "y": y, "dx_m_yr": float((a[0] + b[0]) / 2), "dy_m_yr": float((a[1] + b[1]) / 2)})
print(len(set(A) & set(B)), "cells seen in both;", len(out), "reproducibly moving within 3 km of the lake")
for o in sorted(out, key=lambda o: (o["y"], o["x"])): print(f"  offset from lake (x,y) px = ({o['x']-px:+4.0f},{o['y']-py:+4.0f})  v = ({o['dx_m_yr']:+6.1f},{o['dy_m_yr']:+6.1f}) m/yr")
json.dump({"cells": out, "lake_px": [px, py]}, open(f"{ROOT}/data/processed/moving_cells.json", "w"))
