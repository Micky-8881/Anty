// The balance between the great powers: nobody is invincible, industry decides
// long wars, and each country that joins counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, stepWeek, losses } from '../app/js/engine/campaign.js';
import { aiOrders } from '../app/js/engine/ai.js';
import { prospects } from '../app/js/engine/combat.js';
import { ENDINGS } from '../app/js/engine/montecarlo.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = {
  countries: load('countries'), bases: load('bases'), points: load('points'), treaties: load('treaties'),
  industry: load('industry'), sea: load('sea'), tech: load('tech'), context: load('context'),
};
// Who fights by treaty when China attacks the United States: without them it is alone.
const FRIENDS = createWar({ attacker: 'CHN', defender: 'USA' }, data).sides.defender.members.slice(1).map((m) => m.id);
const war = (attacker, defender, choices = {}, seed = 1) => createWar({ attacker, defender, seed, choices }, data);
const alone = (joined, seed) => war('CHN', 'USA', { nuclear: false, excluded: FRIENDS.filter((id) => !joined.includes(id)),
  joined: { attacker: joined, defender: [] } }, seed);
const play = (state, weeks = 200) => {
  state.lite = true;
  for (let i = 0; i < weeks && !state.over; i++) stepWeek(state, {});
  return state;
};
const each = (runs, make) => Array.from({ length: runs }, (_, i) => play(make(i + 1)));
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const member = (state, side, id) => state.sides[side].members.find((m) => m.id === id);

test('a war off the coast of China costs both of them hundreds of aircraft and dozens of ships', () => {
  const wars = each(8, (seed) => war('USA', 'CHN', { nuclear: false }, seed));
  for (const [side, id] of [['attacker', 'USA'], ['defender', 'CHN']]) {
    const lost = (key) => mean(wars.map((w) => losses(w, side, id)[key]));
    assert.ok(lost('aircraft') > 200, `${id} ${lost('aircraft')} aircraft`);
    assert.ok(lost('ships') > 15, `${id} ${lost('ships')} ships`);
  }
});

test('what an economy can bear counts by what it buys at home', () => {
  const [china, usa] = [member(alone([]), 'attacker', 'CHN'), member(alone([]), 'defender', 'USA')];
  assert.ok(china.gdp < 0.7 * usa.gdp && china.output > 1.2 * usa.output, `${china.output} ${usa.output}`);
});

test('an ally that a treaty brings from across an ocean sends a contingent; the ones the player calls, all they can', () => {
  const nato = war('CHN', 'USA');
  assert.equal(member(nato, 'defender', 'DEU').contingent, true);
  assert.equal(member(nato, 'defender', 'USA').contingent, false);
  const { navy, seaNow } = play(nato, 3).sides.defender.members.find((m) => m.id === 'FRA');
  assert.ok(seaNow <= 0.2 * navy.initial, `${seaNow} of ${navy.initial}`);
  assert.equal(member(alone(['IND']), 'attacker', 'IND').contingent, false);
  assert.equal(member(war('CHN', 'JPN'), 'defender', 'USA').contingent, false); // it has bases there
  assert.equal(member(war('RUS', 'POL'), 'defender', 'DEU').contingent, false); // next door
});

test('China replaces its ships faster than the United States', () => {
  const state = play(alone(['RUS']), 52);
  const [china, usa] = [member(state, 'attacker', 'CHN'), member(state, 'defender', 'USA')];
  assert.ok(china.built.ships > 2 * usa.built.ships, `${china.built.ships} ${usa.built.ships}`);
});

test('a dozen countries together outweigh the United States alone in the air and at sea', () => {
  const few = each(8, (seed) => alone(['RUS'], seed));
  const more = each(8, (seed) => alone(['RUS', 'PRK', 'IRN', 'IND', 'PAK', 'EGY', 'SAU', 'IDN', 'TUR', 'BRA'], seed));
  const share = (wars, key) => mean(wars.map((w) => w[key]));
  assert.ok(share(more, 'airShare') > 0.6, `${share(more, 'airShare')}`);
  assert.ok(share(more, 'seaShare') > 0.6, `${share(more, 'seaShare')}`);
  assert.ok(share(more, 'airShare') > share(few, 'airShare') + 0.1, `${share(few, 'airShare')} ${share(more, 'airShare')}`);
  assert.ok(more.every((w) => w.over.result !== 'defensor'));
});

test('the United States beats Iran in the air, but neither lands nor makes it surrender', () => {
  for (const state of each(12, (seed) => war('USA', 'IRN', {}, seed))) {
    assert.notEqual(state.over.cause, 'defensor_rendido');
    assert.equal(state.control, 0);
    assert.ok(state.airShare > 0.9, `${state.airShare}`);
  }
});

test('who runs out of will without having landed gives up', () => {
  const ends = each(10, (seed) => {
    const state = alone([], seed);
    state.week = 40;
    state.sides.attacker.morale = 45;
    state.sides.defender.morale = 95;
    return state;
  }).map((w) => `${w.over.result} ${w.over.cause}`);
  assert.ok(ends.includes('defensor renuncia'), `${ends}`);
  assert.ok(!ends.includes('alto_el_fuego sin_invasion'), `${ends}`);
  assert.ok(ENDINGS.renuncia && ENDINGS.paz_impuesta);
});

test('the computer keeps its fleet when it has no chance, and sends it when its allies change that', () => {
  const lost = war('CUB', 'USA');
  assert.ok(prospects(lost).attacker.sea < 0.05);
  assert.equal(aiOrders(lost, 'attacker').sea, 0.1);
  const even = alone(['RUS', 'IND']);
  even.week = 30; // everyone has arrived
  even.airShare = 0.1; // it went badly last week, but together they can win
  even.seaShare = 0.1;
  assert.equal(aiOrders(even, 'attacker').air, 0.9);
});

test('a fleet that crosses an ocean carries fewer troops each week', () => {
  const near = member(war('USA', 'CUB'), 'attacker', 'USA');
  const far = member(war('USA', 'IRN'), 'attacker', 'USA');
  assert.ok(near.lift > 2 * far.lift, `${near.lift} ${far.lift}`);
  // Desert Shield took to the Gulf some 540,000 soldiers in 24 weeks.
  assert.ok(far.lift > 10000 && far.lift < 45000, `${far.lift}`);
});
