"""Stacked winter velocity field near the lake from real Sentinel-2 pairs (Nov -> Jan of the same winter, baseline 40-75 days), robustly filtered.
Output: data/processed/velocity_winter.npz (patch centres in S2 pixel coordinates, median speed m/day, count). Run from pipeline/."""
import glob, numpy as np
from rasterio.warp import transform
from common import *
from track import track
files = {f.split("s2_")[1][:10]: f for f in sorted(glob.glob(f"{RAW}/s2_*.npz"))}
Z = next(iter(files.values())); T = np.load(Z)["transform"]
def pix(lat, lon):
    x, y = transform("EPSG:4326", "EPSG:32645", [lon], [lat]); return (x[0] - T[2]) / T[0], (y[0] - T[5]) / T[4]
def load(d): return np.load(files[d])["red"]
def pairs():
    ds = sorted(files); out = []
    for i, a in enumerate(ds):
        if a[5:7] not in ("11", "12", "10"): continue
        for b in ds[i + 1:]:
            gap = (np.datetime64(b) - np.datetime64(a)).astype(int)
            if b > CUTOFF: break                                   # blind protocol: the stable/moving classification may only use pre-cutoff data
            if 40 <= gap <= 75 and b[5:7] in ("12", "01", "02"): out.append((a, b, gap)); break
    return out
if __name__ == "__main__":
    px, py = pix(*LAKE); print("lake pixel (x,y):", round(px), round(py))
    P = pairs(); print(len(P), "pairs:", [(a, b) for a, b, g in P][:12])
    acc = {}
    for a, b, g in P:
        t = track(load(a), load(b), patch=48, stride=24); t = t[t[:, 4] > 0.5]
        med = np.median(t[:, 2:4], axis=0)                     # remove global co-registration shift
        for x, y, dx, dy, c in t: acc.setdefault((int(x // 24), int(y // 24)), []).append(((dx - med[0]) * 10 / g, (dy - med[1]) * 10 / g))
    keys = sorted(k for k, v in acc.items() if len(v) >= 3)
    arr = np.array([[k[0] * 24 + 24, k[1] * 24 + 24, *np.median(acc[k], axis=0), len(acc[k]), np.std(np.array(acc[k]), axis=0).mean()] for k in keys])
    np.savez(f"{ROOT}/data/processed/velocity_winter.npz", xy=arr[:, :2], v=arr[:, 2:4], n=arr[:, 4], spread=arr[:, 5], lake_px=np.array([px, py]))
    sp = np.hypot(arr[:, 2], arr[:, 3]); print(len(arr), "cells; median speed m/day", np.median(sp).round(4), "(m/yr", (np.median(sp) * 365).round(1), ")")
    # grid within 3.5 km of the lake, 500 m cells, speed m/yr
    print("speed m/yr in 500 m cells around the lake (north up, west left); L = lake cell")
    for r in range(-7, 8):
        row = ""
        for q in range(-7, 8):
            m = (np.abs(arr[:, 0] - (px + q * 50)) < 25) & (np.abs(arr[:, 1] - (py + r * 50)) < 25)
            row += (" L" if q == 0 and r == 0 else "") + (f"{np.median(sp[m]) * 365:6.0f}" if m.sum() >= 1 and not (q == 0 and r == 0) else ("" if q == 0 and r == 0 else "     ."))
        print(row)
