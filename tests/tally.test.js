import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, losses } from '../app/js/engine/campaign.js';
import { shellWeeks } from '../app/js/engine/industry.js';
import { casualties, weekly } from '../app/js/ui/tally.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const attack = { land: 1, air: 1, sea: 1, posture: 'ofensiva' };
function war(attacker, defender, weeks) {
  let state = createWar({ attacker, defender, seed: 1 }, data);
  for (let i = 0; i < weeks; i++) state = playWeek(state, { attacker: attack });
  return state;
}

test('the losses of each country add up to those of its side', () => {
  const state = war('RUS', 'POL', 6);
  for (const side of ['attacker', 'defender']) {
    const rows = casualties(state)[side];
    for (const key of ['soldiers', 'tanks', 'aircraft', 'ships']) {
      const total = rows.reduce((sum, row) => sum + row[key], 0);
      assert.ok(Math.abs(total - losses(state, side)[key]) < 1e-6, `${side} ${key}`);
    }
  }
});

test('the country at war comes first and its allies by what they have lost', () => {
  const [first, ...allies] = casualties(war('RUS', 'POL', 6)).defender;
  assert.equal(first.id, 'POL');
  assert.ok(allies.length > 5);
  for (let i = 1; i < allies.length; i++) assert.ok(allies[i - 1].soldiers >= allies[i].soldiers);
});

test('the losses of the weeks add up to the total, also for who joined late', () => {
  const state = war('RUS', 'UKR', 9);
  const weeks = weekly(state.history, 'UKR', 'soldiers');
  assert.equal(weeks.length, 9);
  assert.deepEqual([weeks[0].week, weeks.at(-1).week], [1, 9]);
  const sum = weeks.reduce((total, w) => total + w.value, 0);
  assert.ok(Math.abs(sum - losses(state, 'defender', 'UKR').soldiers) < 1e-6);
  assert.ok(weeks.every((w) => w.value >= 0));
  const late = [{ week: 0, members: {} }, { week: 1, members: {} }, { week: 2, members: { POL: { soldiers: 40 } } }];
  assert.deepEqual(weekly(late, 'POL', 'soldiers'), [{ week: 1, value: 0 }, { week: 2, value: 40 }]);
});

test('the reserve of shells starts at the weeks the model says and runs down', () => {
  assert.ok(Math.abs(shellWeeks(war('RUS', 'UKR', 0), 'attacker') - 12) < 1e-9);
  const later = war('IND', 'PAK', 12);
  assert.ok(shellWeeks(later, 'attacker') < 12);
  assert.ok(shellWeeks(later, 'attacker') >= 0);
});

test('a country without an army has no reserve of shells to speak of', () => {
  assert.equal(shellWeeks(war('USA', 'TUV', 0), 'defender'), null);
});
