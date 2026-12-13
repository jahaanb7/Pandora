import * as THREE from 'three';
// Spatial tiles preserve every original triangle while native Mesh.raycast rejects empty tiles.
export function prepareTerrainRaycast(mesh) {
  const geometry = mesh.geometry, positions = geometry.attributes.position, index = geometry.index;
  const buckets = new Map();
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const key = `${Math.floor((positions.getX(a) + positions.getX(b) + positions.getX(c)) / 6)}:${Math.floor((positions.getZ(a) + positions.getZ(b) + positions.getZ(c)) / 6)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(a, b, c);
  }
  const tiles = [...buckets.values()].map(indices => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', positions); g.setIndex(indices);
    const box = new THREE.Box3(); const point = new THREE.Vector3();
    for (const i of indices) box.expandByPoint(point.fromBufferAttribute(positions, i));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return new THREE.Mesh(g, mesh.material);
  });
  mesh.raycast = (raycaster, intersections) => {
    const inverse = mesh.matrixWorld.clone().invert(), ray = raycaster.ray.clone().applyMatrix4(inverse);
    for (const tile of tiles) {
      if (!ray.intersectsBox(tile.geometry.boundingBox)) continue;
      tile.matrixWorld.copy(mesh.matrixWorld);
      const hits = []; tile.raycast(raycaster, hits);
      for (const hit of hits) { hit.object = mesh; intersections.push(hit); }
    }
  };
}
