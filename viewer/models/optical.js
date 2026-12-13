import { solarMaterial, foilMaterial, box, rod, wing, center } from './shared.js';

// Sentinel-2: a tall hexagon-ish bus, one long three-panel solar wing on one side, and the MultiSpectral
// Instrument (MSI) telescope box with its sun-shade on the Earth-facing face.
export function sentinel2(THREE) {
  const group = new THREE.Group(); group.name = 'Sentinel-2';
  const foil = foilMaterial(THREE), cells = solarMaterial(THREE);
  const frame = new THREE.MeshStandardMaterial({ color: 0x56616b, metalness: 0.8, roughness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xd9d9d2, metalness: 0.2, roughness: 0.75 });
  const black = new THREE.MeshStandardMaterial({ color: 0x15181c, metalness: 0.3, roughness: 0.6 });
  box(THREE, group, 'Bus', [0.034, 0.030, 0.040], [0, 0, 0], foil);
  box(THREE, group, 'Top deck', [0.036, 0.0016, 0.042], [0, 0.0158, 0], white);
  box(THREE, group, 'MSI instrument', [0.022, 0.018, 0.020], [0, -0.024, 0.004], white);
  box(THREE, group, 'MSI sun-shade', [0.018, 0.004, 0.017], [0, -0.0345, 0.004], black);
  box(THREE, group, 'Calibration diffuser door', [0.012, 0.0012, 0.010], [0, -0.0155, -0.014], white);
  rod(THREE, group, 'Solar boom', [0.017, 0.004, 0], [0.032, 0.004, 0], 0.0011, frame);
  for (let i = 0; i < 3; i++) wing(THREE, group, `Solar panel ${i + 1}`, [0.047 + i * 0.03, 0.004, 0], 0.028, 0.034, cells, frame);
  rod(THREE, group, 'X-band antenna mast', [-0.01, -0.015, -0.016], [-0.01, -0.024, -0.016], 0.0007, frame);
  box(THREE, group, 'X-band antenna', [0.006, 0.002, 0.006], [-0.01, -0.025, -0.016], white);
  box(THREE, group, 'Star trackers', [0.008, 0.006, 0.006], [-0.012, 0.019, 0.012], black);
  return center(THREE, group);
}

// Landsat 5: a long cylinder-and-box bus with the Thematic Mapper at the front, one solar wing on a boom,
// and a high-gain antenna mast.
export function landsat5(THREE) {
  const group = new THREE.Group(); group.name = 'Landsat 5';
  const foil = foilMaterial(THREE), cells = solarMaterial(THREE);
  const frame = new THREE.MeshStandardMaterial({ color: 0x56616b, metalness: 0.8, roughness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xd4d2c8, metalness: 0.25, roughness: 0.7 });
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 16).rotateX(Math.PI / 2), foil); bus.name = 'Multimission bus'; group.add(bus);
  box(THREE, group, 'Thematic Mapper', [0.026, 0.024, 0.032], [0, -0.004, 0.04], white);
  box(THREE, group, 'TM scan mirror housing', [0.016, 0.008, 0.012], [0, -0.019, 0.044], white);
  box(THREE, group, 'Multispectral Scanner', [0.014, 0.012, 0.014], [0.012, 0.012, 0.036], white);
  rod(THREE, group, 'Solar boom', [0, 0.014, -0.02], [0, 0.05, -0.03], 0.0011, frame);
  wing(THREE, group, 'Solar array', [0, 0.05, -0.03], 0.09, 0.034, cells, frame);
  rod(THREE, group, 'High-gain antenna mast', [-0.012, 0.01, 0.01], [-0.03, 0.04, 0.012], 0.0008, frame);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.009, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), white); dish.position.set(-0.03, 0.04, 0.012); dish.name = 'High-gain antenna'; group.add(dish);
  return center(THREE, group);
}
