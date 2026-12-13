# Viewer design brief (v2)

**The default here:** a dark dashboard, a card column on the right, Inter, one orange accent, "AI insights" copy. Not used.

**The idea:** the page is the answer to one question, "Would the satellites have warned us?" Three zones, each shaped by what it holds.
- Left column, the answer: the question set large, then a one-word verdict, then the evidence in small exact type.
- Right, the place: the 3D scene in a large window with rounded corners, real terrain.
- Bottom, the time: one strip that is the 3.5 years before the failure, ending at 3 Oct 2023.

**Reason for each choice (from this project):**
- Ground colour: the pale blue-grey of glacier ice at dawn (`#e4ecf1`), not cream and not dark. The 3D window is the only dark thing on the page.
- Accent: sediment sienna (`#b0501e`), the colour of the flood water. It marks only the event, the verdict and the flood. Nothing else is accent-coloured.
- Radar ticks use cold blue (`#2b6f96`). Optical ticks use ink at 45%.
- Type: Source Serif 4 (variable, files in `viewer/fonts/`) for the question and verdict; IBM Plex Sans Condensed for labels; IBM Plex Mono for every number. Serif at large size, condensed grotesque for small labels, mono for data: three voices with three jobs.
- No cards, no pills, no shadows stacked on shadows. Hairline rules (1 px, ink at 18%) separate sections.

## Spacing (Apple-style 8-point grid)
Margins 40 px (24 px below 900 px). Section gap 48. Label-to-content gap 8. Body 15/24. Small 12/16 with 0.02em tracking. Control height 44. Radius 20 on the 3D window, 10 on controls. Max line length 38 ch in the left column. Everything snaps to multiples of 8 except type.

## Layout (1440 x 900 reference)
- Grid: left column 440 px, gap 40, right column fills. Bottom strip full width, 176 px tall. Header is a single 56 px line (eyebrow left, README link right).
- Left column, top to bottom: eyebrow ("South Lhonak Lake, Sikkim · retrospective test"), question in Source Serif 4, weight 380, size clamp(44px, 5.4vw, 80px), line-height 0.98, letter-spacing -0.02em, three lines. Then the verdict `#verdict`: the word "No." at clamp(96px, 12vw, 176px) in sienna, followed on the same baseline by a small mono caption. Then 3 short paragraphs of evidence (copy below). Then the downstream table `#stations` (mono, no borders except hairlines).
- Right: `#scene` with the 3D canvas, camera buttons top-left as a segmented control, the credit line bottom-left, fps hidden unless `?debug`.
- Bottom strip (`#strip`): left 160 px is labels in condensed caps; the rest is the plot. Rows: radar passes (ticks above a baseline), clear optical passes (ticks below), and a probability curve in ink with the sienna prior as a thin dashed line, y-axis 0 to the maximum shown (label it), a sienna vertical rule at 3 Oct 2023 labelled "Lake fails". X axis: 2020-03 to 2023-10, year ticks in mono. Hover or keyboard arrows move a cursor and show the date, filter %, prior % in a small mono tooltip. Below the strip, one line holds the flood transport: Play/Pause, speed select, scrubber `#time`, clock `#clock`, `#front`, `#discharge`.

## Copy (plain, no hype; numbers come from the data files where marked)
- Eyebrow: `South Lhonak Lake, Sikkim · retrospective test`
- Question: `Would the satellites have warned us?`
- `#verdict`: `No.` and the caption `No warning issued` (the element's text must contain "No warning issued"; render "No." as a separate span with aria-hidden and keep the caption as visible text).
- Paragraph 1 (computed): `Highest forecast in {n} monthly runs: {max p_filter as %}. The lake failed on 3 October 2023. {hits} of {hit_windows} failure windows flagged, {false_alarms} false alarms in {nonevent_windows}.`
- Paragraph 2 (static): `The model watched Sentinel-2 images for the ground moving. Over winter, the moraine moved less than the measurement noise (about 0.3 to 0.4 m), so the model had nothing to go on and stayed at its prior.`
- Paragraph 3 (static): `One event cannot show that this method fails or works. It shows what these data could and could not see.`
- Stations heading: `Flood, minutes after the breach`; columns `km`, `arrives`, `peak m³/s`.
- Footer line under the 3D window: `Flood model: one dimension, assumed channel width, roughness and sediment load; not checked against the real flood. Satellite drawn larger than life.`
- No exclamation marks, no emoji, no "powerful", "seamless", "insights".

## Motion and states
Ease `cubic-bezier(.2,.8,.2,1)`, 240 ms for UI, none for data. Respect `prefers-reduced-motion` (no camera easing, no transitions). Visible focus ring 2 px ink with 2 px offset. All controls reachable by keyboard; Space toggles play. Buttons are plain rounded rectangles with a text label, 44 px high; the segmented camera control uses radio semantics.

## Responsiveness
Below 1100 px: single column, scene first at 60vh, then the answer, then the strip, then the table. Strip scrolls horizontally if narrower than 640 px.

## Keep (tests depend on these)
Element ids: `scene`, `status`, `verdict`, `forecast-summary`, `forecast` (now the strip canvas), `stations` (tbody), `play`, `time`, `clock`, `front`, `discharge`, `station-labels`, `fps`; camera buttons with visible texts `Lake`, `Valley`, `Follow flood`; the speed `select` with an option labelled `16×`; globals `window.__ready`, `window.__fps`, `window.__camInfo`.
