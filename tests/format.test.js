import test from 'node:test';
import assert from 'node:assert/strict';
import { big, exact } from '../app/js/ui/format.js';

test('the model constants are written exactly, not rounded to one decimal', () => {
  assert.equal(exact(0.06), '0,06');
  assert.equal(exact(0.0002), '0,0002');
  assert.equal(exact(0.45), '0,45');
  assert.equal(exact(1.8), '1,8');
  assert.equal(exact(20000), '20.000');
  assert.equal(exact(104), '104');
});

test('large figures are written in words, without decimals when they have five digits before them', () => {
  assert.equal(big(4_400_000_000_000), '4,4 billones');
  assert.equal(big(1_406_600_000), '1.406,6 millones');
  assert.equal(big(788_452_300_000), '788.452 millones');
  assert.equal(big(1_000_000), '1 millón');
  assert.equal(big(12_345), '12.345');
});
