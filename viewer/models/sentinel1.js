import { solarMaterial, foilMaterial, box, rod, wing, center } from './shared.js';

export function build(THREE) {
  const group = new THREE.Group();
  group.name = 'Sentinel-1';
  const foil = foilMaterial(THREE);
  const frame = new THREE.MeshStandardMaterial({ color: 0x56616b, metalness: 0.8, roughness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xc8c9bf, metalness: 0.3, roughness: 0.7 });
  const radar = new THREE.MeshStandardMaterial({ color: 0xaaa58e, metalness: 0.5, roughness: 0.63 });
  const cells = solarMaterial(THREE);
  box(THREE, group, 'Gold multilayer insulation', [0.031, 0.030, 0.049], [0, 0, 0], foil);
  box(THREE, group, 'Upper equipment deck', [0.033, 0.0018, 0.050], [0, 0.016, 0], frame);
  box(THREE, group, 'Radiator', [0.024, 0.001, 0.033], [0, 0.0174, 0], white);
  for (const side of [-1, 1]) {
    rod(THREE, group, 'Solar deployment boom', [side * 0.014, 0.003, 0], [side * 0.038, 0.003, 0], 0.001, frame);
    wing(THREE, group, side < 0 ? 'Port array' : 'Starboard array', [side * 0.0805, 0.003, 0], 0.089, 0.035, cells, frame);
    rod(THREE, group, 'SAR support strut', [side * 0.012, -0.009, -0.018], [side * 0.043, -0.023, -0.037], 0.0007, frame);
  }
  // Flat side-mounted C-band aperture, segmented into deployed panels.
  box(THREE, group, 'SAR backing frame', [0.116, 0.0023, 0.015], [0, -0.024, -0.037], frame);
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.023;
    box(THREE, group, `SAR aperture ${i + 1}`, [0.0222, 0.0005, 0.014], [x, -0.0254, -0.037], radar);
    for (let row = 0; row < 6; row++) {
      box(THREE, group, 'Waveguide row', [0.0216, 0.00015, 0.00018], [x, -0.02573, -0.0427 + row * 0.0023], white);
    }
  }
  rod(THREE, group, 'Telemetry mast', [0, 0.017, 0.017], [0, 0.026, 0.017], 0.00055, frame);
  box(THREE, group, 'Telemetry patch', [0.005, 0.0008, 0.005], [0, 0.026, 0.017], white);
  return center(THREE, group);
}
