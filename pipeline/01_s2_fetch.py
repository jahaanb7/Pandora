"""Fetch a cropped Sentinel-2 red-band (B04, 10 m) window around the moraine for selected clear dates.
Run order: 00_passes.py first (writes data/cache/s2_items.json), then this script. Run from the pipeline/ folder.
Usage: python 01_s2_fetch.py <max_cloud> <start> <end> [max_scenes]   -> data/raw/s2_<date>_<tile>.npz (uint16, gitignored). If more scenes qualify than max_scenes, they are thinned evenly in time."""
import sys, os, json, numpy as np, rasterio, certifi
from rasterio.windows import from_bounds
from rasterio.warp import transform_bounds
from common import *
os.environ.setdefault("CURL_CA_BUNDLE", certifi.where()); os.environ.setdefault("GDAL_HTTP_UNSAFESSL", "NO")
max_cloud, start, end = float(sys.argv[1]), sys.argv[2], sys.argv[3]; cap = int(sys.argv[4]) if len(sys.argv) > 4 else 999
BBOX = (88.13, 27.87, 88.26, 27.97)      # lon_min, lat_min, lon_max, lat_max (about 12.5 x 11 km around the lake and moraines)
items = [x for x in json.load(open(f"{CACHE}/s2_items.json")) if x["cloud"] <= max_cloud and start <= x["date"] <= end and x["red"]]
seen, out = set(), []
for x in items:                          # one scene per date, prefer lowest cloud
    if x["date"] in seen: continue
    seen.add(x["date"]); out.append(x)
if len(out) > cap: out = [out[i] for i in np.linspace(0, len(out) - 1, cap).astype(int)]
print(f"{len(out)} scenes to fetch")
for x in out:
    fn = f"{RAW}/s2_{x['date']}_{x['tile']}.npz"
    if os.path.exists(fn): continue
    try:
        with rasterio.open(x["red"]) as ds:
            b = transform_bounds("EPSG:4326", ds.crs, *BBOX); w = from_bounds(*b, transform=ds.transform)
            a = ds.read(1, window=w.round_offsets().round_lengths(), boundless=False)
            np.savez_compressed(fn, red=a.astype(np.uint16), transform=np.array(ds.window_transform(w.round_offsets()))[:6], crs=str(ds.crs), date=x["date"], cloud=x["cloud"])
            print("ok", x["date"], x["tile"], a.shape, "cloud", x["cloud"])
    except Exception as e: print("FAIL", x["date"], str(e)[:120])
