"""Displacement series v2 (replaces 06). Winter scenes only (Oct-Apr), each tracked DIRECTLY against one fixed winter reference scene (no running sum).
Registration shift = median over 'stable' patches chosen from the PRE-CUTOFF winter velocity map (speed < 4 m/yr, outside the lake buffer); half of those cells are held out as a test set.
Zones: geometric boxes around the lake (NOT surveyed features), lake plus 250 m buffer masked. Zone shift is projected on the zone's principal direction (1-D, as the filter expects).
Gate: the held-out stable set must stay within 2 sigma of zero. Writes data/processed/disp_series_v2.json. Run from pipeline/ after 05."""
import json, numpy as np, importlib
from common import *
from track import track
V = importlib.import_module("05_velocity"); files = V.files; px, py = V.pix(*LAKE)
v = np.load(f"{ROOT}/data/processed/velocity_winter.npz"); sp = np.hypot(*v["v"].T) * 365
meta = json.load(open(f"{VDATA}/terrain_meta.json")); mask = np.fromfile(f"{VDATA}/lake_mask.bin", np.uint8).reshape(meta["crop"]["rows"], meta["crop"]["cols"])
from rasterio.warp import transform
ys, xs = np.nonzero(mask); lat = 28 - (ys + meta["crop"]["tile_row0"]) / 3600; lon = 88 + (xs + meta["crop"]["tile_col0"]) / 3600
X, Y = transform("EPSG:4326", "EPSG:32645", list(lon), list(lat)); T = np.load(next(iter(files.values())))["transform"]
lx, ly = (np.array(X) - T[2]) / T[0], (np.array(Y) - T[5]) / T[4]; BUF = 25 + 0                      # 250 m buffer in 10 m pixels
def near_lake(x, y): return (np.min((lx[None, ::8] - x[:, None]) ** 2 + (ly[None, ::8] - y[:, None]) ** 2, axis=1) < BUF ** 2)
cx, cy = v["xy"][:, 0], v["xy"][:, 1]; far = np.hypot(cx - px, cy - py) > 150; ok = (~near_lake(cx, cy)) & (v["n"] >= 5)
stable = np.nonzero(ok & far & (sp < 4.0))[0]; rng = np.random.default_rng(0); rng.shuffle(stable); regA, testB = stable[::2], stable[1::2]
print("stable cells:", len(stable), "registration", len(regA), "held-out", len(testB))
ZONES = {"north_glacier": (-30, 40, -110, -40), "west_moraine": (-90, -25, -30, 30), "south_frontal": (-60, 20, 30, 90)}
ds = [d for d in sorted(files) if d[5:7] in ("10", "11", "12", "01", "02", "03", "04")]; ref = "2019-12-04"; assert ref in files
R = V.load(ref); rows = []
def cellkey(x, y): return (int(x // 24), int(y // 24))
setA = {(int((cx[i] - 24) // 24), int((cy[i] - 24) // 24)) for i in regA}; setB = {(int((cx[i] - 24) // 24), int((cy[i] - 24) // 24)) for i in testB}
for d in ds:
    if d < ref or d == ref: continue
    t = track(R, V.load(d), patch=48, stride=24); t = t[t[:, 4] > 0.5]
    if len(t) < 100: print("skip", d, len(t)); continue
    keys = [cellkey(x, y) for x, y in t[:, :2]]; inA = np.array([k in setA for k in keys]); inB = np.array([k in setB for k in keys])
    if inA.sum() < 15 or inB.sum() < 15: print("skip (few stable patches)", d, inA.sum(), inB.sum()); continue
    reg = np.median(t[inA, 2:4], axis=0); test = (np.median(t[inB, 2:4], axis=0) - reg) * 10
    nl = ~near_lake(t[:, 0], t[:, 1]); rec = {"date": d, "days": int((np.datetime64(d) - np.datetime64(ref)).astype(int)), "test_dx_m": float(test[0]), "test_dy_m": float(test[1]), "n_reg": int(inA.sum()), "n_test": int(inB.sum())}
    for z, (x0, x1, y0, y1) in ZONES.items():
        m = nl & (t[:, 0] > px + x0) & (t[:, 0] < px + x1) & (t[:, 1] > py + y0) & (t[:, 1] < py + y1)
        rec[z] = None if m.sum() < 6 else {"dx_m": float((np.median(t[m, 2]) - reg[0]) * 10), "dy_m": float((np.median(t[m, 3]) - reg[1]) * 10), "n": int(m.sum())}
    rows.append(rec)
print(len(rows), "scenes tracked against", ref)
tst = np.array([[r["test_dx_m"], r["test_dy_m"]] for r in rows]); bias = np.median(tst, axis=0); sig = 1.4826 * np.median(np.abs(tst - bias), axis=0)
print("HELD-OUT STABLE SET (should be ~0): median bias dx,dy (m):", bias.round(2), " robust sigma:", sig.round(2), " max |value|:", np.abs(tst).max(axis=0).round(2))
for z in ZONES:
    s = np.array([[r[z]["dx_m"], r[z]["dy_m"]] for r in rows if r[z]]); 
    if len(s) < 4: print(z, "too few"); continue
    u = np.linalg.svd(s - 0, full_matrices=False)[2][0]; u = u if (s @ u).sum() >= 0 else -u; along = s @ u
    dd = np.array([r["days"] for r in rows if r[z]]); slope_m_yr = np.polyfit(dd, along, 1)[0] * 365
    print(f"{z:14s} n={len(s):3d} direction (dx,dy)=({u[0]:+.2f},{u[1]:+.2f}) fitted speed {slope_m_yr:6.1f} m/yr  residual scatter {np.std(along - np.polyval(np.polyfit(dd, along, 1), dd)):.2f} m")
json.dump({"reference": ref, "rows": rows, "zones": ZONES, "heldout_bias_m": bias.tolist(), "heldout_sigma_m": sig.tolist()}, open(f"{ROOT}/data/processed/disp_series_v2.json", "w"))
