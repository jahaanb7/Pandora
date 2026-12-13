# Pandora: architecture (what exists today)

Generated 2026-12-13 from the GitNexus graph (221 symbols, 22 files, 20 flows) plus the project files. The graph only parses JavaScript here, so the Python bake script and the Markdown/diagram files are described from the file tree. Planned parts are marked DESIGNED and are not in the graph.

## 1. Overview
Pandora is a hackathon project: a blind-hindcast forecaster for the Oct 2023 South Lhonak glacier-lake failure, with a real-terrain 3D visual demo (see PLAN.md).
Built so far: the plan, a critique, a flow diagram, and a 12-frame sketch storyboard whose 3D scenes are generated from a real Copernicus GLO-30 elevation crop.
Not built yet (DESIGNED only): the data pipeline (motion series, ensemble model, particle filter, cascade) and the real-time three.js viewer (PLAN.md section 14).

## 2. Functional areas
| Area | Files | Status | What it does |
|---|---|---|---|
| Plan and review | PLAN.md, CRITIQUE.md, video/STORYBOARD.md | written | Claims tagged by evidence level, validation protocol, 12-hour build plan, adversarial critique |
| Terrain bake | tools/bake_terrain.py -> video/terrain-data.js | built, works | Crops the DEM tile N27 E088 (about 7.2 km square, 60 m grid), writes heights, metadata and the lake seed point |
| Scene library ("Video" cluster, 44 symbols, cohesion 61%) | video/lib.js | built, works | Terrain mesh split into coloured meshes, lake flood-fill, slope/gradient, radar layover/shadow test, infinite-slope failure probability, spill-route search (flood path), satellite and arrow props |
| Frames | video/frames.js, video/m01.js to m12.js | built, works | 12 scene builders (f01 to f12); each wrapper exports the object that sketch-to-3d draws |
| Rendering | external skill sketch-to-3d | works | Draws each scene as a marker sketch; only the colour.png stills are kept (video/out/fNN/stills/colour.png, contact-sheet.png) |
| Flow diagram | diagrams/glof-data-flow.mmd, .svg, .png | built | Data-flow picture of the planned pipeline |
| Pipeline and 3D viewer | none yet | DESIGNED | Motion series, ensemble, particle filter, scoring, cascade, viewer app (PLAN.md sections 4, 5, 14) |

## 3. Key execution flows (from the graph)
All 20 flows start at a frame builder and end in a shared helper in lib.js.
- F02 (collapse close-up): f02 -> slabMesh -> slabPose -> slabSpot -> slopeDeg -> grad. The slab sits on the steepest non-lake cell west of the lake centre (illustrative position).
- F06 (particle cloud): f06 -> cloud -> slabPose -> slabSpot -> isLake. The cloud is anchored to the same slab spot and skips lake cells.
- F11 (flood path): f11 -> floodPath -> pop -> less. The spill route is a priority-queue search from the lake to the tile edge (heap operations pop/less).
- F03 (satellites): f03 -> satellite -> box -> mat. Props are built from boxes and shared materials.
- F05 (motion arrows): f05 -> pt -> X. Arrow starts are converted from grid cells to scene coordinates.
The graph does not trace f04 (radar blind spots) and f08 (probability map) fully because the graph run dropped some flows (27 entry points were not traced; the tool says an absent flow does not mean the path is missing). Those two call radarClass and failProb in lib.js directly.

## 4. Diagram
```mermaid
graph LR
  DEM["Copernicus GLO-30 tile N27 E088, public AWS data"] --> BAKE["tools/bake_terrain.py"]
  BAKE --> DATA["video/terrain-data.js: heights and lake seed"]
  DATA --> LIB["video/lib.js: terrain, lake, slopes, radar test, failure prior, flood path"]
  LIB --> FRAMES["video/frames.js: 12 scene builders"]
  FRAMES --> WRAP["video/m01.js to m12.js"]
  WRAP --> SKETCH["sketch-to-3d skill"]
  SKETCH --> STILLS["video/out/fNN/stills/colour.png"]
  STILLS --> SHEET["video/contact-sheet.png"]
  PLAN["PLAN.md, CRITIQUE.md, STORYBOARD.md"] -.guides.-> FRAMES
  PLAN -.specifies.-> FUTURE["DESIGNED: data pipeline and three.js viewer"]
  LIB -.reused by.-> FUTURE
```

## 5. Known limits of this document
- The graph found one cluster; the other nine it counted were too small to name.
- Full-text search in GitNexus is off (its search extension could not be downloaded), so only structure queries work.
- The index is from the current working tree at commit e51c018 (the only commit); nothing here is committed, and `.gitnexus/` is excluded through `.git/info/exclude`.
- Re-index after edits: `gitnexus analyze . --index-only --skip-skills --skip-agents-md`.
