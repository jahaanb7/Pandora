# Build plan: viewer v1 (planned by Claude, built by Codex, reviewed by Claude)

Goal: one static web page, no framework, that shows the case end to end: real terrain, satellite passes, the blind forecast result, and the flood. Honest labels on every modelled element.

## Division of work
- Claude: plan, data contracts, review, tests, commits.
- Codex: all viewer code (`viewer/main.js`, `viewer/index.html`, `viewer/ui/*`, `viewer/models/*`). It never runs git.

## Data contracts (all already in `viewer/data/`)
- `terrain_*.bin`, `terrain_meta.json`, `lake_mask.bin`: terrain (already used in `main.js`).
- `flood.json`: `path.{x_km,z_km,ground_m,d_km}` per cell (viewer km coordinates, same frame as the terrain); `frames[i] = {t_min, h (m, per cell), Q (m3/s, per cell)}` every 2 minutes for 240 minutes; `stations.{arrival_min,peak_Q_m3s,peak_h_m}` keyed by km along the river; `assumptions`.
- `blind_results.json`: `results[] = {issue, hit_window, p_filter, p_prior, p_invvel, p_threshold}`, `summary`.
- `passes.json`: Sentinel-1 and Sentinel-2 acquisition dates.
- `weather.json`: daily temperature, precipitation, from 2016-10-01.

## Screens and behaviour
1. Header strip: title, one-line status, a link to the repo README. Plain dark engineering look, no gradients, no emoji.
2. Scene: terrain and lake (existing), Sentinel-1 satellite and swath (existing, enlarge so it reads), flood front along the river path from `flood.json` driven by the timeline.
3. Bottom timeline: play/pause, scrubber 0 to 240 min, speed 1x/4x/16x. Shows clock, front position in km, discharge at the front.
4. Right panel "Blind forecast": canvas chart of `p_filter` and `p_prior` over issue dates with a marker at 2023-10-03; text "No warning issued" computed from the data, with the false-alarm count. No claim beyond what `summary` says.
5. Stations: labels at 10, 20, 30, 40, 50, 60, 70 km with arrival minute and peak discharge from `stations`.
6. Camera presets: Lake, Valley (whole river path), Follow flood. Smooth eased transitions.
7. Footer note, always visible: "Flood is a stylised 1-D model with assumed channel width, roughness and bulking; not validated. Satellite size is exaggerated."

## Acceptance checks (Claude runs these)
- `node viewer/models/check.mjs` passes.
- `node viewer/test/shot.mjs out.png` reports `errors: none`.
- New `viewer/test/check_data.mjs` (Codex writes it): loads the four JSON files and asserts array lengths match (cells per frame equal path length) and that the flood front reaches 70 km before 240 min.
- Visual check: Claude looks at one screenshot per screen state.

## Order
1. Flood ribbon plus timeline (this task).
2. Forecast panel and stations.
3. Camera presets and polish.
Then: a second pass for the user's artistic direction.
