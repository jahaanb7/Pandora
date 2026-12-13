// Path and width are in kilometres, in the returned group's local coordinates.
// Preserve the path's placement and elevations; +y is up. t is elapsed seconds.
import { WET_DEPTH } from '../ui/flood.js';
import { damp } from '../ui/water.js';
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
  const K = 13, positions = [], uvs = [], indices = [], grounds = [], beds = [], across = [];
  for (let i = 0; i < points.length; i++) {
    const before = normals[Math.max(0, i - 1)];
    const after = normals[Math.min(normals.length - 1, i)];
    let miter = before.clone().add(after);
    if (miter.lengthSq() < 1e-8) miter.copy(after);
    miter.normalize();
    // Cap the join on tight bends to prevent long spikes.
    const extent = Math.min(width, width * 0.5 / Math.max(0.25, Math.abs(miter.dot(after))));
    // K vertices across. Every vertex of a cross-section sits at the same water level; the shader fades the
    // surface out where the ground rises to meet it, so the shoreline follows the valley instead of a fixed strip.
    let bed = points[i].y;
    if (groundHeight) {
      bed = Infinity;
      for (let k = 4; k <= 8; k++) {
        const offset = (k / (K - 1) * 2 - 1) * extent;
        bed = Math.min(bed, groundHeight(points[i].x + miter.x * offset, points[i].z + miter.z * offset));
      }
    }
    for (let k = 0; k < K; k++) {
      const s = k / (K - 1);
      // Put vertices on the guaranteed band's edges, including at widened miter joins.
      const offset = k === 5 || k === 7 ? (k - 6) * Math.min(0.12, extent / 3) : (s * 2 - 1) * extent;
      const p = points[i].clone().addScaledVector(miter, offset);
      across.push(offset);
      positions.push(p.x, bed, p.z); uvs.push(s, lengths[i] / total);
      grounds.push(groundHeight ? groundHeight(p.x, p.z) : bed - 1);
    }
    beds.push(bed);
    if (i < points.length - 1) for (let k = 0; k < K - 1; k++) {
      const j = i * K + k;
      indices.push(j, j + K, j + 1, j + 1, j + K, j + K + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('depth', new THREE.Float32BufferAttribute(new Array(points.length * K).fill(0), 1));
  geometry.setAttribute('ground', new THREE.Float32BufferAttribute(grounds, 1));
  geometry.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 10; // Fixed allowance for exaggerated water heights and the bore.
  geometry.computeVertexNormals();
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 }, uFront: { value: 0 }, uDisplayFront: { value: 0 }, uNormalMap: { value: null }, uFoamMap: { value: null },
    uLength: { value: total }, uWidth: { value: width }, uScale: { value: 0.001 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, fog: true, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying float vDepth;
      varying vec3 vWorldPosition;
      varying vec3 vWorldNormal;
      attribute float depth;
      attribute float ground;
      attribute float across;
      varying float vAcross;
      varying float vThick;
      uniform float uDisplayFront, uLength, uTime, uScale;
      void main() {
        vUv = uv;
        vDepth = depth;
        vAcross = across;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        float frontDist = (uDisplayFront - uv.y) * uLength;
        float bore = .6 * depth * .0014 * smoothstep(0.0, .04, frontDist) * (1.0 - smoothstep(.04, .6, frontDist));
        float roll = 0.00035 * depth * sin(uv.y * uLength * 46.0 - uTime * 5.5) * (1.0 - smoothstep(0.0, .5, frontDist * 0.5 + 0.0)) * smoothstep(0.0, .1, frontDist);
        vec3 surface = position + vec3(0.0, bore + max(roll, -0.0002), 0.0);
        // Drape the guaranteed core above coarse DEM ridges so depth testing cannot bury it.
        float core = 1.0 - smoothstep(0.12, 0.24, abs(across));
        surface.y = mix(surface.y, max(surface.y, ground + depth * uScale), core);
        vThick = (surface.y - ground) / uScale;
        vWorldPosition = (modelMatrix * vec4(surface, 1.0)).xyz;
        vec4 mvPosition = modelViewMatrix * vec4(surface, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float uTime, uDisplayFront, uLength, uWidth;
      uniform sampler2D uNormalMap, uFoamMap;
      varying float vAcross;
      varying float vThick;
      varying vec2 vUv;
      varying float vDepth;
      varying vec3 vWorldPosition;
      varying vec3 vWorldNormal;
      void main() {
        float distanceToFront = (uDisplayFront - vUv.y) * uLength;
        // Static two-octave noise wanders the waterline so shores are irregular, not a ruled band.
        float shoreN = texture2D(uFoamMap, vWorldPosition.xz * 5.0).r * 0.6 + texture2D(uFoamMap, vWorldPosition.xz * 15.0 + 0.37).r * 0.4 - 0.5;
        float wobble = shoreN * 7.0;
        float depthW = max(vDepth + wobble, 0.0);
        float thick = max(mix(vThick, max(vThick, vDepth), 1.0 - smoothstep(0.12, 0.16, abs(vAcross))) + wobble, 0.0);
        float edge = clamp(thick / 36.0, 0.0, 0.5);   // 0 at the waterline, 0.5 where water is 18 m+ deep
        float centre = smoothstep(0.0, 0.38, edge);
        float deep = smoothstep(0.0, 14.0, thick);
        // Both layers advect downstream; oblique cross-currents break up repetition.
        vec2 flow = vec2(vUv.x * uWidth, vUv.y * uLength);
        flow.x += 0.022 * sin(flow.y * 8.0 + shoreN * 5.0) + 0.012 * sin(flow.y * 21.0 + 1.7);   // current lines snake instead of running straight
        vec2 a = flow * vec2(29.0, 21.0) - uTime * vec2(0.045, 0.48);
        vec2 b = flow * vec2(67.0, 49.0) - uTime * vec2(-0.11, 0.83);
        vec2 r1 = texture2D(uNormalMap, a).xy * 2.0 - 1.0;
        vec2 r2 = texture2D(uNormalMap, b + r1 * 0.16).xy * 2.0 - 1.0;
        float foamTex = texture2D(uFoamMap, a * 0.67 + r2 * 0.19).r;
        float sediment = texture2D(uFoamMap,
          flow * vec2(18.0, 7.0) - uTime * vec2(-0.025, 0.16) + r1 * 0.24).r;
        vec3 water = mix(vec3(0.07, 0.30, 0.52), vec3(0.015, 0.14, 0.34), deep);   // glacial silt: grey-blue in the shallows, deep blue in the channel
        float streak = texture2D(uFoamMap, flow * vec2(5.0, 0.9) - uTime * vec2(0.0, 0.9)).r;   // long flow lines along the current
        water *= 0.82 + streak * 0.32;
        water = mix(water, vec3(0.12, 0.34, 0.50), smoothstep(0.3, 0.9, sediment) * 0.22);
        water *= 0.82;
        float surge = 1.0 - smoothstep(0.0, max(0.08, uWidth * 0.6), distanceToFront);
        float bankFoam = 1.0 - smoothstep(0.015, 0.19, edge);
        float churn = clamp(surge * 0.9 + bankFoam * 0.55 + deep * 0.06, 0.0, 1.0);
        float foam = smoothstep(0.74 - churn * 0.34, 0.95 - churn * 0.22,
                               foamTex + r2.x * 0.08) * churn * 0.65;
        water = mix(water, vec3(0.90, 0.93, 0.94), foam);
        // Derivatives map the sampled tangent-space ripples around river bends.
        vec3 dx = dFdx(vWorldPosition), dy = dFdy(vWorldPosition);
        vec2 ux = dFdx(vUv), uy = dFdy(vUv);
        float orientation = ux.x * uy.y - ux.y * uy.x < 0.0 ? -1.0 : 1.0;
        vec3 across = normalize((dx * uy.y - dy * ux.y) * orientation);
        vec3 along = normalize((dy * ux.x - dx * uy.x) * orientation);
        vec2 ripple = (r1 + r2 * 0.55) * mix(0.32, 0.65, deep);
        vec3 normal = normalize(vWorldNormal + across * ripple.x + along * ripple.y);
        vec3 sun = normalize(vec3(-6.0, 5.0, -4.0));
        vec3 view = normalize(cameraPosition - vWorldPosition);
        float diffuse = max(dot(normal, sun), 0.0);
        float specular = pow(max(dot(normal, normalize(sun + view)), 0.0), 110.0);
        float fresnel = pow(1.0 - max(dot(normal, view), 0.0), 5.0);
        water *= 0.70 + diffuse * 0.40;
        water += vec3(1.0, 0.95, 0.82) * specular * (1.0 - foam) * 0.85;
        vec3 refl = reflect(-view, normal);
        vec3 sky = mix(vec3(0.30, 0.42, 0.56), vec3(0.14, 0.27, 0.46), clamp(refl.y, 0.0, 1.0));   // cheap sky: pale horizon, bluer overhead
        float schlick = 0.03 + 0.97 * fresnel;
        water = mix(water, sky, schlick * 0.22 * (1.0 - foam));
        float caps = smoothstep(0.55, 0.85, r2.y * 0.5 + 0.5) * smoothstep(0.3, 1.0, deep) * 0.28;   // breaking standing waves
        water = mix(water, vec3(0.86, 0.91, 0.93), caps * (1.0 - foam));
        water *= mix(0.72, 1.0, smoothstep(0.0, 0.22, edge));   // wet, darker banks
        float bank = smoothstep(0.0, 0.06, edge);   // soft 2 m shoreline fade
        float frontFade = smoothstep(0.0, 0.035 + sediment * 0.025, distanceToFront);
        float wet = smoothstep(${WET_DEPTH}, ${WET_DEPTH + 0.5}, depthW);
        float opticalDepth = depthW * centre;
        float opacity = (1.0 - exp(-opticalDepth * 1.8)) * 0.96;
        float alpha = bank * frontFade * wet * max(opacity, foam * 0.8);
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(water, alpha);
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
  let lastTime = null;
  group.userData.update = t => {
    if (!Number.isFinite(t)) return;
    const dt = lastTime === null ? 0 : Math.max(0, t - lastTime);
    lastTime = t;
    uniforms.uTime.value = t;
    uniforms.uDisplayFront.value = damp(uniforms.uDisplayFront.value, uniforms.uFront.value, 10, dt);
    const front = uniforms.uDisplayFront.value * total;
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
      const x0 = THREE.MathUtils.lerp(surface.getX(lo * K + 4), surface.getX(lo * K + 8), lateral);
      const x1 = THREE.MathUtils.lerp(surface.getX(hi * K + 4), surface.getX(hi * K + 8), lateral);
      const z0 = THREE.MathUtils.lerp(surface.getZ(lo * K + 4), surface.getZ(lo * K + 8), lateral);
      const z1 = THREE.MathUtils.lerp(surface.getZ(hi * K + 4), surface.getZ(hi * K + 8), lateral);
      mistGeometry.attributes.position.setXYZ(i,
        THREE.MathUtils.lerp(x0, x1, f),
        THREE.MathUtils.lerp(surface.getY(lo * K + 6), surface.getY(hi * K + 6), f) + 0.003 + age * 0.025,
        THREE.MathUtils.lerp(z0, z1, f));
      const wet = THREE.MathUtils.lerp(depths.getX(lo * K + 6), depths.getX(hi * K + 6), f) >= WET_DEPTH;
      mistGeometry.attributes.life.setX(i, wet ? Math.sin(Math.PI * age) * (1 - age * 0.6) : 0);
    }
    mistGeometry.attributes.position.needsUpdate = true;
    mistGeometry.attributes.life.needsUpdate = true;
  };
  group.userData.setFront = s => {
    if (!Number.isFinite(s)) throw new TypeError('Front must be finite.');
    uniforms.uFront.value = THREE.MathUtils.clamp(s, 0, 1);
    // Rewinds must clear downstream water immediately; forward steps ease in.
    if (uniforms.uFront.value < uniforms.uDisplayFront.value) uniforms.uDisplayFront.value = uniforms.uFront.value;

  };
  let lastMinute = NaN, lastScale = NaN;
  const validDepth = v => Number.isFinite(v) && v >= 0;
  group.userData.setDepths = (depths, metresToScene, minute = NaN) => {
    if (minute === lastMinute && metresToScene === lastScale) return;
    if (depths.length !== points.length || !depths.every(validDepth) || !Number.isFinite(metresToScene) || metresToScene <= 0) {
      throw new TypeError('Depths must match the path and use a positive scene scale.');
    }
    lastMinute = minute; lastScale = metresToScene;
    uniforms.uScale.value = metresToScene;
    for (let i = 0; i < points.length; i++) for (let k = 0; k < K; k++) {
      geometry.attributes.position.setY(i * K + k, beds[i] + depths[i] * metresToScene);
      geometry.attributes.depth.setX(i * K + k, depths[i]);
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.depth.needsUpdate = true;
  };
  group.userData.frontAtCell = i => { if (i < 0) return 0; const k = Math.min(Math.floor(i), points.length - 1), u = i - k; return (lengths[k] + ((lengths[Math.min(k + 1, points.length - 1)] - lengths[k]) * u)) / total; };
  return group;
}
