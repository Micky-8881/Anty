import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, losses } from '../app/js/engine/campaign.js';
import { shellWeeks } from '../app/js/engine/industry.js';
import { casualties, weekly } from '../app/js/engine/tally.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const attack = { land: 1, air: 1, sea: 1, posture: 'ofensiva' };
function war(attacker, defender, weeks) {
  let state = createWar({ attacker, defender, seed: 1 }, data);
  for (let i = 0; i < weeks; i++) state = playWeek(state, { attacker: attack });
  return state;
}

test('the losses of each country are whole numbers that add up to those of its side', () => {
  // By week 4 Japan has lost 3.6 ships and the United States 5.7: 9 in all, not 4 + 6.
  for (const state of [war('RUS', 'POL', 6), war('CHN', 'JPN', 4), war('RUS', 'POL', 0)]) {
    for (const side of ['attacker', 'defender']) {
      const rows = casualties(state)[side];
      for (const key of ['soldiers', 'tanks', 'aircraft', 'ships']) {
        const where = `${state.attacker}>${state.defender} ${side} ${key}`;
        for (const row of rows) {
          assert.ok(Number.isInteger(row[key]), `${where} ${row.id} ${row[key]}`);
          assert.ok(Math.abs(row[key] - losses(state, side, row.id)[key]) < 1, `${where} ${row.id}`);
        }
        assert.equal(rows.reduce((sum, row) => sum + row[key], 0), Math.round(losses(state, side)[key]), where);
      }
    }
  }
});

test('submarines with ballistic missiles are never among the ships at risk', () => {
  const classes = ['carriers', 'amphib', 'cruisers', 'destroyers', 'frigates', 'corvettes', 'subsNuclear', 'subsConv'];
  for (const [attacker, defender] of [['GBR', 'RUS'], ['FRA', 'IND'], ['CHN', 'USA']]) {
    const { sides } = war(attacker, defender, 0);
    for (const [member] of [sides.attacker.members, sides.defender.members]) {
      const c = data.countries.find(({ id }) => id === member.id);
      assert.ok(c.subsBallistic > 0);
      assert.equal(member.counts.ships, classes.reduce((sum, key) => sum + c[key], 0) - c.subsBallistic, member.id);
    }
  }
});

test('the country at war comes first and its allies by what they have lost', () => {
  const [first, ...allies] = casualties(war('RUS', 'POL', 6)).defender;
  assert.equal(first.id, 'POL');
  assert.ok(allies.length > 5);
  for (let i = 1; i < allies.length; i++) assert.ok(allies[i - 1].troops >= allies[i].troops);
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
  assert.ok(later.sides.attacker.shells < later.sides.attacker.shellsStart);
  assert.ok(shellWeeks(later, 'attacker') >= 0);
});

test('a country without an army has no reserve of shells to speak of', () => {
  assert.equal(shellWeeks(war('USA', 'TUV', 0), 'defender'), null);
});
