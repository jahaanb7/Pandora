// Tsho viewer: a map-tool UI over a 3D replay of a glacier-lake flood. Units: kilometres. x east, z south, y up.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { build as buildS1 } from './models/sentinel1.js';
import { build as buildFlood } from './models/floodfront.js';
import { sampleFlood } from './ui/flood.js';
import { prepareTerrainRaycast } from './ui/terrain-raycast.js';
import { wetPoints, visibleWetFraction } from './ui/camera-rig.js';
import { countUp } from './ui/countup.js';
import { buildVillages, buildRoute } from './ui/villages3d.js';
import { budget, hydro, peaks, fan, spark } from './ui/charts.js';
import { director } from './ui/choreo.js';
import { loadProfile, route as routeFlood } from './lib/cascade.js';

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
document.title = `${site.title} · Tsho`;
$('#kicker').textContent = site.kicker;
$('#title').textContent = site.title;
$('#lede').textContent = site.lede;
$('#problem').textContent = site.problem || '';
$('#stats').replaceChildren(...site.stats.map(([label, value, unit]) => { const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'), n = document.createElement('span'); dt.textContent = label; n.textContent = value; n.dataset.count = typeof value === 'number' ? value : ''; dd.append(n); const u = document.createElement('small'); u.textContent = unit; dd.append(u); d.append(dt, dd); return d; }));
$$('[data-count]').forEach(n => { if (n.dataset.count !== '') { const v = Number(n.dataset.count); countUp(n, v, x => v % 1 ? x.toFixed(1) : Math.round(x).toLocaleString('en')); } });
const sw = $('#switch');
allSites.forEach((s, i) => { const a = document.createElement('a'); a.className = 'chip'; a.href = `?site=${s.id}`; a.setAttribute('aria-current', String(s.id === SITE)); a.innerHTML = `<i aria-hidden="true">${i + 1}</i>`; a.append(`${s.short} ${s.event.date.slice(0, 4)}`);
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
let dpr = Math.min(devicePixelRatio, 1.5); renderer.setPixelRatio(dpr); $('#gl').appendChild(renderer.domElement);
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
const sat = buildS1(THREE), satPos = new THREE.Vector3(lake.x - 1.6, Y(LZ) + 1.5, lake.z - 0.4); sat.scale.setScalar(4.5); sat.visible = false; scene.add(sat);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.02, 600);
const controls = new OrbitControls(camera, renderer.domElement), target = controls.target;
controls.enableDamping = !reducedMotion.matches; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 0.3; controls.maxDistance = 90; controls.zoomSpeed = 0.8;

// ---------- flood ribbon and places ----------
const points = flood.path.x_km.map((x, i) => new THREE.Vector3(x, Math.max(Y(flood.path.ground_m[i]), terrainHeight(x, flood.path.z_km[i])), flood.path.z_km[i]));
const texLoader = new THREE.TextureLoader(), tiled = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
const waterNormal = tiled(texLoader.load('assets/textures/water-normal.png')), foamMap = tiled(texLoader.load('assets/textures/foam.png'));
const lift = 0.008, ribbon = buildFlood(THREE, points.map(p => p.clone().add(new THREE.Vector3(0, lift, 0))), 0.32, (x, z) => terrainHeight(x, z) + lift); ribbon.children[0].material.uniforms.uNormalMap.value = waterNormal; ribbon.children[0].material.uniforms.uFoamMap.value = foamMap; scene.add(ribbon);
function pathAt(distance) {
  const ds = flood.path.d_km, d = THREE.MathUtils.clamp(distance, ds[0], ds.at(-1)), i = Math.max(1, ds.findIndex(v => v >= d));
  return points[i - 1].clone().lerp(points[i], (d - ds[i - 1]) / (ds[i] - ds[i - 1]));
}
const places = [...placesData.places].sort((a, b) => a.km - b.km);
const ICONS = ['dam', 'bridge', 'house', 'people', 'road', 'camp', 'plant', 'field', 'water'];
const factFor = p => { const f = site.facts?.[p.name]; if (f) return f; return { icon: 'water', headline: `${Math.round(p.peak_depth_m)} m of water`, detail: `Modelled channel depth at ${p.name}, ${p.arrival_min == null ? '—' : Math.round(p.arrival_min)} min after the breach.`, tag: 'Model', source: 'Tsho 1-D flood model' }; };
const labels = places.map(place => {
  const point = pathAt(place.km), element = document.createElement('div'); element.className = 'pin';
  element.innerHTML = '<div class="fact" aria-hidden="true"><figure class="fphoto" hidden><img class="fp" alt=""><figcaption></figcaption></figure><div class="frow"><img class="fi" alt="" width="44" height="44"><div><span class="ft"></span><b class="fh"></b><p class="fd"></p><small class="fs"></small></div></div></div><b class="lab"></b><i></i><u></u>'; $('#station-labels').append(element);
  return { element, label: element.querySelector('.lab'), point, place, reached: false, w: 0 };
});
let credits = []; fetch('assets/photos/credits.json').then(r => r.ok ? r.json() : []).then(j => { credits = j; }).catch(() => {});
function photoFor(p) { const names = [p.name, SITE === 'dig-tsho' ? 'Dig Tsho' : 'South Lhonak', SITE === 'dig-tsho' ? 'Khumbu' : 'Sikkim']; for (const n of names) { const c = credits.find(x => x.place === n && !(x.used)); if (c) return c; } return null; }
let impactCursor = null, lastFrameK = 0;
function nearestFrame(mn) { const f = flood.frames; let k = Math.min(lastFrameK, f.length - 1); while (k > 0 && f[k].t_min > mn) k--; while (k < f.length - 1 && f[k + 1].t_min <= mn) k++; return (lastFrameK = k); }
function fillImpact(p) {
  const box = $('#impact'); if (!p) { box.hidden = true; impactCursor = null; return; }
  const l = labels.find(x => x.place === p), f = factFor(p); const ph = l.photo ?? (l.photo = photoFor(p) ?? false), fig = box.querySelector('.ip');
  if (ph) { ph.used = true; fig.hidden = false; fig.querySelector('img').src = `assets/photos/${ph.file}`; fig.querySelector('figcaption').textContent = `${ph.caption} · ${ph.author}, ${ph.licence}`; } else fig.hidden = true;
  $('#im-title').textContent = f.headline; $('#im-fact').textContent = f.detail; $('#im-src').textContent = f.source;
  $('#im-peak').textContent = Math.round(Math.max(...flood.frames.map(fr => fr.Q[p.cell] ?? 0))).toLocaleString('en');
  impactCursor = spark($('#im-chart'), flood.frames.map(fr => fr.t_min), flood.frames.map(fr => fr.Q[p.cell] ?? 0), Number($('#time').max));
  box.hidden = false; box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
}
function fillFact(l) {
  const ph = l.photo ?? (l.photo = photoFor(l.place) ?? false), fig = l.element.querySelector('.fphoto'); if (ph) { if (!ph.used) ph.used = true; fig.hidden = false; fig.querySelector('img').src = `assets/photos/${ph.file}`; fig.querySelector('figcaption').textContent = `${ph.caption} · ${ph.author}, ${ph.licence}`; } else fig.hidden = true;
  const f = factFor(l.place), e = l.element; e.querySelector('.fi').src = `assets/icons/${ICONS.includes(f.icon) ? f.icon : 'water'}.svg`;
  e.querySelector('.ft').textContent = f.tag; e.querySelector('.fh').textContent = f.headline; e.querySelector('.fd').textContent = f.detail; e.querySelector('.fs').textContent = f.source;
}
const villages = buildVillages(scene, places, pathAt, terrainHeight, VE), routeLine = buildRoute(scene, pathAt, flood.path.d_km.at(-1), 0.004); routeLine.renderOrder = 0; routeLine.material.polygonOffsetFactor = 2; routeLine.material.polygonOffsetUnits = 2;
const bounds = new THREE.Box3().setFromPoints(points), center = bounds.getCenter(new THREE.Vector3());

// ---------- camera presets ----------
const lakeTarget = lake.clone().add(new THREE.Vector3(0.6, 0.2, -0.8)), lakeOffset = new THREE.Vector3(-3, 4.4, 5.4).add(lake).sub(lakeTarget);
function valleyPosition() {
  const size = bounds.getSize(new THREE.Vector3()), distance = Math.max(size.z, size.x / camera.aspect) / (2 * Math.tan(THREE.MathUtils.degToRad(25))) * 1.25;
  return center.clone().add(new THREE.Vector3(0, distance, distance * 0.32));
}
const selBox = $('#selection'); let selected = null;
let preset = 'lake', focus = null, minute = 0, watching = false, dir = null, sample = sampleFlood(flood, 0), chaseCache = null, spin = 0;
camera.position.copy(lakeTarget).add(lakeOffset); target.copy(lakeTarget);
function villageView(l, n = 0, t = 0) {   // four shot styles, cycled so no two villages are filmed the same way
  const a = pathAt(l.place.km + 0.8), b = pathAt(Math.max(0, l.place.km - 0.8)), d = new THREE.Vector3(a.x - b.x, 0, a.z - b.z).normalize(), side = new THREE.Vector3(-d.z, 0, d.x), c = l.point, drift = Math.sin(t * 0.35);
  const at = (down, across, up) => c.clone().addScaledVector(d, down).addScaledVector(side, across).add(new THREE.Vector3(0, up, 0));
  switch (n % 4) {
    case 0: return { position: at(1.15, 0.45 + drift * 0.15, 0.7), target: at(-0.1, 0, 0.05), fov: 46 };      // downstream, looking back at the surge
    case 1: return { position: at(-0.2 + drift * 0.3, 0.95, 0.22), target: at(0.1, 0, 0.06), fov: 42 };       // low from the bank, side-on
    case 2: return { position: at(0.15, 0.05 + drift * 0.1, 1.9), target: at(0, 0, 0), fov: 50 };            // high, nearly straight down
    default: return { position: at(-1.2, -0.5, 0.75), target: at(0.2, 0, 0.05), fov: 48 };                    // upstream, surge runs toward the lens
  }
}
function topView() {   // straight down over the reach with villages, framed to fit
  const pts = places.map(p => pathAt(p.km)), box = new THREE.Box3().setFromPoints(pts), c = box.getCenter(new THREE.Vector3()), ext = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 3) * 1.25, fov = 40;
  return { position: new THREE.Vector3(c.x, c.y + ext / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2))), c.z + 0.001), target: c, fov };
}
function followView() {   // high oblique look-down at the front: gorge walls cannot hide the ribbon
  const end = flood.path.d_km.at(-1), d = Math.min(Math.max(sample.distance, 0.5), end), p = pathAt(d), dir = pathAt(Math.min(d + 1.5, end)).sub(pathAt(Math.max(d - 1.5, 0))).setY(0).normalize();
  const position = p.clone().addScaledVector(dir, -4).add(new THREE.Vector3(0, 5.5, 0)); position.y = Math.max(position.y, terrainHeight(position.x, position.z) + 2);
  return { position, target: p.clone().addScaledVector(dir, 1.5), fov: 52 };
}
const camButtons = $$('[data-camera]');
function setPreset(name) { preset = name; focus = null; camButtons.forEach(b => b.setAttribute('aria-checked', String(b.dataset.camera === name))); }
camButtons.forEach(b => b.addEventListener('click', () => setPreset(b.dataset.camera)));
controls.addEventListener('start', () => { preset = 'manual'; focus = null; camButtons.forEach(b => b.setAttribute('aria-checked', 'false')); });

// ---------- flood playback ----------
const slider = $('#time'), play = $('#play');
dir = director(places); slider.max = Math.min(T_END, Math.ceil(dir.end));
const watchBtns = $$('[data-watch]');
function setWatching(v) { watching = v; dir = dir ?? director(places); const label = v ? 'Stop' : minute >= dir.end - 0.01 && minute > 0 ? 'Watch again' : 'Watch the flood'; watchBtns.forEach(b => { b.textContent = label; b.setAttribute('aria-pressed', String(v)); }); }
const setPlaying = setWatching;
function startWatch() { if (watching) return setWatching(false); clearTimeout(pipeTimer); clearEnsemble(); selected = null; satOpen(false); renderSelection(); minute = 0; dir = director(places); preset = 'watch'; focus = null; camButtons.forEach(b => b.setAttribute('aria-checked', 'false')); closePanel(); setWatching(true); updateFlood(); }
watchBtns.forEach(b => b.addEventListener('click', startWatch));
slider.addEventListener('input', () => { setWatching(false); minute = Number(slider.value); updateFlood(); });
slider.addEventListener('keydown', e => { if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return; e.preventDefault(); setWatching(false); minute = THREE.MathUtils.clamp(minute + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1) * (e.shiftKey ? 10 : 1), 0, Number(slider.max)); updateFlood(); });
function drawTicks() { $('#ticks').replaceChildren(...places.filter(p => p.arrival_min != null).map(p => { const i = document.createElement('i'); i.style.left = `${Math.min(100, (p.arrival_min / Number(slider.max)) * 100)}%`; return i; })); }
const announced = new Set(), fmtArrival = v => v == null ? '—' : `${Math.round(v)}`;
let lastClock = '';
function updateFlood() {
  sample = sampleFlood(flood, minute); ribbon.userData.setDepths(sample.h, VE / 1000); ribbon.userData.setFront(ribbon.userData.frontAtCell(sample.front)); slider.value = minute;
  let hit = 0;
  for (const l of labels) {
    const reached = l.place.arrival_min != null && minute >= l.place.arrival_min && sample.distance >= l.place.km - 0.01; if (reached) hit++;
    if (reached && !announced.has(l.place.name)) { announced.add(l.place.name); $('#arrival-status').textContent = `Flood reached ${l.place.name} at minute ${l.place.arrival_min}`; }
    if (!reached) announced.delete(l.place.name);
    l.reached = reached; l.element.classList.toggle('reached', reached);
    const text = `${l.place.name} · ${reached ? 'flooded' : `${fmtArrival(l.place.arrival_min)} min`}`; if (l.label.textContent !== text) { l.label.textContent = text; l.w = 0; }
  }
  hydroChart?.setMinute(minute);
  const s = Math.round(minute * 60), ck = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; if (ck !== lastClock) { lastClock = ck; $('#clock').textContent = ck; slider.setAttribute('aria-valuetext', `${minute.toFixed(1)} model minutes`); $('#discharge').textContent = sample.front < 0 ? '—' : `${Math.round(sample.Q[sample.front]).toLocaleString('en')} m³/s`; }
}

// ---------- villages and planner ----------
const list = $('#places');
const rows = places.map(p => { const li = document.createElement('li'), l = labels.find(x => x.place === p); li.className = 'place';
  li.innerHTML = `<div><button type="button"></button><small></small></div><div class="num"></div><div class="margin"></div>`;
  li.querySelector('button').textContent = p.name; li.querySelector('small').textContent = `km ${p.km.toFixed(1)}${p.approx ? ' · position approximate' : ''}`;
  li.addEventListener('click', () => selectPlace(p)); list.append(li); return { p, li, num: li.children[1], el: li.querySelector('.margin') }; });
const alertIn = $('#alert'), evacIn = $('#evac');
function plan() {
  const alert = Number(alertIn.value), evac = Number(evacIn.value); $('#alert-out').textContent = `${alert} min`; $('#evac-out').textContent = `${evac} min`;
  for (const { p, el, num } of rows) {
    num.innerHTML = `${fmtArrival(p.arrival_min)}<small>min to arrive</small>`;
    if (p.arrival_min == null) { el.textContent = 'Not reached'; el.className = 'margin'; continue; }
    const m = Math.round(p.arrival_min - alert - evac); el.className = `margin ${m >= 0 ? 'ok' : 'bad'}`; el.textContent = m >= 0 ? `✓ ${m} min to spare` : `▲ ${-m} min too late`;
  }
  renderSelection();
}
alertIn.addEventListener('input', plan); evacIn.addEventListener('input', plan);
// scenario: re-run the 1-D router in the browser (same code as the Python reference; parity-tested)
const profile = loadProfile(flood), base = flood.assumptions, volIn = $('#vol'), roughIn = $('#rough');
volIn.min = Math.round(base.V_w_Mm3 * 0.2); volIn.max = Math.round(base.V_w_Mm3 * 1.6); volIn.step = base.V_w_Mm3 >= 20 ? 1 : 0.5; volIn.value = base.V_w_Mm3; roughIn.value = base.n;
let rerunTimer = 0, cvNow = base.Cv;
function rerun() {
  const volume = Number(volIn.value), n = Number(roughIn.value); $('#vol-out').textContent = `${volume} Mm³`; $('#rough-out').textContent = n.toFixed(3);
  clearTimeout(rerunTimer); rerunTimer = setTimeout(() => {
    const r = routeFlood(profile, { V_w: volume * 1e6, T_s: base.T_h * 3600, n, Cv: cvNow, widthScale: base.wscale, tEnd: T_END * 60, snapEvery: 120, stations: [10] });
    flood.frames = r.snapshots.map(s => ({ t_min: Math.round(s.t_min * 10) / 10, h: s.h, Q: s.Q }));
    for (const p of places) { const hs = flood.frames.map(f => f.h[p.cell]), w = flood.frames.findIndex(f => f.h[p.cell] >= 0.5); p.arrival_min = w < 0 ? null : flood.frames[w].t_min; p.peak_depth_m = Math.round(Math.max(...hs) * 10) / 10; }
    chaseCache = null; dir = director(places); slider.max = Math.min(T_END, Math.ceil(dir.end)); minute = Math.min(minute, Number(slider.max)); updateFlood(); plan(); drawCompare(); drawTicks();
  }, 120);
}
volIn.addEventListener('input', rerun); roughIn.addEventListener('input', rerun);
$('#reset').addEventListener('click', () => { clearEnsemble(); cvNow = base.Cv; $('#ens-out').hidden = true; volIn.value = base.V_w_Mm3; roughIn.value = base.n; alertIn.value = 10; evacIn.value = 20; rerun(); plan(); });
$('#csv').addEventListener('click', () => {
  const lines = [`# Tsho scenario: ${site.name}; released ${volIn.value} Mm3; Manning n ${roughIn.value}; alert delay ${alertIn.value} min; evacuation ${evacIn.value} min`, '# Modelled by a 1-D diffusive-wave router; width and roughness are assumptions.', 'settlement,km_from_lake,ground_m,arrival_min,peak_channel_depth_m,margin_min'];
  for (const p of places) lines.push([p.name, p.km, p.ground_m, p.arrival_min ?? '', p.peak_depth_m, p.arrival_min == null ? '' : Math.round(p.arrival_min - alertIn.value - evacIn.value)].join(','));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' })); a.download = `tsho-${SITE}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
$('#vol-out').textContent = `${base.V_w_Mm3} Mm³`; $('#rough-out').textContent = base.n.toFixed(3); plan();

// ---------- record, blind test ----------
const cmp = site.compare.filter(c => c.metric !== 'inflow_Mm3');
if (!cmp.length) $('#compare').hidden = true;
function modelled(c, frames = flood.frames) {
  const dk = flood.path.d_km, i = dk.reduce((best, d, k) => Math.abs(d - c.km) < Math.abs(dk[best] - c.km) ? k : best, 0);
  if (c.metric === 'peak_Q_m3s') return Math.max(...frames.map(f => f.Q[i]));
  const w = frames.find(f => f.h[i] >= 0.5);
  if (c.metric === 'arrival_min') return w?.t_min ?? null;
  if (c.metric === 'front_speed_m_s') return w && w.t_min > 0 ? (c.km * 1000) / (w.t_min * 60) : null;
  if (c.metric.startsWith('km_to_place:')) return places.find(p => p.name === c.metric.split(':')[1])?.km ?? null;
  return null;
}
function drawCompare() { $('#compare').replaceChildren(...cmp.map(c => {
  const v = modelled(c), val = v == null ? null : Math.round(v * 10) / 10, max = Math.max(c.observed_high * 1.3, (val ?? 0) * 1.15), pct = x => `${(x / max) * 100}%`, d = document.createElement('div'); d.className = 'row';
  const lo = c.observed_low, hi = c.observed_high, w = Math.max(hi - lo, max * 0.012), ok = val != null && lo * 0.8 <= val && val <= hi * 1.2;
  d.innerHTML = `<div class="lab"><b></b><span></span></div><div class="track" role="img"><div class="range" style="left:${pct(lo)};width:${pct(w)}"></div><div class="mark" style="left:${pct(val ?? 0)}" data-v="${val} ${c.unit}"></div></div><p class="verd"></p>`;
  d.querySelector('b').textContent = c.label; d.querySelector('.lab span').textContent = `recorded ${lo === hi ? lo : `${lo} to ${hi}`} ${c.unit} · ${c.tag}`;
  d.querySelector('.track').setAttribute('aria-label', `Modelled ${val} ${c.unit}; recorded ${lo} to ${hi} ${c.unit}`);
  d.querySelector('.verd').textContent = `Model ${val} ${c.unit}: ${ok ? 'within 20% of the record' : 'more than 20% from the record'}`; return d; })); }
drawCompare();
$('#observed').replaceChildren(...site.observed.map(o => { const li = document.createElement('li'); for (const t of [o.label, o.value, o.tag]) { const s = document.createElement('span'); s.textContent = t; li.append(s); } li.title = o.source; return li; }));
if (site.hindcast) {
  const blind = await getJSON('data/blind_results.json'), s = blind.summary.p_filter, max = Math.max(...blind.results.map(r => r.p_filter));
  $('#warning').hidden = false; $('#record-title').textContent = 'Does it match? And would it have warned?';
  $('#verdict-line').textContent = `Highest forecast across ${blind.results.length} monthly runs: ${(max * 100).toFixed(1)}%. ${s.hits} of ${s.hit_windows} failure windows flagged, ${s.false_alarms} false alarms in ${s.nonevent_windows}. The model's blind test, run once on data up to 2021, did not warn.`;
  $('#months').replaceChildren(...blind.results.map(r => { const c = document.createElement('div'); c.className = 'cell' + (r.hit_window ? ' hit' : ''); c.title = `${r.issue}: ${(r.p_filter * 100).toFixed(1)}%${r.hit_window ? ' (failure window)' : ''}`; const i = document.createElement('i'); i.style.height = `${Math.max(2, r.p_filter * 100)}%`; c.append(i); return c; }));
}

// ---------- selection card, panel tabs, layers ----------
function selectPlace(p) { selected = p; if (p) { satOpen(false); setWatching(false); const l = labels.find(x => x.place === p); focus = l.point; preset = 'focus'; camButtons.forEach(b => b.setAttribute('aria-checked', 'false')); } renderSelection(); }
function renderSelection() {
  rows.forEach(r => r.li.setAttribute('aria-selected', String(r.p === selected))); labels.forEach(l => l.element.classList.toggle('selected', l.place === selected));
  if (!selected) { selBox.hidden = true; return; }
  const p = selected, margin = p.arrival_min == null ? null : Math.round(p.arrival_min - Number(alertIn.value) - Number(evacIn.value));
  selBox.innerHTML = '<button class="x" aria-label="Deselect village"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><h3></h3><p class="sm"></p><div class="grid"><div><b></b><span>min to arrive</span></div><div><b></b><span>m channel depth</span></div></div><div class="margin"></div>';
  selBox.querySelector('h3').textContent = p.name; selBox.querySelector('.sm').textContent = `km ${p.km.toFixed(1)} from the lake · ${p.ground_m.toLocaleString('en')} m${p.approx ? ' · position approximate' : ''}`;
  const [a, d] = selBox.querySelectorAll('.grid b'); a.textContent = fmtArrival(p.arrival_min); d.textContent = p.peak_depth_m;
  const mg = selBox.querySelector('.margin'); mg.className = `margin ${margin == null ? '' : margin >= 0 ? 'ok' : 'bad'}`; mg.textContent = margin == null ? 'Not reached in model' : margin >= 0 ? `✓ ${margin} min to spare` : `▲ ${-margin} min too late`;
  selBox.querySelector('.x').addEventListener('click', () => { selected = null; renderSelection(); }); selBox.hidden = false;
}
labels.forEach(l => l.element.addEventListener('click', () => selectPlace(l.place)));
const panel = $('#panel'); let tab = 'event', panelW = 0, viewShift = 0;
function layout() {
  const open = !panel.classList.contains('closed'), narrow = innerWidth <= 900; panelW = open && !narrow ? Math.min(tab === 'numbers' ? 640 : 410, innerWidth - 108) : 0;
  $('.playbar').style.left = narrow ? '' : `${96 + (open ? panelW + 12 : 0)}px`;
}
function openTab(name) {
  if (name !== 'pipeline') clearTimeout(pipeTimer);
  if (tab === name && !panel.classList.contains('closed')) return closePanel();
  tab = name; panel.classList.remove('closed'); $$('[data-panel]').forEach(s => { s.hidden = s.dataset.panel !== name; }); panel.classList.toggle('wide', name === 'numbers');
  $$('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === name))); panel.scrollTop = 0; layout(); if (name === 'numbers') drawCharts();
}
function closePanel() { panel.classList.add('closed'); $$('[data-tab]').forEach(b => b.setAttribute('aria-pressed', 'false')); layout(); }
$$('[data-tab]').forEach(b => b.addEventListener('click', () => openTab(b.dataset.tab))); $('#panel-close').addEventListener('click', closePanel);
addEventListener('keydown', e => { if (e.key === 'Escape') { if (selected) { selected = null; renderSelection(); } else closePanel(); } });


// ---------- charts and key numbers ----------
let hydroChart = null;
function sensitivity() {
  const V = Number(volIn.value), n = Number(roughIn.value), lo = places.map(() => Infinity), hi = places.map(() => -Infinity);
  for (const [v, nn] of [[V * .6, n], [V * 1.4, n], [V, n * .6], [V, n * 1.4]]) {
    const r = routeFlood(profile, { V_w: v * 1e6, T_s: base.T_h * 3600, n: nn, Cv: base.Cv, widthScale: base.wscale, tEnd: T_END * 60, snapEvery: 120, stations: [10] });
    places.forEach((p, i) => { const w = r.snapshots.find(s => s.h[p.cell] >= 0.5); if (w) { lo[i] = Math.min(lo[i], w.t_min); hi[i] = Math.max(hi[i], w.t_min); } });
  }
  places.forEach((p, i) => { p.lo = isFinite(lo[i]) ? Math.min(lo[i], p.arrival_min ?? lo[i]) : null; p.hi = isFinite(hi[i]) ? Math.max(hi[i], p.arrival_min ?? hi[i]) : null; });
}
function drawCharts(withSens = false) {
  if (withSens) sensitivity();
  const alert = Number(alertIn.value), evac = Number(evacIn.value);
  budget($('#ch-budget'), places.map(p => ({ name: p.name, arrival: p.arrival_min, lo: p.lo, hi: p.hi })), alert, evac, `Time budget per village. Alert ${alert} minutes plus ${evac} minutes to move, against modelled arrival.`);
  const series = places.map(p => ({ name: p.name, t: flood.frames.map(f => f.t_min), q: flood.frames.map(f => f.Q[p.cell]) }));
  hydroChart = hydro($('#ch-hydro'), series, T_END, 'Modelled flow past each village against time');
  hydroChart.setMinute(minute);
  const lastKm = Math.max(...places.map(p => p.km)) + 10, nCell = flood.path.d_km.length, inner = i => i >= 5 && i < nCell - 5 && flood.path.d_km[i] <= lastKm;   // drop the boundary cells: they hold the prescribed inflow and the open end
  const peakAll = flood.path.d_km.map((_, i) => Math.max(...flood.frames.map(f => f.Q[i]))), peakQ = peakAll.filter((_, i) => inner(i)), kmIn = flood.path.d_km.filter((_, i) => inner(i));
  const obs = cmp.filter(c => c.metric === 'peak_Q_m3s').map(c => ({ km: c.km, lo: c.observed_low, hi: c.observed_high }));
  peaks($('#ch-peak'), kmIn, peakQ, places.map(p => ({ name: p.name, km: p.km, q: peakAll[p.cell] })), obs, 'Modelled peak flow along the river');
  const early = places.filter(p => p.arrival_min != null).sort((a, b) => a.arrival_min - b.arrival_min)[0];
  $('#k1').textContent = early ? Math.round(early.arrival_min) : '—'; $('#k2').textContent = Math.round(Math.max(...peakQ)).toLocaleString('en');
  $('#k3').textContent = `${places.filter(p => p.arrival_min != null && p.arrival_min - alert - evac < 0).length} of ${places.length}`;
  $('#ch-note').textContent = 'Whiskers: arrival range at ±40% volume and roughness.';
}
let chartTimer = 0; const scheduleCharts = (sens = false) => { clearTimeout(chartTimer); chartTimer = setTimeout(() => drawCharts(sens), sens ? 350 : 60); };
alertIn.addEventListener('input', () => scheduleCharts()); evacIn.addEventListener('input', () => scheduleCharts());
volIn.addEventListener('input', () => scheduleCharts(true)); roughIn.addEventListener('input', () => scheduleCharts(true));
$('#reset').addEventListener('click', () => scheduleCharts(true));
setTimeout(() => drawCharts(true), 400);

// ---------- satellite: orbiting model, pin and info card ----------
const SAT_ON = !!site.hindcast, satPin = $('#satpin'), satCard = $('#satcard');
function satOpen(open) { if (!SAT_ON || (satCard.hidden === !open)) return; satCard.hidden = !open; if (open) { selected = null; renderSelection(); setWatching(false); closePanel(); preset = 'sat'; focus = null; camButtons.forEach(b => b.setAttribute('aria-checked', 'false')); } else if (preset === 'sat') setPreset('lake'); }
satPin.addEventListener('click', () => satOpen(satCard.hidden)); $('#satcard-close').addEventListener('click', () => satOpen(false));
let downAt = null;
renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5 || !SAT_ON || !sat.visible) return;
  const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  if (ray.intersectObject(sat, true).length) satOpen(true);
});
controls.addEventListener('start', () => setWatching(false));
addEventListener('keydown', e => { if (e.key === 'Escape') satOpen(false); });

// ---------- pipeline: the whole method, walked through ----------
const lack = () => places.filter(p => p.arrival_min != null && p.arrival_min - Number(alertIn.value) - Number(evacIn.value) < 0).length;
const STAGES = [
  { icon: 'satellite', name: 'Collect', big: () => SAT_ON ? '520' : '30 m', line: () => SAT_ON ? 'satellite scenes, radar and optical' : 'terrain model and river path', go: () => { preset = SAT_ON ? 'sat' : 'lake'; closePanelSoft(); } },
  { icon: 'optical', name: 'Measure', big: () => SAT_ON ? '0.3 m' : '—', line: () => SAT_ON ? 'noise floor of ground motion' : 'no satellite record in 1985', go: () => setPreset('lake') },
  { icon: 'alert', name: 'Forecast', big: () => SAT_ON ? '0 / 1' : '—', line: () => SAT_ON ? 'failures flagged, blind test' : 'not run for this site', go: () => setPreset('lake') },
  { icon: 'water', name: 'Simulate', big: () => '30', line: () => 'flood runs, best fit kept', go: () => { if (ensGroup) preset = 'top'; else runEnsemble(); } },
  { icon: 'people', name: 'Plan', big: () => `${lack()} / ${places.length}`, line: () => 'villages without enough time', go: () => { clearEnsemble(); setPreset('valley'); } },
];
let pipeTimer = 0;
const stepsEl = $('#steps');
stepsEl.replaceChildren(...STAGES.map((s, i) => { const li = document.createElement('li'); li.innerHTML = `<img src="assets/icons/${s.icon}.svg" alt="" width="34" height="34"><div><b>${s.name}</b><span></span></div><strong></strong><i class="bar"></i>`; li.addEventListener('click', () => runStage(i)); return li; }));
function runStage(i) {
  const lis = [...stepsEl.children]; STAGES.forEach((s, k) => { const li = lis[k]; li.classList.toggle('on', k === i); li.classList.toggle('done', k < i); li.querySelector('span').textContent = k <= i ? s.line() : ''; li.querySelector('strong').textContent = k <= i ? s.big() : ''; });
  STAGES[i].go();
}
function runPipeline() {
  clearTimeout(pipeTimer); clearEnsemble(); let i = 0; const next = () => { runStage(i++); if (i < STAGES.length) pipeTimer = setTimeout(next, 3600); };
  $('#pipe-run').disabled = true; next(); setTimeout(() => { $('#pipe-run').disabled = false; }, 3600 * STAGES.length);
}
$('#pipe-run').addEventListener('click', runPipeline);
function closePanelSoft() { /* keep the panel open so the numbers stay visible */ }

// ---------- scenarios: run many floods, score them against the record, keep the best ----------
const ensBtn = $('#ens-run');
const lcg = seed => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
async function runEnsemble() {
  ensBtn.disabled = true; $('#ens-out').hidden = true; const prog = $('#ens-prog'), bar = prog.querySelector('i'); prog.hidden = false; bar.style.width = '0%';
  const N = 30, rnd = lcg(20231003), scorers = cmp.filter(c => ['peak_Q_m3s', 'front_speed_m_s', 'arrival_min'].includes(c.metric)), runs = [], focusPlace = places[Math.min(1, places.length - 1)];
  for (let i = 0; i < N; i++) {
    const V = base.V_w_Mm3 * (0.5 + rnd()), n = 0.04 + 0.07 * rnd(), Cv = 0.2 + 0.3 * rnd();
    const r = routeFlood(profile, { V_w: V * 1e6, T_s: base.T_h * 3600, n, Cv, widthScale: base.wscale, tEnd: T_END * 60, snapEvery: 120, stations: [10] });
    const frames = r.snapshots.map(s => ({ t_min: s.t_min, h: s.h, Q: s.Q }));
    let score = 0; const detail = [];
    for (const c of scorers) { const v = modelled(c, frames); const lo = c.observed_low, hi = c.observed_high; const e = v == null ? 1 : v < lo ? (lo - v) / lo : v > hi ? (v - hi) / hi : 0; score += e; detail.push({ c, v, e }); }
    if (!scorers.length) score = Math.abs(V - base.V_w_Mm3) / base.V_w_Mm3;
    const peak = new Float32Array(frames[0].h.length); for (const f of frames) for (let k = 0; k < peak.length; k++) if (f.h[k] > peak[k]) peak[k] = f.h[k];
    runs.push({ peak, V, n, Cv, score, detail, t: frames.map(f => f.t_min), q: frames.map(f => f.Q[focusPlace.cell]) });
    bar.style.width = `${((i + 1) / N) * 100}%`; await new Promise(res => setTimeout(res, 0));
  }
  runs.sort((a, b) => a.score - b.score || Math.abs(a.n - 0.07) - Math.abs(b.n - 0.07)); const best = runs[0];
  prog.hidden = true; $('#ens-out').hidden = false; ensBtn.disabled = false;
  $('#ens-cap').textContent = `Flow past ${focusPlace.name}`;
  fan($('#ch-fan'), runs, best, T_END, `Flow past ${focusPlace.name} in 30 simulated scenarios; the chosen one is highlighted`);
  const fmtRun = (r, i) => { const li = document.createElement('li'); li.className = i === 0 ? 'best' : ''; li.innerHTML = '<b></b><span></span>'; li.querySelector('b').textContent = `${i === 0 ? 'Chosen' : `#${i + 1}`} · ${r.V.toFixed(base.V_w_Mm3 >= 20 ? 0 : 1)} Mm³ · roughness ${r.n.toFixed(3)} · bulking ${(r.Cv * 100).toFixed(0)}%`; li.querySelector('span').textContent = scorers.length ? `error vs record ${(r.score * 100).toFixed(0)}%` : `${(r.score * 100).toFixed(0)}% from published volume`; return li; };
  $('#ens-rank').replaceChildren(...runs.slice(0, 3).map(fmtRun));
  $('#ens-note').textContent = scorers.length ? 'Red: lowest error against the record.' : 'Red: closest to the published volume.';
  showEnsemble(runs, best); volIn.value = best.V; roughIn.value = best.n; cvNow = best.Cv; rerun(); scheduleCharts(true);
}
ensBtn.addEventListener('click', runEnsemble);
let ensGroup = null;
function showEnsemble(runs, best) {   // every run as an outline whose width is its peak depth; the best fit is a filled red swath
  if (ensGroup) { scene.remove(ensGroup); ensGroup.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
  ensGroup = new THREE.Group(); const cells = flood.path.d_km, i0 = Math.max(0, cells.findIndex(d => d >= Math.min(...places.map(p => p.km)) - 3)), kmEnd = Math.max(...places.map(p => p.km)) + 4;
  const idx = []; for (let i = i0; i < cells.length && cells[i] <= kmEnd; i++) idx.push(i);
  const W = 0.03, lift = 0.06;
  const edge = (run, s) => idx.map(i => { const a = pathAt(cells[i]), b = pathAt(cells[i] + 0.3), dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1; return new THREE.Vector3(a.x - dz / L * s * run.peak[i] * W, a.y + lift, a.z + dx / L * s * run.peak[i] * W); });
  for (const r of runs) { if (r === best) continue; for (const s of [-1, 1]) ensGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(edge(r, s)), new THREE.LineBasicMaterial({ color: '#8fd0ff', transparent: true, opacity: 0.4, depthWrite: false }))); }
  const L = edge(best, -1), R = edge(best, 1), pos = [], ix = []; L.forEach((p, k) => pos.push(p.x, p.y + 0.01, p.z, R[k].x, R[k].y + 0.01, R[k].z)); for (let k = 0; k < L.length - 1; k++) ix.push(2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 1, 2 * k + 3, 2 * k + 2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); ensGroup.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#2f7be0', transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })));
  for (const s of [L, R]) ensGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(s), new THREE.LineBasicMaterial({ color: '#2f7be0' })));
  ensGroup.renderOrder = 6; ensGroup.traverse(o => { o.renderOrder = 6; if (o.material) o.material.depthTest = false; }); scene.add(ensGroup);
  selected = null; renderSelection(); setWatching(false); preset = 'top'; focus = null; camButtons.forEach(b => b.setAttribute('aria-checked', 'false'));
}
function clearEnsemble() { if (ensGroup) { scene.remove(ensGroup); ensGroup = null; } }

// ---------- loop ----------
function resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); chaseCache = null; }
addEventListener('resize', () => { resize(); layout(); }); resize(); layout(); drawTicks();
window.__camInfo = () => ({ preset, frontKm: sample.distance, minute, visibleWetFraction: visibleWetFraction(camera, [overview, crop], wetPoints(ribbon, sample)) });
window.__setMinute = m => { setWatching(false); minute = m; updateFlood(); }; window.__site = SITE; window.__sat = () => ({ vis: sat.visible, hidden: satPin.hidden, pos: sat.position.toArray(), preset, on: SAT_ON, left: satPin.style.left, top: satPin.style.top });
updateFlood(); window.__ready = true; requestAnimationFrame(() => document.body.classList.remove('loading'));
const startAt = performance.now(); let previous = null, slow = 1 / 60, frameN = 0, glassRects = [], shownAct = null, satAngle = 0;
renderer.setAnimationLoop(ms => {
  const raw = previous === null ? 0 : (ms - previous) / 1000, dt = Math.min(raw, 0.1); previous = ms;
  if (watching) { minute = Math.min(Number(slider.max), minute + dt * dir.rate(minute)); if (minute >= Number(slider.max)) { minute = Number(slider.max); setWatching(false); } updateFlood(); }
  const act = watching ? dir.active(minute) : null; if (act !== shownAct) { shownAct = act; labels.forEach(l => l.element.classList.toggle('active', l.place === act)); fillImpact(act); }
  if (act && impactCursor) { const k = nearestFrame(minute); $('#im-depth').textContent = (flood.frames[k].h[act.cell] ?? 0).toFixed(1); $('#im-q').textContent = Math.round(flood.frames[k].Q[act.cell] ?? 0).toLocaleString('en'); impactCursor(minute); }
  slow = slow * 0.9 + dt * 0.1;   // keep the frame rate above 24 fps: drop render resolution when frames run long
  if (slow > 1 / 26 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); slow = 1 / 40; }
  const t = reducedMotion.matches ? 0 : ms / 1000;
  sat.userData.update?.(t); ribbon.userData.update(t); rippleTime.value = t; villages.update(p => sample.h[p.cell] ?? 0, t, dt, minute);
  revealUniform.value = reducedMotion.matches ? 1000 : Math.min(1000, Math.max(0, (ms - startAt - 300) / 1800) ** 2 * 260);
  let dest = null;
  if (preset === 'lake') { if (!reducedMotion.matches) spin += dt * 0.07; dest = { position: lakeTarget.clone().add(lakeOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spin)), target: lakeTarget }; }
  else if (preset === 'valley') dest = { position: valleyPosition(), target: center };
  else if (preset === 'follow') dest = followView();
  else if (preset === 'sat') dest = { position: sat.position.clone().add(new THREE.Vector3(1.5, 0.85, 1.5)), target: sat.position.clone().add(new THREE.Vector3(0.25, 0, -0.25)), fov: 40 };
  else if (preset === 'top') dest = topView();
  else if ((preset === 'focus' && focus) || preset === 'watch') {
    const act = preset === 'watch' ? dir.active(minute) : null, l = act ? labels.find(x => x.place === act) : preset === 'focus' ? labels.find(x => x.point === focus) : null;
    dest = l ? villageView(l, preset === 'watch' ? dir.index(l.place) : labels.indexOf(l), minute) : preset === 'watch' ? followView() : { position: focus.clone().add(new THREE.Vector3(-1.4, 1.1, 1.4)), target: focus };
  }
  if (dest) {
    const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(raw, 0.5) * 1.5);
    camera.fov = THREE.MathUtils.lerp(camera.fov, dest.fov ?? 50, ease); camera.updateProjectionMatrix();
    camera.position.lerp(dest.position, ease); target.lerp(dest.target, ease);
  }
  camera.position.y = Math.max(camera.position.y, terrainHeight(camera.position.x, camera.position.z) + 0.3); controls.update();
  const want = innerWidth > 900 ? (96 + (panelW ? panelW + 12 : 0)) / 2 : 0; viewShift += (want - viewShift) * (reducedMotion.matches ? 1 : Math.min(1, raw * 6));
  if (Math.abs(viewShift) > 0.5) camera.setViewOffset(innerWidth, innerHeight, -viewShift, 0, innerWidth, innerHeight); else camera.clearViewOffset();
  if (++frameN % 8 === 1) glassRects = $$('.glass:not(.closed)').map(g => g.getBoundingClientRect()).filter(r => r.width > 0 && r.bottom > 0 && r.top < innerHeight);
  const taken = [], hits = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  for (const l of [...labels].sort((p, q) => (q.place === shownAct) - (p.place === shownAct) || camera.position.distanceToSquared(p.point) - camera.position.distanceToSquared(q.point))) {
    const isAct = l.place === shownAct;
    const s = l.point.clone().project(camera), x = (s.x + 1) * innerWidth / 2, y = (1 - s.y) * innerHeight / 2;
    if (!l.w) l.w = l.label.offsetWidth || 120;
    const box = isAct ? [x - 170, y - 230, x + 170, y + 8] : [x - l.w / 2, y - 56, x + l.w / 2, y + 8];
    const hide = s.z < -1 || s.z > 1 || x < 12 || x > innerWidth - 12 || y < 70 || y > innerHeight - 8 || (!isAct && (taken.some(r => hits(r, box)) || glassRects.some(r => hits([r.left, r.top, r.right, r.bottom], box))));
    l.element.hidden = hide; l.element.style.left = `${x}px`; l.element.style.top = `${y}px`; if (!hide) taken.push(box);
  }
  if (SAT_ON) {
    satAngle += dt * 0.14; const R = 2.7;
    sat.position.set(lake.x + Math.cos(satAngle) * R, Y(LZ) + 1.9 + Math.sin(satAngle * 2) * 0.12, lake.z + Math.sin(satAngle) * R); sat.rotation.y = -satAngle + Math.PI; sat.rotation.z = Math.sin(satAngle * 3) * 0.06;
    sat.visible = !watching && preset !== 'follow' && preset !== 'focus' && preset !== 'top';
    const s = sat.position.clone().project(camera), sx = (s.x + 1) * innerWidth / 2, sy = (1 - s.y) * innerHeight / 2, behind = s.z > 1 || s.z < -1 || sx < 20 || sx > innerWidth - 20 || sy < 70 || sy > innerHeight - 90;
    satPin.hidden = !sat.visible || !satCard.hidden || behind || glassRects.some(r => sx > r.left - 20 && sx < r.right + 20 && sy > r.top - 20 && sy < r.bottom + 20); satPin.style.left = `${sx}px`; satPin.style.top = `${sy - 34}px`;
  }
  renderer.render(scene, camera);
});
