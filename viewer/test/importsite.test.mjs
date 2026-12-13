import assert from 'node:assert/strict';
import { writeArrayBuffer } from '../node_modules/geotiff/dist-module/geotiff.js';
import * as GeoTIFF from '../node_modules/geotiff/dist-module/geotiff.js';
import { readDem, fillVoids, downsample, lakeMask, pitFillPath, buildSite } from '../ui/importsite.js';

const rows = 181, cols = 181, data = new Float32Array(rows * cols);
for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) data[r * cols + c] = r >= 30 && r <= 50 && c >= 80 && c <= 100 ? 1000 : 1000 - (r - 40) + Math.abs(c - 90) * 5;
const grid = { data, rows, cols, dx_m: 30, dy_m: 30 };
const lake = lakeMask(grid, 40, 90);
assert.ok(lake.cells > 100);
assert.equal(lake.z, 1000);
assert.equal(lakeMask(grid, 100, 20).cells, 0, 'steep slope is not a lake');
const pit = new Float32Array(data); pit[110 * cols + 90] = 100;
const routed = pitFillPath({ ...grid, data: pit }, 40 * cols + 90);
assert.ok(routed.filled[110 * cols + 90] > 900, 'pit fills to its spill height');
assert.equal(new Set(routed.cells).size, routed.cells.length, 'no routing loops');
for (let i = 1; i < routed.cells.length; i++) {
  assert.ok(routed.filled[routed.cells[i]] < routed.filled[routed.cells[i - 1]], 'strict descent');
  assert.ok(routed.distances[i] > routed.distances[i - 1]);
}
assert.equal(Math.floor(routed.cells.at(-1) / cols), rows - 1, 'valley drains at south edge');
assert.ok(pitFillPath(grid, 40 * cols + 90, { maxKm: 1 }).distances.at(-1) <= 1);
const flat = { data: new Float32Array(81).fill(1000), rows: 9, cols: 9, dx_m: 30, dy_m: 30 };
assert.ok(pitFillPath(flat, 40).cells.length > 1, 'flat terrain drains');
const voids = new Float32Array([8, -9999, NaN, -1, NaN, NaN, NaN, NaN, NaN]);
assert.deepEqual([...fillVoids(voids, 3, 3, -9999)], Array(9).fill(8));
assert.throws(() => fillVoids(new Float32Array(9).fill(-1), 3, 3, -1), /no usable/);

globalThis.GeoTIFF = GeoTIFF;
export function syntheticTiff(projected = false) {
  return writeArrayBuffer(data, { width: cols, height: rows, ModelPixelScale: projected ? [30, 30, 0] : [30 / 111320, 30 / 111320, 0], ModelTiepoint: [0, 0, 0, projected ? 500000 : 86, projected ? 3000000 : 0.05, 0], ...(projected ? { GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 32645, ProjLinearUnitsGeoKey: 9001 } : { GTModelTypeGeoKey: 2, GeographicTypeGeoKey: 4326 }) });
}
for (const projected of [false, true]) {
  const file = new Blob([syntheticTiff(projected)]); file.name = 'Synthetic valley.tif';
  const dem = await readDem(file);
  assert.equal(dem.projected, projected);
  assert.ok(Math.abs(dem.dx_m - 30) < 0.001);
  const ov = downsample(dem, 120, 1024);
  const files = buildSite(dem, ov, { r: 10, c: 22 });
  const meta = files['terrain_meta.json'], flood = files['flood.json'];
  assert.equal(files['site.json'].title, 'Synthetic valley');
  assert.equal(files['places.json'].places.length, 5);
  assert.equal(new Set(files['places.json'].places.map(p => p.cell)).size, 5);
  files['places.json'].places.forEach((p, i) => assert.ok(Math.abs(p.km - files['places.json'].places[0].km * (i + 1)) < 1e-8));
  assert.equal(files['terrain_crop.bin'].byteLength, meta.crop.rows * meta.crop.cols * 2);
  assert.equal(files['lake_mask.bin'].byteLength, meta.crop.rows * meta.crop.cols);
  assert.equal(new DataView(files['terrain_overview.bin']).getInt16(0, true), Math.round(ov.data[0]));
  assert.ok(meta.lake.x_km > 0 && meta.lake.z_km > 0);
  assert.ok(flood.frames.length > 100);
  const spacing = flood.path.d_km[1];
  flood.path.d_km.forEach((d, i) => assert.ok(Math.abs(d - i * spacing) < 1e-8));
  for (const frame of flood.frames) { assert.equal(frame.h.length, flood.path.d_km.length); assert.ok(frame.h.every(Number.isFinite)); assert.ok(frame.Q.every(Number.isFinite)); }
  assert.ok(Math.abs(flood.mass_balance_rel_error) < 0.02);
}
console.log('PASS import: void fill, lake mask, pit fill, flat drainage, edge/cap, geographic/projected GeoTIFFs, binary layouts, flood schema and mass balance');
