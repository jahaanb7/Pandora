"""Settlement markers for the viewer, snapped to the modelled river path. Run from the repo root after 10_export_viewer.py.
Lachen: coordinates and elevation from the Open-Meteo geocoder (27.7304 N, 88.55 E, 2691 m); the path passes within a few km at about the same height.
Chungthang: no geocoder entry found; placed at the path point where ground first drops below 1790 m (about 1,790 m is from memory, UNVERIFIED), so it is labelled approximate."""
import json, numpy as np
fp = json.load(open("data/processed/flowpath.json"))["path"]; fl = json.load(open("viewer/data/flood.json"))
lat = np.array([q["lat"] for q in fp]); lon = np.array([q["lon"] for q in fp]); z = np.array([q["z"] for q in fp]); dkm = np.array([q["d_km"] for q in fp])
d_model = np.array(fl["path"]["d_km"])
def snap(lat0, lon0): k = np.argmin(((lat - lat0) * 111) ** 2 + ((lon - lon0) * 111 * np.cos(np.radians(27.7))) ** 2); return k, float(np.sqrt(((lat[k] - lat0) * 111) ** 2 + ((lon[k] - lon0) * 98) ** 2))
places = []
k, off = snap(27.7304, 88.5500); places.append(dict(name="Lachen", approx=False, km=float(dkm[k]), ground_m=float(z[k]), off_path_km=round(off, 2), source="Open-Meteo geocoder"))
k = int(np.argmax(z <= 1790)); places.append(dict(name="Chungthang", approx=True, km=float(dkm[k]), ground_m=float(z[k]), off_path_km=None, source="approximate, from memory"))
for p in places:
    i = int(np.argmin(np.abs(d_model - p["km"]))); p["cell"] = i
    h = [f["h"][i] for f in fl["frames"]]; t = [f["t_min"] for f in fl["frames"]]
    wet = [tt for tt, hh in zip(t, h) if hh >= 0.5]; p["arrival_min"] = wet[0] if wet else None; p["peak_depth_m"] = round(max(h), 1)
    p["x_km"] = fl["path"]["x_km"][i]; p["z_km"] = fl["path"]["z_km"][i]
json.dump({"places": places, "note": "Modelled channel depth at the river path, not a map of flooded ground. The flood model is one-dimensional and unvalidated."}, open("viewer/data/places.json", "w"), indent=1)
for p in places: print(p["name"], f"km {p['km']:.1f}", f"z {p['ground_m']:.0f} m", "arrives", p["arrival_min"], "min", "peak depth", p["peak_depth_m"], "m", "off-path", p["off_path_km"])
