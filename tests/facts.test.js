import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, losses, nuclearAlert } from '../app/js/engine/campaign.js';
import { aircraftTypes, deployed, arrivals, submarines, warships, alert, hold } from '../app/js/ui/facts.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'air']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const byId = Object.fromEntries(data.countries.map((c) => [c.id, c]));
function war(attacker, defender, weeks, orders, choices) {
  let state = createWar({ attacker, defender, seed: 1, choices }, data);
  for (let i = 0; i < weeks && !state.over; i++) state = playWeek(state, orders);
  return state;
}
const near = (a, b) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${a} != ${b}`);

test('the aircraft of a country go by type, with its models, and add up', () => {
  const types = aircraftTypes('JPN', { byId, air: data.air });
  assert.deepEqual(types.map(({ kind, n }) => [kind, n]).slice(0, 5), [['stealth', 47], ['heavy', 199], ['light', 85], ['radar', 24], ['tanker', 10]]);
  assert.deepEqual(types.find(({ kind }) => kind === 'radar').models, 'E-2 (20), E-767 (4)');
  const helis = types.find(({ kind }) => kind === 'heli');
  assert.equal(helis?.n ?? 0, byId.JPN.attackHelis ?? 0);
  assert.ok(types.every(({ n }) => n > 0));
});

test('a country without a breakdown has only its combat aircraft', () => {
  const id = data.countries.find((c) => c.aircraft > 0 && !data.air[c.id] && !c.attackHelis).id;
  assert.deepEqual(aircraftTypes(id, { byId, air: data.air }), [{ kind: 'light', n: byId[id].aircraft, models: '', generic: true }]);
  assert.deepEqual(aircraftTypes('VAT', { byId, air: data.air }), []);
});

test('what a side has deployed adds up to all it has left', () => {
  const state = war('RUS', 'UKR', 6);
  for (const side of ['attacker', 'defender']) {
    const now = deployed(state, side);
    const [m] = state.sides[side].members;
    near(now.front + now.coming + now.home, m.counts.soldiers + m.recruits - m.toll.soldiers);
    near(now.tanks, m.counts.tanks + m.built.tanks - m.toll.tanks);
    near(now.allAircraft, m.counts.aircraft + m.built.aircraft - m.toll.aircraft);
    assert.ok(now.aircraft >= 0 && now.aircraft <= now.allAircraft);
    assert.ok(now.ships >= 0 && now.ships <= now.allShips);
    assert.deepEqual(now.lost, losses(state, side));
  }
  // An ally counts too: Japan has the United States with it.
  const together = deployed(war('CHN', 'JPN', 3), 'defender');
  assert.ok(together.aircraft > byId.JPN.aircraft && together.coming > 0);
});

test('who is on the way and when each one arrives', () => {
  const state = war('RUS', 'UKR', 2, { attacker: { land: 1 } });
  const coming = arrivals(state, 'attacker');
  assert.ok(coming.troops.length > 0);
  for (const { id, soldiers, weeks } of coming.troops) assert.ok(byId[id] && soldiers > 0 && weeks >= 1);
  assert.ok(coming.troops.every((t, i, all) => !i || t.weeks >= all[i - 1].weeks));
  const allies = arrivals(war('CHN', 'JPN', 0), 'defender');
  assert.equal(allies.fleets[0].id, 'USA');
  assert.ok(allies.fleets[0].weeks >= 1);
});

test('the submarines of each country by what they do', () => {
  const list = submarines(war('CHN', 'JPN', 0), 'defender', byId);
  assert.deepEqual(list.map(({ id }) => id), ['JPN', 'USA']);
  const [japan, america] = list;
  assert.deepEqual([japan.conventional, japan.attack, japan.cruise, japan.ballistic], [byId.JPN.subsConv, 0, 0, 0]);
  assert.deepEqual([america.attack, america.cruise, america.ballistic], [49, 4, 14]);
  assert.equal(america.attack + america.cruise + america.ballistic, byId.USA.subsNuclear);
});

test('the warships of a side by class; those with ballistic missiles are not among them', () => {
  const state = war('CHN', 'JPN', 0);
  const ships = warships(state, 'attacker', byId);
  assert.equal(ships.carriers, byId.CHN.carriers);
  assert.equal(ships.large, byId.CHN.destroyers + byId.CHN.cruisers);
  assert.equal(ships.submarines, byId.CHN.subsNuclear - byId.CHN.subsBallistic + byId.CHN.subsConv);
  assert.equal(Object.values(ships).reduce((sum, n) => sum + n, 0), state.sides.attacker.members[0].counts.ships);
});

test('nobody holds the air or the sea before the first week, nor where nobody is', () => {
  assert.equal(hold(war('CHN', 'JPN', 0), 'defender', 'air'), null);
  const state = war('CHN', 'JPN', 2);
  assert.equal(hold(state, 'attacker', 'air'), state.airShare);
  assert.equal(hold(state, 'defender', 'sea'), 1 - state.seaShare);
  const inland = war('BOL', 'PRY', 2); // two countries without a coast
  assert.equal(hold(inland, 'attacker', 'sea'), null);
});

test('the nuclear alert follows the risk of the calculation', () => {
  assert.equal(alert(war('ESP', 'MAR', 3)).level, 'none');
  assert.equal(alert(war('CHN', 'JPN', 3)).level, 'low');
  assert.equal(alert(war('CHN', 'JPN', 3, undefined, { nuclear: false })).level, 'off');
  let state = war('RUS', 'POL', 1);
  while (!state.over && !nuclearAlert(state, 'attacker')) state = playWeek(state);
  assert.equal(alert(state).level, 'high');
  assert.equal(alert(state).risk.attacker, nuclearAlert(state, 'attacker'));
});

test('nothing breaks with the smallest countries', () => {
  for (const state of [war('TUV', 'VAT', 2), war('VAT', 'TUV', 0), war('AND', 'MCO', 1), war('USA', 'TUV', 3)]) {
    for (const side of ['attacker', 'defender']) {
      const seen = JSON.stringify([deployed(state, side), arrivals(state, side), submarines(state, side, byId), warships(state, side, byId), alert(state)]);
      assert.doesNotMatch(seen, /null|NaN/, seen);
    }
  }
});
