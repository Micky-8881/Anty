// Seeded pseudo-random numbers (mulberry32), so that a war can be replayed exactly.
export function makeRng(seed) {
  let state = seed >>> 0;
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Random multiplier with mean 1; sigma is the spread of its logarithm.
export function lognormal(rng, sigma) {
  const u = 1 - rng(); // (0, 1], so that log(u) is finite
  const v = rng();
  const normal = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.exp(sigma * normal - (sigma * sigma) / 2);
}
