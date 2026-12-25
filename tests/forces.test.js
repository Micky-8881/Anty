import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PARAMS } from '../app/js/engine/params.js';
import { medianSpendPerSoldier, qualityFactor, forcePool } from '../app/js/engine/forces.js';

const countries = JSON.parse(readFileSync(new URL('../app/data/countries.json', import.meta.url), 'utf8'));
const byId = Object.fromEntries(countries.map((c) => [c.id, c]));
const nothing = { milex: null, active: null, reserve: null, paramilitary: null, tanks: null,
  aircraft: null, attackHelis: null, carriers: null, amphib: null, cruisers: null,
  destroyers: null, frigates: null, corvettes: null, subsNuclear: null, subsConv: null, nukes: null };

test('median spend per soldier uses only countries that have both figures', () => {
  const sample = [
    { milex: 100, active: 1000, prices: 1 },   // 100 000 per soldier
    { milex: 300, active: 1000, prices: 1 },   // 300 000
    { milex: 200, active: 1000, prices: 1 },   // 200 000
    { milex: null, active: 5 },
    { milex: 9, active: null },
    { milex: 9, active: 0 },
  ];
  assert.equal(medianSpendPerSoldier(sample), 200000);
});

test('quality is 1 at the median, bounded at both ends and 1 without data', () => {
  assert.equal(qualityFactor({ milex: 200, active: 1000, prices: 1 }, 200000), 1);
  assert.equal(qualityFactor({ milex: 1e9, active: 1000 }, 200000), 1.6);
  assert.equal(qualityFactor({ milex: 1e-9, active: 1000 }, 200000), 0.6);
  assert.equal(qualityFactor({ milex: null, active: 1000 }, 200000), 1);
  assert.equal(qualityFactor({ milex: 100, active: 0 }, 200000), 1);
});

test('what a country spends counts by what it buys there, not by the market exchange rate', () => {
  const at = (prices) => qualityFactor({ milex: 100, active: 1000, prices }, 200000);
  assert.equal(at(0.5), 1); // half the money, and everything costs half
  assert.ok(at(1) < 1);
  assert.equal(at(null), at(PARAMS.pricesUnknown.value)); // no figure: the middle country of the world
  const quality = (id) => qualityFactor(byId[id], medianSpendPerSoldier(countries));
  assert.ok(quality('USA') < PARAMS.qualityMax.value, `${quality('USA')}`);
  assert.ok(quality('USA') / quality('CHN') < 1.2, `${quality('USA')} ${quality('CHN')}`);
});

test('a country without data gives zeros, never NaN, and reports it knows nothing', () => {
  const pool = forcePool(nothing, 30000);
  for (const key of ['ground', 'reserve', 'air', 'navy', 'lift']) assert.equal(pool[key], 0, key);
  assert.equal(pool.quality, 1);
  assert.equal(pool.known, 0);
});

test('adding tanks never lowers ground strength', () => {
  const base = { ...nothing, active: 100000, milex: 3000, tanks: 0 };
  let last = -1;
  for (const tanks of [0, 1, 100, 5000]) {
    const { ground } = forcePool({ ...base, tanks }, 30000);
    assert.ok(ground > last, `tanks=${tanks}`);
    last = ground;
  }
});

test('submarines with ballistic missiles do not fight: they add nothing to the strength at sea', () => {
  const navy = (country) => forcePool({ ...nothing, ...country }, 30000).navy;
  assert.ok(navy({ subsNuclear: 4 }) > 0);
  assert.equal(navy({ subsNuclear: 10, subsBallistic: 6, subsCruise: 1 }), navy({ subsNuclear: 4 }));
  assert.equal(navy({ subsNuclear: 3, subsBallistic: 3 }), 0);
});

test('every real country gives finite, non-negative strengths', () => {
  const median = medianSpendPerSoldier(countries);
  assert.ok(median > 5000 && median < 200000, `median=${median}`);
  for (const country of countries) {
    const pool = forcePool(country, median);
    for (const [key, value] of Object.entries(pool)) {
      assert.ok(Number.isFinite(value) && value >= 0, `${country.id}.${key}=${value}`);
    }
  }
  const pool = (id) => forcePool(byId[id], median);
  assert.ok(pool('USA').air > pool('JPN').air);
  assert.ok(pool('CHN').ground > pool('JPN').ground);
  assert.ok(pool('USA').navy > pool('TWN').navy);
  assert.equal(pool('TUV').known, 0);
  assert.equal(pool('USA').known, 1);
});

test('every constant of the model has a value and a Spanish label', () => {
  for (const [name, entry] of Object.entries(PARAMS)) {
    assert.ok(Number.isFinite(entry.value), name);
    assert.ok(typeof entry.label === 'string' && entry.label.length > 8, name);
  }
});
