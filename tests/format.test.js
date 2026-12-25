import test from 'node:test';
import assert from 'node:assert/strict';
import { big, decimal, exact, num, pct, pct1, span, withNames } from '../app/js/ui/format.js';

test('the model constants are written exactly, not rounded to one decimal', () => {
  assert.equal(exact(0.06), '0,06');
  assert.equal(exact(0.0002), '0,0002');
  assert.equal(exact(0.45), '0,45');
  assert.equal(exact(1.8), '1,8');
  assert.equal(exact(20000), '20.000');
  assert.equal(exact(104), '104');
});

test('a time is told in months up to two years and then in years', () => {
  assert.equal(span(0.01), '1 mes');
  assert.equal(span(0.5), '6 meses');
  assert.equal(span(1.9), '23 meses');
  assert.equal(span(1.99), '2 años');
  assert.equal(span(8.44), '8,4 años');
  assert.equal(span(21.6), '22 años');
  assert.equal(span(160), 'más de 100 años');
});

test('a percentage never breaks before its sign', () => {
  assert.equal(pct(0.5), '50\u00a0%');
  assert.equal(pct1(0.0412), '4,1\u00a0%');
  assert.equal(withNames('{JPN} ocupa el 25 % del territorio.', { JPN: { name: 'Japón' } }), 'Japón ocupa el 25\u00a0% del territorio.');
  assert.equal(withNames('Tratado de Seguridad EE. UU.–Japón (art. 5)', {}), 'Tratado de Seguridad EE.\u00a0UU.–Japón (art.\u00a05)');
});

test('large figures are written in words, without decimals when they have five digits before them', () => {
  assert.equal(big(4_400_000_000_000), '4,4 billones');
  assert.equal(big(1_406_600_000), '1.406,6 millones');
  assert.equal(big(788_452_300_000), '788.452 millones');
  assert.equal(big(1_000_000), '1 millón');
  assert.equal(big(12_345), '12.345');
});

test('nothing is ever «-0»: what is left of a subtraction can be a hair below zero', () => {
  assert.deepEqual([num(-1e-12), num(-0.4), decimal(-1e-12), pct(-1e-12), pct1(-1e-12)], ['0', '0', '0', '0\u00a0%', '0\u00a0%']);
  assert.deepEqual([num(-3), decimal(-2.5), pct1(-0.021)], ['-3', '-2,5', '-2,1\u00a0%']);
});
