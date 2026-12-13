# Build brief v3 (Claude plans, Codex builds). Read with docs/DESIGN.md (look), docs/WORKBENCH.md (content), docs/REVIEW_DESIGN.md (critique), docs/RESEARCH_MOTION.md (techniques).

Goal: a demo a judge remembers and an engineer can use. The first five seconds show the problem (a lake bursts and the flood runs down the valley). Everything moves with purpose. The layout is tight, readable, accessible.

## Job 1 of 2: shell, layout, motion, accessibility (this job). Job 2 adds the workbench stages.

### Layout (fixes the current sprawl)
- App shell exactly `100dvh`, no page-level vertical scroll on desktop (>= 1100 px). Three regions: `header` (56 px), `main` split into scene (flex 1, the hero, left or full-bleed) and a right **stage rail** (width clamp(360px, 30vw, 480px), its own scroll container with `scroll-snap-type: y proximity`), and a footer line (honesty note) of 40 px. The scene is pinned and never scrolls away; the stage rail scrolls and the active stage drives the scene (camera, which layer is highlighted).
- Left of the scene is nothing: scene starts at the left edge below the header, with a rounded-corner inner inset of 16 px. Headline and caption sit over the scene in the bottom-left on a plain solid ground block (no scrims, no glass).
- Below 1100 px: single column; scene 60dvh sticky at top; stage rail below; strip removed; everything reflows without horizontal scroll at 390 px.
- Remove the probability strip canvas and `strip.js` usage entirely (replace with the month grid in Job 2; for Job 1 leave an empty `#forecast-grid` container inside stage 3).

### Opening sequence (autoplay, the signature moment)
1. 0-1.2 s: ground colour, then the terrain reveals radially outward from the lake (animated uniform or opacity ramp on the meshes); skeleton while loading is a contour-line SVG that traces itself (stroke-dashoffset 900 ms) and crossfades when `window.__ready`.
2. Caption types in: `3 October 2023. A glacier lake at 5,200 m in Sikkim bursts.` (one caption element, `aria-live="polite"`).
3. Camera: authored `THREE.CatmullRomCurve3` path (lake -> chase above the front -> pull back to the Valley view), sampled with `getPointAt(u)` where u is driven by flood time; look-at target ahead of the front; clamp above terrain (existing clearance logic). Flood front runs at 16x.
4. Settlement markers (places.json): when the front arrives, a ring expands (200 ms), the label slides in 8 px over 240 ms with `cubic-bezier(.2,.8,.2,1)`, arrival minute counts up, peak depth shown; Chungthang label says "position approximate".
5. When the front passes Chungthang: headline cross-fades to the italic question `Could satellites have warned us?`, 200 ms beat, then the verdict `No.` appears (scale 1.4 -> 1, 420 ms ease-out, sienna) with the caption `No warning issued`. The verdict is hidden (`visibility: hidden`, aria-hidden false only after reveal) until then; with reduced motion it is shown immediately.
6. Any pointer, key or control input cancels the autoplay and releases the camera. A `Replay` button restarts. Reduced motion: no autoplay camera travel, Valley view with front at the end, all content visible.

### Scene polish (from the review and research)
- `scene.fog` (colour matched to the background) plus fog chunks in the flood and mist shaders; subtle vignette is NOT needed.
- Smooth terrain normals (bilinear from the heights), cooler snow tint; soften the lake edge with a thin shoreline highlight and a slow ripple.
- Satellite swath: opacity down to 0.18, colour `#2b6f96`, with a thin scan line sweeping the footprint every 3 s; the flood must be the most saturated thing in the scene.
- Flood: keep the current shader; add the leading "bore" (raise the front 3 depth-cells up to 1.6x depth with a short ramp) and keep the mist.
- Camera control: dark translucent segmented control (not a pale pill).

### Pipeline rail
A vertical five-node rail on the left edge of the stage rail: Acquire, Track, Forecast, Flood, Impact (condensed caps, 13 px). The active node fills as the user scrolls (IntersectionObserver, no library); during the autoplay a dot travels the rail. Nodes are buttons (scroll to stage), 44 px targets, `aria-current="step"` on the active one.

### Motion rules
Tokens: `--ease: cubic-bezier(.2,.8,.2,1)`; durations 120/240/420 ms. Count-up numbers (tabular-nums, 700 ms) when a number enters view or changes, except live data readouts during playback which update without easing. Stagger 60 ms for table rows. All motion disabled or reduced under `prefers-reduced-motion: reduce` (no transforms, no camera travel, no count-up).

### Accessibility (acceptance criteria, tested)
- Base text 16 px, small text never under 14 px, mono numerals 14 px minimum. Line height >= 1.5 for body.
- All interactive targets >= 44 x 44 px including the README link (use padding).
- Landmarks: `header`, `main`, `nav` (pipeline rail, `aria-label`), `aside` or `section` per stage with `aria-labelledby`, `footer`. A visible-on-focus "Skip to content" link first in the DOM.
- Visible focus ring: 3 px sienna-on-ink double outline, offset 2 px, on every control. Keyboard: Tab order follows the visual order; Space toggles play; arrow keys step the scrubber by 1 minute (Shift: 10).
- Contrast: body text vs ground >= 7:1; sienna text (`#b0501e`) only at 24 px and above or darkened to `#8f3d12` for small text; verify with a script, all pairs >= 4.5:1.
- Colour never carries meaning alone: the flood-reached markers also change shape/label text ("reached", with minute).
- Live regions: `#caption` polite; flood clock and front readouts are NOT live (too chatty) but a visually hidden `aria-live="polite"` status announces "Flood reached Lachen at minute 60" once per settlement.
- Canvas has `role="img"` and a text alternative in the figcaption describing the current view; the 3D scene is not required to read the content (all numbers also appear as text).
- No horizontal scroll at 390 px; text resize to 200 % does not clip.

### Keep working
IDs: `scene`, `status`, `verdict`, `forecast-summary`, `stations` (tbody), `play`, `time`, `clock`, `front`, `discharge`, `station-labels`, `fps`; camera buttons `Lake`, `Valley`, `Follow flood`; speed select with `16×`; globals `window.__ready`, `__fps`, `__camInfo`, `__intro()` returning {playing, reached[], verdictShown}. Existing tests (`viewer/test/*.mjs`) must pass; update `interact.mjs` for the new flow and add checks that the verdict is hidden until the reveal and that `Lachen` is in `__intro().reached`.

### Files you may edit
`viewer/index.html`, `viewer/main.js`, `viewer/ui/*` (new modules welcome: intro.js, camera-rig.js, rail.js, countup.js), `viewer/models/*`, `viewer/test/*`. Not `viewer/lib/*`. No git, no network, no new dependencies (three.js and the vendored fonts only).

### Report
Under 60 words: what is done, what you could not verify (Chromium is usually blocked in your sandbox).

## Job 2 (after job 1): the five workbench stages per docs/WORKBENCH.md using viewer/lib/cascade.js and viewer/lib/forecast.js (forecast in a Web Worker so the page never freezes; it takes 1.5 to 2 s for 1500 particles).

## Acceptance test added after review of the current build (must pass)
Screenshots at 40 minutes in Follow/chase mode show only the tan front blob; the wet ribbon behind it is hidden by the gorge walls. Fix the camera rig so the flood is visible, and prove it with code: add `visibleWetFraction` to `window.__camInfo()`: sample about 40 points along the wet part of the ribbon, raycast from the camera to each against the terrain meshes (THREE.Raycaster, near 0.01), count a point visible if it is inside the frustum and the ray hits nothing closer than the point (tolerance 20 m). `viewer/test/interact.mjs` must assert `visibleWetFraction >= 0.5` at model minutes 20, 40 and 60 in chase mode, and print the three values. Chase camera guidance: sit 3 to 4 km behind and 1.8 to 2.5 km above the front, offset sideways toward the more open side of the valley (test both sides by raycast and choose the one with more visible points), look at a point 1 km ahead of the front, and raise height until visibility passes (cap 4 km).
