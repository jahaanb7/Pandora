"""Export viewer data: flood animation frames from sim/cascade (Sattar 14.7 Mm3 trigger case: V_w = 50 Mm3 over 1.5 h, declared assumptions) and the blind results, in viewer coordinates (km).
Run from the repo root: python pipeline/10_export_viewer.py"""
import json, sys, numpy as np
sys.path.insert(0, ".")
from sim import cascade as K
meta = json.load(open("viewer/data/terrain_meta.json")); C = meta["crop"]
p = K.load_path("data/processed/flowpath.json"); X = (p["lon"] - 88) * 3600 * C["dx_m"] / 1000; Zk = (28 - p["lat"]) * 3600 * C["dy_m"] / 1000
r = K.route(p, V_w=50e6, T_s=5400, t_end_s=4 * 3600, snap_every_s=120, stations_km=(10, 20, 30, 40, 50, 60, 70))
frames = [{"t_min": round(t / 60, 1), "h": np.round(h, 2).tolist(), "Q": np.round(Q).astype(int).tolist()} for t, h, Q in r["snapshots"]]
out = {"assumptions": {"V_w_Mm3": 50, "T_h": 1.5, "manning_n": 0.07, "bulking_Cv": 0.4, "note": "stylised 1-D diffusive routing; width, roughness and bulking are assumptions; not validated against the published flood"},
       "path": {"x_km": np.round(X, 4).tolist(), "z_km": np.round(Zk, 4).tolist(), "ground_m": np.round(p["z"], 1).tolist(), "d_km": (p["x"] / 1000).round(3).tolist()},
       "stations": {"arrival_min": r["arrival_min"], "peak_Q_m3s": r["peak_Q_m3s"], "peak_h_m": r["peak_h_m"]}, "frames": frames, "mass_balance_rel_error": r["mass_balance_rel_error"]}
json.dump(out, open("viewer/data/flood.json", "w"), separators=(",", ":")); b = json.load(open("data/processed/blind_results.json")); json.dump(b, open("viewer/data/blind_results.json", "w"), separators=(",", ":"))
import shutil; shutil.copy("data/processed/weather.json", "viewer/data/weather.json")
print(len(frames), "frames,", len(p["x"]), "cells; arrival at 70 km", r["arrival_min"][70], "min")
