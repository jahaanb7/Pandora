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
    color: 0x2b6f96, transparent: true, opacity: 0.18,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Radar illumination volume and footprint';
  mesh.renderOrder = 2;
  group.add(mesh);
  const scanGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.01, -.099, 0), new THREE.Vector3(.09, -.099, 0)]);
  const scan = new THREE.Line(scanGeometry, new THREE.LineBasicMaterial({ color: '#2b6f96', transparent: true, opacity: .5 }));
  group.add(scan);
  // t is elapsed seconds, matching the flood animation.
  group.userData.update = t => {
    if (Number.isFinite(t)) { material.opacity = 0.17 + 0.01 * Math.cos(t * 2.4); scan.position.z = -.06 + (t % 3) / 3 * .12; }
  };
  return group;
}
