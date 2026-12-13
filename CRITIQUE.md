# Critique of PLAN.md (Pandora)

Reviewer stance: hostile but fair. About 20 standard web searches on 2026-12-13; most pages were seen only as search summaries, not read in full. "Confirmed" means a source page or abstract states it. "Unverified" means I could not check it. PLAN.md was not edited.

## Verdict
The honest framing (n=1, India not Nepal, "triage not siren", negative result allowed) is good and rare. But the core scientific loop has a hole: the model is asked to forecast a failure it has never seen, using the one sensor type that probably cannot see the failing slope. Fix issues 1-5 before hour 0 or the demo risks showing a probability curve that is mostly the prior.

---

## HIGH severity

### H1. InSAR probably cannot see the South Lhonak precursor; the plan's key data row rests on it
- The plan's section 3 and the video line "warning signs existed for years in the radar record" treat InSAR as the main ground-motion observation.
- Sources say the unstable lateral moraine moved at more than 15 m/yr (2016-2023) (summaries of Sattar et al.). 15 m/yr is about 0.5 m per 12-day pair. Sentinel-1 C-band phase wraps at 2.8 cm of line-of-sight motion, and fast, rough, snow-covered ground decorrelates. The Sentinel-2 study (EGU25-11100) states InSAR is less suited to very rapid moraine motion. Pixel-offset tracking after the event gave about 40 m of displacement, i.e. offset tracking, not phase.
- The retrospective InSAR papers (Yu et al. 2024, Remote Sensing 16, 2307, data Jan 2021-Mar 2024; an SBAS study of 2017-2021) show deformation, but at coarse scale and with post-event hindsight. I found no study showing InSAR gave a usable warning time before failure.
- Evidence: https://meetingorganizer.copernicus.org/EGU25/EGU25-11100.html ; https://mdpi.com/2072-4292/16/13/2307
- Fix: make Sentinel-2 (and Landsat) offset tracking the primary motion observation for South Lhonak; use InSAR only for slow zones (the dam body, Imja). In hour 0, plot the coherence and unwrapped-phase quality over the lateral moraine and decide. Rewrite the video line to "motion visible in optical tracking in hindsight".

### H2. The model cannot learn a failure threshold from data with zero failures (leakage by structure, or no skill)
- A model frozen with data up to end-2021 has never observed a failure. The stability threshold, friction and "buried ice" parameters are then set by the prior. Either the prior is generic (then the P(failure) curve is mostly prior plus forcing, and any rise is an artefact of how you wrote the limit-state), or the prior was shaped using what Sattar et al. found after the event (14.7 Mm3 frozen moraine, 20 m wave). That is leakage that a cutoff date does not remove.
- The model structure itself (lateral moraine collapse into the lake, with a wave) comes from post-event papers. A rival trigger exists: a Science Advances paper (Mohanty et al.) argues a roughly 7 Mm3 calving loss from the connected glacier combined with the collapse. Your state vector has no glacier-calving term. A judge can say you built the answer in.
- Fix: write down, before looking at any 2022-23 output, exactly which post-event facts enter the prior (list them in section 5). Run an "ignorance prior" variant (broad, no event facts) next to the "informed prior" and show both. Add a calving or glacier-front term or state plainly that the model excludes it. Report the P(failure) from the prior-only run (no observations) as the baseline; skill = improvement over that.
- Evidence: https://research-explorer.ista.ac.at/download/21708/21785/2026_ScienceAdv_Mohanty.pdf (summary only seen, number 7 Mm3 from a search summary, unverified in the PDF).

### H3. The false-alarm test cannot measure a false-alarm rate
- The event base rate is tiny (one failure at a given lake every decades). With 2-3 control lakes over about 1-2 years, you have a few lake-years. Zero alarms in 3 lake-years only bounds the rate loosely (rule of three: the 95% upper limit is about 1 per lake-year). You cannot say "it does not cry wolf".
- Imja is a bad control: it has buried ice and 90 cm subsidence, so a good model should flag it as elevated. Calling an elevated reading a "false alarm" would be wrong, and calling it fine would be a convenient result.
- Controls lack the South Lhonak failure mode (a steep lateral moraine moving at metres per year, ice-rich). Easy negatives prove little.
- Fix: pick controls that look like South Lhonak (other Sikkim/Nepal lakes with ice-rich lateral moraines moving fast), and say how many lake-months. Also run South Lhonak itself over many windows before failure (e.g. each month 2017-2022) to show how often P(30d) > threshold when nothing happened. Report numbers with confidence intervals, not "it did not alarm". Do not call Imja a false-alarm control; label it "consistency check".

### H4. Particle filter with static parameters and few observations will degenerate or fabricate confidence
- Roughly 20-30 usable acquisitions in 2022-2023 (Sentinel-1 cadence, see H5; clouds and monsoon for optical) versus 4-6 uncertain parameters and a threshold state. 300 particles with static parameters degenerate after a few updates; "jitter parameters" is an ad hoc fix that injects artificial information and makes the posterior depend on the jitter size. Heavy-tailed outliers (shadow, decorrelation, snow) can wipe out the ensemble in one step.
- Identifiability: melt factor, ice content, friction and thickness error trade off (more ice with lower friction gives the same motion). The data constrain at most a motion rate, so P(failure) is set by priors, not by data.
- A tempered or regularised particle filter is the standard fix for this sort of problem (tempered particle filter for flood assimilation, https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9541183/).
- Fix: use a Student-t likelihood; tempering or a Liu-West style kernel; show ESS and the posterior-vs-prior width for each parameter (a "did the data teach us anything" panel); say which parameters are not identifiable. Compare with a trivial baseline (below, H5).

### H5. Data cadence in the blind window is thinner than the plan assumes
- Sentinel-1B stopped in December 2021 and was declared ended in August 2022; Sentinel-1C only started regular acquisitions in April 2025. So over Sikkim in 2022-Oct 2023, the best case is Sentinel-1A alone at 12-day repeat (and 24 days if an acquisition is missed). The plan's own cutoff (end-2021) puts the entire blind window in this single-satellite epoch. The 6-day mode is reserved for areas of special interest (Europe etc.), so do not assume it for Khumbu or Sikkim.
- Sentinel-1 coverage over South Asia specifically: I found no source (the plan's forum-post hint also unverified). Check the ASF search for both frames.
- Evidence: https://sentiwiki.copernicus.eu/web/s1-mission ; https://land.copernicus.eu/en/feature-articles/sentinel-1c-secures-the-future-of-radar-data
- Fix: state the real cadence, count the usable acquisitions in section 5 (a table by date), and note that the "warning in days" idea needs denser data than existed. Add a dumb baseline forecaster (inverse-velocity or an acceleration threshold on displacement) to the scorecard; if Pandora cannot beat it, say so.

---

## MEDIUM severity

### M1. Ice thickness is the wrong variable for the lateral moraine
- Farinotti 2019 and Millan 2022 give thickness of glaciers (RGI outlines), not of ice buried in a moraine. A moraine collapse at South Lhonak depends on ice-cemented and frozen sediment, for which no survey was found (the plan says so for bathymetry and buried ice). Millan 2022 is on a 50 m grid and gives an error field; Farinotti's dataset is on the ETH Research Collection (confirmed link). They disagree in the Himalaya (Millan: 37% more ice than previous estimates, a search summary).
- Fix: label the buried-ice fraction as a pure free parameter. Use the ice-thickness product only for the glacier feeding the lake and the calving front. Drop "ice thickness download" as a core row.
- Evidence: https://research-collection.ethz.ch/handle/20.500.11850/315707 ; https://www.theia-land.fr/en/blog/product/glacier-ice-thickness-distribution/

### M2. The cascade test is easy to fail and easy to fake
- A 1D route with a scaling-law wave will not reproduce the real event, because the flood eroded about 270 Mm3 of sediment (a summary of Sattar), more than five times the 50 Mm3 of water. A clear-water 1D model with no entrainment will under-predict volume and misjudge the arrival time. Comparing with "published values" at Teesta-III is only meaningful if a published arrival time exists (unverified; I did not find one).
- Fix: either add a simple bulking factor and state it was fitted, or restrict the claim to "order of magnitude of peak and arrival". Do not present a match as validation if the factor was tuned on the answer.
- Evidence: https://www.carbonbrief.org/catastrophic-2023-lake-outburst-in-india-driven-by-glacial-melt-and-permafrost-thaw

### M3. Ablation with n=1 means little
- "Remove each data source and show lead time change" on one event has no error bars. Differences of days will be noise from the filter (random seed) and from which acquisitions fell on cloud-free days.
- Fix: run each ablation with 20+ random seeds and show spread; present it as a sensitivity result, not a finding.

### M4. Scoring design: Brier score and "first exceeds 10/25/50 percent"
- With one event, the Brier score of P(failure within 30 d) over 2022-23 is dominated by one window. The reliability diagram needs many forecasts per probability bin; you will have few events and near-zero probabilities. Thresholds chosen after seeing the curve will look tuned.
- Fix: fix the thresholds and the scoring windows in section 5 before the run (the cutoff is still a blank "____" in the plan, which is itself an open item). Use a log score or skill versus the prior-only baseline; drop reliability diagrams or label them "illustrative".

### M5. Data availability: what is confirmed and what is not
- Confirmed: COMET-LiCSAR interferograms and coherence exist for the Alpine-Himalayan belt since Sept 2016, free, on CEDA (https://comet.nerc.ac.uk/comet-lics-portal). The 100 m velocity product I found covers 96E-108E, 32N-43N, which is NOT Sikkim (about 88E) or Khumbu (about 86.9E). So the "velocity" product does not cover your sites; you need the interferograms and your own time series (LiCSBAS or HyP3, a day or more of work). A note says a 2025 CEDA storage migration may break some frame lists. Unverified: layover and shadow behaviour at South Lhonak (a steep, north-facing, 5,000 m site).
- Confirmed: Farinotti 2019 (ETH) and Millan 2022 (Theia, 50 m, DOI 10.6096/1007) exist and download. Not checked: ERA5 access time (the CDS queue can take hours; ERA5 at about 31 km is coarse for a single valley, so downscaling and lapse rate are needed; ERA5-Land at about 9 km is better; this is my reasoning, unverified).
- ITS_LIVE: exists (Landsat 4-9, Sentinel-1/2, about 36 million pairs) (https://tc.copernicus.org/articles/19/3517/2025/). Still unknown: pairs over the specific moraine; sources report that ITS_LIVE can miss fast motion and small glaciers (https://par.nsf.gov/servlets/purl/10620592). Do not rely on it for the moraine; run your own offset tracking.
- Still unknown: Sentinel-2 cloud-free dates during monsoon; the Sentinel-1 acquisition cadence over both sites; whether any public ground sensors exist.
- Fix: mark the 100 m velocity row "not covering the sites"; hour 0 must produce a table: site, track, frame, number of acquisitions per year, usable coherence on the moraine.

### M6. 12-hour feasibility: what cannot be done
- Cannot be done in 12 h with 2-3 people, honestly: new InSAR time series for two sites plus Sentinel-2 offset tracking for two sites plus a validated physics model plus a particle filter plus a cascade solver plus a three.js app plus a video. HyP3 jobs need queue time and have credit limits (unverified), and unwrapping steep terrain often fails.
- Likely to be done: one site's data, a toy-quality reduced model, a filter, a hindcast plot.
- Fix: decide up front that Imja is a static consistency panel only (use published subsidence, no new processing). Pre-fetch everything (check hackathon rules, already flagged). Put a hard cut at hour 4: if no usable displacement series exists for South Lhonak, switch to the plan's own negative-result path and say it in the video.

---

## LOW severity / claim accuracy

### L1. [SRC] claims check
| Claim in plan | Status | Evidence |
|---|---|---|
| 14.7 Mm3 frozen lateral moraine into lake | Confirmed in secondary summaries; not read in the paper | https://eprints.whiterose.ac.uk/id/eprint/224098/ ; https://www.ncl.ac.uk/press/articles/archive/2025/01/sikkimglof/ |
| ~20 m wave | Confirmed in secondary summaries | same |
| ~50 Mm3 drained | Confirmed in secondary summaries | same |
| Teesta-III 63 km downstream | Confirmed in EGU25-768 abstract | https://meetingorganizer.copernicus.org/EGU25/EGU25-768.html |
| Teesta-III 1,200 MW | Unverified | |
| Journal of Sattar et al. | Summaries say Science; the file id "ads2659" looks like a Science Advances article number, so check the journal name before citing it (unverified) | |
| Lake area 1.63 vs 1.66 km2 | Unverified | |
| Imja ERT, buried ice 0-20 m deep | Confirmed (Dahal et al. 2018, J Nepal Geol Soc) | https://nepjol.info/index.php/JNGS/article/view/22784 |
| Imja GPR "glacier >200 m thick" | Not found. GPR summary (Somos-Valenzuela et al. 2012) says ice core with thickest sections of several tens of metres near the west end. Unverified; check the 200 m figure | https://repositories.lib.utexas.edu/handle/2152/19751 |
| Imja bathymetry 1992/2002/2012 | Unverified | |
| Imja ~90 cm subsidence in 7 yr from InSAR | Confirmed: Brencher, Henderson, Shean, The Cryosphere 20, 67 (2026), a 0.3 km2 area of the dam | https://tc.copernicus.org/articles/20/67/2026/ |
| arXiv 2608.12422 | Confirmed as "Which Site, and When: A Free-Satellite-Data Test of Himalayan Glacial Lake Bursts, Landslides, and Ice Floods" (Kahn et al., 12 Aug 2026). Terrain matched-ROC 0.76 (bursts), weather 0.73-0.83; a three-rule tree (ruggedness plus monsoon rainfall) matched the models. It describes a ranked Nepal watchlist. It does not name South Lhonak or Imja in the abstract | https://arxiv.org/abs/2608.12422 |
| NISAR Bhote Koshi preprint | Confirmed: egusphere-2026-5462 (Meena), five NISAR pixel-offset pairs, event 26 Aug 2026 ice-rock avalanche, no pre-event interval clears the 95th percentile, "rankings rather than detections"; still under review in NHESS | https://egusphere.copernicus.org/preprints/2026/egusphere-2026-5462/ |
| ICIMOD: Bhote Koshi was an avalanche that dammed a river, not a lake outburst | Not checked by me (unverified) | https://www.icimod.org/?p=78368 |

Note the Kahn paper says it uses radar interferometry for dam deformation and free satellite data, so it is closer to your project than the plan's one-line summary suggests. Read it and describe the difference honestly (they do susceptibility and timing classification; you do a physics-based probabilistic forecast).

### L2. Novelty: the gap mostly survives, with narrower wording
- Found, closest prior work:
  - Kahn et al. 2026 (arXiv 2608.12422): free-satellite-data test, data-driven, no physics, no assimilation.
  - Yu et al. 2024 (https://mdpi.com/2072-4292/16/13/2307), the SBAS study, Bell et al. EGU25-11100, Verma and Sattar EGU26 ("groundwork for satellite-based early warning", post-event monitoring): retrospective precursors, not forecasts.
  - Fischer et al. 2021, The Cryosphere 15, 4145: Bayesian regional susceptibility, 3,390 lakes; authors say formal stability assessment is feasible only at selected sites (https://tc.copernicus.org/articles/15/4145/2021/).
  - A Bayesian physical dam-break model for peak discharge (https://pmc.ncbi.nlm.nih.gov/articles/PMC6969545): magnitude, not warning.
  - EGUsphere-2026-2333 (Bayesian deep-learning susceptibility, AUC 0.90-0.92) and IceWatch (EGUsphere-2026-4316, Shisper, post-event lake state detection): preprints.
  - Particle-filter assimilation of satellite data exists for floods (https://arxiv.org/pdf/2505.08553) and glaciers (Landmann et al. 2021), but not for GLOF stability.
  - Inverse-velocity failure forecasting (Fukuzono 1985; Carla et al. 2017; Intrieri and Gigli 2016; confidence intervals by Manconi and Giordan 2016) is the standard, simple competitor for accelerating slopes. I found no study applying it to moraines or rock glaciers (not found, not "does not exist").
- Verdict: "we found no prior work that does X" is defensible if X is "physics-prior particle filter + blind score on a GLOF". Add inverse-velocity as a named baseline and cite it; a glacier-literate judge will ask.

### L3. Other
- Video: the hook and scorecard promise numbers (lead time, ablation "X days") before the data exist. Write the script after section 5 results, not before.
- Section 7: "satellite-derived motion" listed as REAL, but offset tracking and InSAR time series are processed outputs with decisions in them; say "derived by us".
- Fatality numbers differ by source (24 vs 55 killed, 74 missing); if you quote any, give the source.
- Lake growth "12-fold 1975-2023" is from a Carbon Brief summary; use only if needed.
- Section 5 cutoff blank "______" must be filled before any run (also noted in the plan).
- "Sketch-to-3d" skill and three.js scenes are fine but not evidence; the judge view lists "Works?" first, so ship the scorecard before the visuals.

## Top fixes by order of effort
1. Hour 0: determine whether any usable displacement time series exists at South Lhonak (optical first, InSAR second); count acquisitions in 2022-23.
2. Write the leakage list and cutoff, the scoring windows and thresholds into section 5; add the prior-only and inverse-velocity baselines.
3. Replace the 2-3 control-lake test with many windows plus lookalike lakes, and report counts with intervals.
4. Use a tempered, Student-t particle filter and show ESS and parameter identifiability.
5. Narrow claims: "retrospective, one event, optical-led, triage".
