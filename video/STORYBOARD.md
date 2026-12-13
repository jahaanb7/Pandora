# Pandora 2-minute video: 12 sketch-to-3d frames (white-paper marker look)
Status: STILLS ONLY (draw-on videos not rendered yet). Contact sheet: video/contact-sheet.png. Per-frame stills: video/out/fNN/stills/.
Terrain = real Copernicus GLO-30 DEM, tile N27 E088, crop about 7.2 x 7.2 km around South Lhonak Lake, vertical exaggeration 1.6x.
The DEM lake is about 0.91 km2 (the tile predates the lake's growth; published pre-event area is about 1.6 km2), so it shows the lake BEFORE the 2023 failure, not the flood-scarred valley.

| # | Time | What the frame shows | Narration beat | Real or illustrative |
|---|---|---|---|---|
| 1 | 0:00-0:10 | The valley block, lake, glacier snow on the peak | "October 2023. A lake at 5,200 m in Sikkim." | REAL terrain and lake outline (flood-filled from the DEM) |
| 2 | 0:10-0:20 | Close-up: slab tipping into the lake, wave rings | "14.7 million m3 of frozen moraine fell in; a 20 m wave." (cite Sattar, Science) | slab position, size and tilt ILLUSTRATIVE (not the surveyed site) |
| 3 | 0:20-0:30 | Two satellites, radar beams to the valley | "Satellites were overhead, but a radar returns every 12 days at best." | satellites schematic; beam geometry ILLUSTRATIVE |
| 4 | 0:30-0:40 | Radar blind spots: red layover, dark shadow | "Steep valleys hide slopes from radar. We computed what each pass cannot see." | REAL DEM geometry; local test only, ascending look 78 deg, incidence 39 deg (values from memory, verify) |
| 5 | 0:40-0:50 | Close-up: displacement arrows on the slope | "Optical tracking can see fast moraine motion." | arrows ILLUSTRATIVE until real displacement exists |
| 6 | 0:50-1:00 | Cloud of 70 possible slabs | "We run hundreds of possible valleys." (plan: 300) | ILLUSTRATIVE |
| 7 | 1:00-1:10 | Same cloud pruned to 9 | "Each real satellite pass removes the ones that disagree." | ILLUSTRATIVE |
| 8 | 1:10-1:20 | Probability heat map on the slopes | "And shows where it is likely to fail." | colours = infinite-slope prior on REAL slopes with made-up generic parameters, NOT calibrated; it highlights steep rock/ice faces, not the moraine. Replace with the real model output before showing |
| 9 | 1:20-1:30 | Timeline with a wall at the data cutoff, red flag at failure | "Blind test: the model sees data only up to 31 Dec 2021, then runs forward." | schematic |
| 10 | 1:30-1:40 | Three groups of bars (Pandora blue vs two baselines) | "Scored against simple baselines." | PLACEHOLDER: equal heights until real scores exist. Do not show unchanged |
| 11 | 1:40-1:52 | Flood path from the lake outlet down the valley, village markers | "The flood route follows the real terrain." | REAL spill route from the DEM (about 2 km inside the crop, sill about 4 m above lake level at 30 m resolution); village markers ILLUSTRATIVE |
| 12 | 1:52-2:00 | Ranked towers, one highlighted | "Weeks-ahead triage, not a siren. Next: Nepal's Imja Tsho." | PLACEHOLDER: staircase is rank order only, no values |

## Known weaknesses of this first pass (be honest in review)
- Frames 8, 10, 12 carry no real results yet; the video script must be rewritten after the validation numbers exist.
- Terrain is a 7 km crop; the real flood ran about 63 km, so frame 11 shows only the first 2 km. A longer shot needs more of the tile.
- The sketch shows a still scene; the final cut needs the draw-on videos (about 7 s each) plus voice-over and captions, then a real-render handoff only where real data exists.
- Layover/shadow uses a local slope test, not a full horizon test; label it "geometry check" not "radar simulation".

## Rebuild
tools/bake_terrain.py (DEM -> video/terrain-data.js), video/lib.js + video/frames.js (scenes), video/mNN.js (wrappers).
Render one frame: cd ~/.claude/skills/sketch-to-3d && node scripts/render.mjs --code <abs path>/video/m01.js --out <dir> --only stills --size 1920x1080 --az 25 --el 32 --fit 1.1 --no-circles
Video: same command without --only stills (add --hold 1).

## v2 (2026-12-13): 16-beat film, colour stills only
Live deck: https://claude.ai/artifact/GoBJeBDiCjzXjDGFuBnYMh (private). Page order = storyboard/s01..s16.jpg.
Beat -> source still: 1 a01, 2 f01, 3 f11, 4 f03, 5 f04, 6 n06 (monsoon cloud, new scene m13.js), 7 f05, 8 f06, 9 f07, 10 f08, 11 f09, 12 b12 (f09 close on flag), 13 f10, 14 b14 (f11 top-down), 15 b15 (f01 low), 16 n16 (calm lake + gauge, m14.js).
Result slots (must be replaced by real output): 9, 10, 12, 13, 14, 16. The sketch draw-on is about 6.9 s, longer than the 5-6 s beats: speed up about 1.3x.
