// Path and width are in kilometres, in the returned group's local coordinates.
// Preserve the path's placement and elevations; +y is up. t is elapsed seconds.
import { WET_DEPTH } from '../ui/flood.js';
export function build(THREE, pathPoints, width, groundHeight = null) {
  if (!Array.isArray(pathPoints) || pathPoints.length < 2 || !Number.isFinite(width) || width <= 0) {
    throw new TypeError('Provide at least two path points and a positive finite width in kilometres.');
  }
  const points = pathPoints.map(point => {
    if (!point || ![point.x, point.y, point.z].every(Number.isFinite)) throw new TypeError('Path coordinates must be finite.');
    return new THREE.Vector3(point.x, point.y, point.z);
  });
  const lengths = [0];
  const normals = [];
  for (let i = 1; i < points.length; i++) {
    const delta = points[i].clone().sub(points[i - 1]);
    const horizontal = Math.hypot(delta.x, delta.z);
    if (horizontal < 1e-9) throw new RangeError('Each path segment must have a nonzero horizontal length.');
    lengths.push(lengths[i - 1] + delta.length());
    normals.push(new THREE.Vector3(-delta.z / horizontal, 0, delta.x / horizontal));
  }
  const total = lengths.at(-1);
  const positions = [], uvs = [], indices = [];
  for (let i = 0; i < points.length; i++) {
    const before = normals[Math.max(0, i - 1)];
    const after = normals[Math.min(normals.length - 1, i)];
    let miter = before.clone().add(after);
    if (miter.lengthSq() < 1e-8) miter.copy(after);
    miter.normalize();
    // Cap the join on tight bends to prevent long spikes.
    const extent = Math.min(width, width * 0.5 / Math.max(0.25, Math.abs(miter.dot(after))));
    const edges = [-1, 1].map(side => points[i].clone().addScaledVector(miter, side * extent));
    // Keep the entire cross-section above both banks and the terrain at its centre.
    const y = groundHeight ? Math.max(points[i].y, groundHeight(points[i].x, points[i].z),
      ...edges.map(p => groundHeight(p.x, p.z))) : points[i].y;
    for (let side = 0; side < edges.length; side++) {
      const p = edges[side];
      p.y = y;
      positions.push(p.x, p.y, p.z);
      uvs.push(side, lengths[i] / total);
    }
    if (i < points.length - 1) {
      const j = i * 2;
      indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  const baseHeights = positions.filter((_, i) => i % 3 === 1);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('depth', new THREE.Float32BufferAttribute(new Array(points.length * 2).fill(1), 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const uniforms = {
    uTime: { value: 0 }, uFront: { value: 0 },
    uLength: { value: total }, uWidth: { value: width },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `
      varying vec2 vUv;
      varying float vDepth;
      attribute float depth;
      void main() {
        vUv = uv;
        vDepth = depth;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime, uFront, uLength, uWidth;
      varying vec2 vUv;
      varying float vDepth;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
      }
      void main() {
        if (uFront <= 0.0 || vUv.y > uFront || vDepth < ${WET_DEPTH}) discard;
        vec2 p = vec2(vUv.x * uWidth, vUv.y * uLength) / max(uWidth, 0.000001);
        vec2 flow = vec2(p.x * 7.0, p.y * 4.0 - uTime * 0.65);
        float sediment = 0.65 * noise(flow) + 0.35 * noise(flow * 2.7);
        vec3 water = mix(vec3(0.55, 0.36, 0.20), vec3(0.78, 0.60, 0.38), sediment);   // light sediment-brown: must stand out against green terrain
        float debris = smoothstep(0.76, 0.88, noise(flow * vec2(4.5, 2.0)));
        water = mix(water, vec3(0.095, 0.085, 0.07), debris * 0.8);
        float ripple = pow(0.5 + 0.5 * sin(p.y * 95.0 - uTime * 3.0 + noise(flow) * 8.0), 12.0);
        water += vec3(0.045, 0.05, 0.05) * ripple;
        float distanceToFront = (uFront - vUv.y) * uLength;
        float foamBand = 1.0 - smoothstep(0.0, max(0.08, uWidth * 0.5), distanceToFront);
        float foam = foamBand * smoothstep(0.25, 0.72, noise(flow * 5.0) + foamBand * 0.35);
        water = mix(water, vec3(0.98, 0.96, 0.86), foam);
        float bank = smoothstep(0.0, 0.035, vUv.x) * smoothstep(0.0, 0.035, 1.0 - vUv.x);
        gl_FragColor = vec4(water, bank * (0.88 + foam * 0.1));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const group = new THREE.Group();
  group.name = 'Valley flood front';
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Sediment-laden flood ribbon';
  mesh.renderOrder = 1;
  group.add(mesh);
  group.userData.update = t => { if (Number.isFinite(t)) uniforms.uTime.value = t; };
  group.userData.setFront = s => {
    if (!Number.isFinite(s)) throw new TypeError('Front must be finite.');
    uniforms.uFront.value = THREE.MathUtils.clamp(s, 0, 1);
  };
  group.userData.setDepths = (depths, metresToScene) => {
    if (depths.length !== points.length || !depths.every(v => Number.isFinite(v) && v >= 0) || !Number.isFinite(metresToScene) || metresToScene <= 0) {
      throw new TypeError('Depths must match the path and use a positive scene scale.');
    }
    for (let i = 0; i < points.length; i++) for (let side = 0; side < 2; side++) {
      geometry.attributes.position.setY(i * 2 + side, baseHeights[i * 2 + side] + depths[i] * metresToScene);
      geometry.attributes.depth.setX(i * 2 + side, depths[i]);
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.depth.needsUpdate = true;
    geometry.computeBoundingSphere();
  };
  group.userData.frontAtCell = i => i < 0 ? 0 : lengths[Math.min(i, points.length - 1)] / total;
  return group;
}
