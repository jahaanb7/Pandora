# Pandora workbench (v3): the pipeline as the interface

**Who it is for:** engineers and technical judges. They do not want a chart to squint at. They want to see how the system works stage by stage, change the assumptions, see what changes, and judge for themselves whether the claims hold.

**What changes from v2:** the 3.5-year probability graph is removed. The page spine is the pipeline. Every stage shows its input, its output, the real numbers, and the parameters an engineer can change, each tagged with where it came from.

## Provenance tags (on every parameter and number)
`MEASURED` (from our data, with the script that made it), `PUBLISHED` (from a paper, citation shown), `ASSUMED` (our choice; unvalidated), `COMPUTED` (derived live). Colour-free: set in small caps next to the value. Hovering or focusing shows one sentence of source.

## The five stages (one section each, vertical scroll with a sticky stage rail; the 3D scene stays pinned and reacts to the active stage)
1. **Acquire.** Input: Sentinel-1/2 catalogue over the lake. Output: scene counts and cadence. Real data from `viewer/data/passes.json`: a month grid (one cell per month, 2016-10 to 2023-10) where each cell shows the number of radar scenes and the number of clear optical scenes as small mono numbers; cells after the 2021-12-31 cutoff are marked. Controls: sensor toggles. Key readout: "100 radar scenes in the blind window, 12-day repeat, all Sentinel-1A".
2. **Track.** Input: two optical images. Output: ground movement with an error bar. A detectability calculator (JS, pure arithmetic): inputs speed (m/yr), baseline (days), noise sigma (m, default 0.35, MEASURED from held-out stable ground, range 0.1 to 2), pixel size 10 m, patches averaged. Output: signal in metres and in pixels, signal-to-noise, and "shortest baseline that gives SNR 3" in days. Show the answer for the 15 m/yr moraine speed [PUBLISHED, unverified] in plain words.
3. **Forecast.** Input: displacement series and weather. Output: probability that the lake fails in the next 30 days. Two parts. (a) The real blind result as a month grid (44 cells, 2020-03 to 2023-10): each cell shows the filter's probability in mono; the cell containing 3 Oct 2023 has a sienna outline; all zero values read as dim. Verdict line: computed from the data. (b) **What-if sandbox** (the engineering centrepiece): the user sets a synthetic precursor and the sensor: true acceleration A, initial speed, failure date, observation noise sigma, revisit cadence (5, 6, 12 days), prior width. The page generates observations from the model, runs the in-browser filter (`viewer/lib/forecast.js`) at issue dates every 7 days before failure, and shows 16 weekly cells (days before failure) with P(fail within 30 d) in each, plus the headline: "First crossing of 25 %: N days before failure" or "never crossed". A reset button restores defaults. Deterministic seed field.
4. **Flood.** Input: lake volume released and channel assumptions. Output: arrival and depth along the river. Controls (all with provenance tags): released water volume V_w (default 50 Mm3, PUBLISHED Sattar et al.), hydrograph duration T (1.5 h, ASSUMED), Manning n (0.07, ASSUMED), channel width scale (1.0, ASSUMED), debris fraction Cv (0.4, ASSUMED). Every change re-runs the in-browser 1-D router (`viewer/lib/cascade.js`) in well under a second and replays the 3D flood. A live table: km, arrival, peak discharge, peak depth.
5. **Impact.** Input: flood arrival times. Output: warning time at each settlement. Rows from `viewer/data/places.json` (Lachen, Chungthang, approximate flag shown): modelled arrival after breach, modelled peak channel depth. A single editable field "alert issued N minutes after breach" (default 10) gives "warning time at Lachen: X min". Wording: modelled depth in the river channel, never "flooded area".

## Always on
- Opening: autoplay of the real-terrain flood with the caption "3 October 2023. A glacier lake at 5,200 m in Sikkim bursts." until the user touches anything. The problem is stated before any method.
- **Reproduce panel** (footer drawer): the scenario as JSON (all parameters and outputs), a Copy button, and the Python command for the same run. Also "Download scenario".
- **Assumptions drawer:** a table of every ASSUMED parameter in the system.
- Footer honesty line (kept from v2).

## Visual language (from docs/DESIGN.md, unchanged)
Pale glacier-ice ground, sienna accent only for the event, the verdict and the flood, Source Serif 4 / IBM Plex Sans Condensed / IBM Plex Mono, 8-point grid, hairline rules, no cards. Stage rail: a thin vertical line with five labelled stops (condensed caps) that fills as you scroll.

## Build order
A. `viewer/lib/cascade.js` (port of `sim/cascade.py`), tested against `viewer/test/fixtures/parity.json`.
B. `viewer/lib/forecast.js` (port of `sim/model.py` and `sim/smc.py`), tested against the same fixture.
C. UI shell and stages 1, 2, 5 (no heavy compute).
D. Stages 3 and 4 wired to the libraries; reproduce panel; assumptions drawer.
E. Visual pass and the water shader (separate job).

---
# Purpose check (added after asking "does this actually help people?")

**Honest framing.** This is not an early-warning system and the page must never imply it is. Our own blind test gave no warning. What the software can honestly offer is **decision support for the people who plan warnings**: dam operators, district disaster managers, engineers who decide where to put sensors and sirens.

**Two questions it answers for them, in this order.**
1. *How much time would people downstream have, if the alarm sounded at minute N after a breach?* (Impact stage.) The engineer enters alert delay and the time a village needs to reach safe ground; the page returns the margin in minutes per settlement, with the modelled arrival and a plain verdict ("margin 22 min" or "short by 9 min"). Alert delay and evacuation time are ASSUMED inputs with sensible defaults (10 and 20 minutes) and a note that they are placeholders to be replaced with local figures.
2. *What would the monitoring have to be like to warn days ahead?* (Forecast sandbox.) The engineer sets revisit cadence, sensor noise and precursor strength and sees whether and when the filter would cross 25 %. The page states the measured result for the real moraine: with about 0.35 m noise and 12-day radar revisit, no precursor was resolved; a "requirements" line tells them which of noise or cadence has to improve by how much before the sandbox gives a week of lead time.

**Always say what it cannot do.** A visible "Limits" drawer: one event only; flood model is 1-D, unvalidated; river path is about 68 km to the approximate Chungthang point versus the roughly 63 km that published sources give (our D8 path on a 60 m DEM runs longer; arrival times are therefore biased late and must be checked before any operational use); no population or building data; not for operational warning.

**Next steps shown to the user in the Limits drawer** (what a real programme would add): in-lake level gauge and tilt/seismic sensors on the moraine for real-time detection, InSAR as a second channel, calibration against the observed arrival time at Chungthang (reports put it at about 00:00 to 00:30 local on 4 Oct 2023; breach time not pinned down).

**Acceptance (Job 2):** the Impact stage shows margin per settlement from user inputs; the sandbox shows a requirements line; the Limits drawer exists and is reachable from the footer by keyboard.
