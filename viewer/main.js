// Pandora viewer: a map-tool UI over a 3D replay of a glacier-lake flood. Units: kilometres. x east, z south, y up.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { build as buildS1 } from './models/sentinel1.js';
import { sentinel2, landsat5 } from './models/optical.js';
import { sourceBurst } from './models/sourceburst.js';
import { build as buildFlood } from './models/floodfront.js';
import { sampleFlood } from './ui/flood.js';
import { prepareTerrainRaycast } from './ui/terrain-raycast.js';
import { buildCorridor } from './ui/corridor.js';
import { annotations } from './ui/annotations.js';
import { lodGrid, lodStrip } from './ui/terrain-lod.js';
import { routePool } from './ui/route-pool.js';
import { glassMotion } from './ui/motion.js';
import { tripTime, warning, suggest, SIGNAL_MIN, AGREE } from './ui/sensors.js';
import { wetPoints, visibleWetFraction } from './ui/camera-rig.js';
import { countUp } from './ui/countup.js';
import { buildVillages, buildRoute } from './ui/villages3d.js';
import { budget } from './ui/charts.js';
import { director } from './ui/choreo.js';
import { loadProfile, route as routeFlood } from './lib/cascade.js';
import { siteFetch, installImport } from './ui/importsite.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
let motionUI = { slide() {}, panel() {} };
const getJSON = async u => { const r = await siteFetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
const fetchBin = async (u, T) => new T(await (await siteFetch(u)).arrayBuffer());
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const siteIds = (await getJSON('data/sites/index.json')).sites;
const SITE = [...siteIds, 'custom'].includes(new URLSearchParams(location.search).get('site')) ? new URLSearchParams(location.search).get('site') : 'bhote-koshi';
const BASE = `data/sites/${SITE}/`;
const [site, flood, placesData, meta, allSites] = await Promise.all([getJSON(BASE + 'site.json'), getJSON(BASE + 'flood.json'), getJSON(BASE + 'places.json'), getJSON(BASE + 'terrain_meta.json'), Promise.all(siteIds.map(id => getJSON(`data/sites/${id}/site.json`)))]);
const [ovH, crH, lakeMask] = await Promise.all([fetchBin(BASE + 'terrain_overview.bin', Int16Array), fetchBin(BASE + 'terrain_crop.bin', Int16Array), fetchBin(BASE + 'lake_mask.bin', Uint8Array)]);
const T_END = Math.ceil(flood.frames.at(-1).t_min);

// ---------- page text ----------
document.title = `${site.title} · Pandora`;
$('#kicker').textContent = site.kicker;
$('#title').textContent = site.title;
$('#lede').textContent = site.lede;
$('#problem').textContent = site.problem || '';
$('#stats').replaceChildren(...site.stats.map(([label, value, unit]) => { const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'), n = document.createElement('span'); dt.textContent = label; n.textContent = value; n.dataset.count = typeof value === 'number' ? value : ''; dd.append(n); const u = document.createElement('small'); u.textContent = unit; dd.append(u); d.append(dt, dd); return d; }));
$$('[data-count]').forEach(n => { if (n.dataset.count !== '') { const v = Number(n.dataset.count); countUp(n, v, x => v % 1 ? x.toFixed(1) : Math.round(x).toLocaleString('en')); } });
const sw = $('#switch');
allSites.forEach((s, i) => { const a = document.createElement('a'); a.className = 'chip'; a.href = `?site=${s.id}`; a.setAttribute('aria-current', String(s.id === SITE)); a.innerHTML = `<i aria-hidden="true">${i + 1}</i>`; a.append(`${s.short} ${s.event.date.slice(0, 4)}`);
  a.addEventListener('click', e => { if (s.id === SITE || e.metaKey || e.ctrlKey) return; e.preventDefault(); document.body.classList.add('leaving'); setTimeout(() => { location.search = `?site=${s.id}`; }, reducedMotion.matches ? 0 : 650); }); sw.append(a); });
installImport(sw);
sw.setAttribute('aria-label', 'Choose a place or import terrain');

// ---------- map style ----------
let mapStyle = 'natural';
const LZ = meta.lake.z, O = meta.overview, C = meta.crop, VE = 1.4;
const Y = h => ((h - LZ) * VE) / 1000;
const ramp = [[-1500, '#2c5a4c'], [-700, '#6d8f58'], [-100, '#b9b77a'], [500, '#b78b5e'], [1000, '#e9e2da'], [1500, '#ffffff']].map(([d, c]) => [d, new THREE.Color(c)]);
function colorFor(h, ny, mode) {
  const c = new THREE.Color(), d = h - LZ;
  if (mode === 'elevation') { let i = 1; while (i < ramp.length - 1 && d > ramp[i][0]) i++; const [d0, c0] = ramp[i - 1], [d1, c1] = ramp[i]; return c.copy(c0).lerp(c1, THREE.MathUtils.clamp((d - d0) / (d1 - d0), 0, 1)).multiplyScalar(0.6 + 0.4 * ny); }
  if (mode === 'relief') { const g = 0.18 + 0.62 * ny ** 1.4; return c.setRGB(g * 0.93, g * 0.97, g); }
  if (mode === 'natural') return palette(h, ny, 0.5, c);
  if (d > 555 && ny > 0.6) return c.set('#ddebf5');
  if (d > 255 && ny > 0.75) return c.set('#c4d5e2');
  if (ny < 0.55) return c.set(d > 405 ? '#747779' : '#777b78');
  if (d < 205) return c.set(d < -700 ? '#5f7550' : '#767a5e');
  return c.set('#8b8579');
}
// Natural palette from real elevation (m) and slope (ny = normal.y): farm terraces, forest, alpine scrub, scree, layered rock, snow.
const PAL = { terrace: new THREE.Color('#7c8f4e'), field: new THREE.Color('#93a060'), forest: new THREE.Color('#3e5a36'), forest2: new THREE.Color('#4f6b3d'), scrub: new THREE.Color('#7d7a52'), tundra: new THREE.Color('#8d7f62'), scree: new THREE.Color('#9a9488'), rock: new THREE.Color('#6d6962'), rock2: new THREE.Color('#857b6e'), snow: new THREE.Color('#e6eef5'), snowShade: new THREE.Color('#b9cad9') };
const _pc = new THREE.Color();
function palette(elev, ny, n, c = new THREE.Color()) {
  const e = elev + (n - 0.5) * 260;
  if (e < 1600) c.copy(PAL.terrace).lerp(PAL.field, n);
  else if (e < 3100) c.copy(PAL.forest).lerp(PAL.forest2, n);
  else if (e < 4200) c.copy(PAL.forest2).lerp(PAL.scrub, THREE.MathUtils.smoothstep(e, 3100, 3700));
  else c.copy(PAL.tundra).lerp(PAL.scree, n);
  const steep = 1 - THREE.MathUtils.smoothstep(ny, 0.5, 0.78);
  if (steep > 0) { _pc.copy(PAL.rock).lerp(PAL.rock2, 0.5 + 0.5 * Math.sin(elev * 0.045 + n * 3)); c.lerp(_pc, steep); }
  const snowLine = 4900 + (n - 0.5) * 500;
  if (elev > snowLine && ny > 0.55) c.lerp(ny > 0.8 ? PAL.snow : PAL.snowShade, THREE.MathUtils.smoothstep(elev, snowLine, snowLine + 250));
  return c;
}
function buildMesh(H, rows, cols, dx, dy, x0, z0, skipRect) {
  const pos = new Float32Array(rows * cols * 3);
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { const i = (r * cols + q) * 3; pos[i] = x0 + (q * dx) / 1000; pos[i + 1] = H[r * cols + q] === -32768 ? 0 : Y(H[r * cols + q]); pos[i + 2] = z0 + (r * dy) / 1000; }
  const idx = [];
  for (let r = 0; r < rows - 1; r++) for (let q = 0; q < cols - 1; q++) {
    if (skipRect && r >= skipRect[0] && r < skipRect[1] && q >= skipRect[2] && q < skipRect[3]) continue;
    const a = r * cols + q; if ([a, a + 1, a + cols, a + cols + 1].some(i => H[i] === -32768)) continue; idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const l = Math.max(0, q - 1), right = Math.min(cols - 1, q + 1), up = Math.max(0, r - 1), down = Math.min(rows - 1, r + 1);
    if ([r * cols + l, r * cols + right, up * cols + q, down * cols + q].some(i => H[i] === -32768)) { g.attributes.normal.setXYZ(r * cols + q, 0, 1, 0); continue; }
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
const renderer = new THREE.WebGLRenderer({ antialias: devicePixelRatio < 1.5, powerPreference: 'high-performance' });
const maxDpr = Math.min(devicePixelRatio, 1.5);
let dpr = maxDpr; renderer.shadowMap.enabled = false; renderer.setPixelRatio(dpr); $('#gl').appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(MIST); scene.fog = new THREE.Fog(MIST, 35, 190);
const revealUniform = { value: reducedMotion.matches ? 1000 : 0 }, rippleTime = { value: 0 };
const sun = new THREE.DirectionalLight(0xfff1dc, 3.1); sun.position.set(-6, 4, -4); scene.add(sun, new THREE.HemisphereLight(0xbcd4ee, 0x4a4638, 0.65));
const lake = new THREE.Vector3(meta.lake.x_km ?? ((meta.lake.lon - O.lon0) * 3600 * C.dx_m) / 1000, 0, meta.lake.z_km ?? ((O.lat0 - meta.lake.lat) * 3600 * C.dy_m) / 1000);
const crop0 = [(C.tile_col0 * C.dx_m) / 1000, (C.tile_row0 * C.dy_m) / 1000];
let corridor = null;
const cubic = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function smoothHeight(x, z) {   // Catmull-Rom on the best DEM grid; same large-scale shape as terrainHeight without facets
  const cq = (x - crop0[0]) * 1000 / C.dx_m, cr = (z - crop0[1]) * 1000 / C.dy_m;
  const inCrop = cq >= 1 && cq <= C.cols - 3 && cr >= 1 && cr <= C.rows - 3, grid = inCrop ? C : O, heights = inCrop ? crH : ovH;
  const q = THREE.MathUtils.clamp(inCrop ? cq : x * 1000 / O.dx_m, 1, grid.cols - 3), r = THREE.MathUtils.clamp(inCrop ? cr : z * 1000 / O.dy_m, 1, grid.rows - 3);
  const c0 = Math.floor(q), r0 = Math.floor(r), u = q - c0, v = r - r0, rowv = [];
  for (let j = -1; j <= 2; j++) { const b = (r0 + j) * grid.cols + c0, s = [heights[b - 1], heights[b], heights[b + 1], heights[b + 2]]; if (s.some(h => h === -32768)) return terrainHeight(x, z); rowv.push(cubic(s[0], s[1], s[2], s[3], u)); }
  return Y(cubic(rowv[0], rowv[1], rowv[2], rowv[3], v));
}
function terrainHeight(x, z) {
  if (corridor) { const h = corridor.heightAt(x, z); if (h != null) return h; }
  const cq = (x - crop0[0]) * 1000 / C.dx_m, cr = (z - crop0[1]) * 1000 / C.dy_m;
  const inCrop = cq >= 0 && cq <= C.cols - 1 && cr >= 0 && cr <= C.rows - 1, grid = inCrop ? C : O, heights = inCrop ? crH : ovH;
  const q = THREE.MathUtils.clamp(inCrop ? cq : x * 1000 / O.dx_m, 0, grid.cols - 1), r = THREE.MathUtils.clamp(inCrop ? cr : z * 1000 / O.dy_m, 0, grid.rows - 1);
  const col = Math.min(Math.floor(q), grid.cols - 2), row = Math.min(Math.floor(r), grid.rows - 2), u = q - col, v = r - row, a = row * grid.cols + col;
  if ([a, a + 1, a + grid.cols, a + grid.cols + 1].some(i => heights[i] === -32768)) return 0;
  return Y((1 - v) * ((1 - u) * heights[a] + u * heights[a + 1]) + v * ((1 - u) * heights[a + grid.cols] + u * heights[a + grid.cols + 1]));
}
const skip = [Math.floor(C.ov_row0) + 1, Math.floor(C.ov_row0 + C.rows * C.dy_m / O.dy_m) - 1, Math.floor(C.ov_col0) + 1, Math.floor(C.ov_col0 + C.cols * C.dx_m / O.dx_m) - 1];
const overview = buildMesh(ovH, O.rows, O.cols, O.dx_m, O.dy_m, 0, 0, skip), crop = buildMesh(crH, C.rows, C.cols, C.dx_m, C.dy_m, crop0[0], crop0[1], null);
[overview, crop].forEach(m => { recolor(m); scene.add(m); prepareTerrainRaycast(m); m.geometry.computeBoundingBox();
  m.material.onBeforeCompile = shader => {
    shader.uniforms.uReveal = revealUniform; shader.uniforms.uLake = { value: new THREE.Vector2(lake.x, lake.z) };
    shader.vertexShader = 'varying vec3 vTerrainWorld; varying vec2 vGround;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrainWorld = (modelMatrix * vec4(position, 1.0)).xyz; vGround = vTerrainWorld.xz;');
    shader.fragmentShader = `
      varying vec3 vTerrainWorld;
      uniform float uReveal; uniform vec2 uLake; varying vec2 vGround;
      float rockHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float rockNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(rockHash(i), rockHash(i + vec2(1, 0)), f.x),
                   mix(rockHash(i + vec2(0, 1)), rockHash(i + vec2(1)), f.x), f.y);
      }
    ` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (distance(vGround, uLake) > uReveal) discard;').replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      float dist = length(vViewPosition);
      float steepness = 1.0 - smoothstep(0.55, 0.95, normalize(vNormal).y);   // flats stay smooth
      // Multi-scale synthetic relief: gullies (~300 m), ribs (~110 m) and rock texture (~20 m), each fading with distance.
      vec2 wp = vTerrainWorld.xz;
      float g1 = 1.0 - abs(rockNoise(wp * 3.1) * 2.0 - 1.0); g1 *= g1;
      float g2 = 1.0 - abs(rockNoise(wp * 9.0 + 7.3) * 2.0 - 1.0); g2 *= g2;
      vec2 rockUV = wp * vec2(24.0, 48.0) + vTerrainWorld.y * 9.0;
      float rock = rockNoise(rockUV) + 0.5 * rockNoise(rockUV * 2.03) + 0.25 * rockNoise(rockUV * 4.11);
      float field = g1 * 0.042 * (1.0 - smoothstep(25.0, 70.0, dist))
                  + g2 * 0.016 * (1.0 - smoothstep(10.0, 38.0, dist))
                  + rock * 0.0024 * (1.0 - smoothstep(2.0, 16.0, dist));
      field *= 0.35 + 0.65 * steepness;
      vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition);
      vec3 rx = cross(dpdy, normal), ry = cross(normal, dpdx);
      float det = dot(dpdx, rx);
      vec3 grad = (dFdx(field) * rx + dFdy(field) * ry) / max(abs(det), 1e-8) * sign(det);
      normal = normalize(normal - grad);
      // cavity darkening in gullies, slight lift on ribs
      diffuseColor.rgb *= 0.80 + 0.36 * (g1 * 0.6 + g2 * 0.4);
    `);
  }; });
scene.add(lodGrid(overview, O.rows, O.cols, O.dx_m / 1000), lodGrid(crop, C.rows, C.cols, C.dx_m / 1000));
{ const endKm = Math.min(flood.path.d_km.at(-1), Math.max(...placesData.places.map(p => p.km)) + 6);
  const built = buildCorridor({ pathX: flood.path.x_km, pathZ: flood.path.z_km, pathD: flood.path.d_km, endKm, smoothHeight, Y, VE, material: crop.material,
    colorFor: (x, y, z, ny, t) => { const elev = y * 1000 / VE + LZ, n = 0.5 + (vn(x * 9, z * 9) - 0.5) * (1 - THREE.MathUtils.smoothstep(t, 0.9, 1.4)); const c = palette(elev, ny, n); if (t < 0.12) c.lerp(PAL.scree, 0.35 * (1 - t / 0.12)); return c; } });
  corridor = built; scene.add(built.mesh); prepareTerrainRaycast(built.mesh); scene.add(lodStrip(built.mesh, 91, { farKm: 10 })); window.__corridorTris = built.triangles; }
function vn(x, y) { const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }; const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1); return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; }
{ const p = [], ix = [], y = Y(LZ) + 0.004;
  for (let r = 0; r < C.rows - 1; r++) for (let q = 0; q < C.cols - 1; q++) if (lakeMask[r * C.cols + q] && lakeMask[r * C.cols + q + 1] && lakeMask[(r + 1) * C.cols + q] && lakeMask[(r + 1) * C.cols + q + 1]) {
    const i = p.length / 3, x = crop0[0] + (q * C.dx_m) / 1000, z = crop0[1] + (r * C.dy_m) / 1000, w = C.dx_m / 1000, d = C.dy_m / 1000;
    p.push(x, y, z, x + w, y, z, x, y, z + d, x + w, y, z + d); ix.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
  const water = new THREE.MeshStandardMaterial({ color: '#4f7f8c', roughness: 0.25, metalness: 0.1, side: THREE.DoubleSide });
  water.onBeforeCompile = s => { s.uniforms.uTime = rippleTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += 0.001 * sin(position.x * 90.0 + uTime * 0.5) * cos(position.z * 70.0 + uTime * 0.3);'); };
  scene.add(new THREE.Mesh(g, water)); }
const SAT_KIND = SITE === 'bhote-koshi' ? 's1' : SITE === 'dig-tsho' ? 'l5' : 's2';
const sat = (SAT_KIND === 's1' ? buildS1 : SAT_KIND === 'l5' ? landsat5 : sentinel2)(THREE), satPos = new THREE.Vector3(lake.x - 1.6, Y(LZ) + 1.5, lake.z - 0.4); sat.scale.setScalar(4.5); sat.visible = false; scene.add(sat);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.02, 600);
const controls = new OrbitControls(camera, renderer.domElement), target = controls.target;
controls.enableDamping = !reducedMotion.matches; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 0.3; controls.maxDistance = 90; controls.zoomSpeed = 0.8;

// ---------- flood ribbon and places ----------
const points = flood.path.x_km.map((x, i) => new THREE.Vector3(x, Math.max(Y(flood.path.ground_m[i]), terrainHeight(x, flood.path.z_km[i])), flood.path.z_km[i]));
const texLoader = new THREE.TextureLoader(), tiled = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
const waterNormal = tiled(texLoader.load('assets/textures/water-normal.png')), foamMap = tiled(texLoader.load('assets/textures/foam.png'));
const lift = 0.008, ribbon = buildFlood(THREE, points.map(p => p.clone().add(new THREE.Vector3(0, lift, 0))), 1.2, (x, z) => terrainHeight(x, z) + lift); ribbon.children[0].material.uniforms.uNormalMap.value = waterNormal; ribbon.children[0].material.uniforms.uFoamMap.value = foamMap; scene.add(ribbon);
function pathAt(distance, out = new THREE.Vector3()) {
  const ds = flood.path.d_km, d = THREE.MathUtils.clamp(distance, ds[0], ds.at(-1));
  let i = 1; while (i < ds.length - 1 && ds[i] < d) i++;
  return out.copy(points[i - 1]).lerp(points[i], (d - ds[i - 1]) / (ds[i] - ds[i - 1]));
}
const places = [...placesData.places].sort((a, b) => a.km - b.km);
const ICONS = ['dam', 'bridge', 'house', 'people', 'road', 'camp', 'plant', 'field', 'water'];
const factFor = p => { const f = site.facts?.[p.name]; if (f) return f; return { icon: 'water', num: `${Math.round(p.peak_depth_m)} m`, unit: 'deep water', headline: `${Math.round(p.peak_depth_m)} m of water`, detail: `Modelled channel depth at ${p.name}, ${p.arrival_min == null ? '—' : Math.round(p.arrival_min)} min after the breach.`, tag: 'Model', source: 'Pandora 1-D flood model' }; };
const labels = places.map(place => {
  const point = pathAt(place.km), element = document.createElement('div'); element.className = 'pin';
  element.innerHTML = '<div class="fact" aria-hidden="true"><figure class="fphoto" hidden><img class="fp" alt=""><figcaption></figcaption></figure><div class="frow"><img class="fi" alt="" width="44" height="44"><div><span class="ft"></span><b class="fh"></b><p class="fd"></p><small class="fs"></small></div></div></div><b class="lab"></b><i></i><u></u>'; $('#station-labels').append(element);
  return { element, label: element.querySelector('.lab'), point, place, reached: false, w: 0 };
});
let credits = []; fetch('assets/photos/credits.json').then(r => r.ok ? r.json() : []).then(j => { credits = j; $('#photo-credits').replaceChildren(...j.map(c => { const li = document.createElement('li'); li.textContent = `${c.place}: ${c.author}, ${c.licence}`; return li; })); }).catch(() => {});
function photoFor(p) { const names = [p.name, site.title, SITE === 'bhote-koshi' ? 'Rasuwa' : SITE === 'dig-tsho' ? 'Khumbu' : 'Sikkim']; for (const n of names) { const c = credits.find(x => x.place === n && !(x.used)); if (c) return c; } return null; }
let impactCursor = null, lastFrameK = 0;
function nearestFrame(mn) { const f = flood.frames; let k = Math.min(lastFrameK, f.length - 1); while (k > 0 && f[k].t_min > mn) k--; while (k < f.length - 1 && f[k + 1].t_min <= mn) k++; return (lastFrameK = k); }
function fillImpact(p) {
  const box = $('#impact'); if (!p) { box.hidden = true; impactCursor = null; return; }
  const l = labels.find(x => x.place === p), f = factFor(p); const ph = l.photo ?? (l.photo = photoFor(p) ?? false), fig = box.querySelector('.ip');
  if (ph) { ph.used = true; fig.hidden = false; fig.querySelector('img').src = `assets/photos/${ph.file}`; fig.querySelector('figcaption').textContent = `${ph.caption} · ${ph.author}, ${ph.licence}`; } else fig.hidden = true;
  $('#im-place').textContent = `${p.name} · flood at ${p.arrival_min == null ? '—' : Math.round(p.arrival_min)} min`; $('#im-num').textContent = f.num ?? ''; $('#im-unit').textContent = f.unit ?? f.headline ?? ''; $('#im-fact').textContent = f.detail;
  box.hidden = false; box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
}
function fillFact(l) {
  const ph = l.photo ?? (l.photo = photoFor(l.place) ?? false), fig = l.element.querySelector('.fphoto'); if (ph) { if (!ph.used) ph.used = true; fig.hidden = false; fig.querySelector('img').src = `assets/photos/${ph.file}`; fig.querySelector('figcaption').textContent = `${ph.caption} · ${ph.author}, ${ph.licence}`; } else fig.hidden = true;
  const f = factFor(l.place), e = l.element; e.querySelector('.fi').src = `assets/icons/${ICONS.includes(f.icon) ? f.icon : 'water'}.svg`;
  e.querySelector('.ft').textContent = f.tag; e.querySelector('.fh').textContent = f.headline; e.querySelector('.fd').textContent = f.detail; e.querySelector('.fs').textContent = f.source;
}
const villages = buildVillages(scene, places, pathAt, terrainHeight, VE), routeLine = buildRoute(scene, pathAt, flood.path.d_km.at(-1), 0.004); routeLine.renderOrder = 0; routeLine.visible = false;   // the dash-dot route line is off by request routeLine.material.polygonOffsetFactor = 2; routeLine.material.polygonOffsetUnits = 2;
const burst = (() => {
  const inL = p => { const q = Math.round((p.x - crop0[0]) * 1000 / C.dx_m), r = Math.round((p.z - crop0[1]) * 1000 / C.dy_m); return q >= 0 && r >= 0 && q < C.cols && r < C.rows && lakeMask[r * C.cols + q] === 1; };
  let oi = 0; while (oi < points.length - 2 && inL(points[oi])) oi++;
  const k = SITE === 'bhote-koshi' ? 0 : Math.min(points.length - 2, oi + 1), a = points[k], d = points[Math.min(points.length - 1, k + 10)];
  const b = sourceBurst(THREE, { at: a, down: d, heightAt: terrainHeight, landslide: SITE === 'bhote-koshi' }); scene.add(b.group); return b;
})();
const bounds = new THREE.Box3().setFromPoints(points), center = bounds.getCenter(new THREE.Vector3());

// ---------- camera presets ----------
const lakeTarget = lake.clone().add(new THREE.Vector3(0.6, 0.2, -0.8)), lakeOffset = (SITE === 'bhote-koshi' ? new THREE.Vector3(-2.2, 7.5, 4.2) : new THREE.Vector3(-3, 4.4, 5.4)).add(lake).sub(lakeTarget);
const viewPosition = new THREE.Vector3(), viewTarget = new THREE.Vector3(), viewDirection = new THREE.Vector3(), viewBack = new THREE.Vector3(), viewOffset = new THREE.Vector3(), viewFlat = new THREE.Vector3(), upAxis = new THREE.Vector3(0, 1, 0);
const view = { position: viewPosition, target: viewTarget, fov: 50 };
const _clear = new THREE.Vector3(); let liftNow = 0;
function clearSight(pos, tgt, margin = 0.18) {
  let need = 0;
  for (let k = 3; k <= 24; k++) { const f = k / 24, x = tgt.x + (pos.x - tgt.x) * f, z = tgt.z + (pos.z - tgt.z) * f, line = tgt.y + (pos.y - tgt.y) * f, h = terrainHeight(x, z) + margin;
    if (h > line) need = Math.max(need, (h - tgt.y) / f + tgt.y - pos.y); }
  return need;
}
const valleySize = bounds.getSize(new THREE.Vector3());
function valleyPosition() {
  const distance = Math.max(valleySize.z, valleySize.x / camera.aspect) / (2 * Math.tan(THREE.MathUtils.degToRad(25))) * 1.25;
  return viewPosition.copy(center).add(viewOffset.set(0, distance, distance * 0.32));
}
const selBox = $('#selection'); let selected = null;
let preset = 'lake', focus = null, minute = 0, watching = false, dir = null, sample = sampleFlood(flood, 0), chaseCache = null, spin = 0;
camera.position.copy(lakeTarget).add(lakeOffset); target.copy(lakeTarget);
function villageView(l) {   // same bearing as the follow shot, closer; lifted until no ridge sits between lens and village
  const f = followView(), off = viewOffset.copy(f.position).sub(f.target), flat = Math.hypot(off.x, off.z) || 1, k = Math.min(1, 1.1 / flat);
  const target = viewTarget.copy(l.point), position = viewPosition.copy(l.point).addScaledVector(off, k); target.y += 0.03; position.y += 0.2;
  viewFlat.copy(off).setY(0).normalize();
  for (let tries = 0; tries < 14; tries++) {
    let blocked = false;
    for (let s = 1; s <= 14; s++) { const u = s / 15, x = position.x + (target.x - position.x) * u, z = position.z + (target.z - position.z) * u, y = position.y + (target.y - position.y) * u; if (terrainHeight(x, z) + 0.06 > y) { blocked = true; break; } }
    if (!blocked) break; position.y += 0.35; position.addScaledVector(viewFlat, 0.12);
  }
  view.fov = 44; return view;
}
let topCache = null;
function topView() {
  if (topCache) return topCache;   // straight down over the reach with villages, framed to fit
  const pts = places.map(p => pathAt(p.km)), box = new THREE.Box3().setFromPoints(pts), c = box.getCenter(new THREE.Vector3()), ext = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 3) * 1.25, fov = 40;
  return (topCache = { position: new THREE.Vector3(c.x, c.y + ext / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2))), c.z + 0.001), target: c, fov });
}
function followView() {   // high oblique look-down at the front: gorge walls cannot hide the ribbon
  const end = flood.path.d_km.at(-1), d = Math.min(Math.max(sample.distance, 0.5), end), p = pathAt(d, viewTarget), dir = pathAt(Math.min(d + 1.5, end), viewDirection).sub(pathAt(Math.max(d - 1.5, 0), viewBack)).setY(0).normalize();
  const position = viewPosition.copy(p).addScaledVector(dir, -4); position.y += 5.5; position.y = Math.max(position.y, terrainHeight(position.x, position.z) + 2);
  viewTarget.addScaledVector(dir, 1.5); view.fov = 52; return view;
}
const camButtons = $$('[data-camera]');
function setPreset(name) { preset = name; focus = null; camButtons.forEach(b => b.setAttribute('aria-checked', String(b.dataset.camera === name))); }
camButtons.forEach(b => b.addEventListener('click', () => setPreset(b.dataset.camera)));
controls.addEventListener('start', () => { preset = 'manual'; focus = null; camButtons.forEach(b => b.setAttribute('aria-checked', 'false')); });

// ---------- flood playback ----------
const slider = $('#time'), play = $('#play');
dir = director(places); slider.max = Math.min(T_END, Math.ceil(dir.end));
const watchBtns = $$('[data-watch]');
function setWatching(v) { watching = v; dir = dir ?? director(places); const label = v ? 'Pause' : minute >= Number(slider.max) - 0.01 && minute > 0 ? 'Watch again' : minute > 0 ? 'Resume' : 'Watch the flood'; watchBtns.forEach(b => { b.textContent = label; b.setAttribute('aria-pressed', String(v)); }); }
const setPlaying = setWatching;
function startWatch() { if (watching) return setWatching(false); closeSlides(); clearEnsemble(); selected = null; satOpen(false); renderSelection(); if (minute <= 0 || minute >= Number(slider.max) - 0.01) minute = 0; dir = director(places); preset = 'watch'; focus = null; camButtons.forEach(b => b.setAttribute('aria-checked', 'false')); closePanel(); setWatching(true); updateFlood(); }
watchBtns.forEach(b => b.addEventListener('click', startWatch));
slider.addEventListener('input', () => { setWatching(false); minute = Number(slider.value); updateFlood(); });
slider.addEventListener('keydown', e => { if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return; e.preventDefault(); setWatching(false); minute = THREE.MathUtils.clamp(minute + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1) * (e.shiftKey ? 10 : 1), 0, Number(slider.max)); updateFlood(); });
function drawTicks() { $('#ticks').replaceChildren(...places.filter(p => p.arrival_min != null).map(p => { const i = document.createElement('i'); i.style.left = `${Math.min(100, (p.arrival_min / Number(slider.max)) * 100)}%`; return i; })); }
const announced = new Set(), fmtArrival = v => v == null ? '—' : `${Math.round(v)}`;
let lastClock = '', sampledMinute = NaN, sampledFrames = null, lastUISecond = -1;
function updateFlood() {
  burst.update(minute);
  if (sampledMinute === minute && sampledFrames === flood.frames) return;
  const changedFrames = sampledFrames !== flood.frames;
  sampledMinute = minute; sampledFrames = flood.frames;
  sampleFlood(flood, minute, sample); ribbon.userData.setDepths(sample.h, VE / 1000, changedFrames ? NaN : minute); ribbon.userData.setFront(ribbon.userData.frontAtCell(sample.frontF)); slider.value = minute;
  const uiSecond = Math.floor(minute * 10);
  if (!changedFrames && uiSecond === lastUISecond) return;
  lastUISecond = uiSecond;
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
// ---------- sensors: warning time starts when a river sensor trips ----------
let sensors = [{ km: 1 }, { km: 2.5 }], placing = false;
const sensPin = annotations();
const warnOf = p => warning(p, sensors);
function refreshSensors() { for (const s of sensors) s.trip = tripTime(flood, s.km); }
const mastGroup = new THREE.Group(); mastGroup.name = 'sensors';
// A river-level station: concrete footing, steel pole, an arm out over the water carrying a radar level gauge,
// a tilted solar panel, a radio antenna and a status light. Drawn about 4x life size so it reads from the valley view.
const SM = { steel: new THREE.MeshStandardMaterial({ color: '#cfd8df', metalness: 0.6, roughness: 0.35 }), conc: new THREE.MeshStandardMaterial({ color: '#8b9096', roughness: 0.9 }),
  box: new THREE.MeshStandardMaterial({ color: '#eef3f6', roughness: 0.5 }), panel: new THREE.MeshStandardMaterial({ color: '#16324f', metalness: 0.4, roughness: 0.25, emissive: '#0b1c2e' }),
  lamp: new THREE.MeshStandardMaterial({ color: '#8fd0ff', emissive: '#8fd0ff', emissiveIntensity: 1.2 }), rec: new THREE.MeshStandardMaterial({ color: '#8fd0ff', emissive: '#2f7be0', emissiveIntensity: 0.5, roughness: 0.4 }) };
const SG = { foot: new THREE.CylinderGeometry(0.012, 0.016, 0.01, 10).translate(0, 0.005, 0), pole: new THREE.CylinderGeometry(0.0032, 0.004, 0.11, 8).translate(0, 0.06, 0),
  arm: new THREE.BoxGeometry(0.07, 0.004, 0.004).translate(0.035, 0, 0), gauge: new THREE.BoxGeometry(0.012, 0.014, 0.012), cab: new THREE.BoxGeometry(0.014, 0.02, 0.01),
  panel: new THREE.BoxGeometry(0.03, 0.0015, 0.022), ant: new THREE.CylinderGeometry(0.0009, 0.0009, 0.04, 5).translate(0, 0.02, 0), lamp: new THREE.SphereGeometry(0.0045, 10, 8),
  ring: new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2) };
function stationModel(rec) {
  const g = new THREE.Group(), add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); g.add(o); return o; };
  add(SG.foot, SM.conc, 0, 0, 0); add(SG.pole, SM.steel, 0, 0, 0); add(SG.arm, SM.steel, 0, 0.1, 0);
  add(SG.gauge, rec ? SM.rec : SM.box, 0.068, 0.092, 0); add(SG.cab, SM.box, 0, 0.04, 0.007);
  const p = add(SG.panel, SM.panel, -0.004, 0.122, 0); p.rotation.x = -0.6; add(SG.ant, SM.steel, 0.004, 0.12, -0.006);
  const lamp = add(SG.lamp, SM.lamp, 0, 0.165, 0); g.userData.lamp = lamp; return g;
}
function buildMasts() {
  for (const c of [...mastGroup.children]) { mastGroup.remove(c); c.traverse(k => { if (k.material && !Object.values(SM).includes(k.material)) k.material.dispose(); }); }
  sensors.forEach((s, i) => {
    const p = pathAt(s.km), q = pathAt(Math.min(s.km + 0.3, flood.path.d_km.at(-1))), nx = -(q.z - p.z), nz = q.x - p.x, l = Math.hypot(nx, nz) || 1;
    const x = p.x + nx / l * 0.27, z = p.z + nz / l * 0.27, g = stationModel(s.rec); g.scale.setScalar(4); g.position.set(x, terrainHeight(x, z) - 0.004, z);
    g.rotation.y = Math.atan2(nz / l, -nx / l);                                // arm points across to the river
    const ring = new THREE.Mesh(SG.ring, new THREE.MeshBasicMaterial({ color: '#8fd0ff', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    ring.position.set(p.x, terrainHeight(p.x, p.z) + 0.02, p.z); ring.scale.setScalar(0.12); mastGroup.add(ring);
    g.userData = { s, ring, lamp: g.userData.lamp, i }; mastGroup.add(g);
  });
  sensPin.show(sensors.map((s, i) => ({ get: () => s.at, text: `${s.rec ? 'Recommended' : 'Sensor'} ${i + 1}`, sub: `km ${s.km.toFixed(1)} · trips at ${s.trip == null ? '—' : Math.round(s.trip)} min` })));
  for (const g of mastGroup.children) if (g.userData.s) { g.userData.s.at = g.position.clone().add(new THREE.Vector3(0, 0.68, 0)); }
}
function tickMasts(t) {
  for (const g of mastGroup.children) { if (!g.userData.s) continue; const { s, ring, lamp } = g.userData, k = s.trip == null ? -1 : (minute - s.trip) / 1.5;
    lamp.scale.setScalar(k >= 0 && k < 6 ? 1 + 0.6 * Math.abs(Math.sin(t * 6)) : 1 + 0.25 * Math.sin(t * 2));
    if (k >= 0 && k < 1) { ring.scale.setScalar(0.12 + k * 0.9); ring.material.opacity = 0.9 * (1 - k); } else { ring.scale.setScalar(0.12); ring.material.opacity = k >= 1 ? 0.35 : 0.85; } }
}
function renderSensors() {
  sensors.sort((a, b) => a.km - b.km);
  $('#s-list').replaceChildren(...sensors.map((s, i) => { const li = document.createElement('li'); li.append(`km ${s.km.toFixed(1)} · ${s.trip == null ? '—' : Math.round(s.trip)} min`); const x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', `Remove sensor at km ${s.km.toFixed(1)}`); x.textContent = '×'; x.addEventListener('click', () => { sensors.splice(i, 1); sensorsChanged(); }); li.append(x); return li; }));
  const need = Number(alertIn.value) + Number(evacIn.value);
  $('#s-rows').replaceChildren(...places.map(p => { const w = warnOf(p), r = document.createElement('div'); r.className = 's-row'; const b = document.createElement('b'); b.textContent = p.name;
    const ws = document.createElement('span'), ms = document.createElement('span'); ws.className = 'w' + (w ? '' : ' none'); ms.className = 'm' + (w != null && w >= need ? ' ok' : '');
    const up = sensors.filter(s => s.km < p.km).length; ws.textContent = w == null ? 'not reached' : w ? `+${Math.round(w)} min` : 'none'; ms.textContent = w == null ? '' : up < AGREE ? `needs ${AGREE} sensors` : w >= need ? 'enough' : `needs ${need}`; r.append(b, ws, ms); return r; }));
}
function sensorsChanged() { refreshSensors(); buildMasts(); renderSensors(); plan(); if (tab === 'numbers') drawCharts(); }
function plan() {
  const alert = Number(alertIn.value), evac = Number(evacIn.value); $('#alert-out').textContent = `${alert} min`; $('#evac-out').textContent = `${evac} min`;
  for (const { p, el, num } of rows) {
    num.innerHTML = `${fmtArrival(p.arrival_min)}<small>min</small>`;
    if (p.arrival_min == null) { el.textContent = 'Not reached'; el.className = 'margin'; continue; }
    const w = warnOf(p), m = Math.round(w - alert - evac); el.className = `margin ${m >= 0 ? 'ok' : 'bad'}`; el.textContent = w <= 0 ? '▲ no warning' : m >= 0 ? `✓ ${m} min` : `▲ ${-m} min short`;
  }
  renderSelection();
}
alertIn.addEventListener('input', plan); evacIn.addEventListener('input', plan);
// scenario: re-run the 1-D router in the browser (same code as the Python reference; parity-tested)
let pool = routePool(flood.path); const profile = loadProfile(flood), base = flood.assumptions, volIn = $('#vol'), roughIn = $('#rough');
volIn.min = Math.round(base.V_w_Mm3 * 0.2); volIn.max = Math.round(base.V_w_Mm3 * 1.6); volIn.step = base.V_w_Mm3 >= 20 ? 1 : 0.5; volIn.value = base.V_w_Mm3; roughIn.value = base.n;
let rerunToken = 0, rerunTimer = 0, cvNow = base.Cv; const cvIn = $('#cv'), thIn = $('#th'), wsIn = $('#ws'); cvIn.value = base.Cv; thIn.value = base.T_h; wsIn.value = base.wscale;
function rerun() {
  const volume = Number(volIn.value), n = Number(roughIn.value); $('#vol-out').textContent = `${volume} Mm³`; $('#rough-out').textContent = n.toFixed(3); cvNow = Number(cvIn.value); $('#cv-out').textContent = `${Math.round(cvNow * 100)} %`; $('#th-out').textContent = `${Number(thIn.value).toFixed(1)} h`; $('#ws-out').textContent = `×${Number(wsIn.value).toFixed(2)}`;
  clearTimeout(rerunTimer); rerunTimer = setTimeout(async () => {
    const params = { V_w: volume * 1e6, T_s: Number(thIn.value) * 3600, n, Cv: cvNow, widthScale: Number(wsIn.value), tEnd: T_END * 60, snapEvery: 120, stations: [10] }, token = ++rerunToken;
    let snaps;
    if (pool) { const r = await pool.run({ params, want: 'frames' }); if (token !== rerunToken) return; snaps = Array.from(r.t, (t, k) => ({ t_min: t, h: r.H[k], Q: r.Q[k] })); }
    else snaps = routeFlood(profile, params).snapshots;
    flood.frames = snaps.map(s => ({ t_min: Math.round(s.t_min * 10) / 10, h: s.h, Q: s.Q }));
    for (const p of places) { const hs = flood.frames.map(f => f.h[p.cell]), w = flood.frames.findIndex(f => f.h[p.cell] >= 0.5); p.arrival_min = w < 0 ? null : flood.frames[w].t_min; p.peak_depth_m = Math.round(Math.max(...hs) * 10) / 10; }
    refreshSensors(); renderSensors(); buildMasts();
    chaseCache = null; dir = director(places); slider.max = Math.min(T_END, Math.ceil(dir.end)); minute = Math.min(minute, Number(slider.max)); updateFlood(); plan(); drawCompare(); drawTicks();
  }, 120);
}
for (const el of [volIn, roughIn, cvIn, thIn, wsIn]) el.addEventListener('input', rerun);
$('#reset').addEventListener('click', () => { clearEnsemble(); cvNow = base.Cv; cvIn.value = base.Cv; thIn.value = base.T_h; wsIn.value = base.wscale; volIn.value = base.V_w_Mm3; roughIn.value = base.n; alertIn.value = 10; evacIn.value = 20; rerun(); plan(); });
$('#csv').addEventListener('click', () => {
  const lines = [`# Pandora scenario: ${site.name}; released ${volIn.value} Mm3; Manning n ${roughIn.value}; alert delay ${alertIn.value} min; evacuation ${evacIn.value} min`, '# Modelled by a 1-D diffusive-wave router; width and roughness are assumptions.', 'settlement,km_from_lake,ground_m,arrival_min,peak_channel_depth_m,warning_min,margin_min'];
  lines.splice(2, 0, `# Sensors (river km): ${sensors.map(s => s.km.toFixed(1)).join(' ') || 'none'}; alarm sounds when ${AGREE} sensors agree and reaches people ${SIGNAL_MIN} min later`);
  for (const p of places) lines.push([p.name, p.km, p.ground_m, p.arrival_min ?? '', p.peak_depth_m, p.arrival_min == null ? '' : Math.round(warnOf(p)), p.arrival_min == null ? '' : Math.round(warnOf(p) - alertIn.value - evacIn.value)].join(','));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' })); a.download = `pandora-${SITE}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
$('#vol-out').textContent = `${base.V_w_Mm3} Mm³`; $('#rough-out').textContent = base.n.toFixed(3); $('#cv-out').textContent = `${Math.round(base.Cv * 100)} %`; $('#th-out').textContent = `${Number(base.T_h).toFixed(1)} h`; $('#ws-out').textContent = `×${Number(base.wscale).toFixed(2)}`; scene.add(mastGroup); refreshSensors(); buildMasts(); renderSensors(); plan();
$('#s-suggest').addEventListener('click', () => { sensors = suggest(flood, places, Number(alertIn.value) + Number(evacIn.value)).map(s => ({ km: s.km, rec: true })); sensorsChanged(); setPreset('sensors'); });
$('#s-clear').addEventListener('click', () => { sensors = []; sensorsChanged(); });
$('#s-place').addEventListener('click', e => { placing = !placing; e.currentTarget.setAttribute('aria-pressed', String(placing)); e.currentTarget.textContent = placing ? 'Click the river' : 'Place on map'; });
alertIn.addEventListener('input', renderSensors); evacIn.addEventListener('input', renderSensors);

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
  d.querySelector('b').textContent = c.label; d.querySelector('.lab span').textContent = `recorded ${lo === hi ? lo : `${lo} to ${hi}`} ${c.unit}`;
  d.querySelector('.track').setAttribute('aria-label', `Modelled ${val} ${c.unit}; recorded ${lo} to ${hi} ${c.unit}`);
  d.querySelector('.verd').textContent = `Model ${val} ${c.unit}: ${ok ? 'within 20% of the record' : 'more than 20% from the record'}`; return d; })); }
drawCompare();
$('#observed').replaceChildren(...site.observed.map(o => { const li = document.createElement('li'); for (const t of [o.label, o.value, o.tag]) { const s = document.createElement('span'); s.textContent = t; li.append(s); } li.title = o.source; return li; }));
if (site.hindcast) {
  const blind = await getJSON('data/blind_results.json'), s = blind.summary.p_filter, max = Math.max(...blind.results.map(r => r.p_filter));
  $('#warning').hidden = false; $('#record-title').textContent = 'Model vs record';
  $('#verdict-head').textContent = `${s.false_alarms} false alarms`; $('#verdict-line').textContent = `${blind.results.length} monthly forecasts, run blind on data to 2021. It did not flag the 2023 failure: satellite motion stayed below the 0.3 m noise floor. That gap is why Pandora plans for the flood itself.`;
  $('#months').replaceChildren(...blind.results.map(r => { const c = document.createElement('div'); c.className = 'cell' + (r.hit_window ? ' hit' : ''); c.title = `${r.issue}: ${(r.p_filter * 100).toFixed(1)}%${r.hit_window ? ' (failure window)' : ''}`; const i = document.createElement('i'); i.style.height = `${r.p_filter * 100}%`; if (r.p_filter > 0) c.append(i); return c; }));
}

// ---------- selection card, panel tabs, layers ----------
function selectPlace(p) { selected = p; if (p) { satOpen(false); setWatching(false); const l = labels.find(x => x.place === p); focus = l.point; preset = 'focus'; camButtons.forEach(b => b.setAttribute('aria-checked', 'false')); } renderSelection(); }
function renderSelection() {
  rows.forEach(r => r.li.setAttribute('aria-selected', String(r.p === selected))); labels.forEach(l => l.element.classList.toggle('selected', l.place === selected));
  if (!selected) { selBox.hidden = true; return; }
  const p = selected, margin = p.arrival_min == null ? null : Math.round(p.arrival_min - Number(alertIn.value) - Number(evacIn.value));
  selBox.innerHTML = '<button class="x" aria-label="Deselect village"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><h3></h3><p class="sm"></p><div class="grid"><div><b></b><span>min until flood</span></div><div><b></b><span>m channel depth</span></div></div><div class="margin"></div>';
  selBox.querySelector('h3').textContent = p.name; selBox.querySelector('.sm').textContent = `km ${p.km.toFixed(1)} from the lake · ${p.ground_m.toLocaleString('en')} m${p.approx ? ' · position approximate' : ''}`;
  const [a, d] = selBox.querySelectorAll('.grid b'); a.textContent = fmtArrival(p.arrival_min); d.textContent = p.peak_depth_m;
  const mg = selBox.querySelector('.margin'); mg.className = `margin ${margin == null ? '' : margin >= 0 ? 'ok' : 'bad'}`; mg.textContent = margin == null ? 'Not reached in model' : margin >= 0 ? `✓ ${margin} min` : `▲ ${-margin} min short`;
  selBox.querySelector('.x').addEventListener('click', () => { selected = null; renderSelection(); }); selBox.hidden = false;
}
labels.forEach(l => l.element.addEventListener('click', () => selectPlace(l.place)));
const panel = $('#panel'); let tab = 'event', panelW = 0, viewShift = 0;
function layout() {
  const open = !panel.classList.contains('closed'), narrow = innerWidth <= 900; panelW = open && !narrow ? Math.min(tab === 'numbers' ? 640 : 410, innerWidth - 108) : 0;
  $('.playbar').style.left = narrow ? '' : `${96 + (open ? panelW + 12 : 0)}px`;
}
function openTab(name) {
  if (tab === name && !panel.classList.contains('closed')) return closePanel();
  tab = name; panel.classList.remove('closed'); $$('[data-panel]').forEach(s => { s.hidden = s.dataset.panel !== name; }); panel.classList.toggle('wide', name === 'numbers');
  $$('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === name))); panel.scrollTop = 0; layout(); if (name === 'numbers') drawCharts(); if (name === 'sensors') { setWatching(false); setPreset('sensors'); } if (name === 'scenarios') ensembleData();
}
function closePanel() { panel.classList.add('closed'); $$('[data-tab]').forEach(b => b.setAttribute('aria-pressed', 'false')); layout(); }
$$('[data-tab]').forEach(b => b.addEventListener('click', () => openTab(b.dataset.tab))); $('#panel-close').addEventListener('click', closePanel);
addEventListener('keydown', e => { if (e.key === 'Escape') { if (selected) { selected = null; renderSelection(); } else closePanel(); } });


// ---------- charts and key numbers ----------
let hydroChart = null;
async function sensitivity() {   // four extra runs (volume and roughness at 60 % and 140 %) give each village an arrival range
  const V = Number(volIn.value), n = Number(roughIn.value), lo = places.map(() => Infinity), hi = places.map(() => -Infinity), token = ++sensToken;
  const cells = places.map(p => p.cell), sets = [[V * .6, n], [V * 1.4, n], [V, n * .6], [V, n * 1.4]];
  const params = ([v, nn]) => ({ V_w: v * 1e6, T_s: base.T_h * 3600, n: nn, Cv: base.Cv, widthScale: base.wscale, tEnd: T_END * 60, snapEvery: 120, stations: [10] });
  const res = pool ? await Promise.all(sets.map(s => pool.run({ params: params(s), want: 'arrivals', cells }))) : sets.map(s => { const r = routeFlood(profile, params(s)); return { arrivals: cells.map(c => r.snapshots.find(x => x.h[c] >= 0.5)?.t_min ?? null) }; });
  if (token !== sensToken) return false;
  for (const r of res) r.arrivals.forEach((t, i) => { if (t != null) { lo[i] = Math.min(lo[i], t); hi[i] = Math.max(hi[i], t); } });
  places.forEach((p, i) => { p.lo = isFinite(lo[i]) ? Math.min(lo[i], p.arrival_min ?? lo[i]) : null; p.hi = isFinite(hi[i]) ? Math.max(hi[i], p.arrival_min ?? hi[i]) : null; });
  return true;
}
let sensToken = 0;
function drawCharts(withSens = false) {
  if (withSens) { sensitivity().then(ok => { if (ok && tab === 'numbers') drawCharts(false); }); }
  const alert = Number(alertIn.value), evac = Number(evacIn.value);
  budget($('#ch-budget'), places.map(p => ({ name: p.name, arrival: p.arrival_min, warn: warnOf(p), lo: p.lo, hi: p.hi })), alert, evac, `Time budget per village. Alert ${alert} minutes plus ${evac} minutes to move, against modelled arrival.`);
  const lastKm = Math.max(...places.map(p => p.km)) + 10, nCell = flood.path.d_km.length, inner = i => i >= 5 && i < nCell - 5 && flood.path.d_km[i] <= lastKm;   // drop boundary cells: prescribed inflow and open end
  const peakQ = flood.path.d_km.map((_, i) => Math.max(...flood.frames.map(f => f.Q[i]))).filter((_, i) => inner(i));
  { const k = lack(), n = places.length, q = $('#quote');
    q.textContent = sensors.length < AGREE ? `With fewer than ${AGREE} river sensors no alarm is confirmed, so all ${n} villages find out when the water arrives.` : k === 0 ? `With ${sensors.length} river sensor${sensors.length > 1 ? 's' : ''}, all ${n} villages get time to reach high ground.` : `${k} of ${n} villages still run out of time. Every minute of earlier warning buys about 10 m more climb.`;
    const sm = document.createElement('small'); sm.textContent = 'Climb rate from Naismith\'s rule: about 600 m of ascent per hour on foot.'; q.append(sm); }
  const early = places.filter(p => p.arrival_min != null).sort((a, b) => a.arrival_min - b.arrival_min)[0];
  $('#k1').textContent = early ? Math.round(early.arrival_min) : '—'; $('#k2').textContent = Math.round(Math.max(...peakQ)).toLocaleString('en');
  $('#k3').textContent = `${places.filter(p => p.arrival_min != null && p.arrival_min - alert - evac < 0).length} of ${places.length}`;
}
let chartTimer = 0; const scheduleCharts = (sens = false) => { clearTimeout(chartTimer); chartTimer = setTimeout(() => drawCharts(sens), sens ? 350 : 60); };
alertIn.addEventListener('input', () => scheduleCharts()); evacIn.addEventListener('input', () => scheduleCharts());
for (const el of [volIn, roughIn, cvIn, thIn, wsIn]) el.addEventListener('input', () => scheduleCharts(true));
$('#reset').addEventListener('click', () => scheduleCharts(true));
setTimeout(() => drawCharts(true), 400);

// ---------- satellite: orbiting model, pin and info card ----------
const SAT_INFO = {
  s1: { name: 'Sentinel-1', sub: 'ESA Copernicus radar', rows: [['radar', 'C-band radar', 'Sends microwaves and times the echo, so it sees through monsoon cloud, day or night. Sentinel-1A launched in 2014; each satellite repeats its orbit every 12 days.'],
    ['optical', 'Why radar here', 'After the collapse, optical satellites had no clear view of the valley. Radar does not need one.']], note: 'Ground height for the flood model: Copernicus GLO-30, one value every 30 m.' },
  s2: { name: 'Sentinel-2', sub: 'ESA Copernicus optical', rows: [['optical', 'MultiSpectral Instrument', '13 colour bands, 10 m pixels, a new photo every 5 days with two satellites. We match 114 clear pairs to measure moraine motion.'],
    ['radar', 'Sentinel-1 radar', 'Sees through cloud every 12 days. 406 scenes kept as a backup channel, not built yet.']], note: 'Noise on stable ground: 0.3 to 0.4 m. Winter motion stayed below it, so no warning.' },
  l5: { name: 'Landsat 5', sub: 'NASA and USGS', rows: [['optical', 'Thematic Mapper', '7 colour bands, 30 m pixels, every 16 days. Launched 1 March 1984, so it was in orbit when Dig Tsho burst on 4 August 1985.'],
    ['radar', 'Today', 'Sentinel-2 does the same job at 10 m, three times sharper, and for free.']], note: 'Older lakes can only be checked against what satellites of their time recorded.' },
}[SAT_KIND];
{ const c = $('#satcard'), h = c.querySelector('h3'); h.textContent = SAT_INFO.name; const s = document.createElement('p'); s.className = 'sat-sub'; s.textContent = SAT_INFO.sub; h.after(s);
  c.querySelectorAll('.sat-row').forEach((r, k) => { const d = SAT_INFO.rows[k]; r.querySelector('img').src = `assets/icons/${d[0]}.svg`; r.querySelector('b').textContent = d[1]; r.querySelector('p').textContent = d[2]; });
  c.querySelector('.sat-result').textContent = SAT_INFO.note; c.setAttribute('aria-label', `${SAT_INFO.name} satellite`); }
const SAT_ON = true, satPin = $('#satpin'), satCard = $('#satcard');
function satOpen(open) { if (!SAT_ON || (satCard.hidden === !open)) return; satCard.hidden = !open; if (open) { selected = null; renderSelection(); setWatching(false); closePanel(); preset = 'sat'; focus = null; camButtons.forEach(b => b.setAttribute('aria-checked', 'false')); } else if (preset === 'sat') setPreset('lake'); }
satPin.addEventListener('click', () => satOpen(satCard.hidden)); $('#satcard-close').addEventListener('click', () => satOpen(false));
let downAt = null;
renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (placing && downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) <= 5) {
    const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
    const hit = r.intersectObjects([crop, overview, corridor?.mesh].filter(Boolean), false)[0];
    if (hit) { let best = 0, bd = Infinity; for (let i = 0; i < points.length; i++) { const d = (points[i].x - hit.point.x) ** 2 + (points[i].z - hit.point.z) ** 2; if (d < bd) { bd = d; best = i; } }
      const km = Math.round(flood.path.d_km[best] * 10) / 10; if (bd < 1 && sensors.length < 6 && !sensors.some(s => Math.abs(s.km - km) < 0.3)) { sensors.push({ km }); sensorsChanged(); } }
    return;
  }
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5 || !SAT_ON || !sat.visible) return;
  const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  if (ray.intersectObject(sat, true).length) satOpen(true);
});
controls.addEventListener('start', () => setWatching(false));
addEventListener('keydown', e => { if (e.key === 'Escape') satOpen(false); });

// ---------- pipeline: the whole method, walked through ----------
const lack = () => places.filter(p => p.arrival_min != null && warnOf(p) - Number(alertIn.value) - Number(evacIn.value) < 0).length;
const ANIM = {
  collect: '<svg viewBox="0 0 120 44"><path d="M4 38C30 4 90 4 116 38" class="orb"/><circle r="4" class="dot"><animateMotion dur="2.4s" repeatCount="indefinite" path="M4 38C30 4 90 4 116 38"/></circle><path d="M60 8V40" class="beam"/></svg>',
  measure: '<svg viewBox="0 0 120 44"><rect x="10" y="8" width="34" height="28" rx="3" class="fr"/><rect x="70" y="8" width="34" height="28" rx="3" class="fr mv"/><path d="M44 22h26" class="beam"/></svg>',
  forecast: '<svg viewBox="0 0 120 44"><path d="M6 38H116M6 4V38" class="ax"/><path d="M10 8 L86 31" class="curve"/><g class="fd"><circle cx="10" cy="8" r="1.6" class="dot"/><circle cx="24" cy="13" r="1.6" class="dot"/><circle cx="38" cy="17" r="1.6" class="dot"/><circle cx="52" cy="21" r="1.6" class="dot"/><circle cx="66" cy="25" r="1.6" class="dot"/><circle cx="80" cy="29" r="1.6" class="dot"/></g><path d="M86 31 L109 38" class="thr"/><path d="M109 34V42" class="fr"/></svg>',
  simulate: '<svg viewBox="0 0 120 44"><g class="fanl"><path d="M4 38C30 38 36 8 60 8S96 38 116 38"/><path d="M4 38C30 38 40 14 64 14S100 38 116 38"/><path d="M4 38C30 38 32 4 56 4S92 38 116 38"/><path d="M4 38C30 38 44 18 68 18S104 38 116 38"/></g></svg>',
  plan: '<svg viewBox="0 0 120 44"><rect x="6" y="30" width="16" height="8" class="bar b1"/><rect x="30" y="22" width="16" height="16" class="bar b2"/><rect x="54" y="14" width="16" height="24" class="bar b3"/><rect x="78" y="6" width="16" height="32" class="bar b4"/></svg>',
};
const STAGES = [
  { key: 'collect', name: 'Collect', big: () => SAT_ON ? '520' : '30 m', line: () => SAT_ON ? 'satellite scenes' : 'terrain model',
    rows: () => [['Data', SAT_ON ? 'Sentinel-1 radar (406), Sentinel-2 optical (114)' : 'Copernicus 30 m terrain'], ['Also', 'Copernicus 30 m terrain, ERA5 temperature'], ['Method', 'Query by lake box, drop cloudy scenes']], go: () => { preset = SAT_ON ? 'sat' : 'lake'; } },
  { key: 'measure', name: 'Measure', big: () => SAT_ON ? '0.3 m' : '30 m', line: () => SAT_ON ? 'noise on stable ground' : 'terrain resolution',
    rows: () => [['Algorithm', 'Optical offset tracking'], ['How', 'Match image pairs with cross-correlation to find ground motion'], ['Backup', 'Radar interferometry (not built)']], go: () => setPreset('lake') },
  { key: 'forecast', name: 'Forecast', big: () => SAT_ON ? '0 / 1' : '—', line: () => SAT_ON ? 'failures flagged' : 'not run here',
    rows: () => [['Model', 'Inverse-velocity failure law'], ['Algorithm', 'Particle filter, Student-t noise, tempered SMC'], ['Test', 'Blind: data to 2021, 44 monthly issue dates']], go: () => setPreset('lake') },
  { key: 'simulate', name: 'Simulate', big: () => '30', line: () => 'flood runs',
    rows: () => [['Model', '1-D diffusive wave, Manning friction, debris bulking'], ['Algorithm', 'Finite-volume routing, 30 parameter sets'], ['Pick', 'Lowest error against the record']], go: () => { if (ensGroup) preset = 'top'; else runEnsemble(); } },
  { key: 'plan', name: 'Plan', big: () => `${lack()} / ${places.length}`, line: () => 'villages short of time',
    rows: () => [['Rule', 'Arrival − alert time − move time'], ['Inputs', 'Alert delay, move time, flood parameters'], ['Output', 'Table per village, CSV export']], go: () => { clearEnsemble(); setPreset('valley'); } },
];
const stepsEl = $('#steps');
stepsEl.replaceChildren(...STAGES.map((s, i) => { const li = document.createElement('li'); li.innerHTML = `<div class="ph"><span class="n">${i + 1}</span><b>${s.name}</b><strong></strong></div><div class="pd"><div class="pa ${s.key}">${ANIM[s.key]}</div><dl></dl></div>`; li.querySelector('.ph').addEventListener('click', () => showSlide(i)); return li; }));
function runStage(i) {
  const lis = [...stepsEl.children]; STAGES.forEach((s, k) => { const li = lis[k]; li.classList.toggle('on', k === i); li.classList.toggle('done', k < i); li.querySelector('strong').textContent = k <= i ? `${s.big()}` : ''; if (k === i) li.querySelector('dl').innerHTML = [['', s.line()], ...s.rows()].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(''); });

}
const photo = (place, fallback) => credits.find(c => c.place === place) ?? credits.find(c => c.place === fallback);
const SLIDES = [
  { stage: 0, title: 'Collect the data', cam: () => { preset = SAT_ON ? 'sat' : 'lake'; },
    media: () => ({ src: 'assets/photos/s2-pair.jpg', cap: 'Sentinel-2, South Lhonak: Dec 2017 and Oct 2019. Contains modified Copernicus Sentinel data.' }),
    list: ["We download free satellite data for the lake and the valley below it. Sentinel-1 is a radar satellite: it sends out microwaves and records the echo, so it sees through cloud and at night. We use 406 of its scenes from 2016 to 2023.", "Sentinel-2 takes ordinary photos at 10 m per pixel, and we keep 114 clear ones. Copernicus GLO-30 gives the height of the ground every 30 m. That height map is the valley the flood runs down.", "ERA5 is a global weather record. Its air temperature tells the model how fast ice is melting. Every source is free and covers the whole planet, so the same pipeline runs at any lake."] },
  { stage: 1, title: 'Measure ground motion', cam: () => { preset = 'lakeclose'; },
    media: () => ({ src: 'assets/photos/s2-pair.jpg', cap: 'Two dates of the same moraine. Offset tracking compares them patch by patch.' }),
    list: ["A moraine is the wall of rock and ice that holds the lake back. Before it fails, it starts to creep. We compare two photos taken months apart to see whether it moved.", "The method is called offset tracking. We cut the first image into small windows and slide each one over the second image until it matches best. The shift that gives the best match is how far that patch of ground moved.", "Bedrock nearby should not move, so its apparent motion sets the noise floor: 0.3 to 0.4 m. Anything smaller could be error. Motion above it is the warning sign. Radar interferometry, which can see millimetres, is the planned backup and is not built yet."] },
  { stage: 2, title: 'Forecast the failure', cam: () => { preset = 'lake'; },
    media: () => ({ svg: ANIM.forecast, cap: 'Inverse velocity falls toward zero as failure nears.' }),
    list: ["Slopes that are about to fail speed up in a known pattern. Plot 1 divided by velocity against time and the line heads toward zero. Where it reaches zero is the likely failure date. This is the inverse-velocity method.", "A particle filter keeps thousands of guesses for the failure date and reweights them each month as new measurements arrive. It assumes Student-t noise, so one bad image cannot swing the whole forecast.", "We tested it blind: data up to 2021 only, then 44 monthly forecasts. It raised 0 false alarms. It did not flag the 2023 failure, because the moraine moved less than the noise floor. That gap is why the next two stages plan for the flood itself."] },
  { stage: 3, title: 'Simulate the flood', cam: () => { if (ensGroup) preset = 'top'; else runEnsemble(); },
    media: () => { const c = photo(SITE === 'bhote-koshi' ? 'Rasuwa' : SITE === 'dig-tsho' ? 'Khumbu' : 'Sikkim'); return c ? { src: `assets/photos/${c.file}`, cap: `${c.caption} · ${c.author}, ${c.licence}` } : { svg: ANIM.simulate, cap: '' }; },
    list: ["Next we work out where the water goes and how fast. The model follows the real river path downhill from the lake and splits it into short sections.", "In each section it solves the diffusive-wave equation, a simplified form of the equations for flowing water. Manning roughness sets how much the riverbed slows the water. Debris bulking adds the mud and rock the flood picks up, which raises its volume.", "We run it 30 times with different lake volumes, roughness and debris. Each run is scored against recorded flows and arrival times. The best fit, shown in dark blue from above, drives the map."] },
  { stage: 4, title: 'Plan the evacuation', cam: () => { clearEnsemble(); setPreset('valley'); },
    media: () => { const c = photo(places[0].name, SITE === 'bhote-koshi' ? 'Rasuwa' : SITE === 'dig-tsho' ? 'Khumbu' : 'Sikkim'); return c ? { src: `assets/photos/${c.file}`, cap: `${c.caption} · ${c.author}, ${c.licence}` } : { svg: ANIM.plan, cap: '' }; },
    list: ["For each village the tool takes the flood's arrival time and subtracts two delays: how long it takes to raise the alert, and how long people need to reach high ground. What is left is the spare time.", `Engineers set both delays with the sliders, and every number updates live. Right now ${lack()} of ${places.length} villages are short of time.`, "The table exports as a CSV file for an evacuation plan. This is a planning tool, not a live warning system."] },
  { stage: 5, title: 'Place the sensors', cam: () => { clearEnsemble(); setPreset('valley'); }, media: () => ({ svg: ANIM.plan, cap: '' }), list: [],
    live: () => { const need = Number(alertIn.value) + Number(evacIn.value), none = places.filter(p => p.arrival_min != null).length, best = suggest(flood, places, need), withBest = places.filter(p => (warning(p, best) ?? -1) >= need).length;
      return ['The plan only works if someone knows the flood has started. A water-level sensor on the riverbank trips when the flood front passes it. The alarm sounds only when two sensors agree, so one faulty gauge or a rockfall cannot set it off. It reaches people about a minute later, and every minute after that is warning time.',
        `The tool tests every pair of spots half a kilometre apart along the river, using the simulated arrival times, and keeps the pair that gives the most villages enough time. A third station is added as a backup, so losing any one still leaves two that agree.`,
        `With no sensors, ${none} of ${places.length} villages find out when the water arrives. With the ${best.length} suggested sensors, ${withBest} of ${places.length} get enough time to reach high ground.`]; } },
];
let slideAt = -1;
const slidesEl = $('#slides');
$('#sl-dots').replaceChildren(...SLIDES.map((_, i) => { const d = document.createElement('button'); d.type = 'button'; d.setAttribute('aria-label', `Stage ${i + 1}`); d.addEventListener('click', () => showSlide(i)); return d; }));
const SITE_TEXT = SITE === 'bhote-koshi' ? [
  ['A moraine is the wall of rock and ice that holds the lake back. Before it fails, it starts to creep.', 'Here the danger was a steep slope above the river in Gyirong. Before a slope collapses, it starts to creep.'],
  ['Two dates of the same moraine.', 'Two dates of the same mountainside.'], ['downhill from the lake', 'downhill from the collapse site'], ['different lake volumes', 'different release volumes'],
] : [];
const siteText = t => SITE_TEXT.reduce((s, [a, b]) => s.split(a).join(b), t);
function showSlide(i) {
  i = Math.max(0, Math.min(SLIDES.length - 1, i)); slideAt = i; const s = SLIDES[i]; if (s.live) s.list = s.live(); annAnchors(); annos.show((ANN[s.stage] ?? (() => []))());
  if (s.stage === 4) s.list[1] = `Engineers set both delays with the sliders, and every number updates live. Right now ${lack()} of ${places.length} villages are short of time.`;
  closePanel(); satOpen(false); setWatching(false); selected = null; renderSelection(); slidesEl.hidden = false;
  slidesEl.classList.remove('swap'); void slidesEl.offsetWidth; slidesEl.classList.add('swap');
  $('#sl-n').textContent = `${i + 1} / ${SLIDES.length}`; $('#sl-title').textContent = s.title;
  $('#sl-list').replaceChildren(...s.list.map(t => { const p = document.createElement('p'); p.textContent = siteText(t); return p; }));
  const md = s.media(), fig = slidesEl.querySelector('.sm'); fig.querySelector('.svgm')?.remove();
  if (md.src) { $('#sl-img').hidden = false; $('#sl-img').src = md.src; } else { $('#sl-img').hidden = true; const d = document.createElement('div'); d.className = 'svgm pa'; d.innerHTML = md.svg; fig.prepend(d); }
  $('#sl-cap').textContent = siteText(md.src && !md.src.includes('s2-pair') ? '' : md.cap); $('#sl-cap').hidden = !$('#sl-cap').textContent;
  $$('#sl-dots button').forEach((d, k) => d.setAttribute('aria-current', String(k === i)));
  $('#sl-prev').disabled = i === 0; $('#sl-next').textContent = i === SLIDES.length - 1 ? 'Open the sensor planner' : 'Next';
  runStage(s.stage); s.cam(); motionUI.slide();
}
function closeSlides() { slidesEl.hidden = true; slideAt = -1; annos.clear(); }
const annos = annotations();
// Bhote Koshi has no glacial lake: the flood began with a slope collapse in Gyirong, Tibet. Pin it so the source is always findable.
const srcPin = SITE === 'bhote-koshi' ? annotations() : null, srcAt = new THREE.Vector3();
if (srcPin) { const o = points[0]; srcAt.set(o.x, terrainHeight(o.x, o.z) + 0.02, o.z); srcPin.show([{ get: () => srcAt, text: 'Collapse site', sub: 'Gyirong, Tibet · flood source' }]);
  const lb = document.querySelector('[data-camera="lake"]'); if (lb) lb.textContent = 'Source'; }
const _ann = { lake: new THREE.Vector3(), moraine: new THREE.Vector3(), rock: new THREE.Vector3(), path: new THREE.Vector3() };
function annAnchors() {
  if (!annAnchors.c) { let sx = 0, sz = 0, n = 0; for (let r = 0; r < C.rows; r++) for (let q = 0; q < C.cols; q++) if (lakeMask[r * C.cols + q]) { sx += q; sz += r; n++; }
    annAnchors.c = n ? [crop0[0] + sx / n * C.dx_m / 1000, crop0[1] + sz / n * C.dy_m / 1000] : [lake.x, lake.z]; }
  _ann.lake.set(annAnchors.c[0], Y(LZ) + 0.02, annAnchors.c[1]);
  const inLake = p => { const q = Math.round((p.x - crop0[0]) * 1000 / C.dx_m), r = Math.round((p.z - crop0[1]) * 1000 / C.dy_m); return q >= 0 && r >= 0 && q < C.cols && r < C.rows && lakeMask[r * C.cols + q] === 1; };
  let oi = 0; while (oi < points.length - 2 && inLake(points[oi])) oi++;
  const o = points[Math.min(points.length - 2, oi + 1)], d = points[Math.min(points.length - 1, oi + 8)]; _ann.moraine.set(o.x, terrainHeight(o.x, o.z) + 0.03, o.z);
  const nx = -(d.z - o.z), nz = d.x - o.x, l = Math.hypot(nx, nz) || 1, bx = o.x + nx / l * 1.3, bz = o.z + nz / l * 1.3; _ann.rock.set(bx, terrainHeight(bx, bz) + 0.03, bz);
  if (!annAnchors.mk) { // survey marker under the bedrock pin: a tripod with a GNSS antenna
    const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: '#e7edf2', roughness: 0.5 }), legGeo = new THREE.CylinderGeometry(0.0025, 0.0025, 0.09, 5).translate(0, 0.045, 0);
    for (let k = 0; k < 3; k++) { const l = new THREE.Mesh(legGeo, mat); l.rotation.set(0.32, k * 2.094, 0, 'YXZ'); g.add(l); }
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 16), new THREE.MeshStandardMaterial({ color: '#8fd0ff', emissive: '#2f7be0', emissiveIntensity: 0.3 })); ant.position.y = 0.088; g.add(ant);
    g.scale.setScalar(2.2); scene.add(g); annAnchors.mk = g; }
  annAnchors.mk.position.set(bx, terrainHeight(bx, bz), bz);
  const mid = pathAt(Math.min(places[0]?.km ?? 8, 12) * 0.6); _ann.path.set(mid.x, terrainHeight(mid.x, mid.z) + 0.05, mid.z);
}
const ANN = [
  () => [{ get: () => SAT_ON && sat.visible ? sat.position : null, text: SAT_INFO.name, sub: SAT_INFO.sub }, { get: () => _ann.lake, text: SITE === 'bhote-koshi' ? 'Collapse source' : 'Glacial lake' }],
  () => [{ get: () => _ann.moraine, text: SITE === 'bhote-koshi' ? 'Collapse slope' : 'Moraine dam', sub: SITE === 'bhote-koshi' ? 'Where the rock gave way' : 'Rock and ice holding the lake' }, { get: () => SITE === 'bhote-koshi' ? null : _ann.lake, text: SITE === 'bhote-koshi' ? 'Collapse source' : 'Glacial lake' }, { get: () => _ann.rock, text: 'Stable bedrock', sub: 'Sets the 0.3 m noise floor' }],
  () => [{ get: () => _ann.moraine, text: SITE === 'bhote-koshi' ? 'Collapse slope' : 'Moraine dam', sub: 'Tracked for speed-up' }],
  () => [{ get: () => _ann.moraine, text: 'Breach', sub: 'Where the flood starts' }, { get: () => _ann.path, text: 'Flood path', sub: '30 simulated runs' }],
  () => [],
];
$('#sl-next').addEventListener('click', () => { if (slideAt === SLIDES.length - 1) { closeSlides(); openTab('sensors'); } else showSlide(slideAt + 1); });
$('#sl-prev').addEventListener('click', () => showSlide(slideAt - 1));
$('#sl-close').addEventListener('click', closeSlides);
addEventListener('keydown', e => { if (slidesEl.hidden || e.target.closest('input')) return; if (e.key === 'ArrowRight') showSlide(slideAt + 1); else if (e.key === 'ArrowLeft') showSlide(slideAt - 1); else if (e.key === 'Escape') closeSlides(); });
$('#pipe-run').addEventListener('click', () => { ensembleData(); showSlide(0); });   // start the 30 runs now so step 4 is ready
function closePanelSoft() { /* keep the panel open so the numbers stay visible */ }

// ---------- scenarios: run many floods, score them against the record, keep the best ----------
const ensBtn = $('#ens-run');
const lcg = seed => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
let ensData = null;
function ensembleData(onStep) {   // the 30 runs depend only on the site's base inputs, so compute once and reuse
  if (ensData) return ensData;
  const N = 30, rnd = lcg(20231003), scorers = cmp.filter(c => ['peak_Q_m3s', 'front_speed_m_s', 'arrival_min'].includes(c.metric)), focusPlace = places[Math.min(1, places.length - 1)];
  const sets = Array.from({ length: N }, () => { const V = base.V_w_Mm3 * (0.5 + rnd()), n = 0.04 + 0.07 * rnd(), Cv = 0.2 + 0.3 * rnd(); return { V, n, Cv }; });
  let done = 0; const step = () => { done++; ensData.progress = done / N; ensData.onStep?.(done / N); };
  const one = async ({ V, n, Cv }) => {
    const params = { V_w: V * 1e6, T_s: base.T_h * 3600, n, Cv, widthScale: base.wscale, tEnd: T_END * 60, snapEvery: 120, stations: [10] };
    let r;
    if (pool) r = await pool.run({ params, want: 'member', focusCell: focusPlace.cell, scorers: scorers.map(c => ({ metric: c.metric, km: c.km })) });
    else { await new Promise(res => setTimeout(res, 0)); const fr = routeFlood(profile, params).snapshots; const peak = new Float32Array(fr[0].h.length); for (const f of fr) for (let k = 0; k < peak.length; k++) if (f.h[k] > peak[k]) peak[k] = f.h[k];
      r = { peak, t: fr.map(f => f.t_min), q: fr.map(f => f.Q[focusPlace.cell]), metrics: scorers.map(c => modelled(c, fr)) }; }
    let score = 0; const detail = [];
    scorers.forEach((c, k) => { const v = r.metrics[k], lo = c.observed_low, hi = c.observed_high, e = v == null ? 1 : v < lo ? (lo - v) / lo : v > hi ? (v - hi) / hi : 0; score += e; detail.push({ c, v, e }); });
    if (!scorers.length) score = Math.abs(V - base.V_w_Mm3) / base.V_w_Mm3;
    step(); return { peak: r.peak, V, n, Cv, score, detail, t: r.t, q: r.q };
  };
  ensData = { progress: 0, onStep };
  ensData.promise = (pool ? Promise.all(sets.map(one)).catch(() => { pool = null; done = 0; return sets.reduce((p, s) => p.then(acc => one(s).then(x => [...acc, x])), Promise.resolve([])); }) : null) ?? (pool ? Promise.all(sets.map(one)) : sets.reduce((p, s) => p.then(acc => one(s).then(x => [...acc, x])), Promise.resolve([])))
    .then(runs => runs.sort((a, b) => a.score - b.score || Math.abs(a.n - 0.07) - Math.abs(b.n - 0.07)));
  return ensData;
}
async function runEnsemble() {
  ensBtn.disabled = true; const prog = $('#ens-prog'), bar = prog.querySelector('i'), d = ensembleData();
  if (d.progress < 1) { prog.hidden = false; bar.style.width = `${d.progress * 100}%`; d.onStep = f => { bar.style.width = `${f * 100}%`; }; }
  preset = 'top'; focus = null;            // move the camera at once; the runs finish in the background
  const runs = await d.promise, best = runs[0];
  prog.hidden = true; ensBtn.disabled = false;
  showEnsemble(runs, best); volIn.value = best.V; roughIn.value = best.n; cvIn.value = best.Cv; cvNow = best.Cv; rerun(); scheduleCharts(true);
}
ensBtn.addEventListener('click', runEnsemble);
let ensGroup = null;
function showEnsemble(runs, best) {   // every run as an outline whose width is its peak depth; the best fit is a filled red swath
  if (ensGroup) { scene.remove(ensGroup); ensGroup.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
  ensGroup = new THREE.Group(); const cells = flood.path.d_km, i0 = Math.max(0, cells.findIndex(d => d >= Math.min(...places.map(p => p.km)) - 3)), kmEnd = Math.max(...places.map(p => p.km)) + 4;
  const idx = []; for (let i = i0; i < cells.length && cells[i] <= kmEnd; i++) idx.push(i);
  const W = 0.03, lift = 0.06;
  const edge = (run, s) => idx.map(i => { const a = pathAt(cells[i]), b = pathAt(cells[i] + 0.3), dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1; return new THREE.Vector3(a.x - dz / L * s * run.peak[i] * W, a.y + lift, a.z + dx / L * s * run.peak[i] * W); });
  { const seg = [];                       // all 29 other runs' outlines in one draw call
    for (const r of runs) { if (r === best) continue; for (const s of [-1, 1]) { const e = edge(r, s); for (let k = 0; k < e.length - 1; k++) seg.push(e[k].x, e[k].y, e[k].z, e[k + 1].x, e[k + 1].y, e[k + 1].z); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    ensGroup.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#8fd0ff', transparent: true, opacity: 0.4, depthWrite: false }))); }
  const L = edge(best, -1), R = edge(best, 1), pos = [], ix = []; L.forEach((p, k) => pos.push(p.x, p.y + 0.01, p.z, R[k].x, R[k].y + 0.01, R[k].z)); for (let k = 0; k < L.length - 1; k++) ix.push(2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 1, 2 * k + 3, 2 * k + 2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); ensGroup.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#2f7be0', transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })));
  for (const s of [L, R]) ensGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(s), new THREE.LineBasicMaterial({ color: '#2f7be0' })));
  ensGroup.renderOrder = 6; ensGroup.traverse(o => { o.renderOrder = 6; if (o.material) o.material.depthTest = false; }); scene.add(ensGroup);
  selected = null; renderSelection(); setWatching(false); preset = 'top'; focus = null; camButtons.forEach(b => b.setAttribute('aria-checked', 'false'));
}
function clearEnsemble() { if (ensGroup) { scene.remove(ensGroup); ensGroup = null; } }

// ---------- intro ----------
function setupIntro() {   // shown on a bare URL; a ?site= or ?intro=0 link goes straight to the tool
  const el = $('#intro'), q = new URLSearchParams(location.search);
  if (q.has('site') || q.get('intro') === '0') { el.hidden = true; return; }
  const scroller = $('#in-scroll'); document.body.style.overflow = 'hidden';
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('vis'); }), { root: scroller, threshold: 0.25 });
  el.querySelectorAll('.in-s').forEach(s => io.observe(s));
  const leave = tabName => {
    io.disconnect(); el.classList.add('gone'); document.body.style.overflow = ''; setTimeout(() => { el.hidden = true; }, 600);
    if (tabName) openTab(tabName);
  };
  el.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => leave(b.dataset.go)));
  // One wheel gesture or key press moves exactly one section, so the page cannot be dragged halfway or skipped through.
  const secs = [...el.querySelectorAll('.in-s')]; let at = 0, busy = false;
  const page = dir => {
    if (busy) return; const next = Math.max(0, Math.min(secs.length - 1, at + dir)); if (next === at) return;
    at = next; busy = true; scroller.scrollTo({ top: secs[at].offsetTop, behavior: 'smooth' }); setTimeout(() => { busy = false; }, 850);
  };
  scroller.addEventListener('wheel', e => { if (matchMedia('(max-width:900px),(max-height:620px)').matches) return; e.preventDefault(); if (Math.abs(e.deltaY) > 4) page(Math.sign(e.deltaY)); }, { passive: false });
  addEventListener('keydown', e => {
    if (el.hidden || el.classList.contains('gone')) return;
    const k = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 }[e.key]; if (k && e.target.tagName !== 'BUTTON') { e.preventDefault(); page(k); }
    else if (e.key === 'Home') { at = 0; scroller.scrollTo({ top: 0, behavior: 'smooth' }); } else if (e.key === 'End') { at = secs.length - 1; scroller.scrollTo({ top: secs[at].offsetTop, behavior: 'smooth' }); }
  });
  scroller.addEventListener('scrollend', () => { const i = secs.findIndex(s => Math.abs(s.offsetTop - scroller.scrollTop) < 8); if (i >= 0) at = i; });
}

// ---------- loop ----------
function resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); chaseCache = null; }
addEventListener('resize', () => { resize(); layout(); }); resize(); layout(); drawTicks();
window.__camInfo = () => ({ preset, frontKm: sample.distance, minute, visibleWetFraction: visibleWetFraction(camera, [overview, crop], wetPoints(ribbon, sample)) });
window.__setMinute = m => { setWatching(false); minute = m; updateFlood(); }; window.__site = SITE; window.__sat = () => ({ vis: sat.visible, hidden: satPin.hidden, pos: sat.position.toArray(), preset, on: SAT_ON, left: satPin.style.left, top: satPin.style.top });
updateFlood(); window.__ready = true; motionUI = glassMotion($, $$); setupIntro(); requestAnimationFrame(() => document.body.classList.remove('loading'));
const startAt = performance.now(); let previous = null, slowFor = 0, fastFor = 0, frameN = 0, shownAct = null, satAngle = 0;
const depthAtPlace = p => sample.h[p.cell] ?? 0;
const projected = new THREE.Vector3(), sortedLabels = labels.slice(), taken = [];
const glassElements = $$('.glass'), glassRects = glassElements.map(() => ({ left: 0, top: 0, right: 0, bottom: 0, visible: false }));
const labelOrder = (p, q) => (q.place === shownAct) - (p.place === shownAct) || camera.position.distanceToSquared(p.point) - camera.position.distanceToSquared(q.point);
for (const l of labels) { l.box = new Float64Array(4); l.x = l.y = NaN; }
let satX = NaN, satY = NaN;
// Precompute static framing outside the animation loop.
topView();
let perfJS = 0, perfRender = 0;
window.__meshes = () => { const out = []; scene.traverse(o => { if (o.isMesh || o.isPoints) { const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); if (n > 5000) out.push([o.name || o.type, Math.round(n), o.visible, g.attributes.position.count]); } }); return out; };
window.__perf = () => ({ js: +perfJS.toFixed(2), render: +perfRender.toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, dpr });
renderer.setAnimationLoop(ms => {
  const T0 = performance.now();
  const raw = previous === null ? 0 : (ms - previous) / 1000, dt = Math.min(raw, 0.1); previous = ms;
  if (watching) { minute = Math.min(Number(slider.max), minute + dt * dir.rate(minute)); if (minute >= Number(slider.max)) { minute = Number(slider.max); setWatching(false); setTimeout(() => { if (!watching && slidesEl.hidden) showSlide(0); }, 1400); } updateFlood(); }
  const act = watching ? dir.active(minute) : null; if (act !== shownAct) { shownAct = act; for (const l of labels) l.element.classList.toggle('active', l.place === act); fillImpact(act); }
  slowFor = raw > 0.020 && raw < 0.25 ? slowFor + raw : 0;
  fastFor = raw > 0 && raw < 0.018 ? fastFor + raw : 0;
  if ((slowFor >= 1 && dpr > Math.min(1, maxDpr)) || (fastFor >= 4 && dpr < maxDpr)) {
    dpr = THREE.MathUtils.clamp(dpr + (slowFor >= 1 ? -0.25 : 0.25), Math.min(1, maxDpr), maxDpr);
    renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false);
    slowFor = fastFor = 0;
  }
  const t = reducedMotion.matches ? 0 : ms / 1000;
  sat.userData.update?.(t); ribbon.userData.update(t); rippleTime.value = t; villages.update(depthAtPlace, t, dt, minute);
  revealUniform.value = reducedMotion.matches ? 1000 : Math.min(1000, Math.max(0, (ms - startAt - 300) / 1800) ** 2 * 260);
  let dest = view; view.fov = 50;
  if (preset === 'lake') { if (!reducedMotion.matches) spin += dt * 0.07; viewPosition.copy(lakeOffset).applyAxisAngle(upAxis, spin).add(lakeTarget); viewTarget.copy(lakeTarget); }
  else if (preset === 'valley') { valleyPosition(); viewTarget.copy(center); }
  else if (preset === 'follow') dest = followView();
  else if (preset === 'lakeclose') { viewPosition.copy(lakeOffset).multiplyScalar(0.5).add(lakeTarget); viewTarget.copy(lakeTarget); view.fov = 42; }
  else if (preset === 'sat') { viewPosition.copy(sat.position).add(viewOffset.set(1.5, 0.85, 1.5)); viewTarget.copy(sat.position).add(viewOffset.set(0.25, 0, -0.25)); view.fov = 40; }
  else if (preset === 'top') dest = topCache;
  else if (preset === 'sensors') { const s0 = sensors[0], st = mastGroup.children.find(g => g.userData.s === s0);
    if (st) { const p = pathAt(s0.km), q = pathAt(Math.min(s0.km + 1.5, flood.path.d_km.at(-1))), fx = q.x - p.x, fz = q.z - p.z, fl = Math.hypot(fx, fz) || 1;
      const nx = st.position.x - p.x, nz = st.position.z - p.z, nl = Math.hypot(nx, nz) || 1, D = 2.6;
      viewTarget.copy(st.position); viewTarget.y += 0.3;
      viewPosition.set(st.position.x + nx / nl * D * 0.3 - fx / fl * D * 0.95, st.position.y + D * 0.62, st.position.z + nz / nl * D * 0.3 - fz / fl * D * 0.95);
      const rx = -(viewTarget.z - viewPosition.z), rz = viewTarget.x - viewPosition.x, rl = Math.hypot(rx, rz) || 1, shift = innerWidth > 900 ? D * 0.24 : 0;
      viewTarget.x -= rx / rl * shift; viewTarget.z -= rz / rl * shift; view.fov = 42; } else dest = null; }
  else if ((preset === 'focus' && focus) || preset === 'watch') {
    const active = preset === 'watch' ? dir.active(minute) : null;
    let label = null;
    for (const l of labels) if (active ? l.place === active : preset === 'focus' && l.point === focus) { label = l; break; }
    if (label) dest = villageView(label);
    else if (preset === 'watch') dest = followView();
    else { viewPosition.copy(focus).add(viewOffset.set(-1.4, 1.1, 1.4)); viewTarget.copy(focus); }
  } else dest = null;
  if (dest) {
    const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(raw, 0.5) * 1.5);
    camera.fov = THREE.MathUtils.lerp(camera.fov, dest.fov ?? 50, ease); camera.updateProjectionMatrix();
    const want = clearSight(dest.position, dest.target); liftNow += (want - liftNow) * Math.min(1, ease * 1.5);
    _clear.copy(dest.position); _clear.y += Math.max(0, liftNow);
    camera.position.lerp(_clear, ease); target.lerp(dest.target, ease);
  }
  camera.position.y = Math.max(camera.position.y, terrainHeight(camera.position.x, camera.position.z) + 0.3); controls.update();
  const want = innerWidth > 900 ? (96 + (!slidesEl.hidden ? 572 : panelW ? panelW + 12 : 0)) / 2 : 0; viewShift += (want - viewShift) * (reducedMotion.matches ? 1 : Math.min(1, raw * 6));
  if (Math.abs(viewShift) > 0.5) camera.setViewOffset(innerWidth, innerHeight, -viewShift, 0, innerWidth, innerHeight); else camera.clearViewOffset();
  // Read layout first, then project/collide, then batch style writes.
  if (++frameN % 8 === 1) for (let i = 0; i < glassElements.length; i++) {
    const r = glassElements[i].getBoundingClientRect(), box = glassRects[i];
    box.left = r.left; box.top = r.top; box.right = r.right; box.bottom = r.bottom;
    box.visible = !glassElements[i].classList.contains('closed') && r.width > 0 && r.bottom > 0 && r.top < innerHeight;
  }
  for (const l of labels) if (!l.w) l.w = l.label.offsetWidth || 120;
  taken.length = 0; sortedLabels.sort(labelOrder);
  for (const l of sortedLabels) {
    const isAct = l.place === shownAct, s = projected.copy(l.point).project(camera);
    const x = Math.round((s.x + 1) * innerWidth / 2), y = Math.round((1 - s.y) * innerHeight / 2), box = l.box;
    let hide = s.z < -1 || s.z > 1 || x < 12 || x > innerWidth - 12 || y < 70 || y > innerHeight - 8;
    if (!hide) {
      box[0] = x - (isAct ? 170 : l.w / 2); box[1] = y - (isAct ? 230 : 56);
      box[2] = x + (isAct ? 170 : l.w / 2); box[3] = y + 8;
      if (!isAct) {
        for (const r of taken) if (r[0] < box[2] && r[2] > box[0] && r[1] < box[3] && r[3] > box[1]) { hide = true; break; }
        if (!hide) for (const r of glassRects) if (r.visible && r.left < box[2] && r.right > box[0] && r.top < box[3] && r.bottom > box[1]) { hide = true; break; }
      }
    }
    l.hide = hide; l.nextX = x; l.nextY = y;
    if (!hide) taken.push(box);
  }
  for (const l of labels) {
    if (l.element.hidden !== l.hide) l.element.hidden = l.hide;
    if (!l.hide && (l.x !== l.nextX || l.y !== l.nextY)) {
      l.x = l.nextX; l.y = l.nextY;
      l.element.style.transform = `translate3d(${l.x}px,${l.y}px,0) translate(-50%,-100%)`;
    }
  }
  if (SAT_ON) {
    satAngle += dt * 0.14; const R = 2.7;
    sat.position.set(lake.x + Math.cos(satAngle) * R, Y(LZ) + 1.9 + Math.sin(satAngle * 2) * 0.12, lake.z + Math.sin(satAngle) * R); sat.rotation.y = -satAngle + Math.PI; sat.rotation.z = Math.sin(satAngle * 3) * 0.06;
    sat.visible = !watching && preset !== 'follow' && preset !== 'focus' && preset !== 'top' && preset !== 'sensors';
    const s = projected.copy(sat.position).project(camera), sx = Math.round((s.x + 1) * innerWidth / 2), sy = Math.round((1 - s.y) * innerHeight / 2), behind = s.z > 1 || s.z < -1 || sx < 20 || sx > innerWidth - 20 || sy < 70 || sy > innerHeight - 90;
    let hide = !sat.visible || !satCard.hidden || behind;
    if (!hide) for (const r of glassRects) if (r.visible && sx > r.left - 20 && sx < r.right + 20 && sy > r.top - 20 && sy < r.bottom + 20) { hide = true; break; }
    if (satPin.hidden !== hide) satPin.hidden = hide;
    if (!hide && (satX !== sx || satY !== sy)) { satX = sx; satY = sy; satPin.style.transform = `translate3d(${sx}px,${sy - 34}px,0) translate(-50%,-100%)`; }

  }
  tickMasts(performance.now() / 1000);
  { const off = !(tab === 'sensors' && !panel.classList.contains('closed')) || !slidesEl.hidden; if (sensPin.layer.hidden !== off) sensPin.layer.hidden = off; if (!off) sensPin.update(camera, innerWidth, innerHeight); }
  if (!slidesEl.hidden) annos.update(camera, innerWidth, innerHeight);
  if (srcPin) { const on = slidesEl.hidden && (preset === 'lake' || preset === 'valley'); if (srcPin.layer.hidden !== !on) srcPin.layer.hidden = !on; if (on) srcPin.update(camera, innerWidth, innerHeight); }
  const T1 = performance.now(); renderer.render(scene, camera); const T2 = performance.now();
  perfJS += (T1 - T0 - perfJS) * 0.05; perfRender += (T2 - T1 - perfRender) * 0.05;
});
