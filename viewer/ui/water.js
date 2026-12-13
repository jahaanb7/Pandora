// Exponential relaxation has the same response at any frame rate (dt in seconds).
export function damp(value, target, rate, dt) {
  return value + (target - value) * -Math.expm1(-rate * Math.max(0, dt));
}

export function smooth01(value) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}
