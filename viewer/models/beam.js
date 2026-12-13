// Local +y is up; the aperture looks down and toward +x.
export function build(THREE) {
  const group = new THREE.Group();
  group.name = 'Side-looking radar swath';
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.09, 0.10, 0,
    -0.01, -0.10, -0.06, 0.09, -0.10, -0.06,
    0.09, -0.10, 0.06, -0.01, -0.10, 0.06,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 4, 3, 1, 3, 2]);
  geometry.computeVertexNormals();
  const material = new THREE.MeshBasicMaterial({
    color: 0x5ecbc9, transparent: true, opacity: 0.16,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Radar illumination volume and footprint';
  mesh.renderOrder = 2;
  group.add(mesh);
  // t is elapsed seconds, matching the flood animation.
  group.userData.update = t => {
    if (Number.isFinite(t)) material.opacity = 0.14 + 0.055 * Math.sin(t * 2.4);
  };
  return group;
}
