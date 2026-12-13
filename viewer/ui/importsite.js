import { loadProfile, route as routeFlood } from '../lib/cascade.js';

let library;
function loadLibrary() {
  if (globalThis.GeoTIFF) return Promise.resolve();
  return library ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../node_modules/geotiff/dist-browser/geotiff.js', import.meta.url).href;
    script.onload = resolve;
    script.onerror = () => { library = null; script.remove(); reject(new Error('The local GeoTIFF reader could not load.')); };
    document.head.append(script);
  });
}

export function fillVoids(data, rows, cols, nodata) {
  const queue = new Int32Array(data.length);
  let head = 0, tail = 0;
  for (let i = 0; i < data.length; i++) {
    if (!Number.isFinite(data[i]) || data[i] === nodata || data[i] < 0) data[i] = NaN;
    else queue[tail++] = i;
  }
  if (!tail) throw new Error('This file has no usable elevation values.');
  // Multi-source neighbour fill reaches even large contiguous voids.
  while (head < tail) {
    const i = queue[head++], r = Math.floor(i / cols), c = i % cols;
    for (const j of [r > 0 ? i - cols : -1, r < rows - 1 ? i + cols : -1, c > 0 ? i - 1 : -1, c < cols - 1 ? i + 1 : -1]) {
      if (j >= 0 && Number.isNaN(data[j])) { data[j] = data[i]; queue[tail++] = j; }
    }
  }
  return data;
}

export async function readDem(file) {
  if (!globalThis.GeoTIFF) await loadLibrary();
  let image;
  try { image = await (await globalThis.GeoTIFF.fromArrayBuffer(await file.arrayBuffer())).getImage(0); }
  catch { throw new Error('This file could not be read as a GeoTIFF.'); }
  const rows = image.getHeight(), cols = image.getWidth(), keys = image.getGeoKeys() || {};
  if (!image.getSamplesPerPixel() || image.fileDirectory.getValue('PhotometricInterpretation') === 2) throw new Error('This file has no elevation band.');
  if (rows < 3 || cols < 3) throw new Error('This elevation map is too small.');
  const projected = keys.GTModelTypeGeoKey === 1 || !!keys.ProjectedCSTypeGeoKey;
  if (projected ? keys.ProjLinearUnitsGeoKey && keys.ProjLinearUnitsGeoKey !== 9001
    : keys.GeographicTypeGeoKey !== 4326) throw new Error('Use a WGS84 (EPSG:4326) or projected metre elevation file.');
  if (keys.VerticalUnitsGeoKey && keys.VerticalUnitsGeoKey !== 9001) throw new Error('Elevation values must be in metres.');
  const transform = image.fileDirectory.getValue('ModelTransformation');
  if (transform && (transform[1] || transform[4])) throw new Error('Rotate this elevation map to north-up before importing.');
  let bbox, res;
  try { bbox = image.getBoundingBox(); res = image.getResolution(); }
  catch { throw new Error('This file has no map position or resolution.'); }
  if (transform) res = [transform[0], transform[5]];
  const dx = Math.abs(res[0]) * (projected ? 1 : 111320 * Math.cos((bbox[1] + bbox[3]) / 2 * Math.PI / 180));
  const dy = Math.abs(res[1]) * (projected ? 1 : 111320);
  if (![dx, dy, ...bbox].every(Number.isFinite) || dx <= 0 || dy <= 0) throw new Error('This file has an invalid map resolution.');
  let raster;
  try { raster = (await image.readRasters({ samples: [0] }))[0]; }
  catch { throw new Error('The elevation band could not be decoded.'); }
  const data = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    data[r * cols + c] = raster[(res[1] > 0 ? rows - 1 - r : r) * cols + (res[0] < 0 ? cols - 1 - c : c)];
  }
  fillVoids(data, rows, cols, image.getGDALNoData());
  if (data.some(z => z > 32767)) throw new Error('Elevations must fit within 0 to 32767 metres.');
  return { data, rows, cols, dx_m: dx, dy_m: dy, bbox, keys, projected, name: file.name };
}

export function downsample(dem, target, max, window = { r: 0, c: 0, rows: dem.rows, cols: dem.cols }) {
  const fx = Math.max(1, Math.round(target / dem.dx_m), Math.ceil(window.cols / max));
  const fy = Math.max(1, Math.round(target / dem.dy_m), Math.ceil(window.rows / max));
  const rows = Math.ceil(window.rows / fy), cols = Math.ceil(window.cols / fx), data = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let sum = 0, count = 0;
    for (let y = r * fy; y < Math.min((r + 1) * fy, window.rows); y++) {
      for (let x = c * fx; x < Math.min((c + 1) * fx, window.cols); x++) { sum += dem.data[(window.r + y) * dem.cols + window.c + x]; count++; }
    }
    data[r * cols + c] = sum / count;
  }
  return { data, rows, cols, dx_m: dem.dx_m * fx, dy_m: dem.dy_m * fy, fx, fy, r0: window.r, c0: window.c };
}

function slopes(grid, r, c) {
  const { data, rows, cols, dx_m, dy_m } = grid;
  const l = Math.max(0, c - 1), right = Math.min(cols - 1, c + 1), up = Math.max(0, r - 1), down = Math.min(rows - 1, r + 1);
  return [(data[r * cols + right] - data[r * cols + l]) / ((right - l) * dx_m),
    (data[down * cols + c] - data[up * cols + c]) / ((down - up) * dy_m)];
}

export function lakeMask(grid, r, c) {
  const { data, rows, cols } = grid, around = [];
  for (let y = Math.max(0, r - 3); y <= Math.min(rows - 1, r + 3); y++) for (let x = Math.max(0, c - 3); x <= Math.min(cols - 1, c + 3); x++) around.push(data[y * cols + x]);
  around.sort((a, b) => a - b);
  const z = (around[Math.floor((around.length - 1) / 2)] + around[Math.floor(around.length / 2)]) / 2;
  const mask = new Uint8Array(data.length), seen = new Uint8Array(data.length), queue = [r * cols + c];
  let cells = 0;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head], y = Math.floor(i / cols), x = i % cols;
    if (seen[i]) continue;
    seen[i] = 1;
    if (Math.abs(data[i] - z) > 10 || Math.atan(Math.hypot(...slopes(grid, y, x))) * 180 / Math.PI >= 4) continue;
    mask[i] = 1; cells++;
    if (y > 0) queue.push(i - cols); if (y < rows - 1) queue.push(i + cols);
    if (x > 0) queue.push(i - 1); if (x < cols - 1) queue.push(i + 1);
  }
  return { mask, z, cells };
}

// Priority flood gives every interior cell a strictly descending route across pits/flats.
export function pitFillPath(grid, start, { inLake = () => false, maxKm = 120 } = {}) {
  const { data, rows, cols, dx_m, dy_m } = grid;
  if (rows < 3 || cols < 3 || data.length !== rows * cols || !data.every(Number.isFinite) || !(dx_m > 0 && dy_m > 0) || !Number.isInteger(start) || start < 0 || start >= data.length) throw new Error('Invalid routing grid.');
  const filled = new Float64Array(data.length).fill(Infinity), heap = [];
  const push = i => {
    let k = heap.length; heap.push(i);
    while (k > 0) { const p = (k - 1) >> 1; if (filled[heap[p]] <= filled[i]) break; heap[k] = heap[p]; k = p; } heap[k] = i;
  };
  const pop = () => {
    const first = heap[0], last = heap.pop();
    if (heap.length) {
      let k = 0;
      while (k * 2 + 1 < heap.length) { let child = k * 2 + 1; if (child + 1 < heap.length && filled[heap[child + 1]] < filled[heap[child]]) child++; if (filled[last] <= filled[heap[child]]) break; heap[k] = heap[child]; k = child; }
      heap[k] = last;
    }
    return first;
  };
  const edge = i => i < cols || i >= data.length - cols || i % cols === 0 || i % cols === cols - 1;
  for (let i = 0; i < data.length; i++) if (edge(i)) { filled[i] = data[i]; push(i); }
  const neighbours = i => {
    const r = Math.floor(i / cols), c = i % cols, out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && r + dr >= 0 && r + dr < rows && c + dc >= 0 && c + dc < cols) out.push([i + dr * cols + dc, Math.hypot(dc * dx_m, dr * dy_m) / 1000]);
    return out;
  };
  while (heap.length) {
    const i = pop();
    for (const [j] of neighbours(i)) if (filled[j] === Infinity) { filled[j] = Math.max(data[j], filled[i] + 0.001); push(j); }
  }
  const cells = [start], distances = [0];
  while (!edge(cells.at(-1))) {
    const i = cells.at(-1); let best = -1, slope = 0, step = 0;
    for (const [j, km] of neighbours(i)) { const s = (filled[i] - filled[j]) / km; if (s > slope) { best = j; slope = s; step = km; } }
    if (best < 0 || distances.at(-1) + step > maxKm) break;
    cells.push(best); distances.push(distances.at(-1) + step);
  }
  let outlet = 0;
  while (outlet + 1 < cells.length && inLake(cells[outlet + 1])) outlet++;
  return { filled, cells: cells.slice(outlet), distances: distances.slice(outlet).map(d => d - distances[outlet]) };
}

function int16(data) {
  const bytes = new ArrayBuffer(data.length * 2), view = new DataView(bytes);
  data.forEach((z, i) => view.setInt16(i * 2, Math.round(z), true));
  return bytes;
}

export function buildSite(dem, overview, pick, progress = () => {}) {
  progress('Finding the lake…');
  const r = Math.min(dem.rows - 1, Math.round(pick.r * overview.fy)), c = Math.min(dem.cols - 1, Math.round(pick.c * overview.fx));
  const fx = Math.max(1, Math.round(30 / dem.dx_m)), fy = Math.max(1, Math.round(30 / dem.dy_m));
  const rows = Math.min(dem.rows, 600 * fy), cols = Math.min(dem.cols, 600 * fx);
  const r0 = Math.max(0, Math.min(dem.rows - rows, r - Math.floor(rows / 2))), c0 = Math.max(0, Math.min(dem.cols - cols, c - Math.floor(cols / 2)));
  const crop = downsample(dem, 30, 600, { r: r0, c: c0, rows, cols });
  const lr = Math.min(crop.rows - 1, Math.floor((r - r0) / crop.fy)), lc = Math.min(crop.cols - 1, Math.floor((c - c0) / crop.fx));
  const lake = lakeMask(crop, lr, lc);
  if (!lake.cells) throw new Error('No flat lake was found here. Click inside a flatter part of the lake.');
  const ll = (x, y) => dem.projected ? [null, null] : [dem.bbox[3] - y / 111320, dem.bbox[0] + x / dem.dx_m * (dem.bbox[2] - dem.bbox[0]) / dem.cols];
  const [lat, lon] = ll(c * dem.dx_m, r * dem.dy_m);
  const meta = {
    overview: { rows: overview.rows, cols: overview.cols, dx_m: overview.dx_m, dy_m: overview.dy_m, lat0: dem.projected ? null : dem.bbox[3], lon0: dem.projected ? null : dem.bbox[0] },
    crop: { rows: crop.rows, cols: crop.cols, dx_m: crop.dx_m, dy_m: crop.dy_m, tile_row0: r0 / crop.fy, tile_col0: c0 / crop.fx, ov_row0: r0 / overview.fy, ov_col0: c0 / overview.fx },
    lake: { z: lake.z, lat, lon, x_km: c * dem.dx_m / 1000, z_km: r * dem.dy_m / 1000, cells: lake.cells, area_km2: lake.cells * crop.dx_m * crop.dy_m / 1e6 },
    source: `Imported DEM: ${dem.name}`,
  };
  progress('Filling pits and tracing the outlet…');
  const inLake = i => {
    const y = Math.round((Math.floor(i / overview.cols) * overview.fy - r0) / crop.fy), x = Math.round((i % overview.cols * overview.fx - c0) / crop.fx);
    return y >= 0 && y < crop.rows && x >= 0 && x < crop.cols && !!lake.mask[y * crop.cols + x];
  };
  const traced = pitFillPath(overview, pick.r * overview.cols + pick.c, { inLake });
  const length = traced.distances.at(-1);
  if (length < 0.2) throw new Error('The lake is too close to the map edge. Choose a lake farther inside the map.');
  // The existing router assumes uniform spacing, including along diagonal grid steps.
  const count = Math.max(6, Math.ceil(length / 1.2) * 6), path = { x_km: [], z_km: [], ground_m: [], d_km: [], lat: [], lon: [] };
  let k = 0;
  for (let j = 0; j <= count; j++) {
    const d = j * length / count;
    while (k < traced.cells.length - 2 && traced.distances[k + 1] < d) k++;
    const a = traced.cells[k], b = traced.cells[k + 1], t = (d - traced.distances[k]) / (traced.distances[k + 1] - traced.distances[k]);
    const mix = (a, b) => a + (b - a) * t;
    const x = mix(a % overview.cols, b % overview.cols) * overview.dx_m, y = mix(Math.floor(a / overview.cols), Math.floor(b / overview.cols)) * overview.dy_m;
    const [lat, lon] = ll(x, y);
    path.x_km.push(x / 1000); path.z_km.push(y / 1000); path.ground_m.push(mix(overview.data[a], overview.data[b])); path.d_km.push(d); path.lat.push(lat); path.lon.push(lon);
  }
  progress('Simulating the flood…');
  const scenario = { V_w_Mm3: 10, T_h: 1, n: 0.07, Cv: 0.3, wscale: 1 };
  const result = routeFlood(loadProfile({ path }), { V_w: 10e6, T_s: 3600, n: 0.07, Cv: 0.3, tEnd: 18000, snapEvery: 120, stations: Array.from({ length: 5 }, (_, i) => length * (i + 1) / 6) });
  const frames = result.snapshots.map(f => ({ t_min: f.t_min, h: Array.from(f.h), Q: Array.from(f.Q) }));
  const flood = { assumptions: { ...scenario, note: 'Stylised 1-D routing; assumed channel widths and roughness; not validated.' }, path, frames, stations: { arrival_min: result.arrival_min, peak_Q_m3s: result.peak_Q_m3s, peak_h_m: result.peak_h_m }, mass_balance_rel_error: result.mass_balance_rel_error };
  const places = Array.from({ length: 5 }, (_, i) => {
    const cell = Math.round(count * (i + 1) / 6), km = path.d_km[cell];
    return { name: `km ${Number(km.toFixed(2))}`, km, cell, ground_m: path.ground_m[cell], off_path_km: 0, arrival_min: frames.find(f => f.h[cell] >= 0.5)?.t_min ?? null, peak_depth_m: Math.max(...frames.map(f => f.h[cell])), x_km: path.x_km[cell], z_km: path.z_km[cell], source: 'Modelled channel location' };
  });
  const title = dem.name.replace(/\.tiff?$/i, '');
  return {
    'terrain_meta.json': meta, 'terrain_overview.bin': int16(overview.data), 'terrain_crop.bin': int16(crop.data), 'lake_mask.bin': lake.mask.buffer,
    'flowpath.json': { path: path.d_km.map((d, i) => ({ lat: path.lat[i], lon: path.lon[i], z: path.ground_m[i], d_km: d, x_km: path.x_km[i], z_km: path.z_km[i] })), note: 'Priority flood and steepest descent on the overview; capped at 120 km.' },
    'flood.json': flood, 'places.json': { places, note: 'Modelled channel depth, not a map of flooded ground.' },
    'site.json': { id: 'custom', name: title, title, short: title, kicker: 'Imported terrain', lede: 'Your terrain. Same model.', scenario, stats: [], facts: {}, hindcast: false, compare: [], observed: [], story: [], path_km: length },
  };
}

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('pandora-import', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Browser storage is unavailable. Allow local storage and try again.'));
  });
}

export async function saveSite(files) {
  const db = await database();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite'), store = tx.objectStore('files');
      store.clear();
      for (const [name, value] of Object.entries(files)) store.put(value, name);
      tx.oncomplete = resolve;
      tx.onabort = tx.onerror = () => reject(new Error('There is not enough browser storage to save this terrain.'));
    });
  } finally { db.close(); }
}

export async function siteFetch(url) {
  const match = String(url).match(/^data\/sites\/custom\/([^/]+)$/);
  if (!match) return fetch(url);
  const db = await database();
  try {
    const value = await new Promise((resolve, reject) => {
      const request = db.transaction('files').objectStore('files').get(match[1]);
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    return new Response(value instanceof ArrayBuffer ? value : JSON.stringify(value ?? { error: 'Import terrain first.' }), { status: value === undefined ? 404 : 200 });
  } finally { db.close(); }
}

export function installImport(switcher) {
  const button = document.createElement('button'); button.type = 'button'; button.className = 'chip import-trigger'; button.textContent = 'Import terrain';
  switcher.append(button);
  button.addEventListener('click', () => openImport(button));
}

function openImport(trigger) {
  const dialog = document.createElement('dialog'); dialog.className = 'import-dialog'; dialog.setAttribute('aria-labelledby', 'import-title');
  dialog.innerHTML = `<button type="button" class="x" aria-label="Close import">×</button><h2 id="import-title">Import a valley</h2><label for="import-file">Elevation GeoTIFF</label><input id="import-file" type="file" accept=".tif,.tiff"><p class="note" role="status" aria-live="polite">Choose a file, then click a lake on the terrain.</p><canvas hidden tabindex="0" role="img" aria-label="Terrain lake picker. Click a lake, or use arrow keys and Enter to select."></canvas><button type="button" class="btn primary" disabled>Simulate</button>`;
  document.body.append(dialog); dialog.showModal();
  const input = dialog.querySelector('input'), status = dialog.querySelector('[role=status]'), canvas = dialog.querySelector('canvas'), simulate = dialog.querySelector('.primary');
  let worker, overview, pick, cursor, shade, busy = false;
  const fail = message => { status.textContent = message; busy = false; input.disabled = false; simulate.disabled = !pick; };
  dialog.querySelector('.x').onclick = () => dialog.close();
  dialog.addEventListener('keydown', e => { e.stopPropagation(); });
  dialog.addEventListener('close', () => { worker?.terminate(); dialog.remove(); trigger.focus(); });
  const ready = loadLibrary(); ready.catch(e => fail(e.message));
  const draw = () => {
    const ctx = canvas.getContext('2d'); ctx.putImageData(shade, 0, 0);
    if (cursor) { ctx.strokeStyle = '#8fd0ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cursor.c, cursor.r, 6, 0, Math.PI * 2); ctx.stroke(); }
  };
  input.onchange = async () => {
    worker?.terminate(); overview = pick = cursor = null; simulate.disabled = true; canvas.hidden = true;
    const file = input.files[0]; if (!file) return;
    status.textContent = 'Reading elevation…'; busy = true; input.disabled = true;
    try {
      await ready; if (!dialog.open) return;
      worker = new Worker(new URL('./importsite-worker.js', import.meta.url));
      worker.onerror = () => { worker.terminate(); pick = null; fail('The terrain worker stopped. Try a smaller elevation file.'); };
      worker.onmessage = async ({ data }) => {
        if (data.error) { fail(data.error); return; }
        if (data.progress) { status.textContent = data.progress; return; }
        if (data.overview) {
          overview = data.overview; canvas.width = overview.cols; canvas.height = overview.rows;
          shade = canvas.getContext('2d').createImageData(canvas.width, canvas.height);
          for (let r = 0; r < overview.rows; r++) for (let c = 0; c < overview.cols; c++) {
            const [gx, gy] = slopes(overview, r, c), v = Math.round(35 + 200 * Math.max(0, (1 + gx * 0.6 + gy * 0.6) / Math.hypot(gx, gy, 1) / 1.31)), i = (r * overview.cols + c) * 4;
            shade.data.set([v * 0.85, v * 0.94, v, 255], i);
          }
          cursor = { r: Math.floor(overview.rows / 2), c: Math.floor(overview.cols / 2) }; draw(); canvas.hidden = false; busy = false; input.disabled = false;
          status.textContent = 'Click inside a lake. Arrow keys move the cursor; Enter selects.';
        }
        if (data.files) {
          status.textContent = 'Saving terrain in this browser…';
          try { await saveSite(data.files); if (dialog.open) location.search = '?site=custom'; }
          catch (e) { fail(e.message); }
        }
      };
      worker.postMessage({ file });
    } catch (e) { fail(e.message); }
  };
  const select = () => { if (busy || !overview) return; pick = { ...cursor }; draw(); simulate.disabled = false; status.textContent = 'Lake selected. Simulate to trace the outlet and run the flood.'; };
  canvas.onclick = e => {
    if (!overview || busy) return;
    const rect = canvas.getBoundingClientRect();
    cursor = { r: Math.max(0, Math.min(overview.rows - 1, Math.floor((e.clientY - rect.top) / rect.height * overview.rows))), c: Math.max(0, Math.min(overview.cols - 1, Math.floor((e.clientX - rect.left) / rect.width * overview.cols))) }; select();
  };
  canvas.onkeydown = e => {
    if (!overview || busy) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); }
    const delta = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (delta) { e.preventDefault(); cursor.r = Math.max(0, Math.min(overview.rows - 1, cursor.r + delta[0])); cursor.c = Math.max(0, Math.min(overview.cols - 1, cursor.c + delta[1])); pick = null; simulate.disabled = true; draw(); }
  };
  simulate.onclick = () => { if (!pick || busy) return; busy = true; input.disabled = true; simulate.disabled = true; worker.postMessage({ pick }); };
}
