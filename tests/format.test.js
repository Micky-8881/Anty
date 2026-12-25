import test from 'node:test';
import assert from 'node:assert/strict';
import { exact } from '../app/js/ui/format.js';

test('the model constants are written exactly, not rounded to one decimal', () => {
  assert.equal(exact(0.06), '0,06');
  assert.equal(exact(0.0002), '0,0002');
  assert.equal(exact(0.45), '0,45');
  assert.equal(exact(1.8), '1,8');
  assert.equal(exact(20000), '20.000');
  assert.equal(exact(104), '104');
});
