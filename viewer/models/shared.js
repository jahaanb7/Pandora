// All dimensions are kilometres. Textures are generated locally.
export function solarMaterial(THREE) {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gap = x % 32 < 2 || y % 64 < 3;
      const contact = x % 32 === 16;
      const shade = 0.88 + 0.12 * Math.sin(x * 0.17 + y * 0.09);
      const rgb = gap ? [105, 117, 128] : contact ? [100, 131, 157] : [14, 33, 67];
      const i = (y * size + x) * 4;
      pixels.set([...rgb.map(c => Math.round(c * shade)), 255], i);
    }
  }
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas')
    : typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : null;
  let texture;
  if (canvas) {
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const data = ctx.createImageData(size, size);
      data.data.set(pixels);
      ctx.putImageData(data, 0, 0);
      texture = new THREE.CanvasTexture(canvas);
    }
  }
  // Node has no canvas; retain the same pixels for offline geometry checks.
  texture ??= new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map: texture, color: 0xffffff, metalness: 0.65, roughness: 0.36 });
}

export function foilMaterial(THREE) {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wrinkle = Math.sin(x * 1.7 + Math.sin(y * 0.7) * 3) * Math.cos(y * 1.1 + x * 0.3);
      const value = Math.round(135 + 65 * wrinkle);
      pixels.set([value, value, value, 255], (y * size + x) * 4);
    }
  }
  const bumpMap = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ color: 0xbca25a, metalness: 0.84, roughness: 0.43, bumpMap, bumpScale: 0.00024 });
}

export function box(THREE, group, name, size, position, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.name = name;
  mesh.position.set(...position);
  group.add(mesh);
  return mesh;
}

export function rod(THREE, group, name, start, end, radius, material) {
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  const direction = b.clone().sub(a);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), 8), material);
  mesh.name = name;
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  group.add(mesh);
  return mesh;
}

export function wing(THREE, group, name, center, length, breadth, cells, frame) {
  const [x, y, z] = center;
  box(THREE, group, `${name} substrate`, [length, 0.0012, breadth], center, frame);
  // Individual hinged leaves, with a narrow exposed perimeter frame.
  for (let i = 0; i < 3; i++) {
    const leafX = x - length / 2 + (i + 0.5) * length / 3;
    box(THREE, group, `${name} cells ${i + 1}`, [length / 3 - 0.0014, 0.00025, breadth - 0.0014], [leafX, y + 0.00073, z], cells);
  }
}

export function center(THREE, group) {
  group.updateMatrixWorld(true);
  const offset = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
  for (const child of group.children) child.position.sub(offset);
  group.updateMatrixWorld(true);
  return group;
}
