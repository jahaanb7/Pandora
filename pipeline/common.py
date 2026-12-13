"""Shared helpers. Run scripts with the project venv python (numpy scipy tifffile imagecodecs rasterio certifi)."""
import json, os, subprocess, calendar
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, CACHE, VDATA = (os.path.join(ROOT, p) for p in ("data/raw", "data/cache", "viewer/data"))
for d in (RAW, CACHE, VDATA): os.makedirs(d, exist_ok=True)
LAKE = (27.9127, 88.1968)           # lat, lon of the flat lake patch found in the Copernicus DEM
CUTOFF = "2021-12-31"               # blind-test data cutoff, fixed in PLAN.md section 5 before any run
FAILURE = "2023-10-03"              # failure date (Sattar et al., Science 387)
STAC = "https://earth-search.aws.element84.com/v1/search"

def stac(collection, dt, point=LAKE, limit=200):
    """POST a STAC search with curl (uses the system certificates; the bundled python has none)."""
    body = json.dumps({"collections": [collection], "intersects": {"type": "Point", "coordinates": [point[1], point[0]]}, "datetime": dt, "limit": limit})
    r = subprocess.run(["curl", "-s", "--max-time", "60", "-X", "POST", STAC, "-H", "Content-Type: application/json", "-d", body], capture_output=True, text=True)
    try: return json.loads(r.stdout).get("features", [])
    except Exception: raise RuntimeError(f"STAC query failed for {collection} {dt}: {r.stdout[:200]}")

def month_windows(y0, m0, y1, m1):
    y, m = y0, m0
    while (y, m) <= (y1, m1):
        yield f"{y}-{m:02d}-01T00:00:00Z/{y}-{m:02d}-{calendar.monthrange(y, m)[1]}T23:59:59Z"
        m += 1
        if m == 13: y, m = y + 1, 1
