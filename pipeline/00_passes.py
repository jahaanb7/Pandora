"""G0: real satellite pass catalogue over South Lhonak, Oct 2016 to the failure. Writes viewer/data/passes.json and data/cache/s2_items.json."""
import json, collections
from common import *
s1, s2 = [], []
for w in month_windows(2016, 10, 2023, 10):
    for f in stac("sentinel-1-grd", w):
        p = f["properties"]; s1.append({"date": p["datetime"][:10], "platform": p.get("platform"), "orbit_state": p.get("sat:orbit_state"), "rel_orbit": p.get("sat:relative_orbit"), "footprint": f["geometry"]["coordinates"][0]})
    for f in stac("sentinel-2-l2a", w):
        p = f["properties"]
        s2.append({"date": p["datetime"][:10], "cloud": round(p.get("eo:cloud_cover", 100), 1), "id": f["id"], "tile": p.get("grid:code"), "red": f["assets"].get("red", {}).get("href"), "epsg": p.get("proj:code") or p.get("proj:epsg"), "footprint": f["geometry"]["coordinates"][0]})
s1.sort(key=lambda x: x["date"]); s2.sort(key=lambda x: x["date"])
json.dump({"failure": FAILURE, "cutoff": CUTOFF, "s1": s1, "s2_clear": [{k: v for k, v in x.items() if k not in ("red", "id")} for x in s2 if x["cloud"] < 30]}, open(f"{VDATA}/passes.json", "w"), separators=(",", ":"))
json.dump(s2, open(f"{CACHE}/s2_items.json", "w"))
by = collections.Counter((x["platform"], x["orbit_state"], x["rel_orbit"]) for x in s1)
print("S1 scenes:", len(s1), dict(by)); print("S2 scenes:", len(s2), "clear(<30%):", sum(x["cloud"] < 30 for x in s2))
blind = [x for x in s1 if CUTOFF < x["date"] <= FAILURE]; print("S1 in blind window (after cutoff):", len(blind), collections.Counter(x["platform"] for x in blind))
