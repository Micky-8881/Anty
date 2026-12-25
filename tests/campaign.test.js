import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, proposeCeasefire, askPartner, losses } from '../app/js/engine/campaign.js';
import { aiOrders } from '../app/js/engine/ai.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = { countries: load('countries'), bases: load('bases'), points: load('points'), treaties: load('treaties') };
const war = (attacker, defender, extra = {}) => createWar({ attacker, defender, seed: 1, ...extra }, data);
// The same, with industry and sea routes.
const full = { ...data, industry: load('industry'), sea: load('sea') };
const bigWar = (attacker, defender) => createWar({ attacker, defender, seed: 1 }, full);
const member = (state, side, id) => state.sides[side].members.find((m) => m.id === id);

function fight(state, weeks = 200, orders = {}) {
  for (let i = 0; i < weeks && !state.over; i++) state = playWeek(state, orders);
  return state;
}

function assertSane(value, path = 'state') {
  if (typeof value === 'number') {
    assert.ok(!Number.isNaN(value) && value >= 0, `${path}=${value}`);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) assertSane(child, `${path}.${key}`);
  }
}

test('the same country on both sides is rejected', () => {
  assert.throws(() => war('JPN', 'JPN'), { message: 'Elige dos países distintos' });
});

test('China attacks Japan: US forces are there in week 0', () => {
  const state = war('CHN', 'JPN');
  const usa = member(state, 'defender', 'USA');
  assert.equal(usa.role, 'aliado');
  assert.ok(usa.ground.theater > 10000, `ground ${usa.ground.theater}`);
  assert.ok(usa.airNow > 0 && usa.seaNow > 0);
  assert.ok(state.log.some((e) => e.week === 0 && e.text.includes('{USA}')));
});

test('a country that cannot get there does not fight', () => {
  const state = war('BOL', 'JPN');
  assert.equal(state.over.result, 'sin_alcance');
});

test('every war ends within 104 weeks without negative or missing numbers', () => {
  const pairs = [['CHN', 'JPN'], ['RUS', 'POL'], ['IND', 'PAK'], ['PRK', 'KOR'], ['CHN', 'TWN'],
    ['GRC', 'TUR'], ['ISR', 'IRN'], ['BOL', 'CHL'], ['TUV', 'USA'], ['RUS', 'UKR'], ['CHE', 'CZE']];
  for (const [a, b] of pairs) {
    for (const seed of [1, 2]) {
      const state = fight(war(a, b, { seed }));
      assert.ok(state.over, `${a}>${b} did not end`);
      assert.ok(state.week <= 104, `${a}>${b} week ${state.week}`);
      assertSane(state.sides);
      assertSane(losses(state, 'attacker'));
      assertSane(losses(state, 'defender'));
    }
  }
});

test('the United States overruns Tuvalu in a few weeks', () => {
  const state = fight(war('USA', 'TUV'));
  assert.equal(state.over.result, 'agresor');
  assert.ok(state.week <= 8, `week ${state.week}`);
});

test('a week does not change the previous state and can be replayed', () => {
  const start = war('IND', 'PAK');
  const before = JSON.stringify(start);
  const once = playWeek(start, {});
  assert.equal(JSON.stringify(start), before);
  assert.equal(once.week, 1);
  assert.equal(JSON.stringify(playWeek(start, {})), JSON.stringify(once));
});

test('the automatic mode follows the war to the same end with the same seed', () => {
  const a = fight(war('RUS', 'UKR', { seed: 9 }));
  const b = fight(war('RUS', 'UKR', { seed: 9 }));
  assert.deepEqual(a.over, b.over);
  assert.equal(a.week, b.week);
});

test('committing more troops never worsens the share of losses of the rival', () => {
  const share = (land) => {
    const orders = { attacker: { land, air: 0.8, sea: 0.8, posture: 'equilibrada' } };
    const state = fight(war('IND', 'PAK'), 8, orders);
    const a = losses(state, 'attacker').soldiers;
    const d = losses(state, 'defender').soldiers;
    return d / (a + d);
  };
  assert.ok(share(1) >= share(0.4), `${share(1)} < ${share(0.4)}`);
});

test('the computer gives valid orders', () => {
  const state = war('CHN', 'JPN');
  for (const side of ['attacker', 'defender']) {
    const orders = aiOrders(state, side);
    for (const key of ['land', 'air', 'sea']) assert.ok(orders[key] >= 0 && orders[key] <= 1, key);
    assert.ok(['ofensiva', 'equilibrada', 'defensiva'].includes(orders.posture));
  }
});

test('a ceasefire proposal shows its odds and ends the war only when accepted', () => {
  let accepted = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const state = fight(war('IND', 'PAK', { seed }), 6);
    if (state.over) continue;
    const result = proposeCeasefire(state, 'defender');
    assert.ok(result.probability > 0 && result.probability < 1);
    assert.equal(result.accepted, result.state.over?.result === 'alto_el_fuego');
    if (result.accepted) accepted++;
    assert.equal(proposeCeasefire(result.state, 'defender').accepted, false); // once a week
  }
  assert.ok(accepted > 0 && accepted < 40, `${accepted}`);
});

test('a partner that agrees sends its forces', () => {
  let joined = 0;
  for (let seed = 1; seed <= 30 && !joined; seed++) {
    const state = war('RUS', 'UKR', { seed });
    assert.equal(member(state, 'defender', 'POL').role, 'socio');
    const result = askPartner(state, 'defender', 'POL');
    assert.ok(result.probability > 0 && result.probability < 1);
    if (result.accepted) {
      joined++;
      assert.equal(member(result.state, 'defender', 'POL').role, 'aliado');
      const later = playWeek(playWeek(result.state, {}), {});
      assert.ok(member(later, 'defender', 'POL').ground.theater > 0);
    }
  }
  assert.equal(joined, 1);
});

// Realism: behaviour that a reasonable reader of the results would expect.

test('a distant ally cannot bring its whole air force or navy', () => {
  let state = war('CHN', 'JPN');
  for (let week = 0; week < 10 && !state.over; week++) {
    const usa = member(state, 'defender', 'USA');
    assert.ok(usa.airNow <= 0.5 * usa.air.pts + 1, `week ${week}: air ${usa.airNow} of ${usa.air.pts}`);
    assert.ok(usa.seaNow <= 0.6 * usa.navy.pts + 1, `week ${week}: navy ${usa.seaNow} of ${usa.navy.pts}`);
    state = playWeek(state, {});
  }
  const early = member(war('CHN', 'JPN'), 'defender', 'USA');
  assert.ok(early.airNow <= 0.2 * early.air.pts, 'only forward-based aircraft on day one');
});

test('a big country does not collapse within weeks', () => {
  for (let seed = 1; seed <= 10; seed++) {
    for (const [a, b] of [['RUS', 'UKR'], ['CHN', 'IND'], ['USA', 'IRN']]) {
      const state = fight(war(a, b, { seed }));
      const collapsed = state.over.result === 'agresor';
      assert.ok(!collapsed || state.week >= 26, `${a}>${b} seed ${seed}: won in week ${state.week}`);
    }
  }
});

test('bombing alone does not make a country surrender: at most it accepts the peace of the other', () => {
  for (let seed = 1; seed <= 10; seed++) {
    let state = war('ISR', 'IRN', { seed });
    state = fight(state, 200, { attacker: { land: 0, air: 1, sea: 1 } });
    if (state.over.result === 'agresor') assert.equal(state.over.cause, 'paz_impuesta', `seed ${seed}: ${state.over.reason}`);
    assert.equal(state.control, 0);
  }
});

test('a small force is not wiped out by the whole army of the enemy in one week', () => {
  const start = war('CHN', 'TWN');
  member(start, 'attacker', 'CHN').ground.theater = 1000;
  member(start, 'attacker', 'CHN').ground.transit = []; // no reinforcements arriving
  const after = playWeek(start, { attacker: { land: 1, air: 0.5, sea: 0.5 } });
  assert.ok(member(after, 'attacker', 'CHN').ground.theater > 500,
    `${member(after, 'attacker', 'CHN').ground.theater}`);
});

test('the computer does not invade across the sea before it controls air and sea', () => {
  const state = war('CHN', 'TWN');
  assert.equal(member(state, 'attacker', 'CHN').ground.transit.length, 0);
  assert.equal(aiOrders({ ...state, airShare: 0.3, seaShare: 0.3 }, 'attacker').land, 0);
  assert.ok(aiOrders({ ...state, airShare: 0.8, seaShare: 0.8 }, 'attacker').land > 0);
});

test('a country surrenders only after real defeats', () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const [a, b] of [['RUS', 'UKR'], ['CHN', 'IND'], ['USA', 'IRN']]) {
      const state = fight(war(a, b, { seed }));
      if (state.over.result !== 'agresor' || state.over.cause === 'paz_impuesta') continue;
      const army = member(state, 'defender', b);
      const lost = army.lost.ground / army.ground.initial;
      assert.ok(state.control >= 0.25 || lost >= 0.4,
        `${a}>${b} seed ${seed}: gave up with ${state.control.toFixed(2)} occupied and ${lost.toFixed(2)} of the army lost`);
    }
  }
});

test('the player can ask what happens if an ally stays out', () => {
  const state = war('CHN', 'JPN', { choices: { excluded: ['USA'] } });
  assert.equal(member(state, 'defender', 'USA'), undefined);
  assert.ok(state.log.some((e) => e.text.includes('{USA}') && /no entra/.test(e.text)));
});

test('the attacker keeps part of its forces at home', () => {
  let state = war('RUS', 'UKR');
  for (let week = 0; week < 30 && !state.over; week++) state = playWeek(state, { attacker: { land: 1, air: 1, sea: 1 } });
  const rus = member(state, 'attacker', 'RUS');
  const g = rus.ground;
  const abroad = g.theater + g.transit.reduce((total, t) => total + t.pts, 0);
  assert.ok(abroad <= 0.7 * (abroad + g.home + g.reserve) + 1, `${abroad} of ${abroad + g.home + g.reserve}`);
  assert.ok(rus.airNow <= 0.7 * rus.air.pts + 1, `${rus.airNow} of ${rus.air.pts}`);
});

test('no more troops cross the sea than the theater can hold', () => {
  let state = war('CHN', 'TWN');
  for (let week = 0; week < 60 && !state.over; week++) {
    state = playWeek(state, { attacker: { land: 1, air: 1, sea: 1 } });
    const g = member(state, 'attacker', 'CHN').ground;
    const there = g.theater + g.transit.reduce((total, t) => total + t.pts, 0);
    assert.ok(there <= 2 * state.frontCap + 1, `week ${state.week}: ${there} for a front of ${state.frontCap}`);
  }
});

test('an invaded country calls up its people', () => {
  let state = war('RUS', 'UKR');
  for (let week = 0; week < 12 && !state.over; week++) state = playWeek(state, {});
  const army = member(state, 'defender', 'UKR');
  const g = army.ground;
  assert.ok(g.home + g.theater + g.reserve + army.lost.ground > g.initial * 1.02);
});

test('an island that loses the sea is blockaded, a country with friendly borders is not', () => {
  const blockaded = (a, b) => {
    let state = war(a, b);
    for (let week = 0; week < 6 && !state.over; week++) state = playWeek(state, {});
    return state.log.some((e) => e.text.includes('bloquea'));
  };
  assert.equal(blockaded('CHN', 'TWN'), true);
  assert.equal(blockaded('RUS', 'UKR'), false);
});

test('a defender can pull its army back, and the attacker then advances week by week', () => {
  let state = playWeek(war('CHN', 'IND'), { defender: { land: 0 } });
  assert.equal(member(state, 'defender', 'IND').ground.theater, 0);
  assert.ok(state.control > 0 && state.control < 0.25, `control ${state.control} after one week`);
  state = fight(state, 60, { defender: { land: 0 } });
  assert.equal(state.over.result, 'agresor');
});

test('losses already suffered do not shrink when the factories add more', () => {
  let state = fight(bigWar('RUS', 'UKR'), 10);
  const before = losses(state, 'attacker');
  state = fight(state, 5, { attacker: { land: 0, air: 0, sea: 0 } });
  const after = losses(state, 'attacker');
  for (const key of Object.keys(before)) {
    assert.ok(after[key] >= before[key] - 1e-9, `${key} ${before[key]} → ${after[key]}`);
  }
});

test('history keeps the losses of each country, adding up to those of its side', () => {
  const state = fight(bigWar('CHN', 'JPN'), 20);
  const ids = (side) => state.sides[side].members.filter((m) => m.role !== 'socio').map((m) => m.id);
  let previous = {};
  for (const entry of state.history) {
    for (const side of ['attacker', 'defender']) {
      const sum = ids(side).reduce((total, id) => total + entry.members[id].soldiers, 0);
      const whole = side === 'attacker' ? entry.lostAttacker : entry.lostDefender;
      assert.ok(Math.abs(sum - whole) < 1e-6, `week ${entry.week} ${side}: ${sum} ${whole}`);
    }
    for (const [id, lost] of Object.entries(entry.members)) {
      for (const [key, value] of Object.entries(lost)) {
        assert.ok(value >= (previous[id]?.[key] ?? 0) - 1e-9, `week ${entry.week} ${id} ${key}`);
      }
    }
    previous = entry.members;
  }
});

test('convoys remember when they sailed', () => {
  const state = playWeek(bigWar('USA', 'IRN'), { attacker: { land: 1, air: 1, sea: 1 } });
  const convoys = state.sides.attacker.members.flatMap((m) => m.ground.transit);
  assert.ok(convoys.length > 0);
  for (const convoy of convoys) assert.ok(convoy.left <= state.week && convoy.left < convoy.arrives, JSON.stringify(convoy));
});

test('the thousand-war runs can leave the history out', () => {
  const state = bigWar('CHN', 'JPN');
  state.lite = true;
  const next = playWeek(state);
  assert.equal(next.week, 1);
  assert.equal(next.history.length, state.history.length);
});
