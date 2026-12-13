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
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 }, uFront: { value: 0 }, uNormalMap: { value: null }, uFoamMap: { value: null },
    uLength: { value: total }, uWidth: { value: width },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, fog: true, side: THREE.DoubleSide, transparent: true, depthWrite: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying float vDepth;
      varying vec3 vWorldPosition;
      varying vec3 vWorldNormal;
      attribute float depth;
      uniform float uFront, uLength;
      void main() {
        vUv = uv;
        vDepth = depth;
        vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        float frontDist = (uFront - uv.y) * uLength;
        float bore = .6 * depth * .0014 * smoothstep(0.0, .04, frontDist) * (1.0 - smoothstep(.04, .6, frontDist));
        vec4 mvPosition = modelViewMatrix * vec4(position + vec3(0.0, bore, 0.0), 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float uTime, uFront, uLength, uWidth; uniform sampler2D uNormalMap, uFoamMap;
      varying vec2 vUv;
      varying float vDepth;
      varying vec3 vWorldPosition;
      varying vec3 vWorldNormal;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      // Value and analytic gradient: lighting needs no additional noise samples.
      vec3 noiseGradient(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        vec2 du = 6.0 * f * (1.0 - f);
        float a = hash(i), b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0));
        float k = a - b - c + d;
        return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
                    du * (vec2(b - a, c - a) + k * u.yx));
      }
      void main() {
        if (uFront <= 0.0 || vUv.y > uFront || vDepth < ${WET_DEPTH}) discard;
        float edge = min(vUv.x, 1.0 - vUv.x);
        float centre = smoothstep(0.0, 0.32, edge);
        float depthMix = smoothstep(0.0, 12.0, vDepth);
        float deep = depthMix * centre;
        float speed = mix(0.006, 0.022, depthMix);
        vec2 p = vec2(vUv.x * uWidth, vUv.y * uLength - uTime * speed);
        vec2 q = p * vec2(100.0, 15.0);
        vec3 n0 = noiseGradient(q);
        vec3 n1 = noiseGradient(q * 2.0 + (n0.x - 0.5) * vec2(1.6, -1.2));
        vec3 n2 = noiseGradient(q * 4.0 + (n1.x - 0.5) * vec2(-1.1, 1.5));
        float turbulence = dot(vec3(n0.x, n1.x, n2.x), vec3(0.57, 0.29, 0.14));
        // Chain rule through the two domain warps, in q coordinates.
        vec2 g1 = 2.0 * n1.yz + dot(n1.yz, vec2(1.6, -1.2)) * n0.yz;
        vec2 g2 = 4.0 * n2.yz + dot(n2.yz, vec2(-1.1, 1.5)) * g1;
        vec2 gradient = 0.57 * n0.yz + 0.29 * g1 + 0.14 * g2;
        float phase = p.y * 42.0 + (n0.x - 0.5) * 1.8;
        float roll = pow(0.5 + 0.5 * sin(phase), 3.0) * mix(0.2, 1.0, deep);
        vec3 water = mix(vec3(0.66, 0.35, 0.15), vec3(0.27, 0.14, 0.07), deep);
        water = mix(water, vec3(0.29, 0.31, 0.32), 0.16 * smoothstep(0.7, 1.0, deep));
        water *= 0.86 + turbulence * 0.28;
        water += roll * vec3(0.02, 0.016, 0.012);
        float debris = smoothstep(0.64, 0.80, n0.x) * smoothstep(0.40, 0.65, n1.x);
        water = mix(water, vec3(0.105, 0.085, 0.065), debris * 0.8);
        float distanceToFront = (uFront - vUv.y) * uLength;
        float surge = 1.0 - smoothstep(0.015, max(0.12, uWidth * 0.8), distanceToFront);
        float leading = 1.0 - smoothstep(0.0, 0.018, distanceToFront);
        float bankFoam = (1.0 - smoothstep(0.025, 0.20, edge))
                       * smoothstep(0.42, 0.7, turbulence);
        float surgeFoam = surge * smoothstep(0.28, 0.64, turbulence + surge * 0.16);
        float foam = clamp(max(bankFoam, surgeFoam) + leading * 0.8 , 0.0, 1.0);
        water = mix(water, vec3(0.94, 0.94, 0.87), foam);
        // World-space UV tangents follow bends without changing the ribbon geometry.
        vec3 dx = dFdx(vWorldPosition), dy = dFdy(vWorldPosition);
        vec2 ux = dFdx(vUv), uy = dFdy(vUv);
        float orientation = ux.x * uy.y - ux.y * uy.x < 0.0 ? -1.0 : 1.0;
        vec3 across = normalize((dx * uy.y - dy * ux.y) * orientation);
        vec3 along = normalize((dy * ux.x - dx * uy.x) * orientation);
        vec3 normal = normalize(vWorldNormal - across * gradient.x * 0.24
                              - along * (gradient.y * 0.07 + cos(phase) * deep * 0.14));
        vec2 wuv = vWorldPosition.xz * 16.0;
        vec3 r1 = texture2D(uNormalMap, wuv + vec2(uTime * 0.31, uTime * 0.17)).xyz * 2.0 - 1.0;
        vec3 r2 = texture2D(uNormalMap, wuv * 2.3 + vec2(-uTime * 0.27, uTime * 0.41)).xyz * 2.0 - 1.0;
        vec2 ripple = (r1.xy + r2.xy * 0.55) * mix(0.5, 1.0, deep);
        normal = normalize(normal + across * ripple.x * 0.26 + along * ripple.y * 0.26);
        float foamTex = texture2D(uFoamMap, wuv * 0.5 + vec2(uTime * 0.08, -uTime * 0.05)).r;
        water = mix(water, vec3(0.94, 0.94, 0.87), bankFoam * foamTex * 0.9);
        vec3 sun = normalize(vec3(-6.0, 5.0, -4.0));
        vec3 view = normalize(cameraPosition - vWorldPosition);
        float diffuse = max(dot(normal, sun), 0.0);
        float specular = pow(max(dot(normal, normalize(sun + view)), 0.0), 110.0);
        float fresnel = pow(1.0 - max(dot(normal, view), 0.0), 5.0);
        water *= 0.70 + diffuse * 0.40;
        water += vec3(1.0, 0.95, 0.82) * specular * (1.0 - foam) * 0.85;
        water = mix(water, vec3(0.62, 0.72, 0.78), fresnel * 0.38 * (1.0 - foam));
        float bank = smoothstep(0.0, 0.045, edge);
        float frontFade = smoothstep(0.0, 0.003, distanceToFront);
        gl_FragColor = vec4(water, bank * frontFade * mix(0.80, 0.95, deep));
        #include <fog_fragment>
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
  const mistCount = 200;
  const mistPositions = new Float32Array(mistCount * 3);
  const mistLife = new Float32Array(mistCount);
  const mistGeometry = new THREE.BufferGeometry();
  mistGeometry.setAttribute('position', new THREE.Float32BufferAttribute(mistPositions, 3));
  mistGeometry.setAttribute('life', new THREE.Float32BufferAttribute(mistLife, 1));
  const mistMaterial = new THREE.ShaderMaterial({
    fog: true, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `
      #include <fog_pars_vertex>
      attribute float life;
      varying float vLife;
      void main() {
        vLife = life;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        gl_PointSize = clamp(32.0 / max(0.1, -mvPosition.z), 2.0, 48.0);
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying float vLife;
      void main() {
        float radius = length(gl_PointCoord * 2.0 - 1.0);
        float soft = 1.0 - smoothstep(0.0, 1.0, radius);
        gl_FragColor = vec4(vec3(0.69, 0.68, 0.62), soft * soft * vLife * 0.14);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mist = new THREE.Points(mistGeometry, mistMaterial);
  mist.name = 'Surge spray mist';
  mist.visible = false;
  mist.frustumCulled = false;
  mist.renderOrder = 2;
  group.add(mist);
  group.userData.update = t => {
    if (!Number.isFinite(t)) return;
    uniforms.uTime.value = t;
    const front = uniforms.uFront.value * total;
    mist.visible = front > 0;
    if (!mist.visible) return;
    const span = Math.min(1, front);
    const surface = geometry.attributes.position;
    const depths = geometry.attributes.depth;
    for (let i = 0; i < mistCount; i++) {
      const age = ((i * 0.61803398875 + t * 0.075) % 1 + 1) % 1;
      const distance = front - age * span;
      let lo = 0, hi = lengths.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (lengths[mid] <= distance) lo = mid;
        else hi = mid;
      }
      const f = (distance - lengths[lo]) / (lengths[hi] - lengths[lo]);
      const lateral = 0.5 + 0.42 * Math.sin(i * 2.39996 + t * 0.4);
      const x0 = THREE.MathUtils.lerp(surface.getX(lo * 2), surface.getX(lo * 2 + 1), lateral);
      const x1 = THREE.MathUtils.lerp(surface.getX(hi * 2), surface.getX(hi * 2 + 1), lateral);
      const z0 = THREE.MathUtils.lerp(surface.getZ(lo * 2), surface.getZ(lo * 2 + 1), lateral);
      const z1 = THREE.MathUtils.lerp(surface.getZ(hi * 2), surface.getZ(hi * 2 + 1), lateral);
      mistGeometry.attributes.position.setXYZ(i,
        THREE.MathUtils.lerp(x0, x1, f),
        THREE.MathUtils.lerp(surface.getY(lo * 2), surface.getY(hi * 2), f) + 0.003 + age * 0.025,
        THREE.MathUtils.lerp(z0, z1, f));
      const wet = THREE.MathUtils.lerp(depths.getX(lo * 2), depths.getX(hi * 2), f) >= WET_DEPTH;
      mistGeometry.attributes.life.setX(i, wet ? Math.sin(Math.PI * age) * (1 - age * 0.6) : 0);
    }
    mistGeometry.attributes.position.needsUpdate = true;
    mistGeometry.attributes.life.needsUpdate = true;
  };
  group.userData.setFront = s => {
    if (!Number.isFinite(s)) throw new TypeError('Front must be finite.');
    uniforms.uFront.value = THREE.MathUtils.clamp(s, 0, 1);
    group.userData.update(uniforms.uTime.value);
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
