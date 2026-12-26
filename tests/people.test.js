// The people and the planet of a campaign.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, stepWeek } from '../app/js/engine/campaign.js';
import { budget, createRealm, limits, prize, settle, wait, warConfig } from '../app/js/engine/realm.js';
import { emptied, killed, living, miss } from '../app/js/engine/people.js';
import { emissions } from '../app/js/engine/planet.js';
import { soldiers, worldOf } from '../app/js/engine/world.js';
import { dead } from '../app/js/engine/tally.js';
import { R } from '../app/js/engine/params.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech', 'context', 'climate']
  .map((name) => [name, load(name)]));
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const real = (id) => data.countries.find((c) => c.id === id);
const start = (you = 'PER', { tech = {}, extra = {}, ...more } = {}) => {
  const realm = createRealm({ you }, data);
  return { ...realm, tech: { ...realm.tech, ...tech }, extra: { ...realm.extra, ...extra }, ...more };
};
const war = (realm, target) => createWar(warConfig(realm, target, data), worldOf(data, realm));
const row = (realm, id = realm.you) => worldOf(data, realm).countries.find((c) => c.id === id);

test('the dead of a war are missing in each country afterwards', () => {
  const realm = start('PER');
  let state = war(realm, 'ECU');
  while (!state.over && state.week < 40) state = playWeek(state);
  Object.assign(state, { over: state.over ?? { result: 'alto_el_fuego', cause: 'x', reason: 'Fin.' }, peace: null });
  const after = settle(realm, state, data);
  for (const side of ['attacker', 'defender']) {
    const [member] = state.sides[side].members;
    const { troops, civilians } = dead(member.toll);
    assert.ok(troops > 0);
    assert.equal(after.gone[member.id], troops + civilians);
    near(row(after, member.id).pop, real(member.id).pop - troops - civilians, 1e-6);
  }
});

test('nobody loses more people than it has', () => {
  const realm = start('PER');
  miss(realm, real('ECU'), 1e12);
  assert.equal(realm.gone.ECU, real('ECU').pop);
  assert.equal(row(realm, 'ECU').pop, 0);
  const member = { toll: { soldiers: 1e9, sailors: 0, airmen: 0, civilians: 1e9 }, pop: 1000 };
  assert.equal(killed(member), 1000);
  assert.equal(living(member), 0);
  assert.ok(emptied(member));
  // An empty country stays empty.
  assert.equal(wait(realm, 520, data).gone.ECU, real('ECU').pop);
});

test('a country without its people has less money, fewer soldiers and fewer recruits', () => {
  const [plain, hurt] = [start('PER'), start('PER', { gone: { PER: 0.3 * real('PER').pop } })];
  near(budget(hurt, data).own, 0.7 * budget(plain, data).own);
  near(soldiers(hurt, data), 0.7 * soldiers(plain, data), 1e-4);
  assert.ok(limits(hurt, data).recruit < limits(plain, data).recruit);
  near(row(hurt).gdp, 0.7 * row(plain).gdp);
  near(prize({ ...plain, gone: { ECU: 0.5 * real('ECU').pop } }, 'ECU', data).people, 0.5 * real('ECU').pop);
});

test('the people that are missing are born again with the years', () => {
  const realm = start('PER', { gone: { ECU: 1e6 } });
  const later = wait(realm, 52, data);
  near(1e6 - later.gone.ECU, R.popGrowth * (real('ECU').pop - 1e6), 0.01);
  assert.equal(wait(realm, 52 * 20, data).gone.ECU, undefined);
});

test('a country that loses a quarter of its people cannot go on with the war', () => {
  const state = structuredClone(war(start('PER'), 'ECU'));
  const [member] = state.sides.defender.members;
  member.toll.civilians = (R.peopleLimit * member.pop) / R.civilKilled;
  stepWeek(state);
  assert.equal(state.over.cause, 'defensor_sin_gente');
  assert.equal(state.over.result, 'agresor');
});

test('medicine saves some of the wounded', () => {
  const toll = { soldiers: 40_000, sailors: 0, airmen: 0, civilians: 8000 };
  const [plain, cured] = [0, 2].map((medicine) => {
    const realm = start('PER', { tech: { medicine } });
    const state = structuredClone(war(realm, 'ECU'));
    state.sides.attacker.members[0].toll = { ...state.sides.attacker.members[0].toll, ...toll };
    Object.assign(state, { week: 13, over: { result: 'alto_el_fuego', cause: 'x', reason: 'Fin.' } });
    return settle(realm, state, data).gone.PER;
  });
  near(cured, plain * (1 - 2 * R.techCure), 0.001);
});

// ---------------------------------------------------------------- planet

test('a campaign that starts emits what the data says', () => {
  const { known, own, before, world, start: first, cut } = emissions(start('PER'), data);
  assert.ok(known);
  near(own, data.climate.co2.PER);
  near(before, own);
  near(world, data.climate.world);
  near(first, data.climate.world);
  assert.equal(cut, 0);
});

test('the more the civil industry advances, the less the country pollutes', () => {
  const at = (more) => emissions(start('PER', more), data).own;
  const figures = [{}, { civil: 10_000 }, { civil: 40_000 }, { civil: 40_000, tech: { clean: 1 } }, { civil: 40_000, tech: { clean: 2 } }, { civil: 40_000, tech: { clean: 3 } }].map(at);
  for (let i = 1; i < figures.length; i++) assert.ok(figures[i] < figures[i - 1], figures.join(' > '));
  assert.ok(figures.at(-1) < 0.1 * figures[0] && figures.at(-1) > 0);
});

test('the others copy some of the clean energy, and the planet is cleaner', () => {
  const { world, start: first } = emissions(start('PER', { tech: { clean: 3 } }), data);
  near(world / first, 1 - R.cleanSpread * R.clean3, 0.01);
});

test('what is conquered counts in the emissions of the empire, and the world stays the same', () => {
  const lands = { ECU: { share: 0.5, loose: 0, grown: 1 } };
  const { own, world } = emissions(start('PER', { lands }), data);
  near(own, data.climate.co2.PER + 0.5 * data.climate.co2.ECU);
  near(world, data.climate.world);
});

test('clean energy and robots make the civil industry earn more', () => {
  const civil = (tech) => budget(start('PER', { civil: 1000, tech }), data).civil;
  assert.equal(civil({}), 1000 * R.civilTake);
  near(civil({ clean: 2 }), 1000 * R.civilTake * (1 + 2 * R.cleanCivil));
  near(civil({ industry: 1 }), 1000 * R.civilTake * (1 + R.techCivil));
});

test('without a figure of its emissions nothing is made up', () => {
  assert.equal(emissions(start('SRB'), data).known, false);
  assert.equal(emissions(start('PER'), { ...data, climate: undefined }).known, false);
});
