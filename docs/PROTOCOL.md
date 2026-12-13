# Blind hindcast protocol (frozen before the first run)

Frozen 2026-12-13, before any forecast was computed from the real displacement series. Any later change is a new run and must be labelled "tuned".

- **Target event:** failure of South Lhonak Lake, 2023-10-03. Data cutoff for model structure and priors: 2021-12-31. No parameter below was chosen using data after the cutoff.
- **Issue dates:** the first of each month from 2020-03-01 to 2023-10-01 (44 dates). At each issue date the forecast sees only observations dated on or before it, and weather only up to that day (later weather is replaced by the climatology of earlier years).
- **Windows:** 30 days. A window is a hit window if the failure falls inside (issue date, issue date + 30 d]. Only the 2023-09-03 and 2023-10-01 issue dates qualify (2023-09-03 + 30 d = 2023-10-03 counts as inside). All other 42 dates are non-event windows.
- **Observation:** along-direction displacement of the pre-specified zone `north_glacier` from `data/processed/disp_series_v2.json` (winter scenes against the 2019-12-04 reference). The zone was fixed before this run and is a geometric box, not a surveyed feature. Observation noise sigma = 0.5 m (the held-out stable-ground sigma is 0.26 to 0.39 m, inflated).
- **Model and priors:** `sim/model.py` as committed in 934748c (log v0 ~ N(ln 0.04, 0.6), log A ~ U(ln 1e-4, 0), gamma ~ U(0, 1), V_CRIT 2 m/day). Filter: `sim/smc.py` tempered SMC, 1500 particles, Student-t nu 4, seed 0.
- **Baselines:** prior-only; inverse-velocity; threshold (all in `sim/baselines.py`).
- **Scores:** Brier score over all 44 dates and log score; hit = probability >= 0.25 in a hit window; false alarm = probability >= 0.25 in a non-event window. With one event, report counts and a Wilson interval, not a significance claim.
- **Reporting rule:** the result is reported as produced. If the filter is close to prior-only or misses the event, that is the result.
