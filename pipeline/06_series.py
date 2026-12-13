"""Displacement series per zone from real Sentinel-2 pairs: chain consecutive clear scenes at least 25 days apart, track 48 px patches, remove the global co-registration shift
(median over all patches), take the median shift inside each zone box, and accumulate. Noise per step is estimated from a stable control box (>2 km from the lake, speed ~0 in the winter map).
Zones are geometric boxes around the lake, NOT surveyed features. Writes data/processed/disp_series.json. Run from pipeline/ after 01 and 05."""
import glob, json, numpy as np
from common import *
from track import track
import importlib; V = importlib.import_module("05_velocity"); files = V.files; px, py = V.pix(*LAKE)
ZONES = {"north_glacier": (-30, 40, -110, -40), "west_moraine": (-90, -25, -30, 30), "south_frontal": (-60, 20, 30, 90), "control_stable": (150, 250, -180, -100)}   # px offsets x0,x1,y0,y1 (10 m px)
ds = sorted(files); chain = [ds[0]]
for d in ds[1:]:
    if (np.datetime64(d) - np.datetime64(chain[-1])).astype(int) >= 25: chain.append(d)
print(len(chain), "chained scenes", chain[0], "->", chain[-1])
cum = {z: [(0.0, 0.0)] for z in ZONES}; cum_day = [chain[0]]; steps = {z: [] for z in ZONES}
for a, b in zip(chain[:-1], chain[1:]):
    t = track(V.load(a), V.load(b), patch=48, stride=24); t = t[t[:, 4] > 0.5]
    if len(t) < 50: print("skip", a, b, len(t)); continue
    med = np.median(t[:, 2:4], axis=0)
    for z, (x0, x1, y0, y1) in ZONES.items():
        m = (t[:, 0] > px + x0) & (t[:, 0] < px + x1) & (t[:, 1] > py + y0) & (t[:, 1] < py + y1)
        if m.sum() >= 4: s = np.median(t[m, 2:4], axis=0) - med; steps[z].append((b, s[0] * 10, s[1] * 10, int(m.sum())))
        else: steps[z].append((b, np.nan, np.nan, int(m.sum())))
    cum_day.append(b)
out = {"zones": {z: [list(map(float, v)) if False else {"date": s[0], "dx_m": None if np.isnan(s[1]) else round(float(s[1]), 2), "dy_m": None if np.isnan(s[2]) else round(float(s[2]), 2), "n": s[3]} for s in steps[z]] for z in ZONES}, "boxes_px_offsets": ZONES, "lake_px": [px, py]}
ctrl = np.array([[s[1], s[2]] for s in steps["control_stable"] if not np.isnan(s[1])]); sig = float(1.4826 * np.median(np.abs(ctrl - np.median(ctrl, axis=0)))) if len(ctrl) > 5 else None
out["step_noise_sigma_m_control"] = sig; json.dump(out, open(f"{ROOT}/data/processed/disp_series.json", "w"), indent=0)
print("control-box step noise sigma (m per chained step):", None if sig is None else round(sig, 2), "from", len(ctrl), "steps")
for z in ZONES:
    v = np.array([[s[1], s[2]] for s in steps[z] if not np.isnan(s[1])]); print(f"{z:15s} steps {len(v):3d}  sum dx,dy (m) {v.sum(axis=0).round(1) if len(v) else '-'}  total path {np.hypot(*v.T).sum().round(1) if len(v) else '-'}")
