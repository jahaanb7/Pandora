import { solarMaterial, foilMaterial, box, rod, wing, center } from './shared.js';

export function build(THREE) {
  const group = new THREE.Group();
  group.name = 'Sentinel-2';
  const foil = foilMaterial(THREE);
  const frame = new THREE.MeshStandardMaterial({ color: 0x657078, metalness: 0.75, roughness: 0.42 });
  const white = new THREE.MeshStandardMaterial({ color: 0xd8d8ce, metalness: 0.15, roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x141a20, metalness: 0.3, roughness: 0.54 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x101e29, metalness: 0.85, roughness: 0.14 });
  box(THREE, group, 'Gold insulated platform', [0.058, 0.052, 0.066], [0, 0, 0], foil);
  box(THREE, group, 'Instrument deck', [0.060, 0.003, 0.068], [0, -0.027, 0], frame);
  box(THREE, group, 'Thermal radiator', [0.0015, 0.039, 0.052], [-0.030, 0.002, 0], white);
  box(THREE, group, 'Top radiator', [0.042, 0.0014, 0.048], [0, 0.027, 0], white);
  rod(THREE, group, 'Array deployment arm', [0.029, 0.008, 0], [0.067, 0.008, 0], 0.0018, frame);
  wing(THREE, group, 'Single solar array', [0.141, 0.008, 0], 0.156, 0.073, solarMaterial(THREE), frame);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.023, 0.036, 40, 1, true), white);
  barrel.name = 'Multispectral camera barrel';
  barrel.position.set(0, -0.045, 0);
  group.add(barrel);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.032, 40, 1, true), dark);
  sleeve.material.side = THREE.DoubleSide;
  sleeve.name = 'Optical baffle interior';
  sleeve.position.copy(barrel.position);
  group.add(sleeve);
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0205 + i * 0.0006, 0.001, 8, 40), frame);
    ring.name = 'Camera baffle rim';
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, -0.050 - i * 0.006, 0);
    group.add(ring);
  }
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0185, 40), glass);
  lens.name = 'Recessed optical aperture';
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, -0.047, 0);
  group.add(lens);
  rod(THREE, group, 'Communications mast', [0.016, 0.026, 0.020], [0.016, 0.043, 0.020], 0.0008, frame);
  box(THREE, group, 'Communications patch', [0.009, 0.0015, 0.009], [0.016, 0.043, 0.020], white);
  return center(THREE, group);
}
