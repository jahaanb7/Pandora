"""Build all viewer data for one site from its config: terrain (overview + crop), lake mask, river path, settlements snapped to the path, flood run, and the public site.json.
Usage from the repo root: python pipeline/build_site.py south-lhonak
Config accepts tile or tiles (GLO-30 names in data/raw), plus an optional lon/lat path_geojson.
Output: viewer/data/sites/<id>/*  (committed, small)."""
import heapq, json, os, sys, numpy as np
sys.path.insert(0, "."); sys.path.insert(0, "pipeline")
from collections import deque
from sim import cascade as K
site_id = sys.argv[1]; cfg = json.load(open(f"sites/{site_id}/site.json")); OUT = f"viewer/data/sites/{site_id}"; os.makedirs(OUT, exist_ok=True)
from site_inputs import load_dem, reference_path, NODATA
tiles = cfg.get("tiles") or [cfg["tile"]]; tile = ", ".join(tiles)
a, lat0t, lon0t, north = load_dem(tiles); s = 1 / 3600.0; M_LAT = 111320.0 * s
LAT, LON = cfg["lake"]["lat"], cfg["lake"]["lon"]; dx_m = 111320.0 * np.cos(np.radians(LAT)) * s
def rc(lat, lon): return int(round((north - lat) / s)), int(round((lon - lon0t) / s))
# ---- terrain: downsampled overview and a 30 m crop around the source
F = cfg.get("overview_factor", 4); h, w = (a.shape[0] // F) * F, (a.shape[1] // F) * F; ov = a[:h, :w].reshape(h // F, F, w // F, F).mean(axis=(1, 3))
ov[(a[:h, :w] == NODATA).reshape(h // F, F, w // F, F).any(axis=(1, 3))] = NODATA
half = int(cfg.get("crop_half_km", 8.0) * 1000 / M_LAT); lr, lc = rc(LAT, LON); r0 = max(0, min(a.shape[0] - 2 * half, lr - half)); c0 = max(0, min(a.shape[1] - 2 * half, lc - half)); R = C = 2 * half
cr = a[r0:r0 + R, c0:c0 + C]; assert np.all(cr != NODATA), "crop crosses missing DEM data"; gy, gx = np.gradient(cr, M_LAT, dx_m); slope = np.degrees(np.arctan(np.hypot(gx, gy)))
sr, sc = lr - r0, lc - c0; lakeZ = float(np.median(cr[sr - 3:sr + 4, sc - 3:sc + 4])); mask = np.zeros(cr.shape, np.uint8); dq = deque([(sr, sc)])
while dq:
    r, c = dq.popleft()
    if r < 0 or c < 0 or r >= R or c >= C or mask[r, c] or abs(cr[r, c] - lakeZ) > 10 or slope[r, c] > 4: continue
    mask[r, c] = 1; dq.extend([(r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)])
ov.round().astype("<i2").tofile(f"{OUT}/terrain_overview.bin"); cr.round().astype("<i2").tofile(f"{OUT}/terrain_crop.bin"); mask.tofile(f"{OUT}/lake_mask.bin")
meta = {"overview": {"rows": ov.shape[0], "cols": ov.shape[1], "dx_m": dx_m * F, "dy_m": M_LAT * F, "lat0": north, "lon0": lon0t},
        "crop": {"rows": R, "cols": C, "dx_m": dx_m, "dy_m": M_LAT, "tile_row0": r0, "tile_col0": c0, "ov_row0": r0 / F, "ov_col0": c0 / F},
        "lake": {"z": lakeZ, "lat": LAT, "lon": LON, "cells": int(mask.sum()), "area_km2": round(float(mask.sum()) * dx_m * M_LAT / 1e6, 2)}, "source": f"Copernicus GLO-30 DEM, tile {tile} (AWS open data)"}
json.dump(meta, open(f"{OUT}/terrain_meta.json", "w"), indent=1); print("terrain", ov.shape, cr.shape, "lake", meta["lake"])
# ---- river path by priority flood on a 60 m min-pooled window
if cfg.get("path_geojson"):
    fp = reference_path(cfg["path_geojson"], a, north, lon0t, LAT)
    path_note = "Reference river centerline, resampled at 60 m; ground sampled from Copernicus GLO-30; see site sources for attribution; not a hydraulic result"
else:
    W = cfg["window"]; Fp = 2; wr0, wr1 = rc(W["lat_max"], 0)[0], rc(W["lat_min"], 0)[0]; wc0, wc1 = rc(0, W["lon_min"])[1], rc(0, W["lon_max"])[1]
    win = a[wr0:wr1, wc0:wc1]
    if np.any(win == NODATA): raise ValueError("routing window crosses missing DEM data; supply a covered path_geojson or more tiles")
    hh, ww = (win.shape[0] // Fp) * Fp, (win.shape[1] // Fp) * Fp; win = win[:hh, :ww].reshape(hh // Fp, Fp, ww // Fp, Fp).min(axis=(1, 3)); RR, CC = win.shape
    dxp = dx_m * Fp; dyp = M_LAT * Fp
    def ll(r, c): return north - (wr0 + r * Fp) * s, lon0t + (wc0 + c * Fp) * s
    fill = np.full((RR, CC), np.inf, np.float32); recv = np.full((RR, CC, 2), -1, np.int32); done = np.zeros((RR, CC), bool); pq = []
    for r in range(RR):
        for c in (0, CC - 1): fill[r, c] = win[r, c]; heapq.heappush(pq, (win[r, c], r, c))
    for c in range(CC):
        for r in (0, RR - 1): fill[r, c] = win[r, c]; heapq.heappush(pq, (win[r, c], r, c))
    N8 = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
    while pq:
        z, r, c = heapq.heappop(pq)
        if done[r, c]: continue
        done[r, c] = True
        for dr, dc in N8:
            rr, cc = r + dr, c + dc
            if 0 <= rr < RR and 0 <= cc < CC and not done[rr, cc] and fill[rr, cc] == np.inf:
                fill[rr, cc] = max(win[rr, cc], z + 1e-3); recv[rr, cc] = (r, c); heapq.heappush(pq, (fill[rr, cc], rr, cc))
    lr2 = int(((north - LAT) / s - wr0) / Fp); lc2 = int(((LON - lon0t) / s - wc0) / Fp); path = [(lr2, lc2)]; dist = [0.0]
    while True:
        r, c = path[-1]; nr, nc = recv[r, c]
        if nr < 0: break
        path.append((int(nr), int(nc))); dist.append(dist[-1] + np.hypot((nc - c) * dxp, (nr - r) * dyp) / 1000)
    fp = [{"lat": ll(r, c)[0], "lon": ll(r, c)[1], "z": float(win[r, c]), "d_km": d} for (r, c), d in zip(path, dist)]
    path_note = "priority-flood receiver chain on 60 m min-pooled Copernicus GLO-30; river route, not a hydraulic result"
json.dump({"path": fp, "note": path_note}, open(f"{OUT}/flowpath.json", "w"), separators=(",", ":")); print("flow path", len(fp), "cells,", round(fp[-1]["d_km"], 1), "km, ends z", round(fp[-1]["z"]))
# ---- flood run and viewer-coordinate export
tmp = f"{OUT}/_flowpath.json"; os.replace(f"{OUT}/flowpath.json", tmp); open(f"{OUT}/flowpath.json", "w").write(open(tmp).read())
p = K.load_path(tmp); os.remove(tmp); sc = cfg["scenario"]; base_w = K.defaults["width_m"]
X = (p["lon"] - lon0t) * 3600 * dx_m / 1000; Zk = (north - p["lat"]) * 3600 * M_LAT / 1000; stations = tuple(k for k in (10, 20, 30, 40, 50, 60, 70, 80, 100) if k * 1000 < p["x"][-1])
r = K.route(p, V_w=sc["V_w_Mm3"] * 1e6, T_s=sc["T_h"] * 3600, n=sc["n"], Cv=sc["Cv"], width=lambda z: base_w(z) * sc["wscale"], t_end_s=5 * 3600, snap_every_s=120, stations_km=stations)
frames = [{"t_min": round(t / 60, 1), "h": np.round(hh_, 2).tolist(), "Q": np.round(Q).astype(int).tolist()} for t, hh_, Q in r["snapshots"]]
json.dump({"assumptions": {**sc, "note": "stylised 1-D diffusive routing; width, roughness and bulking are assumptions; not validated"}, "path": {"x_km": np.round(X, 4).tolist(), "z_km": np.round(Zk, 4).tolist(), "ground_m": np.round(p["z"], 1).tolist(), "d_km": (p["x"] / 1000).round(3).tolist(), "lat": np.round(p["lat"], 5).tolist(), "lon": np.round(p["lon"], 5).tolist()},
           "stations": {"arrival_min": r["arrival_min"], "peak_Q_m3s": r["peak_Q_m3s"], "peak_h_m": r["peak_h_m"]}, "frames": frames, "mass_balance_rel_error": r["mass_balance_rel_error"]}, open(f"{OUT}/flood.json", "w"), separators=(",", ":"))
# ---- places snapped to the path
dk = p["x"] / 1000; places = []
for pl in cfg["places"]:
    if "snap_ground_m" in pl: k = int(np.argmax(p["z"] <= pl["snap_ground_m"])); off = None
    else: k = int(np.argmin(((p["lat"] - pl["lat"]) * 111) ** 2 + ((p["lon"] - pl["lon"]) * 111 * np.cos(np.radians(pl["lat"]))) ** 2)); off = round(float(np.hypot((p["lat"][k] - pl["lat"]) * 111, (p["lon"][k] - pl["lon"]) * 111 * np.cos(np.radians(pl["lat"])))), 2)
    if off is not None and off > 6.0: print("skip (more than 6 km from the path):", pl["name"], off); continue
    hs = [f["h"][k] for f in frames]; ts = [f["t_min"] for f in frames]; wet = [t for t, hv in zip(ts, hs) if hv >= 0.5]
    places.append({"name": pl["name"], "approx": pl.get("approx", False), "km": round(float(dk[k]), 1), "ground_m": round(float(p["z"][k])), "off_path_km": off, "cell": k, "arrival_min": wet[0] if wet else None, "peak_depth_m": round(max(hs), 1), "x_km": float(X[k]), "z_km": float(Zk[k]), "source": pl["source"]})
json.dump({"places": places, "note": "Modelled channel depth at the river path, not a map of flooded ground."}, open(f"{OUT}/places.json", "w"), indent=1)
# model-versus-record comparison
cmp_out = []
for cm in cfg.get("compare", []):
    m = cm["metric"]; km = cm["km"]; i = int(np.argmin(np.abs(dk - km))); val = None
    if m == "peak_Q_m3s": val = max(f["Q"][i] for f in frames)
    elif m == "arrival_min": wet = [f["t_min"] for f in frames if f["h"][i] >= 0.5]; val = wet[0] if wet else None
    elif m == "front_speed_m_s": wet = [f["t_min"] for f in frames if f["h"][i] >= 0.5]; val = (km * 1000) / (wet[0] * 60) if wet and wet[0] > 0 else None
    elif m == "inflow_Mm3": val = r["inflow_Mm3"]
    elif m.startswith("km_to_place:"): nm = m.split(":")[1]; val = next((q["km"] for q in places if q["name"] == nm), None)
    inside = None if val is None else bool(cm["observed_low"] * 0.8 <= val <= cm["observed_high"] * 1.2)
    cmp_out.append({**cm, "modelled": None if val is None else round(float(val), 1), "within_20pct_of_range": inside})
    print("  compare:", cm["label"], "-> modelled", None if val is None else round(float(val), 1), cm["unit"], "| observed", cm["observed_low"], "-", cm["observed_high"], "| ok" if inside else "| outside" if inside is False else "")
pub = {k: cfg[k] for k in ("id", "name", "region", "range", "lake", "event", "scenario", "observed", "problem", "short", "kicker", "title", "lede", "story", "hindcast", "stats", "facts") if k in cfg}; pub["compare"] = cmp_out; pub["path_km"] = round(float(dk[-1]), 1); json.dump(pub, open(f"{OUT}/site.json", "w"), indent=1)
idx = sorted(d for d in os.listdir("viewer/data/sites") if os.path.isdir(f"viewer/data/sites/{d}")); json.dump({"sites": idx}, open("viewer/data/sites/index.json", "w"))
for q in places: print(f"  {q['name']:11s} km {q['km']:6.1f}  z {q['ground_m']:5d} m  off-path {q['off_path_km']}  arrives {q['arrival_min']} min  peak depth {q['peak_depth_m']} m")
print("path length", round(float(dk[-1]), 1), "km; stations", stations)
