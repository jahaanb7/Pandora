"""Daily weather at the lake, 2016-10-01 to 2023-10-02, from the Open-Meteo archive API (ERA5-based reanalysis, no key; CC BY 4.0, free for non-commercial use: cite Open-Meteo and ERA5).
Writes data/processed/weather.json (committed, small). Run from pipeline/."""
import json, subprocess, os
from common import *
url = ("https://archive-api.open-meteo.com/v1/archive?latitude=27.9127&longitude=88.1968&start_date=2016-10-01&end_date=2023-10-02"
       "&daily=temperature_2m_mean,precipitation_sum,snowfall_sum&timezone=UTC")
d = json.loads(subprocess.run(["curl", "-s", "--max-time", "60", url], capture_output=True, text=True).stdout)
os.makedirs(f"{ROOT}/data/processed", exist_ok=True)
out = {"source": "Open-Meteo archive API (ERA5 reanalysis)", "grid_lat": d["latitude"], "grid_lon": d["longitude"], "grid_elevation_m": d["elevation"], "start": d["daily"]["time"][0],
       "temp_c": d["daily"]["temperature_2m_mean"], "precip_mm": d["daily"]["precipitation_sum"], "snowfall_cm": d["daily"]["snowfall_sum"]}
json.dump(out, open(f"{ROOT}/data/processed/weather.json", "w"), separators=(",", ":")); print(len(out["temp_c"]), "days; grid elevation", out["grid_elevation_m"], "m")
