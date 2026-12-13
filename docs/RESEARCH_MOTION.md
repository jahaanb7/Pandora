# Pandora: motion and realism research

Date 2026-12-13. Method: ECC deep-research workflow (sub-questions, search, then open and read sources). Nothing was installed or run; no frame rates were measured. "Opened" means the page was fetched and read, not just seen in search results.

## What the code does today (read from `viewer/`)
- `main.js`: one `WebGLRenderer` (antialias, pixel ratio capped at 2), flat `scene.background` `#8297a5`, **no `scene.fog`**, no post-processing, OrbitControls with three presets (Lake, Valley, Follow flood) moved by exponential lerp.
- `models/floodfront.js`: the flood is already a custom `ShaderMaterial` ribbon with noise-gradient normals, bank and surge foam, specular, fresnel, plus 200 additive `Points` of mist. So generic "add water shading" advice has low value here; the gains are in framing, atmosphere, pacing and the pipeline UI.
- The lake is flat quads with `MeshStandardMaterial` (static).
- three.js 0.186.1 is installed locally with `EffectComposer`, `UnrealBloomPass`, `OutputPass`, `Water2`, `WaterMesh`, `Reflector` under `node_modules/three/examples/jsm/` (confirmed by `ls`). The import map already exposes `three/addons/`, so no build step is needed.

## Verified facts (each tied to a page I opened)
1. `Curve.getPoint(t)` is parametric and bunches up where control points are dense. `getPointAt(u)` and `getTangentAt(u)` are arc-length based. `arcLengthDivisions` defaults to 200; call `updateArcLengths()` after changing it. https://threejs.org/docs/pages/Curve.html
2. A scroll-driven spline camera: one input sets `targetT`, a damped proxy eases toward it (GSAP `quickTo`, 1 s `power3.out`), sensitivity scaled by `innerHeight` so feel is screen-independent. That article sets position only; it never orients the camera along the path. https://tympanus.net/codrops/2026/07/07/building-a-scroll-driven-3d-gallery-using-a-blender-camera-path-with-three-js-and-gsap/
3. `THREE.Fog(color, near, far)` is linear fog; no density property. https://threejs.org/docs/pages/Fog.html . In the local source, `ShaderMaterial.fog` must be set true and needs `UniformsLib.fog` merged, and chunks `fog_pars_fragment` and `fog_fragment` exist (`node_modules/three/src/...`). So the flood and mist shaders will not fog unless edited; the terrain `MeshStandardMaterial` fogs automatically.
4. pmndrs/postprocessing advises renderer options `powerPreference: "high-performance"`, `antialias: false`, `stencil: false`, `depth: false`; merges effects inside one `EffectPass`; keeps renderer tone mapping off and adds a tone-mapping effect last; lists Bloom, Vignette, Depth of Field, God Rays, SMAA, Shock Wave. The page does not document selective bloom, resolution scaling or plain-ES-module use. https://github.com/pmndrs/postprocessing
5. Bloom cost reports (one forum thread, Safari): stock UnrealBloomPass example under 20 fps at full width on a 2020 Intel MacBook Pro, about 60 fps at roughly 400 px wide; **a MacBook Air M1 held a stable 60 fps**; Chrome on the Intel machine was fine; disabling Safari's "WebGL via Metal" fixed Intel Safari. One reply said bloom cost mostly tracks total GPU load. https://discourse.threejs.org/t/unrealbloompass-poor-performance-on-macos-safari-with-intel/42606
6. `UnrealBloomPass` (local source) already runs its blur targets at half the given resolution (`Math.round(resolution.x / 2)`), so it is cheaper than its constructor size suggests.
7. `Water2` (local header) supports reflections, refractions and flow maps, cites Vlachos' SIGGRAPH 2010 water-flow paper, and renders reflector and refractor textures (default 512 x 512) in addition to the main pass. Options include `flowMap`, `flowSpeed` (default 0.03), `reflectivity` (default 0.02).
8. Depth-based shoreline foam in three.js needs a `DepthTexture` render target of the terrain; one thread reports a "feedback loop" warning when depth of the whole scene is read while rendering it, and a workaround of rendering a cloned terrain scene. Author calls it extra processing "not suitable for everyone". https://discourse.threejs.org/t/unlit-water-shader-with-foam/11641
9. Scrollama: IntersectionObserver based (no scroll listeners); `onStepEnter`, `onStepExit`, `onStepProgress` (0 to 1); default offset 0.5; no runtime dependencies; v3.2.0. https://github.com/russellgoldenberg/scrollama
10. Scrollytelling craft (Flourish): one insight per step, mute secondary elements, animate transitions between states, captions beside the visual not over it. https://flourish.studio/blog/scrollytelling-examples/
11. NYT climate team (Storybench): a 30-day event reads fast in prose and slow in animation, so they met in the middle; about half the effort went into sentence length and deciding whether map or text carries each point; they limited the piece to "three really solid points". https://www.storybench.org/scrollytelling-innovation-new-york-times-journalists-on-climate-change-visualization-and-intense-teamwork/
12. ProPublica levee piece: scripted the video a month before filming, staged scenarios in sequence (no levee, setback, close, unequal), and tied the miniature to a real place and real inundation maps. https://www.fipp.com/news/propublica-levee-story-brings-flooding-life/
13. Reduced motion (web.dev): static by default, add motion inside `@media (prefers-reduced-motion: no-preference)`; in JS use `matchMedia('(prefers-reduced-motion: reduce)')`; WCAG 5-second rule: auto-starting, non-essential motion longer than 5 s needs a pause/stop control; avoid infinite loops; flashes at most 3 per second. https://web.dev/learn/accessibility/motion
14. `stroke-dashoffset` animated by a keyframe equal to dash plus gap makes dashes travel along an SVG path seamlessly; negative offset moves forward. https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/stroke-dashoffset
15. Search-only, NOT opened (treat as leads): three.js `webgl_water_flowmap` example (raw URL returned 404), gamedev.net shaderlab foam-with-flow-mapping, Codrops Theatre.js fly-through (2023), Esri Huaraz flood story map (staged time steps).

## Ranked techniques (at most 10)

### 1. Depth haze: real fog plus a sky-matched background (1.5 h, risk low)
- What: distant ridges fade into pale blue-grey, which sells scale of the Himalayan valley and hides the overview-tile edge. Near-zero GPU cost.
- How: in `main.js` set `scene.fog = new THREE.Fog('#8297a5', near, far)` with the same colour as `scene.background`; pick `near` about 1.5x the camera-to-lake distance and `far` about the valley length (scene units are km; tune with the Valley preset). In `floodfront.js` and the mist material add `fog: true`, merge `THREE.UniformsLib.fog` into the uniforms, and add `#include <fog_pars_vertex>`, `<fog_vertex>` (needs `mvPosition`), `<fog_pars_fragment>`, `<fog_fragment>` before the tonemapping include. Optionally a second lighter tint toward the sun for warm backlight (inference).
- Source: facts 3 and the Fog docs page.
- Check: a unit test that the fog colour equals the background; one small crop at the Valley preset.

### 2. Authored spline fly-through for the opening autoplay (3 to 4 h, risk medium)
- What: replace "lerp toward a point 2.5 km behind the front" with a designed path: start low over the lake, rise, then sweep down the valley and pull back to Valley view. Gives a cinematic shot instead of a chase.
- How: `const path = new THREE.CatmullRomCurve3(keyPoints, false, 'centripetal')` (centripetal is my choice to avoid overshoot; not from a source). Progress `u` is driven by `minute` (flood time) so camera and flood stay locked. Use `getPointAt(u)` and look at `getPointAt(min(u + 0.03, 1))`, never `getPoint`, to avoid speed-ups (fact 1). Damp `u` with the existing `1 - exp(-dt * k)` pattern (fact 2 uses the same idea). Keep the existing terrain-clearance clamp (`terrainHeight + 0.35`). Ease key moments with `cubic-bezier(.2,.8,.2,1)` from DESIGN.md. Any `controls` 'start' event cancels it (already the pattern). Reduced motion: jump between presets, no travel.
- Source: facts 1, 2; DESIGN.md opening sequence.
- Risk: authoring key points by eye takes iteration; add a `?debug` helper that logs `camera.position` so points can be captured.

### 3. Pinned scene plus staged scroll reveal for the five stages (4 to 6 h, risk medium)
- What: the scene stays pinned while each pipeline stage section scrolls; entering a stage changes the camera preset and what is highlighted (Acquire: satellite and beam; Forecast: lake; Flood: follow; Impact: settlements). One idea per step.
- How: either add scrollama (ESM from a CDN or copied into `viewer/lib/`, no build) or write a 20-line `IntersectionObserver` with `rootMargin: '-50% 0px -50% 0px'` (inference: this matches scrollama's 0.5 offset). On enter, call the existing `setPreset()` and fire the stage's reveal. Use `onStepProgress` only where a continuous mapping makes sense (e.g. the flood slider position in stage 4), not for everything.
- Pacing rule from the NYT piece (fact 11): the 3D flood is about 4 model hours; budget real seconds per beat and cut text rather than speed.
- Source: facts 9, 10, 11.

### 4. Pipeline data pulses plus count-up numbers (3 h, risk low)
- What: in the stage rail and between stage sections, a small dot travels the connecting line when a stage becomes active or when a parameter changes and the downstream stage recomputes. Numbers settle with a short count-up.
- How: SVG `<path>` with `stroke-dasharray="2 14"` and a CSS keyframe moving `stroke-dashoffset` by exactly 16 (fact 14). On parameter change, add a class that runs one pass (not infinite, fact 13), then removes itself. Count-up: `requestAnimationFrame`, 400 ms, ease-out, `font-variant-numeric: tabular-nums` (IBM Plex Mono already) so digits do not jitter; skip animation under reduced motion and show the final value. Never animate data cells in the forecast month grid (DESIGN.md: "none for data").
- Provenance tags: fade the tag in after the number lands, so the eye reads value then source (inference, design choice).
- Source: facts 13, 14.

### 5. Flood front "bore": displaced leading edge plus spray upgrade (3 to 4 h, risk medium)
- What: the front currently reads as a texture. A real surge has a raised, breaking leading wall and spray thrown forward.
- How: in the ribbon vertex shader add a height term `bore = H * smoothstep(0.0, L, frontDist) * exp(-frontDist / k)` using `uFront` (a uniform you already update) so the front is a short raised wall; keep geometry, no extra draw call. For spray, give each of the 200 mist points a per-point velocity and gravity arc in the vertex shader (`position + v*t + g*t*t`) driven by an `age` attribute you already compute on the CPU, and add a second, smaller point layer with additive blending. Cheap: still one `Points` draw. Keep the honesty rule: depth numbers come from the model, the bore is purely visual; add a line to the footer note.
- Source: none for the formula (inference). Spray pattern is consistent with the instanced-particle approach discussed in https://discourse.threejs.org/t/unlit-water-shader-with-foam/11641 (fact 8 thread).
- Risk: a visual wall may look taller than the modelled depth; cap its height to a fraction of `vDepth`.

### 6. Reduced-motion and 5-second rule as a feature, not an afterthought (1 h, risk low)
- What: the opening autoplay loops until touched, which is exactly what WCAG's 5-second rule targets (fact 13). Add a visible Pause/Replay, which `#play` mostly provides, and make it work for the whole autoplay including camera.
- How: one `motion` module exporting `reduced()` and a `change` listener (main.js already has `reducedMotion`); route every new animation (items 2, 3, 4, 5) through it. Under reduce: static fallback frame (flood at final state, Valley view), no looping spray, no dash travel.
- Source: fact 13. Judges notice this; low cost.

### 7. CSS vignette and film-grain overlay instead of a GPU vignette pass (0.5 h, risk very low)
- What: focus and a printed, scrapbook feel with zero render cost.
- How: a pseudo-element over `#scene` with `radial-gradient(ellipse at 50% 55%, transparent 55%, rgba(20,30,40,.28) 100%)`, `pointer-events: none`, and the 20 px radius of the window clipping it. Add after tests, because DESIGN.md says "no shadows stacked on shadows"; keep it subtle. (Inference: that a gradient overlay is free relative to a composer pass; not benchmarked.)
- Alternative: pmndrs `VignetteEffect` inside an `EffectPass` (fact 4) only if you adopt a composer anyway.

### 8. Selective, half-res bloom for specular glints only (3 h, risk medium, low reward)
- What: glints on lake and flood spec. Facts say bloom on an M1 is fine (fact 5, single anecdote) and `UnrealBloomPass` blurs at half res (fact 6), but the scene is pale daylight, where bloom washes out rather than glows.
- How: `EffectComposer` + `RenderPass` + `UnrealBloomPass(new Vector2(w/2, h/2), 0.25, 0.4, 0.92)` + `OutputPass`; threshold high so only the specular term passes. Be aware: composer disables canvas MSAA unless you give it a multisampled target (`new WebGLRenderTarget(w, h, {samples: 4})`), which costs more (inference, from three.js behaviour I know, not verified here). If tone mapping is added, `OutputPass` does it.
- Do last, only if a judge-facing crop shows the water looks flat.

### 9. Animated lake surface with cheap shader (2 h, risk low)
- What: the lake is currently a static blue standard material. Reuse the ribbon's own `noiseGradient` to get slow ripples, fresnel to the sky colour, and a faint sun glint. A bursting lake that looks alive in the first seconds helps the "problem first" opening.
- How: a small `ShaderMaterial` on the existing lake mesh; add `fog: true` per item 1; add a drain effect for the "breach" moment by scaling ripple amplitude with a `uBreach` uniform (inference).
- Why not Water2: it renders reflection and refraction textures (fact 7), i.e. extra scene passes, for a lake that is small on screen; also needs UVs the current quad mesh lacks. Flow maps (the headline technique in the search results) are also redundant on the ribbon because its UV `y` already runs along the flow (read in `floodfront.js`). This is my inference from the code, not a source claim.

### 10. Adaptive pixel ratio governor (1.5 h, risk low)
- What: guarantees smooth motion when items 1 to 9 stack up, and on judges' lower-end laptops.
- How: `window.__fps` already exists. Every second, if fps < 50 for 3 consecutive seconds drop `renderer.setPixelRatio` by 0.25 (floor 1.0); if fps > 58 for 5 seconds raise (cap `min(devicePixelRatio, 2)`). Fact 5 shows canvas size is the dominant lever for bloom cost. No source for the thresholds; they are my tuning.

## Suggested order (about 18 to 22 h of work in total; pick by time left)
1. Item 1 (fog), 6 (reduced motion), 7 (vignette): about 3 h, biggest look gain per hour.
2. Item 2 (camera) and 5 (bore and spray): the "strong motion" the brief asks for.
3. Item 3 and 4 together with workbench build step E (docs/WORKBENCH.md).
4. Items 9, 10, 8 if time remains.

## Gaps and honesty notes
- No M1 frame-time numbers were found for fog, bloom or spray in this codebase. The only M1 datapoint is one forum anecdote (fact 5). Measure with the existing `window.__fps` before and after each item.
- Inferences are labelled "inference" inline. Everything not marked so is traceable to a source above or to a local file read.
- The three.js flow-map example page and several search-only leads were not opened (fact 15), so I make no claims about their code.
