// Pandora viewer, step 1: real terrain + lake, orbit camera. Units: kilometres. x east, z south, y up.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { build as buildS1 } from './models/sentinel1.js';
import { build as buildBeam } from './models/beam.js';

const VE = 1.4;                                   // vertical exaggeration (shown in the HUD when != 1)
const fetchBin = async (u, T) => new T(await (await fetch(u)).arrayBuffer());
const meta = await (await fetch('data/terrain_meta.json')).json();
const [ovH, crH, lakeMask] = await Promise.all([fetchBin('data/terrain_overview.bin', Int16Array), fetchBin('data/terrain_crop.bin', Int16Array), fetchBin('data/lake_mask.bin', Uint8Array)]);
const O = meta.overview, C = meta.crop, LZ = meta.lake.z;
const Y = (h) => ((h - LZ) * VE) / 1000;

function colorFor(h, ny) {                         // ny = normal.y (1 flat, 0 vertical)
  const c = new THREE.Color();
  if (h > 5750 && ny > 0.6) return c.set('#eef3f8');                      // snow / ice on gentle high ground
  if (h > 5450 && ny > 0.75) return c.set('#cfd8de');                     // old snow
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
  const n = g.attributes.normal.array, col = new Float32Array(rows * cols * 3);
  for (let i = 0; i < rows * cols; i++) { const c = colorFor(H[i], n[i * 3 + 1]); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }));
}

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight); document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const sky = document.createElement('canvas'); sky.width = 4; sky.height = 256; const sg = sky.getContext('2d'), gr = sg.createLinearGradient(0, 0, 0, 256);
gr.addColorStop(0, '#2c5a8f'); gr.addColorStop(0.55, '#9ec3e3'); gr.addColorStop(1, '#dfe9f1'); sg.fillStyle = gr; sg.fillRect(0, 0, 4, 256);
scene.background = new THREE.CanvasTexture(sky); scene.fog = new THREE.FogExp2(0xcfdde9, 0.011);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.set(-6, 5, -4); scene.add(sun, new THREE.HemisphereLight(0xbcd4ee, 0x5a5648, 0.9));

const ov0 = [0, 0], crop0 = [(C.tile_col0 * C.dx_m) / 1000, (C.tile_row0 * C.dy_m) / 1000];
const skip = [Math.floor(C.ov_row0) + 1, Math.floor(C.ov_row0 + C.rows / 4) - 1, Math.floor(C.ov_col0) + 1, Math.floor(C.ov_col0 + C.cols / 4) - 1];
const overview = buildMesh(ovH, O.rows, O.cols, O.dx_m, O.dy_m, ov0[0], ov0[1], skip);
const crop = buildMesh(crH, C.rows, C.cols, C.dx_m, C.dy_m, crop0[0], crop0[1], null);
scene.add(overview, crop);

// lake surface from the real mask (flat quads at lake level)
{ const p = [], ix = []; const y = Y(LZ) + 0.004;
  for (let r = 0; r < C.rows - 1; r++) for (let q = 0; q < C.cols - 1; q++) {
    if (lakeMask[r * C.cols + q] && lakeMask[r * C.cols + q + 1] && lakeMask[(r + 1) * C.cols + q] && lakeMask[(r + 1) * C.cols + q + 1]) {
      const i = p.length / 3, x = crop0[0] + (q * C.dx_m) / 1000, z = crop0[1] + (r * C.dy_m) / 1000, w = C.dx_m / 1000, d = C.dy_m / 1000;
      p.push(x, y, z, x + w, y, z, x, y, z + d, x + w, y, z + d); ix.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
    } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#2f7fb8', roughness: 0.12, metalness: 0.1, side: THREE.DoubleSide })));
}
const lake = new THREE.Vector3(((meta.lake.lon - 88) / (1 / 3600)) * (O.dx_m / O.cols * 0 + C.dx_m) / 1000, 0, ((28 - meta.lake.lat) / (1 / 3600)) * C.dy_m / 1000);

// Sentinel-1 radar satellite with its side-looking swath (satellite size exaggerated; position illustrative, not an orbit)
const sat = buildS1(THREE), beam = buildBeam(THREE), SCALE = 7, satPos = new THREE.Vector3(lake.x - 1.6, Y(LZ) + 1.5, lake.z - 0.4);
sat.position.copy(satPos); sat.rotation.y = 0.5; beam.scale.setScalar(SCALE);
beam.position.set(satPos.x + 0.09 * SCALE, satPos.y - 0.1 * SCALE, satPos.z); scene.add(sat, beam);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.02, 600);
camera.position.set(lake.x - 3.6, 3.2, lake.z + 4.2); const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(lake).add(new THREE.Vector3(0.6, 0.2, -0.8)); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 0.3; controls.maxDistance = 90; controls.update();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

document.getElementById('status').textContent = `lake ${meta.lake.area_km2} km² in the DEM (lake level ${Math.round(LZ)} m); vertical exaggeration ${VE}×`;
let frames = 0, t0 = performance.now(); window.__fps = 0; window.__ready = true;
renderer.setAnimationLoop((ms) => { const ts = ms / 1000; sat.userData.update?.(ts); beam.userData.update?.(ts); controls.update(); renderer.render(scene, camera);
  frames++; const t = performance.now(); if (t - t0 > 1000) { window.__fps = Math.round((frames * 1000) / (t - t0)); document.getElementById('fps').textContent = window.__fps + ' fps'; frames = 0; t0 = t; } });
