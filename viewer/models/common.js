// All dimensions are kilometres; no external textures or assets.
export function solarMaterial(THREE) {
  const w = 256, h = 128;
  const canvas = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(w, h)
    : typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let texture;
  if (canvas) {
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#8b969f';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      for (let x = 0; x < w; x += 16) {
        ctx.fillStyle = ((x + y) / 16) % 3 ? '#142d53' : '#1b395e';
        ctx.fillRect(x + 1, y + 1, 14, 14);
        ctx.fillStyle = '#52677f';
        ctx.fillRect(x + 4, y + 2, 0.5, 12);
        ctx.fillRect(x + 11, y + 2, 0.5, 12);
      }
    }
    texture = new THREE.CanvasTexture(canvas);
  } else {
    // Node has no canvas; retain the cell grid for headless geometry inspection.
    const pixels = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const grid = x % 16 === 0 || y % 16 === 0;
      pixels.set(grid ? [139, 150, 159, 255] : [20, 45, 83, 255], (y * w + x) * 4);
    }
    texture = new THREE.DataTexture(pixels, w, h);
    texture.needsUpdate = true;
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: texture, metalness: 0.55, roughness: 0.32 });
}

export function box(THREE, group, size, position, material, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.name = name;
  group.add(mesh);
  return mesh;
}

export function foil(THREE, group, size) {
  const geometry = new THREE.BoxGeometry(...size, 8, 8, 8).toNonIndexed();
  const pos = geometry.attributes.position;
  const colors = [];
  const color = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const shade = 0.5 + 0.45 * (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) / 2;
    color.setRGB(shade, shade * 0.67, shade * 0.19);
    for (let j = 0; j < 3; j++) colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, color: 0xeac77b, metalness: 0.78, roughness: 0.48,
  }));
  mesh.name = 'gold multilayer insulation';
  group.add(mesh);
}

export function panel(THREE, group, size, position, cells, frame) {
  box(THREE, group, size, position, frame, 'solar array frame');
  box(THREE, group, [size[0] - 0.0012, 0.00025, size[2] - 0.0012],
    [position[0], position[1] + size[1] / 2 + 0.000125, position[2]], cells, 'photovoltaic cells');
}

export function center(THREE, group) {
  const offset = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
  for (const child of group.children) child.position.sub(offset);
  group.updateMatrixWorld(true);
  return group;
}
