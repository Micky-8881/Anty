import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, cloneState } from '../app/js/engine/campaign.js';
import { garrison } from '../app/js/engine/occupation.js';
import { strength } from '../app/js/engine/tally.js';
import { fighting } from '../app/js/engine/roster.js';
import { R } from '../app/js/engine/params.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const start = (attacker, defender, seed = 1) => createWar({ attacker, defender, seed }, data);
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
// A war as it stands, with so much of the country occupied.
const held = (state, control) => Object.assign(cloneState(state), { control });
const ashore = (state) => fighting(state.sides.attacker).reduce((sum, m) => sum + strength(m).front, 0);

test('occupied land takes twenty soldiers for every thousand people who live there', () => {
  const state = held(start('RUS', 'UKR'), 0.1);
  const { people, needed, soldiers, part } = garrison(state);
  const { pop } = state.sides.defender.members[0];
  near(people, 0.1 * pop, 1);
  near(needed, (0.1 * pop * R.garrisonPer1000) / 1000, 1);
  near(soldiers, Math.min(needed, R.garrisonMax * ashore(state)), 1);
  near(part, soldiers / ashore(state));
});

test('without occupied land, or without troops on it, there is no garrison', () => {
  assert.deepEqual(garrison(start('RUS', 'UKR')), { people: 0, needed: 0, soldiers: 0, part: 0 });
  const nobody = held(start('CHN', 'JPN'), 0.2);
  assert.equal(garrison(nobody).part, 0);
  assert.ok(garrison(nobody).needed > 0);
});

test('a populous country ties up no more than a part of the invaders', () => {
  const state = held(start('CHN', 'IND'), 0.3);
  assert.equal(garrison(state).part, R.garrisonMax);
  assert.ok(garrison(state).needed > garrison(state).soldiers);
});

test('who keeps watch does not fight: the same war advances less with more people to watch', () => {
  // A small army in an open country, so that no front is full.
  const base = held(start('ERI', 'ETH'), 0.1);
  const crowded = cloneState(base);
  const empty = cloneState(base);
  empty.sides.defender.members[0].pop = 0;
  const orders = { attacker: { land: 1, air: 1, sea: 1, posture: 'ofensiva' } };
  const [with1, without] = [playWeek(crowded, orders), playWeek(empty, orders)];
  assert.ok(garrison(base).part > 0.1, `${garrison(base).part}`);
  assert.ok(with1.control < without.control, `${with1.control} ${without.control}`);
});

test('each week says how many soldiers were called up and how many left for the front', () => {
  const before = start('RUS', 'POL');
  const [russia] = before.sides.attacker.members;
  assert.equal(russia.ground.called, 0);
  const after = playWeek(before);
  const [member] = after.sides.attacker.members;
  near(member.ground.called, Math.min(russia.ground.reserve, russia.ground.reserve0 * R.reservePerWeek), 1e-6);
  assert.ok(member.ground.sent > 0);
  near(member.ground.before, russia.ground.theater, 1e-6);
  // The invaded country calls up recruits besides its reserves.
  const poland = after.sides.defender.members[0];
  assert.ok(poland.ground.called > before.sides.defender.members[0].ground.reserve0 * R.reservePerWeek);
  // It is the count of that week, not a running total.
  let late = after;
  for (let i = 0; i < 14 && !late.over; i++) late = playWeek(late);
  assert.ok(late.sides.attacker.members[0].ground.called < member.ground.called);
});
