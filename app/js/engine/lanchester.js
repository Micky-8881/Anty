// Lanchester's square law for two forces that fire on each other:
//   dA/dt = -beta * B      dB/dt = -alpha * A
// alpha is the effectiveness of A and beta that of B. The solution is exact.
export function squareLaw(a0, b0, alpha, beta, t) {
  if (a0 <= 0 || b0 <= 0) return { a: Math.max(a0, 0), b: Math.max(b0, 0), tEnd: 0 };
  if (alpha <= 0 || beta <= 0) return oneSided(a0, b0, alpha, beta, t);

  const k = Math.sqrt(alpha * beta);
  const c = Math.sqrt(beta / alpha); // how many units of A one unit of B is worth
  const strengthA = Math.sqrt(alpha) * a0;
  const strengthB = Math.sqrt(beta) * b0;
  const ratio = Math.min(strengthA, strengthB) / Math.max(strengthA, strengthB);
  const tEnd = ratio === 1 ? Infinity : Math.atanh(ratio) / k;

  if (t >= tEnd) {
    return strengthA > strengthB
      ? { a: Math.sqrt(a0 * a0 - (beta / alpha) * b0 * b0), b: 0, tEnd }
      : { a: 0, b: Math.sqrt(b0 * b0 - (alpha / beta) * a0 * a0), tEnd };
  }
  const grow = Math.exp(k * t);
  const decay = Math.exp(-k * t);
  const a = ((a0 - c * b0) / 2) * grow + ((a0 + c * b0) / 2) * decay;
  const b = ((b0 - a0 / c) / 2) * grow + ((b0 + a0 / c) / 2) * decay;
  return { a: Math.max(a, 0), b: Math.max(b, 0), tEnd };
}

/**
 * The same with any exponent in the balance: 2 is the square law and 1 the
 * linear one. The lower, the more the weaker side costs the stronger; two equal
 * sides lose the same with any of them. The rates are those of the square law.
 */
export function mixedLaw(a0, b0, alpha, beta, t, exponent) {
  if (a0 <= 0 || b0 <= 0) return squareLaw(a0, b0, alpha, beta, t); // nobody to fight
  const h = exponent / 2;
  const { a, b, tEnd } = squareLaw(a0 ** h, b0 ** h, h * alpha, h * beta, t);
  return { a: a ** (1 / h), b: b ** (1 / h), tEnd };
}

// Only one side (or neither) can hit the other: the losses are linear in time.
function oneSided(a0, b0, alpha, beta, t) {
  if (alpha <= 0 && beta <= 0) return { a: a0, b: b0, tEnd: Infinity };
  if (alpha <= 0) {
    const tEnd = a0 / (beta * b0);
    return { a: Math.max(a0 - beta * b0 * t, 0), b: b0, tEnd };
  }
  const tEnd = b0 / (alpha * a0);
  return { a: a0, b: Math.max(b0 - alpha * a0 * t, 0), tEnd };
}
