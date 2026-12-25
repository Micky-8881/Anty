import test from 'node:test';
import assert from 'node:assert/strict';
import { squareLaw, mixedLaw } from '../app/js/engine/lanchester.js';
import { makeRng, lognormal } from '../app/js/engine/rng.js';

const close = (got, want, tolerance, label) =>
  assert.ok(Math.abs(got - want) <= tolerance, `${label}: ${got} != ${want}`);

const CASES = [
  [1000, 600, 0.02, 0.03],
  [500, 900, 0.05, 0.01],
  [12000, 11000, 0.011, 0.012],
];

test('alpha*a² − beta*b² is conserved', () => {
  for (const [a0, b0, alpha, beta] of CASES) {
    const start = alpha * a0 ** 2 - beta * b0 ** 2;
    const scale = Math.max(alpha * a0 ** 2, beta * b0 ** 2);
    for (const t of [0, 0.5, 3, 10]) {
      const { a, b } = squareLaw(a0, b0, alpha, beta, t);
      close(alpha * a ** 2 - beta * b ** 2, start, 1e-9 * scale, `t=${t}`);
    }
  }
});

test('with an exponent of 2 the mixed law is the square law', () => {
  for (const [a0, b0, alpha, beta] of CASES) {
    const [mixed, square] = [mixedLaw(a0, b0, alpha, beta, 3, 2), squareLaw(a0, b0, alpha, beta, 3)];
    close(mixed.a, square.a, 1e-9 * a0, 'a');
    close(mixed.b, square.b, 1e-9 * b0, 'b');
  }
});

test('the mixed law matches a step-by-step integration, and equal sides lose the same as in the square law', () => {
  for (const [a0, b0, alpha, beta] of CASES) {
    // dA/dt = -beta * B^0.75 * A^0.25: the exponent of the balance is 1.5
    let a = a0, b = b0;
    const dt = 1e-3;
    for (let i = 0; i < 4000; i++) {
      const [da, db] = [beta * b ** 0.75 * a ** 0.25, alpha * a ** 0.75 * b ** 0.25];
      const [am, bm] = [a - da * dt / 2, b - db * dt / 2];
      a -= beta * bm ** 0.75 * am ** 0.25 * dt;
      b -= alpha * am ** 0.75 * bm ** 0.25 * dt;
    }
    const exact = mixedLaw(a0, b0, alpha, beta, 4, 1.5);
    close(exact.a, a, 1e-3 * a0, 'a');
    close(exact.b, b, 1e-3 * b0, 'b');
  }
  close(mixedLaw(500, 500, 0.02, 0.02, 1, 1.5).a, squareLaw(500, 500, 0.02, 0.02, 1).a, 0.2, 'equal sides');
});

test('the weaker side costs the stronger one more than in the square law', () => {
  const lost = (exponent) => 1000 - mixedLaw(1000, 250, 0.05, 0.05, 4, exponent).a;
  assert.ok(lost(1.5) > 1.2 * lost(2), `${lost(1.5)} ${lost(2)}`);
});

test('without an enemy nobody loses anything, not even a hair by rounding', () => {
  for (let n = 1; n < 400; n++) {
    assert.equal(mixedLaw(n * 1.37, 0, 0.05, 0.05, 1, 1.5).a, n * 1.37);
    assert.equal(mixedLaw(0, n * 1.37, 0.05, 0.05, 1, 1.5).b, n * 1.37);
  }
});

test('a side that has nothing left costs nothing', () => {
  const { a, b } = mixedLaw(1000, 0, 0.05, 0.05, 1, 1.5);
  assert.deepEqual([Math.round(a), b], [1000, 0]);
});

test('matches a step-by-step integration of dA/dt=-beta*B, dB/dt=-alpha*A', () => {
  for (const [a0, b0, alpha, beta] of CASES) {
    let a = a0, b = b0;
    const dt = 1e-4;
    for (let i = 0; i < 50000; i++) { // midpoint rule up to t = 5
      const am = a - beta * b * dt / 2, bm = b - alpha * a * dt / 2;
      a -= beta * bm * dt;
      b -= alpha * am * dt;
      if (a <= 0 || b <= 0) break;
    }
    const exact = squareLaw(a0, b0, alpha, beta, 5);
    close(exact.a, Math.max(a, 0), 1e-3 * a0, 'a');
    close(exact.b, Math.max(b, 0), 1e-3 * b0, 'b');
  }
});

test('when B is exhausted the survivors of A follow the square law', () => {
  const { a, b, tEnd } = squareLaw(1000, 600, 0.02, 0.03, 1e9);
  assert.equal(b, 0);
  close(a, Math.sqrt(1000 ** 2 - (0.03 / 0.02) * 600 ** 2), 1e-9, 'a');
  const atEnd = squareLaw(1000, 600, 0.02, 0.03, tEnd);
  close(atEnd.b, 0, 1e-9, 'b at tEnd');
  const justBefore = squareLaw(1000, 600, 0.02, 0.03, tEnd * 0.999);
  assert.ok(justBefore.b > 0 && justBefore.b < 5);
});

test('equal forces lose equally', () => {
  const { a, b } = squareLaw(800, 800, 0.04, 0.04, 12);
  close(a, b, 1e-9, 'a vs b');
  assert.ok(a > 0 && a < 800);
});

test('an empty side or a side that cannot hit is handled', () => {
  assert.deepEqual(squareLaw(0, 500, 0.1, 0.1, 4), { a: 0, b: 500, tEnd: 0 });
  const harmless = squareLaw(100, 50, 0, 0.5, 1); // A cannot hit B
  assert.equal(harmless.b, 50);
  assert.equal(harmless.a, 75);
  assert.deepEqual(squareLaw(10, 10, 0, 0, 5), { a: 10, b: 10, tEnd: Infinity });
});

test('the same seed gives the same sequence and another seed does not', () => {
  const draw = (seed) => { const r = makeRng(seed); return [r(), r(), r(), r()]; };
  assert.deepEqual(draw(42), draw(42));
  assert.notDeepEqual(draw(42), draw(43));
  assert.ok(draw(42).every((x) => x >= 0 && x < 1));
});

test('lognormal noise has mean 1', () => {
  const rng = makeRng(7);
  let sum = 0;
  const n = 100000;
  for (let i = 0; i < n; i++) sum += lognormal(rng, 0.3);
  close(sum / n, 1, 0.01, 'mean');
});
