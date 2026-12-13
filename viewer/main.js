// Pandora viewer, step 1: real terrain + lake, orbit camera. Units: kilometres. x east, z south, y up.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { build as buildS1 } from './models/sentinel1.js';
import { build as buildBeam } from './models/beam.js';
import { build as buildFlood } from './models/floodfront.js';
import { sampleFlood } from './ui/flood.js';
import { prepareTerrainRaycast } from './ui/terrain-raycast.js';
import { chaseView, wetPoints, visibleWetFraction } from './ui/camera-rig.js';
import { buildIntro } from './ui/intro.js';
import { buildRail } from './ui/rail.js';
import { countUp, observeNumbers } from './ui/countup.js';
import { buildPanel } from './ui/panel.js';

const [flood, blind, placesData] = await Promise.all(['flood', 'blind_results', 'places'].map(async name => {
  const response = await fetch(`data/${name}.json`);
  if (!response.ok) throw new Error(`Cannot load ${name}: ${response.status}`);
  return response.json();
}));
buildPanel(blind, flood);
observeNumbers();
document.querySelector('#fps').hidden = !new URLSearchParams(location.search).has('debug');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const VE = 1.4;                                   // vertical exaggeration (shown in the HUD when != 1)
const fetchBin = async (u, T) => new T(await (await fetch(u)).arrayBuffer());
const meta = await (await fetch('data/terrain_meta.json')).json();
const [ovH, crH, lakeMask] = await Promise.all([fetchBin('data/terrain_overview.bin', Int16Array), fetchBin('data/terrain_crop.bin', Int16Array), fetchBin('data/lake_mask.bin', Uint8Array)]);
const O = meta.overview, C = meta.crop, LZ = meta.lake.z;
const Y = (h) => ((h - LZ) * VE) / 1000;

function colorFor(h, ny) {                         // ny = normal.y (1 flat, 0 vertical)
  const c = new THREE.Color();
  if (h > 5750 && ny > 0.6) return c.set('#ddebf5');                      // snow / ice on gentle high ground
  if (h > 5450 && ny > 0.75) return c.set('#c4d5e2');                     // old snow
  if (ny < 0.55) return c.set(h > 5600 ? '#6f6a63' : '#7b6f60');          // steep rock
  if (h < 5400) return c.set('#767a5e');                                  // valley floor / moraine
  return c.set('#8b8579');                                                // rock debris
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
  // Central differences are the bilinear height field's averaged vertex gradients.
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const l = Math.max(0, q - 1), right = Math.min(cols - 1, q + 1), up = Math.max(0, r - 1), down = Math.min(rows - 1, r + 1);
    const normal = new THREE.Vector3(-(H[r * cols + right] - H[r * cols + l]) * VE / ((right - l) * dx), 1,
      -(H[down * cols + q] - H[up * cols + q]) * VE / ((down - up) * dy)).normalize();
    g.attributes.normal.setXYZ(r * cols + q, normal.x, normal.y, normal.z);
  }
  const n = g.attributes.normal.array, col = new Float32Array(rows * cols * 3);
  for (let i = 0; i < rows * cols; i++) { const c = colorFor(H[i], n[i * 3 + 1]); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }));
}

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const viewport = document.querySelector('#scene');
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); viewport.appendChild(renderer.domElement);
renderer.domElement.setAttribute('role', 'img');
renderer.domElement.setAttribute('aria-describedby', 'scene-description');
renderer.domElement.setAttribute('aria-label', 'Terrain, lake, illustrative satellite and modelled flood');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#e4ecf1');
scene.fog = new THREE.Fog('#e4ecf1', 30, 180);
const revealUniform = { value: reducedMotion.matches ? 1000 : 0 };
const rippleTime = { value: 0 };
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.set(-6, 5, -4); scene.add(sun, new THREE.HemisphereLight(0xbcd4ee, 0x5a5648, 0.9));

const ov0 = [0, 0], crop0 = [(C.tile_col0 * C.dx_m) / 1000, (C.tile_row0 * C.dy_m) / 1000];
function terrainHeight(x, z) {
  const cq = (x - crop0[0]) * 1000 / C.dx_m, cr = (z - crop0[1]) * 1000 / C.dy_m;
  const inCrop = cq >= 0 && cq <= C.cols - 1 && cr >= 0 && cr <= C.rows - 1;
  const grid = inCrop ? C : O, heights = inCrop ? crH : ovH;
  const q = THREE.MathUtils.clamp(inCrop ? cq : x * 1000 / O.dx_m, 0, grid.cols - 1);
  const r = THREE.MathUtils.clamp(inCrop ? cr : z * 1000 / O.dy_m, 0, grid.rows - 1);
  const col = Math.min(Math.floor(q), grid.cols - 2), row = Math.min(Math.floor(r), grid.rows - 2);
  const u = q - col, v = r - row, a = row * grid.cols + col;
  const h = (1 - v) * ((1 - u) * heights[a] + u * heights[a + 1])
    + v * ((1 - u) * heights[a + grid.cols] + u * heights[a + grid.cols + 1]);
  return Y(h);
}
const skip = [Math.floor(C.ov_row0) + 1, Math.floor(C.ov_row0 + C.rows / 4) - 1, Math.floor(C.ov_col0) + 1, Math.floor(C.ov_col0 + C.cols / 4) - 1];
const overview = buildMesh(ovH, O.rows, O.cols, O.dx_m, O.dy_m, ov0[0], ov0[1], skip);
const crop = buildMesh(crH, C.rows, C.cols, C.dx_m, C.dy_m, crop0[0], crop0[1], null);
scene.add(overview, crop);
[overview, crop].forEach(prepareTerrainRaycast);
for (const mesh of [overview, crop]) {
  mesh.geometry.computeBoundingBox();
  mesh.material.onBeforeCompile = shader => {
    shader.uniforms.uReveal = revealUniform;
    shader.uniforms.uLake = { value: new THREE.Vector2(lake.x, lake.z) };
    shader.vertexShader = 'varying vec2 vGround;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;');
    shader.fragmentShader = 'uniform float uReveal; uniform vec2 uLake; varying vec2 vGround;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (distance(vGround, uLake) > uReveal) discard;');
  };
}

// lake surface from the real mask (flat quads at lake level)
{ const p = [], ix = [], shore = []; const y = Y(LZ) + 0.004;
  for (let r = 0; r < C.rows - 1; r++) for (let q = 0; q < C.cols - 1; q++) {
    if (lakeMask[r * C.cols + q] && lakeMask[r * C.cols + q + 1] && lakeMask[(r + 1) * C.cols + q] && lakeMask[(r + 1) * C.cols + q + 1]) {
      const i = p.length / 3, x = crop0[0] + (q * C.dx_m) / 1000, z = crop0[1] + (r * C.dy_m) / 1000, w = C.dx_m / 1000, d = C.dy_m / 1000;
      for (const [a, b, outside] of [
        [[x,y+.002,z],[x+w,y+.002,z], r === 0 || !lakeMask[(r-1)*C.cols+q]],
        [[x,y+.002,z],[x,y+.002,z+d], q === 0 || !lakeMask[r*C.cols+q-1]],
        [[x+w,y+.002,z],[x+w,y+.002,z+d], !lakeMask[r*C.cols+q+2]],
        [[x,y+.002,z+d],[x+w,y+.002,z+d], !lakeMask[(r+2)*C.cols+q]],
      ]) if (outside) shore.push(...a, ...b);
      p.push(x, y, z, x + w, y, z, x, y, z + d, x + w, y, z + d); ix.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
    } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
  const water = new THREE.MeshStandardMaterial({ color: '#557988', roughness: 0.28, metalness: 0.1, side: THREE.DoubleSide });
  water.onBeforeCompile = shader => {
    shader.uniforms.uTime = rippleTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += 0.001 * sin(position.x * 90.0 + uTime * 0.5) * cos(position.z * 70.0 + uTime * 0.3);');
  };
  scene.add(new THREE.Mesh(g, water));
  const edge = new THREE.BufferGeometry(); edge.setAttribute('position', new THREE.Float32BufferAttribute(shore, 3));
  scene.add(new THREE.LineSegments(edge, new THREE.LineBasicMaterial({ color: '#c4d5e2', transparent: true, opacity: .45 })));
}
const lake = new THREE.Vector3(((meta.lake.lon - 88) / (1 / 3600)) * (O.dx_m / O.cols * 0 + C.dx_m) / 1000, 0, ((28 - meta.lake.lat) / (1 / 3600)) * C.dy_m / 1000);

// Sentinel-1 radar satellite with its side-looking swath (satellite size exaggerated; position illustrative, not an orbit)
const sat = buildS1(THREE), beam = buildBeam(THREE), SCALE = 7, satPos = new THREE.Vector3(lake.x - 1.6, Y(LZ) + 1.5, lake.z - 0.4);
sat.scale.setScalar(3); sat.position.copy(satPos); sat.rotation.y = 0.5; beam.scale.setScalar(SCALE);
beam.position.set(satPos.x + 0.09 * SCALE, satPos.y - 0.1 * SCALE, satPos.z); scene.add(sat, beam);
const camera = new THREE.PerspectiveCamera(50, viewport.clientWidth / viewport.clientHeight, 0.02, 600);
camera.position.set(lake.x - 3.6, 3.2, lake.z + 4.2); const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(lake).add(new THREE.Vector3(0.6, 0.2, -0.8)); controls.enableDamping = !reducedMotion.matches;
reducedMotion.addEventListener('change', () => { controls.enableDamping = !reducedMotion.matches; }); controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 0.3; controls.maxDistance = 90; controls.update();
const points = flood.path.x_km.map((x, i) => new THREE.Vector3(x, Math.max(Y(flood.path.ground_m[i]), terrainHeight(x, flood.path.z_km[i])), flood.path.z_km[i]));
// Three times the model's maximum 60 m channel width; 8 m lift in scene units.
const floodLift = 0.008;
const ribbon = buildFlood(THREE, points.map(p => p.clone().add(new THREE.Vector3(0, floodLift, 0))), 0.32,
  (x, z) => terrainHeight(x, z) + floodLift); scene.add(ribbon);
function pathAt(distance) {
  const distances = flood.path.d_km;
  const d = THREE.MathUtils.clamp(distance, distances[0], distances.at(-1));
  const i = Math.max(1, distances.findIndex(value => value >= d));
  return points[i - 1].clone().lerp(points[i], (d - distances[i - 1]) / (distances[i] - distances[i - 1]));
}
let chaseCache = null;
function followView() {
  const key = `${Math.floor(minute)}:${camera.aspect.toFixed(2)}`;
  if (chaseCache?.key !== key) {
    const d = Math.min(sample.distance, flood.path.d_km.at(-1));
    chaseCache = { key, ...chaseView(camera, [overview, crop], wetPoints(ribbon, sample), pathAt(d), pathAt(Math.min(d + 1, flood.path.d_km.at(-1) - .001)), terrainHeight) };
  }
  return chaseCache;
}
const labels = placesData.places.map(place => {
  const point = pathAt(place.km);
  const element = document.createElement('span'); element.className = 'station-label'; element.hidden = true;
  document.querySelector('#station-labels').append(element);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: '#e4ecf1' }));
  marker.position.copy(point); scene.add(marker);
  const block = document.createElement('div');
  block.innerHTML = `<h3>${place.name}</h3><p>${place.approx ? 'Position approximate. ' : ''}Arrival: <span class="number">${place.arrival_min}</span> minutes after breach.<br>Peak modelled channel depth: <span class="number">${place.peak_depth_m}</span> m.</p>`;
  document.querySelector('#places').append(block);
  return { element, point, marker, place, reached: false };
});
const bounds = new THREE.Box3().setFromPoints(points), center = bounds.getCenter(new THREE.Vector3());
let preset = 'lake', transition = null;
const lakePosition = camera.position.clone(), lakeTarget = controls.target.clone();
function valleyPosition() {
  const size = bounds.getSize(new THREE.Vector3());
  const distance = Math.max(size.z, size.x / camera.aspect) / (2 * Math.tan(THREE.MathUtils.degToRad(25))) * 1.3;
  return center.clone().add(new THREE.Vector3(0, distance, distance * 0.3));
}
function setPreset(name) {
  preset = name;
  document.querySelector('#view-description').textContent = `${name === 'follow' ? 'Follow flood' : name === 'lake' ? 'Lake' : 'Valley'} view: terrain and a modelled channel ribbon; settlement arrivals and depths are listed in Impact.`;
  document.querySelectorAll('[data-camera]').forEach(button => {
    button.setAttribute('aria-checked', String(button.dataset.camera === name));
    button.tabIndex = button.dataset.camera === name ? 0 : -1;
  });
  transition = name === 'follow' ? null : { position: name === 'lake' ? lakePosition : valleyPosition(), target: name === 'lake' ? lakeTarget : center };
}
const cameraButtons = [...document.querySelectorAll('[data-camera]')];
cameraButtons.forEach((button, index) => {
  button.addEventListener('click', () => setPreset(button.dataset.camera));
  button.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (index + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : 2)) % 3;
    cameraButtons[next].focus(); setPreset(cameraButtons[next].dataset.camera);
  });
});
controls.addEventListener('start', () => { preset = 'manual'; transition = null; document.querySelectorAll('[data-camera]').forEach(button => button.setAttribute('aria-checked', 'false')); });
new ResizeObserver(() => {
  camera.aspect = viewport.clientWidth / viewport.clientHeight; camera.updateProjectionMatrix();
  renderer.setSize(viewport.clientWidth, viewport.clientHeight, false);
  if (preset === 'valley') setPreset('valley');
}).observe(viewport);

const slider = document.querySelector('#time'), play = document.querySelector('#play');
let minute = 0, playing = false, sample, intro;
let readyAt = performance.now();
let announced = new Set(), cancelledPlay = false;
function setPlaying(value) { playing = value; play.textContent = value ? 'Pause' : 'Play'; play.setAttribute('aria-pressed', String(value)); }
function toggle() { if (cancelledPlay) { cancelledPlay = false; return; } if (minute >= 240) minute = 0; setPlaying(!playing); updateFlood(); }
play.addEventListener('click', toggle);
document.addEventListener('keydown', event => {
  if (event.code === 'Space' && !event.repeat && !event.target.closest('button,input,select,a,textarea')) { event.preventDefault(); toggle(); }
});
slider.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault(); minute = THREE.MathUtils.clamp(minute + (['ArrowRight','ArrowUp'].includes(event.key) ? 1 : -1) * (event.shiftKey ? 10 : 1), 0, 240); updateFlood();
});
slider.addEventListener('input', () => { minute = Number(slider.value); updateFlood(); });
function updateFlood() {
  sample = sampleFlood(flood, minute);
  ribbon.userData.setDepths(sample.h, VE / 1000);
  ribbon.userData.setFront(ribbon.userData.frontAtCell(sample.front));
  slider.value = minute;
  for (const label of labels) {
    const reached = minute >= label.place.arrival_min && sample.distance >= label.place.km;
    if (reached) {
      intro?.reach(label.place.name);
      if (!announced.has(label.place.name)) {
        announced.add(label.place.name);
        document.querySelector('#arrival-status').textContent = `Flood reached ${label.place.name} at minute ${label.place.arrival_min}`;
      }
    }
    if (reached !== label.reached || !label.element.textContent) {
      label.reached = reached;
      label.element.classList.toggle('reached', reached);
      label.marker.material.color.set(reached ? '#b0501e' : '#e4ecf1');
      label.marker.scale.set(reached ? 1.5 : 1, reached ? .5 : 1, reached ? 1.5 : 1);
      label.element.innerHTML = `${reached ? '◆' : '○'} ${label.place.name}${label.place.approx ? ' · position approximate' : ''}<br>${reached ? 'Reached' : 'Arrival'} · <span>${label.place.arrival_min}</span> min<br>${label.place.peak_depth_m} m peak channel depth`;
      if (reached) countUp(label.element.querySelector('span'), label.place.arrival_min);
    }
  }
  const seconds = Math.round(minute * 60);
  document.querySelector('#clock').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  slider.setAttribute('aria-valuetext', `${minute.toFixed(1)} model minutes`);
  document.querySelector('#front').textContent = sample.front < 0 ? 'Dry' : `${sample.distance.toFixed(1)} km`;
  document.querySelector('#discharge').textContent = sample.front < 0 ? '—' : `${Math.round(sample.Q[sample.front]).toLocaleString('en')} m³/s`;
}
updateFlood();
window.__camInfo = () => ({ camY: camera.position.y, groundY: terrainHeight(camera.position.x, camera.position.z), frontKm: sample.distance, visibleWetFraction: visibleWetFraction(camera, [overview, crop], wetPoints(ribbon, sample)) });
document.getElementById('status').textContent = `Lake ${meta.lake.area_km2} km² · elevation ${Math.round(LZ)} m · vertical exaggeration ${VE}× · modelled flood`;
const flight = new THREE.CatmullRomCurve3([
  lakePosition.clone(), pathAt(4).add(new THREE.Vector3(-2, 3, 1)),
  pathAt(20).add(new THREE.Vector3(-3, 4, -3)), pathAt(50).add(new THREE.Vector3(-4, 5, -3)), valleyPosition(),
], false, 'centripetal');
intro = buildIntro({ reduced: reducedMotion,
  start: reduced => { readyAt = performance.now(); cancelledPlay = false; document.querySelector('#speed').value = '16'; sat.visible = beam.visible = true; labels.forEach(({ marker }) => marker.visible = true); minute = reduced ? 240 : 0; announced = new Set(); chaseCache = null; setPlaying(!reduced); setPreset(reduced ? 'valley' : 'lake'); updateFlood(); },
  release: event => { cancelledPlay = Boolean((event?.target.closest('#play') && (event.type === 'pointerdown' || ['Space', 'Enter'].includes(event.code))) || (event?.code === 'Space' && !event.target.closest('button,input,select,a,textarea'))); setPlaying(false); preset = 'manual'; transition = null; document.querySelectorAll('[data-camera]').forEach(b => b.setAttribute('aria-checked', 'false')); },
});
const railProgress = buildRail(id => {
  if (intro.playing) return;
  setPreset(({ acquire: 'lake', track: 'lake', 'forecast-stage': 'lake', 'flood-stage': 'follow', impact: 'valley' })[id]);
  sat.visible = beam.visible = id === 'acquire';
  labels.forEach(({ marker }) => marker.visible = id === 'impact' || id === 'flood-stage');
});
intro.replay(); observeNumbers();
let frames = 0, t0 = performance.now(), previous = null; window.__fps = 0; window.__ready = true; document.body.classList.add('ready');
renderer.setAnimationLoop((ms) => {
  const dt = previous === null ? 0 : Math.min((ms - previous) / 1000, 0.1); previous = ms;
  if (playing) { minute = Math.min(240, minute + dt * Number(document.querySelector('#speed').value)); if (minute >= 240) setPlaying(false); updateFlood(); }
  const motionTime = reducedMotion.matches ? 0 : ms / 1000;
  sat.userData.update?.(motionTime); beam.userData.update?.(motionTime); ribbon.userData.update(motionTime); rippleTime.value = motionTime;
  revealUniform.value = reducedMotion.matches ? 1000 : Math.min(1000, Math.max(0, (ms - readyAt) / 1200) ** 2 * 200);
  intro.update(ms, minute >= 240); railProgress(minute / 240);
  // Clamped path distances keep the destination fixed once the front reaches the end.
  let destination = preset === 'follow' ? followView() : transition;
  if (intro.playing) {
    transition = null;
    const u = Math.min(1, minute / 100);
    destination = { position: flight.getPointAt(u), target: minute >= 100 ? center : pathAt(sample.distance + 1), fov: 50 };
    destination.position.y = Math.max(destination.position.y, terrainHeight(destination.position.x, destination.position.z) + .35);
  }
  if (destination) {
    const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-dt * 4);
    camera.fov = THREE.MathUtils.lerp(camera.fov, destination.fov ?? 50, ease); camera.updateProjectionMatrix();
    camera.position.lerp(destination.position, ease); controls.target.lerp(destination.target, ease);
    if (!intro.playing && preset !== 'follow' && camera.position.distanceTo(destination.position) < 0.001) transition = null;
  }
  controls.update();
  if (preset === 'follow' || intro.playing) {
    camera.position.y = Math.max(camera.position.y, terrainHeight(camera.position.x, camera.position.z) + 0.35);
    camera.lookAt(controls.target);
  }
  for (const { element, point, reached } of labels) {
    const screen = point.clone().project(camera);
    element.hidden = (!reached && !reducedMotion.matches) || screen.z < -1 || screen.z > 1 || Math.abs(screen.x) > 0.95 || Math.abs(screen.y) > 0.95;
    element.style.left = `${(screen.x + 1) * viewport.clientWidth / 2}px`; element.style.top = `${(1 - screen.y) * viewport.clientHeight / 2}px`;
  }
  renderer.render(scene, camera);
  frames++; const t = performance.now(); if (t - t0 > 1000) { window.__fps = Math.round((frames * 1000) / (t - t0)); document.getElementById('fps').textContent = window.__fps + ' fps'; frames = 0; t0 = t; }
});
