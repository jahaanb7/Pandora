// Pandora viewer: scroll-directed 3D replay of a glacier-lake flood. Units: kilometres. x east, z south, y up.
import * as THREE from 'three';
import { build as buildS1 } from './models/sentinel1.js';
import { build as buildFlood } from './models/floodfront.js';
import { sampleFlood } from './ui/flood.js';
import { prepareTerrainRaycast } from './ui/terrain-raycast.js';
import { wetPoints, visibleWetFraction } from './ui/camera-rig.js';
import { countUp } from './ui/countup.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
const fetchBin = async (u, T) => new T(await (await fetch(u)).arrayBuffer());
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const siteIds = (await getJSON('data/sites/index.json')).sites;
const SITE = siteIds.includes(new URLSearchParams(location.search).get('site')) ? new URLSearchParams(location.search).get('site') : 'south-lhonak';
const BASE = `data/sites/${SITE}/`;
const [site, flood, placesData, meta, allSites] = await Promise.all([getJSON(BASE + 'site.json'), getJSON(BASE + 'flood.json'), getJSON(BASE + 'places.json'), getJSON(BASE + 'terrain_meta.json'), Promise.all(siteIds.map(id => getJSON(`data/sites/${id}/site.json`)))]);
const [ovH, crH, lakeMask] = await Promise.all([fetchBin(BASE + 'terrain_overview.bin', Int16Array), fetchBin(BASE + 'terrain_crop.bin', Int16Array), fetchBin(BASE + 'lake_mask.bin', Uint8Array)]);
const T_END = Math.ceil(flood.frames.at(-1).t_min);

// ---------- page text ----------
document.title = `${site.title} · Pandora`;
$('#kicker').textContent = site.kicker;
const title = $('#title'); title.setAttribute('aria-label', site.title);
site.title.split(' ').forEach((word, i) => { const w = document.createElement('span'); w.className = 'w'; w.setAttribute('aria-hidden', 'true'); const s = document.createElement('span'); s.style.setProperty('--i', i); s.textContent = word; w.append(s); title.append(w, ' '); });
$('#lede').textContent = site.lede;
$('#event-title').textContent = site.event.title;
$('#story').replaceChildren(...site.story.map(t => Object.assign(document.createElement('p'), { textContent: t })));
$('#stats').replaceChildren(...site.stats.map(([label, value, unit]) => { const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'), n = document.createElement('span'); dt.textContent = label; n.textContent = value; n.dataset.count = typeof value === 'number' ? value : ''; dd.append(n); const u = document.createElement('small'); u.textContent = unit; dd.append(u); d.append(dt, dd); return d; }));
const sw = $('#switch');
allSites.forEach((s, i) => { const a = document.createElement('a'); a.className = 'chip'; a.href = `?site=${s.id}`; a.setAttribute('aria-current', String(s.id === SITE)); a.innerHTML = `<i aria-hidden="true">${i + 1}</i>`; a.append(`${s.short} · ${s.event.date.slice(0, 4)}`);
  a.addEventListener('click', e => { if (s.id === SITE || e.metaKey || e.ctrlKey) return; e.preventDefault(); document.body.classList.add('leaving'); setTimeout(() => { location.search = `?site=${s.id}`; }, reducedMotion.matches ? 0 : 650); }); sw.append(a); });
sw.setAttribute('aria-label', 'Choose a lake: compare two real events');

// ---------- map style ----------
let mapStyle = 'natural';
const LZ = meta.lake.z, O = meta.overview, C = meta.crop, VE = 1.4;
const Y = h => ((h - LZ) * VE) / 1000;
const ramp = [[-1500, '#2c5a4c'], [-700, '#6d8f58'], [-100, '#b9b77a'], [500, '#b78b5e'], [1000, '#e9e2da'], [1500, '#ffffff']].map(([d, c]) => [d, new THREE.Color(c)]);
function colorFor(h, ny, mode) {
  const c = new THREE.Color(), d = h - LZ;
  if (mode === 'elevation') { let i = 1; while (i < ramp.length - 1 && d > ramp[i][0]) i++; const [d0, c0] = ramp[i - 1], [d1, c1] = ramp[i]; return c.copy(c0).lerp(c1, THREE.MathUtils.clamp((d - d0) / (d1 - d0), 0, 1)).multiplyScalar(0.6 + 0.4 * ny); }
  if (mode === 'relief') { const g = 0.18 + 0.62 * ny ** 1.4; return c.setRGB(g * 0.93, g * 0.97, g); }
  if (d > 555 && ny > 0.6) return c.set('#ddebf5');
  if (d > 255 && ny > 0.75) return c.set('#c4d5e2');
  if (ny < 0.55) return c.set(d > 405 ? '#6f6a63' : '#7b6f60');
  if (d < 205) return c.set(d < -700 ? '#5f7550' : '#767a5e');
  return c.set('#8b8579');
}
function buildMesh(H, rows, cols, dx, dy, x0, z0, skipRect) {
  const pos = new Float32Array(rows * cols * 3);
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { const i = (r * cols + q) * 3; pos[i] = x0 + (q * dx) / 1000; pos[i + 1] = Y(H[r * cols + q]); pos[i + 2] = z0 + (r * dy) / 1000; }
  const idx = [];
  for (let r = 0; r < rows - 1; r++) for (let q = 0; q < cols - 1; q++) {
    if (skipRect && r >= skipRect[0] && r < skipRect[1] && q >= skipRect[2] && q < skipRect[3]) continue;
    const a = r * cols + q; idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const l = Math.max(0, q - 1), right = Math.min(cols - 1, q + 1), up = Math.max(0, r - 1), down = Math.min(rows - 1, r + 1);
    const n = new THREE.Vector3(-(H[r * cols + right] - H[r * cols + l]) * VE / ((right - l) * dx), 1, -(H[down * cols + q] - H[up * cols + q]) * VE / ((down - up) * dy)).normalize();
    g.attributes.normal.setXYZ(r * cols + q, n.x, n.y, n.z);
  }
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(rows * cols * 3), 3));
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 })); mesh.userData.H = H; return mesh;
}
function recolor(mesh) {
  const H = mesh.userData.H, g = mesh.geometry, n = g.attributes.normal.array, col = g.attributes.color.array;
  for (let i = 0; i < H.length; i++) { const c = colorFor(H[i], n[i * 3 + 1], mapStyle); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.attributes.color.needsUpdate = true;
}

// ---------- renderer and scene ----------
const MIST = '#a7b9b8';
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
let dpr = Math.min(devicePixelRatio, 1.75); renderer.setPixelRatio(dpr); $('#gl').appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(MIST); scene.fog = new THREE.Fog(MIST, 22, 150);
const revealUniform = { value: reducedMotion.matches ? 1000 : 0 }, rippleTime = { value: 0 };
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.set(-6, 5, -4); scene.add(sun, new THREE.HemisphereLight(0xbcd4ee, 0x5a5648, 0.9));
const lake = new THREE.Vector3(((meta.lake.lon - O.lon0) * 3600 * C.dx_m) / 1000, 0, ((O.lat0 - meta.lake.lat) * 3600 * C.dy_m) / 1000);
const crop0 = [(C.tile_col0 * C.dx_m) / 1000, (C.tile_row0 * C.dy_m) / 1000];
function terrainHeight(x, z) {
  const cq = (x - crop0[0]) * 1000 / C.dx_m, cr = (z - crop0[1]) * 1000 / C.dy_m;
  const inCrop = cq >= 0 && cq <= C.cols - 1 && cr >= 0 && cr <= C.rows - 1, grid = inCrop ? C : O, heights = inCrop ? crH : ovH;
  const q = THREE.MathUtils.clamp(inCrop ? cq : x * 1000 / O.dx_m, 0, grid.cols - 1), r = THREE.MathUtils.clamp(inCrop ? cr : z * 1000 / O.dy_m, 0, grid.rows - 1);
  const col = Math.min(Math.floor(q), grid.cols - 2), row = Math.min(Math.floor(r), grid.rows - 2), u = q - col, v = r - row, a = row * grid.cols + col;
  return Y((1 - v) * ((1 - u) * heights[a] + u * heights[a + 1]) + v * ((1 - u) * heights[a + grid.cols] + u * heights[a + grid.cols + 1]));
}
const skip = [Math.floor(C.ov_row0) + 1, Math.floor(C.ov_row0 + C.rows / 4) - 1, Math.floor(C.ov_col0) + 1, Math.floor(C.ov_col0 + C.cols / 4) - 1];
const overview = buildMesh(ovH, O.rows, O.cols, O.dx_m, O.dy_m, 0, 0, skip), crop = buildMesh(crH, C.rows, C.cols, C.dx_m, C.dy_m, crop0[0], crop0[1], null);
[overview, crop].forEach(m => { recolor(m); scene.add(m); prepareTerrainRaycast(m); m.geometry.computeBoundingBox();
  m.material.onBeforeCompile = shader => {
    shader.uniforms.uReveal = revealUniform; shader.uniforms.uLake = { value: new THREE.Vector2(lake.x, lake.z) };
    shader.vertexShader = 'varying vec2 vGround;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;');
    shader.fragmentShader = 'uniform float uReveal; uniform vec2 uLake; varying vec2 vGround;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (distance(vGround, uLake) > uReveal) discard;');
  }; });
{ const p = [], ix = [], y = Y(LZ) + 0.004;
  for (let r = 0; r < C.rows - 1; r++) for (let q = 0; q < C.cols - 1; q++) if (lakeMask[r * C.cols + q] && lakeMask[r * C.cols + q + 1] && lakeMask[(r + 1) * C.cols + q] && lakeMask[(r + 1) * C.cols + q + 1]) {
    const i = p.length / 3, x = crop0[0] + (q * C.dx_m) / 1000, z = crop0[1] + (r * C.dy_m) / 1000, w = C.dx_m / 1000, d = C.dy_m / 1000;
    p.push(x, y, z, x + w, y, z, x, y, z + d, x + w, y, z + d); ix.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
  const water = new THREE.MeshStandardMaterial({ color: '#4f7f8c', roughness: 0.25, metalness: 0.1, side: THREE.DoubleSide });
  water.onBeforeCompile = s => { s.uniforms.uTime = rippleTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += 0.001 * sin(position.x * 90.0 + uTime * 0.5) * cos(position.z * 70.0 + uTime * 0.3);'); };
  scene.add(new THREE.Mesh(g, water)); }
const sat = buildS1(THREE), satPos = new THREE.Vector3(lake.x - 1.6, Y(LZ) + 1.5, lake.z - 0.4); sat.scale.setScalar(3); sat.position.copy(satPos); sat.rotation.y = 0.5; sat.visible = false; scene.add(sat);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.02, 600), target = new THREE.Vector3();

// ---------- flood ribbon and places ----------
const points = flood.path.x_km.map((x, i) => new THREE.Vector3(x, Math.max(Y(flood.path.ground_m[i]), terrainHeight(x, flood.path.z_km[i])), flood.path.z_km[i]));
const lift = 0.008, ribbon = buildFlood(THREE, points.map(p => p.clone().add(new THREE.Vector3(0, lift, 0))), 0.32, (x, z) => terrainHeight(x, z) + lift); scene.add(ribbon);
function pathAt(distance) {
  const ds = flood.path.d_km, d = THREE.MathUtils.clamp(distance, ds[0], ds.at(-1)), i = Math.max(1, ds.findIndex(v => v >= d));
  return points[i - 1].clone().lerp(points[i], (d - ds[i - 1]) / (ds[i] - ds[i - 1]));
}
const places = [...placesData.places].sort((a, b) => a.km - b.km);
const labels = places.map(place => {
  const point = pathAt(place.km), element = document.createElement('span'); element.className = 'station-label'; element.hidden = true; $('#station-labels').append(element);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: '#f1f6ea' })); marker.position.copy(point); scene.add(marker);
  return { element, point, marker, place, reached: false };
});
const bounds = new THREE.Box3().setFromPoints(points), center = bounds.getCenter(new THREE.Vector3());

// ---------- camera presets ----------
const lakeTarget = lake.clone().add(new THREE.Vector3(0.6, 0.2, -0.8)), lakeOffset = new THREE.Vector3(-3.6, 3.2, 4.2).add(lake).sub(lakeTarget);
function valleyPosition() {
  const size = bounds.getSize(new THREE.Vector3()), distance = Math.max(size.z, size.x / camera.aspect) / (2 * Math.tan(THREE.MathUtils.degToRad(25))) * 1.25;
  return center.clone().add(new THREE.Vector3(0, distance, distance * 0.32));
}
let preset = 'lake', focus = null, minute = 0, playing = false, sample = sampleFlood(flood, 0), chaseCache = null, spin = 0;
camera.position.copy(lakeTarget).add(lakeOffset); target.copy(lakeTarget);
function followView() {   // high oblique look-down at the front: gorge walls cannot hide the ribbon
  const end = flood.path.d_km.at(-1), d = Math.min(Math.max(sample.distance, 0.5), end), p = pathAt(d), dir = pathAt(Math.min(d + 1.5, end)).sub(pathAt(Math.max(d - 1.5, 0))).setY(0).normalize();
  const position = p.clone().addScaledVector(dir, -4).add(new THREE.Vector3(0, 5.5, 0)); position.y = Math.max(position.y, terrainHeight(position.x, position.z) + 2);
  return { position, target: p.clone().addScaledVector(dir, 1.5), fov: 52 };
}
function setPreset(name) { preset = name; focus = null; sat.visible = name === 'lake' && minute === 0; }
const camOf = { lake: 'lake', valley: 'valley', follow: 'follow' };
const sectionObserver = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) setPreset(camOf[e.target.dataset.cam] ?? 'lake'); }), { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
$$('[data-cam]').forEach(s => sectionObserver.observe(s));
const revealObserver = new IntersectionObserver(entries => entries.forEach(e => { if (!e.isIntersecting) return; e.target.classList.add('in'); revealObserver.unobserve(e.target);
  e.target.querySelectorAll('[data-count]').forEach(n => { if (n.dataset.count !== '') { const v = Number(n.dataset.count); countUp(n, v, x => v % 1 ? x.toFixed(1) : Math.round(x).toLocaleString('en')); } }); }), { threshold: 0.2 });
$$('.glass').forEach(g => { g.classList.add('reveal'); revealObserver.observe(g); });

// ---------- flood control: scroll, play, slider ----------
const slider = $('#time'), play = $('#play'), floodSection = $('#flood');
slider.max = T_END; $('#speed').value = '16'; play.removeAttribute('aria-keyshortcuts');
function setPlaying(v) { playing = v; play.textContent = v ? 'Pause' : 'Play'; play.setAttribute('aria-pressed', String(v)); }
play.addEventListener('click', () => { if (!playing && minute >= T_END) minute = 0; setPlaying(!playing); updateFlood(); });
slider.addEventListener('input', () => { setPlaying(false); minute = Number(slider.value); updateFlood(); });
slider.addEventListener('keydown', e => { if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return; e.preventDefault(); setPlaying(false); minute = THREE.MathUtils.clamp(minute + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1) * (e.shiftKey ? 10 : 1), 0, T_END); updateFlood(); });
let lastScroll = scrollY;
addEventListener('scroll', () => {
  const r = floodSection.getBoundingClientRect(), view = floodSection.firstElementChild.clientHeight, span = r.height - view;
  if (r.top <= 0 && r.bottom >= view && Math.abs(scrollY - lastScroll) > 0) { setPlaying(false); minute = THREE.MathUtils.clamp(-r.top / span, 0, 1) * T_END; updateFlood(); }
  else if (r.top > 0 && minute > 0 && !playing) { minute = 0; updateFlood(); }
  lastScroll = scrollY;
}, { passive: true });
const announced = new Set(), fmtArrival = v => v == null ? '—' : `${Math.round(v)}`;
function updateFlood() {
  sample = sampleFlood(flood, minute); ribbon.userData.setDepths(sample.h, VE / 1000); ribbon.userData.setFront(ribbon.userData.frontAtCell(sample.front)); slider.value = minute;
  sat.visible = preset === 'lake' && minute === 0;
  for (const l of labels) {
    const reached = l.place.arrival_min != null && minute >= l.place.arrival_min && sample.distance >= l.place.km - 0.01;
    if (reached && !announced.has(l.place.name)) { announced.add(l.place.name); $('#arrival-status').textContent = `Flood reached ${l.place.name} at minute ${l.place.arrival_min}`; }
    if (reached !== l.reached || !l.element.textContent) {
      l.reached = reached; l.element.classList.toggle('reached', reached);
      l.marker.material.color.set(reached ? '#ee8a4f' : '#f1f6ea'); l.marker.scale.set(reached ? 1.5 : 1, reached ? .5 : 1, reached ? 1.5 : 1);
      l.element.textContent = `${reached ? '◆' : '○'} ${l.place.name} · ${fmtArrival(l.place.arrival_min)} min`;
    }
  }
  const s = Math.round(minute * 60); $('#clock').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  slider.setAttribute('aria-valuetext', `${minute.toFixed(1)} model minutes`);
  $('#front').textContent = sample.front < 0 ? 'Dry' : `${sample.distance.toFixed(1)} km`;
  $('#discharge').textContent = sample.front < 0 ? '—' : `${Math.round(sample.Q[sample.front]).toLocaleString('en')} m³/s`;
}

// ---------- villages and planner ----------
const list = $('#places');
const rows = places.map(p => { const li = document.createElement('li'), l = labels.find(x => x.place === p); li.className = 'place';
  li.innerHTML = `<div><button type="button"></button><small></small></div><div class="num"></div><div class="num"></div><div class="margin"></div>`;
  li.querySelector('button').textContent = p.name; li.querySelector('small').textContent = `km ${p.km.toFixed(1)} · ${p.ground_m.toLocaleString('en')} m${p.approx ? ' · position approximate' : ''}`;
  const [, a, d] = li.children; a.innerHTML = `${fmtArrival(p.arrival_min)}<small>min to arrive</small>`; d.innerHTML = `${p.peak_depth_m}<small>m channel depth</small>`;
  li.addEventListener('click', () => { const dest = l.point; focus = dest; preset = 'focus'; }); list.append(li); return { p, el: li.querySelector('.margin') }; });
function plan() {
  const alert = Number($('#alert').value) || 0, evac = Number($('#evac').value) || 0;
  for (const { p, el } of rows) {
    if (p.arrival_min == null) { el.textContent = 'Not reached in model'; el.className = 'margin'; continue; }
    const m = Math.round(p.arrival_min - alert - evac); el.className = `margin ${m >= 0 ? 'ok' : 'bad'}`; el.textContent = m >= 0 ? `✓ ${m} min to spare` : `▲ short by ${-m} min`;
  }
}
$('#alert').addEventListener('input', plan); $('#evac').addEventListener('input', plan); plan();

// ---------- record, blind test ----------
const cmp = site.compare.filter(c => c.metric !== 'inflow_Mm3');
if (!cmp.length) $('#compare').closest('section').hidden = true;
$('#compare').replaceChildren(...cmp.map(c => {
  const max = Math.max(c.observed_high * 1.3, (c.modelled ?? 0) * 1.15), pct = v => `${(v / max) * 100}%`, d = document.createElement('div'); d.className = 'row';
  const lo = c.observed_low, hi = c.observed_high, w = Math.max(hi - lo, max * 0.012);
  d.innerHTML = `<div class="lab"><b></b><span></span></div><div class="track" role="img"><div class="range" style="left:${pct(lo)};width:${pct(w)}"></div><div class="mark" style="left:${pct(c.modelled ?? 0)}" data-v="${c.modelled} ${c.unit}"></div></div><p class="verd"></p>`;
  d.querySelector('b').textContent = c.label; d.querySelector('.lab span').textContent = `recorded ${lo === hi ? lo : `${lo} to ${hi}`} ${c.unit} · ${c.tag}`;
  d.querySelector('.track').setAttribute('aria-label', `Modelled ${c.modelled} ${c.unit}; recorded ${lo} to ${hi} ${c.unit}`);
  d.querySelector('.verd').textContent = `Model: ${c.modelled} ${c.unit}. ${c.within_20pct_of_range ? 'Within 20% of the recorded range.' : 'More than 20% outside the recorded range.'} Source: ${c.source}.`; return d; }));
$('#observed').replaceChildren(...site.observed.map(o => { const li = document.createElement('li'); for (const t of [o.label, o.value, o.tag]) { const s = document.createElement('span'); s.textContent = t; li.append(s); } li.title = o.source; return li; }));
if (site.hindcast) {
  const blind = await getJSON('data/blind_results.json'), s = blind.summary.p_filter, max = Math.max(...blind.results.map(r => r.p_filter));
  $('#warning').hidden = false;
  $('#verdict-line').textContent = `Highest forecast across ${blind.results.length} monthly runs: ${(max * 100).toFixed(1)}%. ${s.hits} of ${s.hit_windows} failure windows flagged, ${s.false_alarms} false alarms in ${s.nonevent_windows}.`;
  $('#months').replaceChildren(...blind.results.map(r => { const c = document.createElement('div'); c.className = 'cell' + (r.hit_window ? ' hit' : ''); c.title = `${r.issue}: ${(r.p_filter * 100).toFixed(1)}%${r.hit_window ? ' (failure window)' : ''}`; const i = document.createElement('i'); i.style.height = `${Math.max(2, r.p_filter * 100)}%`; c.append(i); return c; }));
  $('#months-note').textContent = 'Each cell is one monthly forecast of failure within 30 days. Outlined cells fall in the failure window. Data stopped at 31 December 2021 and the protocol was fixed before the run, which was done once. One event cannot show that the method works or fails; it shows what these data could and could not see.';
  const n = document.createElement('a'); n.href = '#warning'; n.textContent = 'Blind test'; $('.nav nav a[href="#record"]').after(n);
}

// ---------- map style control ----------
const segs = $$('[data-style]');
function setStyle(name) { mapStyle = name; recolor(overview); recolor(crop); segs.forEach(b => { b.setAttribute('aria-checked', String(b.dataset.style === name)); b.tabIndex = b.dataset.style === name ? 0 : -1; }); }
segs.forEach((b, i) => { b.addEventListener('click', () => setStyle(b.dataset.style)); b.addEventListener('keydown', e => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return; e.preventDefault(); const n = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (i + (e.key === 'ArrowRight' ? 1 : 2)) % 3; segs[n].focus(); setStyle(segs[n].dataset.style); }); });

// ---------- loop ----------
function resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); chaseCache = null; }
addEventListener('resize', resize); resize();
window.__camInfo = () => ({ preset, frontKm: sample.distance, minute, visibleWetFraction: visibleWetFraction(camera, [overview, crop], wetPoints(ribbon, sample)) });
window.__setMinute = m => { setPlaying(false); minute = m; updateFlood(); }; window.__site = SITE;
updateFlood(); window.__ready = true; requestAnimationFrame(() => document.body.classList.remove('loading'));
const startAt = performance.now(); let previous = null, slow = 1 / 60;
renderer.setAnimationLoop(ms => {
  const raw = previous === null ? 0 : (ms - previous) / 1000, dt = Math.min(raw, 0.1); previous = ms;
  if (playing) { minute = Math.min(T_END, minute + dt * Number($('#speed').value)); if (minute >= T_END) setPlaying(false); updateFlood(); }
  slow = slow * 0.9 + dt * 0.1;   // keep the frame rate above 24 fps: drop render resolution when frames run long
  if (slow > 1 / 26 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); slow = 1 / 40; }
  const t = reducedMotion.matches ? 0 : ms / 1000;
  sat.userData.update?.(t); ribbon.userData.update(t); rippleTime.value = t;
  revealUniform.value = reducedMotion.matches ? 1000 : Math.min(1000, Math.max(0, (ms - startAt - 300) / 1800) ** 2 * 260);
  let dest = null;
  if (preset === 'lake') { if (!reducedMotion.matches) spin += dt * 0.07; dest = { position: lakeTarget.clone().add(lakeOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spin)), target: lakeTarget }; }
  else if (preset === 'valley') dest = { position: valleyPosition(), target: center };
  else if (preset === 'follow') dest = followView();
  else if (preset === 'focus' && focus) dest = { position: focus.clone().add(new THREE.Vector3(-1.4, 1.1, 1.4)), target: focus };
  if (dest) {
    const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(raw, 0.5) * 2.6);
    camera.fov = THREE.MathUtils.lerp(camera.fov, dest.fov ?? 50, ease); camera.updateProjectionMatrix();
    camera.position.lerp(dest.position, ease); target.lerp(dest.target, ease);
  }
  camera.position.y = Math.max(camera.position.y, terrainHeight(camera.position.x, camera.position.z) + 0.3); camera.lookAt(target);
  for (const { element, point, reached } of labels) {
    const s = point.clone().project(camera);
    element.hidden = (!reached && !reducedMotion.matches) || s.z < -1 || s.z > 1 || Math.abs(s.x) > 0.95 || Math.abs(s.y) > 0.95;
    element.style.left = `${(s.x + 1) * innerWidth / 2}px`; element.style.top = `${(1 - s.y) * innerHeight / 2}px`;
  }
  renderer.render(scene, camera);
});
