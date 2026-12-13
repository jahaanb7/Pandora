# Pandora

A browser tool that replays real Himalayan outburst floods on satellite terrain and helps engineers plan warnings for the villages downstream.

**Live demo: [pandora.jahaan-bhavsar77.workers.dev](https://pandora.jahaan-bhavsar77.workers.dev/)**

![The flood replay reaching villages on South Lhonak 2023](docs/images/demo.gif)

For the full story (the floods, the pipeline and why it matters) see [docs/OVERVIEW.md](docs/OVERVIEW.md).

## Features

- Three real floods: Bhote Koshi 2026 (Nepal–China border), Dig Tsho 1985 (Nepal) and South Lhonak 2023 (Sikkim, India), each on 30 m Copernicus terrain, with detailed relief along the river corridor and a terrain apron so the map never ends in empty sky.
- Intro: a 10-second animated sequence on first load. It shows the problem (three real photos and three figures from the record), then the three steps (simulate, place sensors, plan the evacuation) with a screenshot of each, and opens the tool. There is no skip button. A URL with `?site=` or `?intro=0` goes straight to the tool.
- Watch the flood: the replay runs fast between villages and slows down at each one. Houses collapse under a dust cloud and a one-line fact from the record appears. Pause and resume at any point.
- Pipeline walkthrough: six slides, from satellite data to sensor placement, with 3D pins on the lake, moraine and satellite.
- Simulate: change the released volume, debris load, breach time, channel width and roughness, and the flood runs again in the browser. 30 runs with varied inputs are compared from above, and the run closest to the record is highlighted. The runs use background Web Workers, so the page stays smooth.
- River sensors: place water-level stations on the river or let the tool suggest spots. The alarm sounds only when two sensors upstream of a village agree, and the suggestion adds a backup station so losing any one still leaves two.
- Evacuation plan: set the alert delay and the time people need to move. Every village shows minutes to spare or minutes short. Export the table as CSV.
- Import terrain: drop in a GeoTIFF elevation file, click a lake, and simulate a flood in a new valley.

## Screenshots

| Event | Pipeline walkthrough |
|---|---|
| ![Event panel, Bhote Koshi 2026](docs/images/event.jpg) | ![Measure ground motion slide](docs/images/pipeline.jpg) |
| **River sensors** | **Results** |
| ![Recommended sensor station](docs/images/sensors.jpg) | ![Warning time per village](docs/images/results.jpg) |

## How it works

1. **Collect:** free Sentinel-1 radar and Sentinel-2 optical images, Copernicus GLO-30 terrain and ERA5 weather.
2. **Measure:** offset tracking compares two optical images of the moraine to see if it moved. Motion on stable bedrock sets the noise floor, 0.3 to 0.4 m.
3. **Forecast:** a particle filter combines the motion, the weather and a slope-stability model into a probability of failure.
4. **Simulate:** a 1-D diffusive-wave model routes the flood down the real river path and gives arrival time and depth at each village.
5. **Plan:** sensor positions and alert delays turn arrival times into warning times.

## Built with

- Viewer: JavaScript (ES modules, no build step), HTML and CSS, [three.js](https://threejs.org) 0.186 and [geotiff.js](https://geotiffjs.github.io) 3.0 and [Motion](https://motion.dev) 15 for interface animation.
- Pipeline and model: Python 3 with NumPy, SciPy, rasterio, tifffile and asf_search.
- Fonts: Big Shoulders, IBM Plex Sans and JetBrains Mono, all under the SIL Open Font License.

## Getting started

Use the live demo above. It is hosted on Cloudflare from the `viewer/` folder, and every push to `main` redeploys it. Pick a flood with `?site=bhote-koshi`, `?site=dig-tsho` or `?site=south-lhonak` after the address.

To run your own copy on your computer instead:

You need Node.js 18 or newer and Python 3.10 or newer.

```bash
git clone https://github.com/jahaanb7/Pandora.git
cd Pandora/viewer
python3 -m http.server 8080
```

Then open http://localhost:8080 and add the same `?site=` choices.

The viewer data is already in `viewer/data/` and three.js, geotiff.js and Motion are copied into `viewer/vendor/`, so the steps above are all you need. `viewer/` is a static site: deploy it to any static host with `viewer` as the root folder and no build command. Run `npm install && npm run vendor` to update the vendored libraries.

### Tests

```bash
# forecasting core and flood model (15 tests)
python3 -m unittest sim.tests.test_core sim.tests.test_cascade

# viewer logic
cd viewer
node test/check_cascade.mjs
node test/sensors.test.mjs
node test/check_village_collapse.mjs
node test/importsite.test.mjs
```

### Rebuild a site's data (optional)

```bash
pip install -r pipeline/requirements.txt
python3 pipeline/build_site.py bhote-koshi
```

This needs the Copernicus GLO-30 elevation tiles named in `sites/<id>/site.json`, placed in `data/raw/`. That folder is gitignored. The numbered scripts in `pipeline/` (`00_passes.py` to `09_flowpath.py`) rebuild the South Lhonak measurements from raw satellite data. Run them in order.

## Project layout

| Path | Contents |
|---|---|
| `viewer/` | The browser tool: `main.js`, `ui/`, `models/`, `assets/`, `data/sites/` |
| `sim/` | Slope model, particle filter, baselines, scoring, flood routing, tests |
| `pipeline/` | Data scripts and the per-site build |
| `sites/` | One config per flood: location, villages, facts and sources |
| `docs/` | Project overview (`OVERVIEW.md`), fact sheet with sources (`FACTS.md`), the blind-test protocol (`PROTOCOL.md`), screenshots |
| `data/raw/` | Downloaded satellite data and terrain. Not committed. |

## Status and limitations

Status: working prototype. The data pipeline, the forecasting core and the viewer are built and tested. The flood model is a simplified 1-D model and has not been validated against a published flood. Use it for planning. It does not send real warnings.

The blind test on South Lhonak came out negative. Using only data up to the end of 2021, the filter did not warn before the October 2023 failure, because the moraine's motion stayed below the noise floor. Details are in `docs/PROTOCOL.md`.

- The flood model is 1-D and ignores inertia. Channel width, roughness and debris load are assumptions, not measurements.
- On Bhote Koshi the arrival times are compared against the geopera reconstruction, which is itself a model, not a measurement.
- One flood cannot measure a false-alarm rate.

## Data and credits

- Contains modified Copernicus Sentinel data and Copernicus GLO-30 terrain (ESA). Sentinel-1 data accessed through the NASA Alaska Satellite Facility.
- Weather from the Open-Meteo archive (ERA5 reanalysis), CC BY 4.0.
- Bhote Koshi river path, settlement arrival times and reported figures from [geopera/bhotekoshi-2026-reconstruction](https://github.com/geopera/bhotekoshi-2026-reconstruction), MIT licence.
- Village photos from Wikimedia Commons under CC BY and CC BY-SA. Each author and licence is listed in `viewer/assets/photos/credits.json` and in the app's Sources panel.
- `docs/FACTS.md` gives the source for every fact shown in the app.

## Licence

Code is MIT (see `LICENSE`). Data and photos keep their own licences, listed above.

## AI usage

AI tools helped with both the research and the software. I used Codex, Claude and Gemini to research the floods, find and check data sources, and write and review code. I chose the project, the design and the facts shown, and checked the results against the sources listed in `docs/FACTS.md`.
