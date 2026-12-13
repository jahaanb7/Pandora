// The first minutes of the flood at its source: rock breaks away, tumbles into the river, and a dust cloud rises.
// landslide=true (Bhote Koshi) adds a fresh dark scar on the slope above the river where the rock came from.
// update(minute) is cheap: one instance-matrix pass over ~70 rocks and one uniform for the cloud.
export function sourceBurst(THREE, { at, down, heightAt, landslide = false, kmScale = 1 }) {
  const group = new THREE.Group(); group.name = 'source-burst';
  const dx = down.x - at.x, dz = down.z - at.z, dl = Math.hypot(dx, dz) || 1, fx = dx / dl, fz = dz / dl;
  // uphill side: the bank that rises faster within 0.6 km
  const side = (heightAt(at.x - fz * 0.6, at.z + fx * 0.6) > heightAt(at.x + fz * 0.6, at.z - fx * 0.6)) ? 1 : -1;
  const ux = -fz * side, uz = fx * side;
  const rand = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);

  let scar = null;
  if (landslide) {
    const g = new THREE.CircleGeometry(1, 40), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getX(i), b = pos.getY(i), wob = 1 + 0.18 * Math.sin(Math.atan2(b, a) * 5);
      const x = at.x + (ux * (a * 0.5 + 0.45) + fx * b * 0.22) * wob * kmScale, z = at.z + (uz * (a * 0.5 + 0.45) + fz * b * 0.22) * wob * kmScale;
      pos.setXYZ(i, x, heightAt(x, z) + 0.012, z);
    }
    g.computeVertexNormals();
    scar = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3b3027, roughness: 1, transparent: true, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }));
    scar.renderOrder = 2; group.add(scar);
  }

  const N = 70, rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x6d655b, roughness: 0.95, flatShading: true }), N);
  rocks.frustumCulled = false; group.add(rocks);
  const R = Array.from({ length: N }, () => {
    const up = landslide ? 0.25 + rand() * 0.7 : rand() * 0.15, across = (rand() - 0.5) * (landslide ? 0.45 : 0.3);
    const sx = at.x + (ux * up + fx * across) * kmScale, sz = at.z + (uz * up + fz * across) * kmScale;
    const run = 0.3 + rand() * 0.9;                                   // how far downstream it is carried (km)
    const ex = at.x + fx * run * kmScale + (rand() - 0.5) * 0.12, ez = at.z + fz * run * kmScale + (rand() - 0.5) * 0.12;
    return { sx, sz, sy: heightAt(sx, sz), ex, ez, ey: heightAt(ex, ez), t0: rand() * 0.8, size: 0.008 + rand() * rand() * 0.03, spin: new THREE.Vector3(rand(), rand(), rand()).normalize(), hop: 0.04 + rand() * 0.12 };
  });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3();

  const C = 220, cg = new THREE.BufferGeometry(), seed = new Float32Array(C * 4), base = new Float32Array(C * 3);
  for (let i = 0; i < C; i++) {
    const up = landslide ? rand() * 0.8 : rand() * 0.2, along = rand() * 0.9, across = (rand() - 0.5) * 0.4;
    const x = at.x + (ux * up + fx * along + -fz * across) * kmScale, z = at.z + (uz * up + fz * along + fx * across) * kmScale;
    base.set([x, heightAt(x, z), z], i * 3); seed.set([rand(), rand(), rand(), rand()], i * 4);
  }
  cg.setAttribute('position', new THREE.BufferAttribute(base, 3)); cg.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const cloud = new THREE.Points(cg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uAge: { value: -1 }, uH: { value: landslide ? 0.9 : 0.5 }, uFlow: { value: new THREE.Vector2(fx, fz) }, uViewH: { value: globalThis.innerHeight ?? 900 } },
    vertexShader: `attribute vec4 seed; uniform float uAge, uH, uViewH; uniform vec2 uFlow; varying float vA; varying float vT;
      void main(){ float t = clamp((uAge - seed.w * 1.2) / 10.0, 0.0, 1.0); vT = t;
        float rise = uH * (1.0 - pow(1.0 - t, 2.2)) * (0.35 + 0.65 * seed.x);
        vec3 p = position + vec3(uFlow.x, 0.0, uFlow.y) * t * (0.2 + seed.y * 0.5) + vec3(seed.z - 0.5, 0.0, seed.y - 0.5) * t * 0.35;
        p.y += rise; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        vA = uAge < seed.w * 1.2 ? 0.0 : smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.55, 1.0, t));
        gl_PointSize = (0.05 + 0.16 * t + 0.06 * seed.z) * uViewH / -mv.z; }`,
    fragmentShader: `varying float vA; varying float vT;
      void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0; if (r > 1.0) discard;
        vec3 c = mix(vec3(0.36, 0.31, 0.26), vec3(0.72, 0.69, 0.64), vT); gl_FragColor = vec4(c, vA * 0.55 * (1.0 - r)); }`,
  }));
  cloud.frustumCulled = false; group.add(cloud);

  function update(minute) {
    if (scar) scar.material.opacity = Math.min(1, Math.max(0, minute / 1.5)) * 0.92;
    cloud.material.uniforms.uAge.value = minute; cloud.visible = minute > -0.2 && minute < 14;
    const show = minute > -0.2 && minute < 30; rocks.visible = show; if (!show) return;
    for (let i = 0; i < N; i++) {
      const r = R[i], t = Math.min(1, Math.max(0, (minute - r.t0) / 4)), e = 1 - Math.pow(1 - t, 2);
      P.set(r.sx + (r.ex - r.sx) * e, r.sy + (r.ey - r.sy) * e + Math.abs(Math.sin(e * Math.PI * 3)) * r.hop * (1 - e), r.sz + (r.ez - r.sz) * e);
      const sink = minute > 8 ? Math.min(1, (minute - 8) / 12) : 0; P.y -= sink * r.size * 2;
      Q.setFromAxisAngle(r.spin, e * 14 + i); S.setScalar(r.size);
      rocks.setMatrixAt(i, M.compose(P, Q, S));
    }
    rocks.instanceMatrix.needsUpdate = true;
  }
  update(-1);
  return { group, update };
}
