# Pandora v2: a scored, blind-hindcast forecaster for a Himalayan glacier-lake failure

Status: DESIGNED only. Nothing built or tested. Revised after an adversarial review (CRITIQUE.md).
Tags: [SRC] read in a source this session (abstract or page); [SUM] seen only in a search summary;
[MEM] from my memory; [?] unverified, check in hour 0. Untagged = treat as [?].

## 1. Pitch and claims (narrowed)
One line: a physics-prior particle filter turns real satellite motion into dated failure probabilities for South Lhonak
Lake, scored blind against the 3 Oct 2023 failure and against simple baselines, with the downstream flood checked to order of magnitude.
We claim: a retrospective, one-event, optical-led, scored test, with baselines and false-alarm windows, plus a consistency panel for Imja (Nepal).
We do NOT claim: prediction of disasters; that one event proves skill; that InSAR saw the warning; applicability to hanging-glacier
avalanches; that nobody has done any part of this. It is weeks-ahead triage, not a siren.
If the data gate (section 8, hour 4) fails, we publish the negative result and say so in the video.

## 2. Sites
- PRIMARY, South Lhonak, Sikkim (India, not Nepal; say so). Failure 3 Oct 2023: 14.7 Mm3 frozen lateral moraine collapsed into the lake,
  ~20 m wave, ~50 Mm3 drained, ~270 Mm3 sediment eroded [SRC: Sattar et al., Science 387, eads2659, abstract]. Teesta-III destroyed
  ~63 km downstream [SRC EGU25-768 abstract; 1,200 MW from the PDF only].
  Published trigger volumes DISAGREE: Mohanty et al. (Sci Rep) give ~38.3 Mm3 landslide debris plus ~7 Mm3 glacier calving [SRC abstract]; fatalities
  also differ by source (24 vs 55); quote none without naming the source.
  Moraine motion: reported >15 m/yr 2016-2023 [SUM, unverified]. No bathymetry or buried-ice survey found [?].
- SECONDARY, Imja Tsho (Nepal): static CONSISTENCY PANEL ONLY. Uses published numbers, no new processing: dam ERT buried ice 0-20 m deep, uneven
  [SRC, Dahal et al. 2018]; ~90 cm subsidence of a 0.3 km2 dam area over 7 yr [SRC, Brencher et al., Cryosphere 20, 67, 2026]. GPR thickness
  ">200 m" and bathymetry years 1992/2002/2012 are [SUM], unverified. Imja has not failed, so it is NOT a false-alarm control.
- DROPPED: Bhote Koshi 2026 (ice-rock avalanche per the NISAR preprint title and news summaries; not a lake outburst; ICIMOD page not opened [?]).

## 3. Data inventory (hour 0 must output a table: site, sensor, track/frame, acquisitions per year, usable coverage on the moraine)
| Need | Source | Status |
|---|---|---|
| Terrain | Copernicus GLO-30 DEM | [MEM] open; confirm tile |
| Fast moraine motion (PRIMARY) | Sentinel-2 (and Landsat) offset/feature tracking, our own processing | imagery open [MEM]; a published study used it on this moraine [SRC EGU25-11100]; monsoon cloud gaps [?] |
| Slow-zone motion | Sentinel-1 InSAR via ASF HyP3 (free Earthdata login) or COMET-LiCSAR interferograms | LiCSAR interferograms exist from 2016 [SRC]; the 100 m velocity product may not cover Sikkim or Khumbu (critic: 96-108E) [?]; plan on our own time series |
| Sentinel-1 cadence | ASF search over both sites | after Sentinel-1B ended (2021-22) [MEM] 2022-23 is Sentinel-1A alone, 12-day at best; 6-day mode not assumed for the Himalaya [?] |
| Lake area/volume | Published series; own water mask | published series conflict (1.63 vs 1.66 km2 pre-event): pick one and cite [SUM] |
| Weather | ERA5-Land (about 9 km) preferred over ERA5 (about 31 km); needs lapse-rate downscaling | [?] free CDS account; queue time unknown |
| Glacier ice thickness | Farinotti 2019 (ETH), Millan 2022 (Theia 50 m) | exist [SRC]; used ONLY for the glacier feeding the lake and calving front; products disagree, HMA volume up to 35% [SUM] |
| Buried ice in the moraine | none | FREE PARAMETER with a broad prior; no product measures it |
| ITS_LIVE velocity | NASA | exists, may miss fast moraine motion [SUM]; not relied on |
| Ground sensors | public gauges | [?] likely none; never invent data |
| Cascade truth | Sattar 2025 + EGU25-768 | order-of-magnitude comparison only |
### 3A. Findings from my own STAC queries (2026-12-13; AWS Earth Search, anonymous; point 27.9127N 88.1968E; archive may be incomplete)
- Sentinel-1 GRD, 1 Jan 2022 to 2 Oct 2023: 105 scenes, ALL Sentinel-1A, two tracks only: ascending relative orbit 12 (55 scenes) and descending relative orbit 48 (50 scenes).
  About 4-6 scenes per month in total, so each track repeats about every 12 days; no 6-day data in the blind window. SAR keeps flowing through the monsoon.
- Sentinel-2 L2A: about 11-15 scenes per month (overlapping tiles), but scenes with scene-level cloud under 30 percent were 0 in May-Aug 2022 and Jun-Aug 2023 (1 in Sep 2023, dated 6 Sep, 29 percent).
  Cloud is scene-level, not over the lake; real usable counts are lower. Clear winter months give 5-11. After the failure there are many clear scenes from early Nov 2023.
- Consequence: optical offset tracking works Oct-May; during Jun-Sep only radar sees the moraine. The model must hand off between sensors and must not claim optical lead time in the monsoon.
- CHECKED against NASA ASF (authoritative, SLC products; 2026-12-13): 406 Sentinel-1 scenes over the lake, 2016-10 to 2023-10-02: Sentinel-1A descending track 48 (194), Sentinel-1A ascending track 12 (205),
  Sentinel-1B only 7 scenes in total. So the whole record is 12-day repeat per track, no 6-day data, and the blind window (after 2021-12-31) holds 100 Sentinel-1A scenes. AWS mirror matched (410 GRD).
  Scripts: pipeline/00_passes.py; Sentinel-2: 1339 scenes in the same period, 248 under 30 percent scene cloud.
### 3B. Detectability budget (MEASURED, pipeline/02_offset_noise.py, real Sentinel-2 red band, Nov 2020 pairs, 10 m pixels, 64 px patches)
Robust per-patch noise sigma (spread of tracked shifts after removing the median shift; includes real glacier motion and terrain effects, so an upper bound): 0.06 to 0.19 px (0.6 to 1.9 m) for baselines of 3 to 20 days, about 1280 patches per pair.
Reported moraine speed >15 m/yr [SUM, unverified] equals only 0.012 to 0.082 px over those baselines: far below the per-patch noise. Longer baselines help: 3 months is about 0.37 px (SNR about 2.6 per patch), 6 months about 0.74 px (SNR about 5).
Averaging many patches over the moraine zone should help, but errors are spatially correlated, so do not assume a square-root gain; measure it.
UPDATE 2026-12-13 (pipeline/05 to 08, real data, blind-safe: classification uses pre-2022 pairs only):
- Registration works: 168 held-out stable cells, tracked directly against one fixed winter reference, give bias 0.04 / -0.32 m (dx / dy) and robust sigma 0.26 / 0.39 m, worst case 1.6 m, over 104 winter scenes (2019-12 to 2023-04). That is the real optical noise floor: about 0.3-0.4 m, i.e. 0.03-0.04 px.
- An earlier chained-sum version (pipeline/06) failed its own stable-box test (control drifted 43 m in 5 years); it was replaced by 07 and should not be used.
- Moving-ground test (pipeline/08): 81 of 2284 cells show the same direction above 10 m/yr in two separate winters, but chance alone predicts about 90 (noise is about 8-10 m/yr per 240 m cell over a 40-75 day baseline). So no part of the moraine is resolved as moving from winter optical pairs of this length.
- My guessed zone boxes (north glacier, west moraine, south frontal) are not usable: two had too few patches after masking the lake, and the third fits -0.5 m/yr. Do not describe them as surveyed zones.
- Consequence for the blind test: unless longer baselines or InSAR show a trend, the filter is driven by weather and priors, and "filter is close to prior-only" is the honest outcome. Report it, do not tune it away.
Conclusion (state it in the demo): optical tracking can resolve seasonal acceleration over baselines of months; it cannot give day- or week-scale warning at 15 m/yr. Lead-time claims must be measured, not assumed.
Pre-work rule: confirm what the hackathon allows to be downloaded or coded beforehand.

## 4. Method
World model (reduced; stylised stability model, not validated glaciology). State: lake volume/level, lateral-moraine slope strength (frozen to thawed,
rain-primed), glacier-front calving (a stochastic term, because two papers disagree on the trigger), dam crest condition. Parameters drawn per member:
buried-ice fraction, melt factor, friction, calving rate. Forcing: ERA5-Land temperature and rain, downscaled.
Observation operators (geometry only, no radar echo simulation): project model motion into each sensor's line of sight; mask layover/shadow from the DEM;
map to optical displacement and lake area. Per-sensor noise from published values.
Assimilation: particle filter that is built not to collapse: Student-t likelihood (outlier-robust), likelihood tempering or a Liu-West kernel for static
parameters, 300+ members, report effective sample size each step. Include a "did the data teach us anything" panel: posterior vs prior width per
parameter, and a list of parameters we say are NOT identifiable (melt factor, ice content and friction trade off).
Where (geospatial layer, per DEM cell, 2.5D): infinite-slope factor of safety FS = [c + (g*z*cos^2(b) - u) * tan(phi)] / (g*z*sin(b)*cos(b)),
with slope b from the DEM, cohesion c falling as ice-cemented material warms (temperature index), pore pressure u rising with rain, depth z and
phi as ensemble parameters. P(fail) per cell = weighted share of members with FS < 1. Output: a probability map draped on the 3D terrain.
This is a standard textbook stability model [MEM], a stylised one, and unvalidated at this site. Not included: full 3D flow of the moving mass.
Stretch only: depth-averaged runout of the collapsed slab over the DEM (Voellmy-type) if ahead of schedule at hour 9.
Cascade: scaling-law wave, overtopping, 1D routing along the river path with ONE bulking factor for sediment (flood carried ~270 Mm3 sediment vs ~50 Mm3 water);
the factor is declared as fitted. Claim only order of magnitude for peak and arrival, and only if a published arrival time is found [?].

## 5. Validation protocol (write every blank before any run; no edits after seeing 2022-23 output)
1. Cutoff: model structure and priors fixed using information up to 31 Dec 2021 (proposed; user to confirm). Blind window: 2022 to 2 Oct 2023.
2. Leakage list (what post-event knowledge enters the model): the existence of a lateral-moraine collapse mode and a calving term (from
   Sattar and Mohanty). Two runs shown side by side: INFORMED prior (uses that structure) and IGNORANCE prior (broad, generic slope-failure modes).
3. Baselines (skill means beating these): (a) prior-only P(failure), no observations; (b) inverse-velocity forecast (Fukuzono 1985; Carla 2017; Intrieri and Gigli 2016)
   on the optical displacement series; (c) simple acceleration threshold. If we cannot beat them we say so.
4. Scoring, thresholds and windows fixed now: forecast monthly (and at every new acquisition) from Jan 2017 to Sep 2023; target P(failure within 30 d);
   alarm levels 10, 25 and 50 percent; metrics: first-crossing date for each level, log score relative to prior-only, and a count of crossings in windows
   where nothing happened, with confidence intervals. Reliability diagram only as "illustrative".
5. False-alarm evidence: the many-window test on South Lhonak itself (about 80 monthly windows before failure) plus lookalike lakes (ice-rich lateral moraine,
   fast motion) if data exist; give lake-months, and say a rate cannot be measured from 1 to 3 lakes.
6. Cascade: order-of-magnitude comparison with published drained volume, wave height, arrival at Teesta-III; bulking factor flagged as fitted.
7. Ablations: each data source removed, 20+ random seeds, show spread; present as sensitivity, not a finding.
8. Imja panel: model-implied dam subsidence vs published ~90 cm in 7 yr (consistency only).
9. Acquisition table for the blind window (count usable optical and SAR dates per month) is shown on the scorecard, because cadence limits any lead time.

## 6. What exists and the gap (about 40 searches across the session, not exhaustive)
- Kahn et al. 2026 (arXiv 2608.12422) [SRC]: free satellite data, data-driven, susceptibility plus timing; a 3-rule tree matched deep learning; mentions radar
  interferometry of dams and a ranked Nepal watchlist. It is closer to us than we first thought: read it and state the difference (they classify; we run a physics prior
  with assimilation and a scored hindcast).
- Retrospective South Lhonak studies (SBAS-InSAR, Sentinel-2 tracking, Mohanty, Sattar) [SRC/SUM]; Fischer et al. 2021 Bayesian regional susceptibility [SUM];
  Bayesian dam-break peak-discharge model [SUM]; particle-filter assimilation exists for floods and glaciers but not GLOF stability [SUM]; inverse-velocity is the standard slope-failure
  forecaster, none found for moraines [SUM].
- Allowed phrasing: "we found no prior work that scores a physics-prior, assimilating forecaster blind against a GLOF with baselines and false-alarm windows."
  Drop it if a judge produces one.

## 7. Real vs derived vs modelled (state on screen)
REAL: DEM, imagery, ERA5-Land, published event numbers. DERIVED BY US: displacement series, lake area (processing choices exist). MODELLED: moraine strength,
buried ice, calving, cascade. No synthetic radar is used as evidence.

## 8. 12-hour build plan (2-3 people from zero; each task has an acceptance test; gates stop bad work early)
Roles (if 2 people: B also takes C's video editing; if 3: as below). A = data and motion. B = model, filter, scoring, cascade. C = 3D app and video.
Everyone uses Claude Code; modules talk only through the files in section 14.2, so no one waits on another's code.

### Hour 0-1: setup and gate G0 (all)
- A: Python venv (numpy, scipy, tifffile, rasterio if it installs; check disk first, about 2.6 GB free). Test Earthdata login with one search. Run section 3A queries again and save passes.json (date, platform, orbit, footprint from the STAC items).
  Compute the 3B detectability table (signal per baseline vs assumed correlation noise). Pick moraine zones from the DEM + Sattar figures.
- B: freeze JSON schemas (14.2); write section 5 blanks into the repo (cutoff, windows, thresholds, leakage list) BEFORE any run; skeleton model + filter with a unit test on synthetic data.
- C: static app scaffold, three.js vendored (no CDN, works offline), loads terrain-data from the DEM, orbit camera at 60 fps.
- G0 passes if: the data table is filled and detectability shows a plausible baseline length. If not, switch to the negative-result story now and tell the user.
### Hour 1-4: build the core in parallel
- A: download only cropped windows (about 20 km square) of clear Sentinel-2 scenes (store uint16 compressed; delete raw); co-register on stable rock; implement FFT phase-correlation offset tracking (patch-wise, sub-pixel);
  validate on a synthetic known shift (0.5 px recovered within 0.1 px); produce disp_series.json for 3 zones (west lateral moraine, frontal moraine, glacier front) with sigma. Submit HyP3 jobs for both S1 tracks early (queue time) [?].
- B: world model: per-cell infinite-slope stability grid (cohesion falls with warming, pore pressure with rain), lake water balance, glacier-front calving term; ensemble sampler (300); observation operator (LOS projection + shadow mask, pixel-offset predictor);
  Student-t tempered particle filter with ESS; baselines (prior-only, inverse-velocity, acceleration threshold). Test: identical-twin (hidden truth member) recovers the truth.
- C: terrain pipeline: 90 m overview mesh (whole N27E088 tile, about 1.4 M vertices) and 30 m crop mesh (about 15 km square) with LOD; baked hillshade; Sentinel-2 true-colour drape (pre-event and post-event) with a before/after slider; water shader; sun and haze; pass markers from passes.json; timeline UI.
- G1 at hour 4: disp_series.json exists with signal above noise on at least one zone, else negative-result path; B's identical-twin test passes; C's terrain at 60 fps.
### Hour 4-7: run the science, render the results
- A: lake-area series (water index) and S1 products; assemble obs.json; start README data table and attributions.
- B: blind hindcast (informed and ignorance priors), monthly windows Jan 2017 to Sep 2023 for false-alarm counts, ablations (20 seeds), ESS and identifiability panel -> forecast.json, pmap.bin, ess.json, checks.json.
- C: probability-map layer from pmap.bin; ensemble view; forecast panel with cutoff marker; sensor toggles; camera director v1 (keyframed paths JSON).
### Hour 7-9: cascade and polish
- B: cascade: impact wave from slab volume (scaling law; verify formula before using [?]) -> overtopping of the lowest sill -> hydrograph -> 1D diffusive routing along the real spill path to Chungthang (about 63 km; Chungthang is inside tile N27E088, coordinates to verify [?]) -> HAND inundation per time frame -> flood.bin;
  one declared bulking factor; compare drained volume, wave height and arrival with published figures (order of magnitude only).
- C: flood animation from flood.bin (depth texture per frame), wave rings in the lake, Teesta-III marker, camera paths for the video, loading under 3 s.
- A: Imja static panel from published numbers; verify every number and link on screen; finish README.
- G2 at hour 9: every number in checks.json exists (good or bad); FREEZE features after this gate.
### Hour 9-12: integrate, record, ship
- 9-10: all run the full demo path three times end to end; fix only bugs; performance pass (target 60 fps on the M1, 16 GB).
- 10-11: C records the 3D app at 60 fps (two takes) with the camera paths; intro/transition cards made with sketch-to-3d (deliver only colour.png stills, as the user asked); A and B write the script from the real numbers.
- 11-12: edit with ffmpeg, voice-over, captions, export 2:00 mp4; README, submission text, final check that nothing on screen is a placeholder. Buffer 30 min.
Cut order if behind: Imja panel, ablation breadth, before/after imagery slider, wave rings, extra camera paths. Never cut: blind scorecard, baselines, honest limits slide.
## 9. Two-minute video (write the script AFTER section 5 results exist; this is the shape)
0:00-0:12 Oct 2023, Teesta-III destroyed, one sourced fact. 0:12-0:30 Problem: motion was visible in hindsight in optical tracking; nobody scored a forecast on it.
0:30-0:55 Real terrain, satellite tracks and blind zones. 0:55-1:25 Particles pruned by each real acquisition; probability curve; "data cutoff, outcome hidden", then the date.
1:25-1:40 Scorecard: lead time vs baselines, false-alarm windows, what removing a satellite does. 1:40-1:55 Flood down the Teesta valley, order-of-magnitude vs published.
1:55-2:00 Imja panel; "weeks-ahead triage, not a siren". Ship the scorecard before the visuals. Voice-over last, captions, 60 fps.

## 10. Judge view
New? / Real? / Works? (baselines, blind, false-alarm windows) / Impact? / Demo? / Honest? (n=1, India, optical-led, approximate physics).
Expected attacks and answers: "one event" (agreed; windows, baselines, seeds); "tuned afterwards" (section 5 written first); "post-event knowledge leaked" (leakage list, ignorance prior);
"why not inverse-velocity?" (it is baseline b); "InSAR cannot see this" (agreed; optical is primary).

## 11. Decisions (user, 2026-12-13)
- Best-in-class target: the 3D VISUAL WORLD (real terrain, probability map, flood). Judges are TECHNICAL, so the blind scorecard (section 5) must still be solid; it is not optional.
- Team: 2-3 people, starting from ZERO inside the 12 hours (no pre-built data or code). Earthdata login created.
- Accepted: cutoff 31 Dec 2021; sketch style white-paper marker.
- Quality bar (replaces "toy quality"): ship fewer things, finished. Must-haves: real terrain + lake, one real displacement series, filter with ESS panel, blind hindcast with baselines,
  3D probability map from the real model, one flood path, polished 2-min video. Cut instead of half-doing: Imja panel, extra ablations, extra lakes.
- Tension to manage: a technical judge will test the numbers while the hero is the visuals. Rule: every number on screen comes from a run; placeholders never ship.
- RISK found earlier: free disk was about 2.6 GB (19 GB free later the same day, so it varies). ERA5, Sentinel-2 stacks and HyP3 products are large; plan streaming/cropping and delete as we go, or use an external drive.

## 13. Video assets (built 2026-12-13, stills only)
video/STORYBOARD.md (12 frames mapped to 2:00, real vs illustrative flagged), video/contact-sheet.png, video/lib.js + frames.js (scenes from the real DEM),
tools/bake_terrain.py. Terrain = Copernicus GLO-30 N27 E088 crop; DEM lake about 0.91 km2 (pre-growth). Frames 8, 10, 12 are placeholders until results exist.

## 14. The 3D simulation (what we actually ship)
### 14.1 What the viewer does (must-have = M, nice = N)
- M: real terrain, full tile overview plus 30 m close crop, hillshade lighting, Sentinel-2 true-colour drape, haze, smooth orbit/fly camera at 60 fps.
- M: time slider with play; real satellite passes appear as footprints sweeping the valley on their true dates (from passes.json); the cutoff date is a visible wall; outcome stays hidden until crossed.
- M: probability map painted on the slopes, updated each timestep from pmap.bin; ensemble spread shown as the width of the forecast cone in the side panel.
- M: forecast panel: P(failure in 30 d) over time for Pandora (informed and ignorance priors) versus baselines, with the actual failure date marked after reveal; ESS strip below.
- M: cascade: slab impact, wave rings across the lake, overtopping at the sill, flood front travelling down the real valley to Teesta-III with a clock and arrival-time labels.
- M: sensor toggles (S1 ascending, S1 descending, optical) switch to the precomputed ablation run and the forecast and map change.
- N: before/after imagery slider showing the real scar (if a usable pair exists); layover/shadow overlay per track; Imja panel.
### 14.2 Data contracts (written to viewer/data; the app only reads these)
terrain_overview.bin (Float32, header rows cols dx dy lat0 lon0) / terrain_crop.bin (same) / hillshade.png / tci_pre.jpg, tci_post.jpg (+ georef in meta.json)
passes.json [{date, platform, track, orbit_state, footprint:[[lon,lat]...]}] / disp_series.json {zone:{dates[], value_m[], sigma_m[], sensor[]}}
forecast.json {dates[], runs:{informed,ignorance,prior_only,inverse_velocity,thresh}:{p30_med[], p30_lo[], p30_hi[]}, ablations:{...}, actual_failure_date}
pmap.bin (uint8, T x rows x cols, 0-255 = 0-100 percent) / ess.json {dates[], ess[]} / checks.json {every number shown in the scorecard, with units and source}
flood.bin (uint8 depth in 10 cm steps, frames x corridor rows x cols) + flood_meta.json (frame times, corridor georef, arrival labels) / camera.json (keyframes for each video shot)
### 14.3 Rendering decisions
Terrain as displaced grid meshes (overview about 1.4 M vertices, crop about 0.25 M); water as a second mesh at terrain + depth with a simple animated normal-map shader; probability map and layover overlay as textures multiplied over the drape;
no heavy post-processing; all data preloaded before play so playback never stalls. Test target: sustained 60 fps in a 1920x1080 capture on the M1.
### 14.4 Honesty rules for the demo
Every on-screen number comes from checks.json; illustrative graphics (slab position until verified, villages) carry a small "illustrative" tag; hindcast mode shows "data cutoff" and hides the outcome until crossed.
### 14.5 Verify before relying (all marked [?] above)
Sentinel-2 offset-tracking noise on this moraine; S1 GRD archive completeness on AWS; Chungthang coordinates and Teesta-III distance; wave-scaling formula; HAND inundation limits on a 30 m DEM in a steep gorge; HyP3 queue time and credit limits; rasterio installs in the venv.

## 12. Sources
- Sattar et al., Science 387: https://eprints.whiterose.ac.uk/id/eprint/224098/ ; EGU25-768: https://meetingorganizer.copernicus.org/EGU25/EGU25-768.html
- Mohanty et al. (Sci Rep): https://research-explorer.ista.ac.at/download/21708/21785/2026_ScienceAdv_Mohanty.pdf
- Optical tracking: https://meetingorganizer.copernicus.org/EGU25/EGU25-11100.html ; SBAS: https://mdpi.com/2072-4292/16/13/2307
- Imja: https://www.nepjol.info/index.php/JNGS/article/view/22784 ; https://tc.copernicus.org/articles/20/67/2026/
- Ice thickness: https://www.doi.org/10.1038/S41561-019-0300-3
- LiCSAR: https://comet.nerc.ac.uk/comet-lics-portal
- Kahn et al.: https://arxiv.org/abs/2608.12422 ; NISAR Bhote Koshi: https://egusphere.copernicus.org/preprints/2026/egusphere-2026-5462/
- Tempered particle filter: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9541183/
