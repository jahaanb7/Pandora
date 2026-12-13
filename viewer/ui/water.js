// Exponential relaxation has the same response at any frame rate (dt in seconds).
export function damp(value, target, rate, dt) {
  return value + (target - value) * -Math.expm1(-rate * Math.max(0, dt));
}

export function smooth01(value) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}

// The settlement pools are schematic overbank water, with soft, irregular margins.
export function createPoolMaterial(THREE) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: { value: 0 }, uDepth: { value: 0 } },
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float uTime, uDepth;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
      }
      void main() {
        vec2 p = vUv * vec2(21.0, 13.0) - vec2(0.05, 0.35) * uTime;
        float n = noise(p), fine = noise(p * 2.3 + n - vec2(0.08, 0.23) * uTime);
        float bank = 1.0 - smoothstep(0.54, 0.98, length(vUv * 2.0 - 1.0) + (n - 0.5) * 0.10);
        float alpha = bank * (1.0 - exp(-max(0.0, uDepth) * 0.8)) * 0.82;
        if (alpha < 0.002) discard;
        vec3 color = mix(vec3(0.12, 0.08, 0.045), vec3(0.36, 0.26, 0.15), n * 0.7);
        float foam = smoothstep(0.67, 0.92, fine) * (0.15 + (1.0 - bank) * 0.5);
        gl_FragColor = vec4(mix(color, vec3(0.80, 0.82, 0.76), foam), alpha);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
