"""Export real Copernicus GLO-30 terrain for the viewer: 120 m overview of the whole tile N27 E088 and a 30 m crop (about 16 km) around the lake.
Input (gitignored): data/raw/N27E088.tif  (public AWS open data: copernicus-dem-30m). Output: viewer/data/terrain_{overview,crop}.bin (Int16 metres), lake_mask.bin (uint8), terrain_meta.json."""
import json, numpy as np, tifffile
from collections import deque
from common import *
a = tifffile.imread(f"{RAW}/N27E088.tif").astype(np.float32); s = 1 / 3600.0; M_LAT = 111320.0 * s
dx_m = 111320.0 * np.cos(np.radians(27.9)) * s                     # metres per pixel east-west at this latitude (about 27.4)
F = 4; h, w = (a.shape[0] // F) * F, (a.shape[1] // F) * F
ov = a[:h, :w].reshape(h // F, F, w // F, F).mean(axis=(1, 3))
r0 = int((28 - LAKE[0]) / s) - 260; c0 = int((LAKE[1] - 88) / s) - 290; R, C = 520, 580   # 30 m crop (about 15.9 km x 16.1 km)
cr = a[r0:r0 + R, c0:c0 + C]
# lake mask: flood fill of flat cells near 5195 m from the seed (same rule as video/lib.js)
gy, gx = np.gradient(cr, M_LAT, dx_m); slope = np.degrees(np.arctan(np.hypot(gx, gy)))
sr, sc = int((28 - LAKE[0]) / s) - r0, int((LAKE[1] - 88) / s) - c0
lakeZ = float(np.median(cr[sr - 3:sr + 4, sc - 3:sc + 4])); mask = np.zeros(cr.shape, np.uint8); dq = deque([(sr, sc)])
while dq:
    r, c = dq.popleft()
    if r < 0 or c < 0 or r >= R or c >= C or mask[r, c] or abs(cr[r, c] - lakeZ) > 10 or slope[r, c] > 4: continue
    mask[r, c] = 1; dq.extend([(r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)])
ov.round().astype("<i2").tofile(f"{VDATA}/terrain_overview.bin"); cr.round().astype("<i2").tofile(f"{VDATA}/terrain_crop.bin"); mask.tofile(f"{VDATA}/lake_mask.bin")
meta = {"overview": {"rows": ov.shape[0], "cols": ov.shape[1], "dx_m": dx_m * F, "dy_m": M_LAT * F, "lat0": 28.0, "lon0": 88.0},
        "crop": {"rows": R, "cols": C, "dx_m": dx_m, "dy_m": M_LAT, "tile_row0": r0, "tile_col0": c0, "ov_row0": r0 / F, "ov_col0": c0 / F},
        "lake": {"z": lakeZ, "lat": LAKE[0], "lon": LAKE[1], "cells": int(mask.sum()), "area_km2": round(float(mask.sum()) * dx_m * M_LAT / 1e6, 2)},
        "source": "Copernicus GLO-30 DEM, tile N27 E088 (AWS open data)"}
json.dump(meta, open(f"{VDATA}/terrain_meta.json", "w"), indent=1); print(json.dumps(meta["lake"]), ov.shape, cr.shape, "elev", int(a.min()), int(a.max()))
