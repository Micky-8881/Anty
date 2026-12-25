import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { productionRate, surge, damage, yards, replacement, weeklyOutput } from '../app/js/engine/industry.js';
import { createWar, playWeek, losses } from '../app/js/engine/campaign.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = {
  countries: load('countries'), bases: load('bases'), points: load('points'), treaties: load('treaties'),
  industry: load('industry'), sea: load('sea'),
};
const byId = Object.fromEntries(data.countries.map((c) => [c.id, c]));
const { industry, ...noIndustry } = data;
const war = (attacker, defender, extra = {}, from = data) => createWar({ attacker, defender, seed: 1, ...extra }, from);
const near = (a, b, tolerance = 1e-9) => Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));
const members = (state) => ['attacker', 'defender'].flatMap((side) => state.sides[side].members.map((m) => [side, m]));

function run(state, weeks, orders = {}) {
  for (let i = 0; i < weeks && !state.over; i++) state = playWeek(state, orders);
  return state;
}

test('a published rate is used as it is', () => {
  const rate = productionRate(byId.USA, industry.USA, 1e6);
  assert.equal(rate.tanks.perYear, 109);
  assert.equal(rate.tanks.basis, 'published');
});

test('without a published figure, a producer renews its inventory every 30 years', () => {
  const rate = productionRate(byId.DEU, industry.DEU, 1e5);
  assert.ok(near(rate.tanks.perYear, byId.DEU.tanks / 30));
  assert.equal(rate.tanks.basis, 'renewal');
});

test('the submarines with ballistic missiles that a country builds do not join the fight', () => {
  const { ships } = industry.RUS;
  assert.ok(ships.subsBallistic > 0 && ships.subsNuclear > 0);
  const { perYear, points } = productionRate(byId.RUS, industry.RUS, 1e6).ships;
  const { subsBallistic, ...others } = ships;
  const without = productionRate(byId.RUS, { ...industry.RUS, ships: others }, 1e6).ships;
  assert.deepEqual([perYear, points], [without.perYear, without.points]);
  assert.ok(near(perYear, Object.values(others).reduce((sum, n) => sum + n, 0)));
});

test('a country that builds no tanks gets none', () => {
  const rate = productionRate(byId.FRA, industry.FRA, 1e5);
  assert.equal(rate.tanks.perYear, 0);
  assert.equal(rate.tanks.basis, 'none');
});

test('ships come from the commissioning average, weighted like the fleet', () => {
  const rate = productionRate(byId.CHN, industry.CHN, 1e6);
  assert.ok(near(rate.ships.perYear, 0.8 + 0.2 + 3.4 + 2.0 + 1.8));
  assert.ok(near(rate.ships.points, 0.8 * 0.5 + 0.2 * 8 + 3.4 * 3 + 2.0 * 2 + 1.8 * 1));
});

test('without data, nothing is built', () => {
  const rate = productionRate(byId.TUV, undefined, 0);
  for (const kind of ['tanks', 'aircraft', 'ships', 'shells']) assert.equal(rate[kind].perYear, 0, kind);
});

test('shells without a published figure cover the share the factories allow', () => {
  const row = industry.DEU;
  const share = Math.min(1, row.mva / (10 * byId.DEU.milex * 1e6));
  const rate = productionRate(byId.DEU, row, 1000);
  assert.ok(near(rate.shells.perYear, share * 0.1 * 1000 * 52), `${rate.shells.perYear}`);
  assert.equal(rate.shells.basis, 'share');
});

test('mobilisation raises a peace rate over a year, not a wartime one', () => {
  assert.equal(surge('shells', 0, 1, false), 1);
  assert.equal(surge('shells', 52, 1, false), 3);
  assert.equal(surge('shells', 104, 1, false), 3);
  assert.equal(surge('tanks', 26, 1, false), 1.5);
  assert.equal(surge('aircraft', 52, 0.5, false), 1.25);
  assert.equal(surge('ships', 52, 1, false), 3);
  assert.equal(surge('ships', 52, 0, false), 1);
  assert.equal(surge('shells', 52, 1, true), 1);
});

test('only the countries with big civil shipyards build warships faster in a war', () => {
  assert.equal(yards(industry.CHN), 1);
  assert.equal(yards(industry.USA), 0.04);
  assert.equal(yards(undefined), 0);
  const speed = (id) => surge('ships', 52, yards(industry[id]), false);
  assert.ok(speed('CHN') > 2.5 * speed('USA'), `${speed('CHN')} ${speed('USA')}`);
});

test('how long a country needs to have again what it lost goes by what it builds now', () => {
  const state = run(war('USA', 'CHN'), 20);
  const usa = state.sides.attacker.members[0];
  const { aircraft, ships } = replacement(state, 'attacker', usa);
  const pace = weeklyOutput(state, 'attacker', usa);
  assert.ok(near(aircraft.years, (usa.toll.aircraft - usa.built.aircraft) / (52 * pace.aircraft)), JSON.stringify(aircraft));
  assert.ok(near(ships.years, (usa.toll.ships - usa.built.ships) / (52 * pace.ships)), JSON.stringify(ships));
  // Nothing left to replace; it does not build them; nobody knows.
  const alike = (toll, built, rate) => replacement(state, 'attacker', { ...usa, toll: { ...usa.toll, aircraft: toll },
    built: { ...usa.built, aircraft: built }, rates: { ...usa.rates, aircraft: rate } }).aircraft.years;
  assert.equal(alike(3, 5, usa.rates.aircraft), 0);
  assert.equal(alike(3, 0, { perYear: 0, basis: 'none' }), Infinity);
  assert.equal(alike(3, 0, { perYear: 0, basis: 'unknown' }), null);
});

test('for the same losses China has its ships again several times sooner than the United States', () => {
  const state = run(war('USA', 'CHN'), 52);
  const [usa, china] = [state.sides.attacker.members[0], state.sides.defender.members[0]];
  const after = (side, member) => replacement(state, side, { ...member, toll: { ...member.toll, ships: 50 }, built: { ...member.built, ships: 0 } }).ships.years;
  assert.ok(after('attacker', usa) > 3 * after('defender', china), `${after('attacker', usa)} ${after('defender', china)}`);
});

test('occupied land produces nothing', () => {
  const state = war('RUS', 'UKR');
  state.control = 0.4;
  state.airShare = 0.5;
  state.sides.attacker.sanctions = false;
  assert.ok(near(damage(state, 'defender', state.sides.defender.members[0]), 0.6));
});

test('factories add aircraft and every force is accounted for', () => {
  const state = run(war('CHN', 'TWN'), 20);
  const china = state.sides.attacker.members[0];
  assert.ok(china.built.aircraft > 0, `${china.built.aircraft}`);
  for (const [, m] of members(state)) {
    const ground = m.ground.home + m.ground.theater + m.ground.reserve
      + m.ground.transit.reduce((sum, t) => sum + t.pts, 0);
    assert.ok(near(ground, m.ground.initial + m.added.ground - m.lost.ground, 1e-6), `${m.id} ground`);
    assert.ok(near(m.air.pts, m.air.initial + m.added.air - m.lost.air, 1e-6), `${m.id} air`);
    assert.ok(near(m.navy.pts, m.navy.initial + m.added.navy - m.lost.navy, 1e-6), `${m.id} navy`);
  }
});

test('without industry data no equipment is built and ammunition does not run short', () => {
  const state = run(war('CHN', 'TWN', {}, noIndustry), 10);
  for (const [, m] of members(state)) {
    assert.equal(m.built.aircraft + m.built.tanks + m.built.ships, 0);
    assert.equal(m.added.air + m.added.navy, 0);
  }
  assert.equal(state.sides.attacker.supply, 1);
});

test('a side without ammunition fights at 60 %', () => {
  const state = war('RUS', 'UKR');
  for (const [, m] of members(state)) m.rates.shells.perYear = 0;
  state.sides.attacker.shells = 0;
  const next = playWeek(state);
  assert.equal(next.sides.attacker.supply, 0.6);
});

test('ammunition is spent in combat and made every week', () => {
  const state = war('RUS', 'UKR');
  assert.ok(state.sides.defender.shells > 0);
  assert.equal(state.sides.defender.shells, state.sides.defender.shellsStart);
  const next = playWeek(state);
  assert.ok(next.sides.defender.shells !== state.sides.defender.shells);
  assert.ok(next.sides.defender.supply > 0.6 && next.sides.defender.supply <= 1);
});

test('partners send part of their ammunition', () => {
  const noContact = { attacker: { land: 0 } };
  const socios = war('RUS', 'UKR').sides.defender.members.filter((m) => m.role === 'socio').map((m) => m.id);
  assert.ok(socios.length > 0);
  const helped = run(war('RUS', 'UKR'), 2, noContact).sides.defender;
  const alone = run(war('RUS', 'UKR', { choices: { excluded: socios } }), 2, noContact).sides.defender;
  assert.ok(helped.shells - helped.shellsStart > alone.shells - alone.shellsStart);
});

test('losses never exceed what a country had plus what it built', () => {
  for (const [a, d] of [['RUS', 'UKR'], ['IND', 'PAK'], ['USA', 'IRN'], ['CHN', 'TWN']]) {
    const state = run(war(a, d), 104);
    for (const side of ['attacker', 'defender']) {
      const total = { soldiers: 0, tanks: 0, aircraft: 0, ships: 0 };
      for (const m of state.sides[side].members) {
        const lost = losses(state, side, m.id);
        assert.ok(lost.tanks <= m.counts.tanks + m.built.tanks + 1e-6, `${m.id} tanks`);
        assert.ok(lost.aircraft <= m.counts.aircraft + m.built.aircraft + 1e-6, `${m.id} aircraft`);
        assert.ok(lost.ships <= m.counts.ships + m.built.ships + 1e-6, `${m.id} ships`);
        assert.ok(lost.soldiers <= m.counts.soldiers + m.recruits + 1e-6, `${m.id} soldiers`);
        for (const key of Object.keys(total)) total[key] += lost[key];
      }
      const whole = losses(state, side);
      for (const key of Object.keys(total)) assert.ok(near(total[key], whole[key], 1e-9), `${side} ${key}`);
    }
  }
});

test('playing a week leaves the previous production untouched', () => {
  const state = war('CHN', 'TWN');
  const before = JSON.stringify(state.sides);
  playWeek(state);
  assert.equal(JSON.stringify(state.sides), before);
});
