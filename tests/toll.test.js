import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, cloneState, losses, STATE_VERSION } from '../app/js/engine/campaign.js';
import { simulate } from '../app/js/engine/montecarlo.js';
import { casualties, dead, population } from '../app/js/engine/tally.js';
import { KINDS, techFactor, techIndex, techLevels } from '../app/js/engine/technology.js';
import { options } from '../app/js/engine/statecraft.js';
import { R } from '../app/js/engine/params.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const attack = { land: 1, air: 1, sea: 1, posture: 'ofensiva' };
const idle = { land: 0, air: 0, sea: 0 };
const start = (attacker, defender, seed = 1) => createWar({ attacker, defender, seed }, data);
function war(attacker, defender, weeks, orders = { attacker: attack }) {
  let state = start(attacker, defender);
  for (let i = 0; i < weeks; i++) state = playWeek(state, orders);
  return state;
}
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);

test('who attacks hits first: its rival loses more that week than with no surprise', () => {
  const first = war('RUS', 'POL', 1);
  assert.equal(first.struck, 1);
  // The same week of the same war, with the first strike already given.
  const used = start('RUS', 'POL');
  used.struck = 0;
  const plain = playWeek(used, { attacker: attack });
  for (const kind of ['aircraft', 'ships', 'soldiers']) {
    assert.ok(losses(first, 'defender')[kind] > 1.2 * losses(plain, 'defender')[kind], kind);
    assert.ok(losses(first, 'attacker')[kind] < losses(plain, 'attacker')[kind], kind);
  }
});

test('the first strike is only once, and waits for the first fight', () => {
  let state = war('RUS', 'POL', 2, { attacker: idle, defender: idle });
  assert.equal(state.struck, null);
  state = playWeek(state, { attacker: attack });
  assert.equal(state.struck, 3);
  state = playWeek(state, { attacker: attack });
  assert.equal(state.struck, 3);
  const told = state.log.filter((e) => e.text.includes('primer golpe'));
  assert.deepEqual(told.map((e) => e.week), [3]);
  assert.ok(told[0].text.startsWith('{RUS} da el primer golpe'), told[0].text);
  // What it cost its rival is in the log, with whole numbers.
  assert.match(told[0].text, /\d/);
});

test('crews and aviators count as military casualties', () => {
  const state = war('CHN', 'JPN', 6);
  for (const side of ['attacker', 'defender']) {
    const all = losses(state, side);
    near(all.airmen, R.airmenLost * all.aircraft);
    near(all.troops, all.soldiers + all.airmen + all.sailors);
    assert.ok(all.ships > 0 && all.sailors > 20 * all.ships && all.sailors < 400 * all.ships, `${all.sailors} / ${all.ships}`);
    for (const row of casualties(state)[side]) {
      assert.equal(row.troops, row.soldiers + row.sailors + row.airmen, row.id);
      assert.ok([row.sailors, row.airmen, row.civilians].every(Number.isInteger));
    }
  }
});

test('the dead are a part of the casualties, a larger one at sea and in the air', () => {
  assert.deepEqual(dead({ soldiers: 1000, sailors: 100, airmen: 10, civilians: 400 }), { troops: 316, civilians: 100 });
});

test('the people of a country in reach suffer; those of one far away do not', () => {
  const far = war('USA', 'IRN', 8);
  assert.equal(losses(far, 'attacker').civilians, 0);
  assert.ok(losses(far, 'defender').civilians > 0);
  const close = war('IND', 'PAK', 8);
  assert.ok(losses(close, 'attacker').civilians > 0);
  // No fighting, no harm.
  assert.equal(losses(war('IND', 'PAK', 3, { attacker: idle, defender: idle }), 'defender').civilians, 0);
});

test('the harm to civilians is of the size the United Nations counted in Ukraine', () => {
  // 14,656 killed and injured in 2025, 282 a week: a verified minimum.
  const weeks = [];
  for (let seed = 1; seed <= 20; seed++) {
    let state = start('RUS', 'UKR', seed);
    for (let i = 0; i < 26 && !state.over; i++) state = playWeek(state);
    weeks.push(losses(state, 'defender').civilians / state.week);
  }
  const mean = weeks.reduce((a, b) => a + b) / weeks.length;
  assert.ok(mean > 200 && mean < 400, String(mean));
});

test('civilians killed or injured do not decide the war', () => {
  const plain = war('RUS', 'POL', 5);
  const other = start('RUS', 'POL');
  other.sides.defender.members[0].toll.civilians = 1e6;
  let state = other;
  for (let i = 0; i < 5; i++) state = playWeek(state, { attacker: attack });
  assert.equal(state.sides.defender.morale, plain.sides.defender.morale);
  assert.equal(state.control, plain.control);
});

test('people under occupation and displaced follow the front', () => {
  const state = start('RUS', 'UKR');
  const { pop } = data.countries.find((c) => c.id === 'UKR');
  assert.deepEqual(population(state), { pop, occupied: 0, displaced: 0 });
  state.control = 0.1;
  state.deepest = 0.25;
  const people = population(state);
  near(people.occupied, 0.1 * pop);
  near(people.displaced, 0.3 * pop); // about a third of Ukraine left home in 2022
  state.deepest = 0.9;
  near(population(state).displaced, 0.5 * pop);
  // The deepest the front has been is kept when it goes back.
  const moved = war('RUS', 'UKR', 10);
  assert.equal(moved.deepest, Math.max(...moved.history.map((h) => h.control)));
});

test('many civilians harmed make sanctions and a condemnation easier', () => {
  const state = war('IND', 'PAK', 1);
  const odds = (s) => {
    const list = options(s, 'defender', data);
    return [list.find((o) => o.kind === 'sanciones' && o.target === 'BRA').probability,
      list.find((o) => o.kind === 'asamblea').probability];
  };
  const [sanction, assembly] = odds(state);
  const harmed = cloneState(state);
  harmed.sides.defender.members[0].toll.civilians = R.outcryFrom;
  const [more, louder] = odds(harmed);
  near(more, sanction + R.outcry);
  near(louder, Math.min(0.9, assembly + R.outcry));
});

test('technology is measured with what is published and is neutral without it', () => {
  assert.equal(techIndex(undefined), null);
  assert.equal(techIndex({ patents: [6936, 2024, 'x'] }), null); // needs the spending on research
  assert.equal(techFactor(undefined), 1);
  const at = (id) => techFactor(data.tech[id], data.industry[id]?.makes);
  assert.ok(at('KOR') > at('RUS') && at('USA') > at('IRN') && at('CHN') > at('IND'));
  for (const id of Object.keys(data.tech)) assert.ok(at(id) >= 0.9 && at(id) <= 1.1, `${id} ${at(id)}`);
  const kor = data.tech.KOR;
  near(techLevels(kor).civil, (Math.min(1, kor.rd[0] / 5) + Math.log10(kor.patents[0]) / 6.5 + Math.log10(kor.hitech[0]) / 12) / 3);
});

test('the weapons a country makes itself raise its level and never lower it', () => {
  const at = (id) => techLevels(data.tech[id], data.industry[id]?.makes);
  assert.equal(KINDS.length, 13);
  for (const id of ['USA', 'CHN', 'RUS']) assert.equal(at(id).arms, 1, id);
  near(at('RUS').index, (at('RUS').civil + 1) / 2);
  near(at('FRA').arms, 9 / 13);
  // One that buys its weapons keeps the level of its laboratories.
  assert.equal(at('CHE').arms, 0);
  near(at('CHE').index, at('CHE').civil);
  // What North Korea makes is known, but not what it spends on research.
  assert.ok(at('PRK').arms > 0.4);
  assert.equal(at('PRK').index, null);
  const rank = Object.keys(data.tech).map((id) => [id, at(id).index ?? 0]).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  assert.ok(rank.indexOf('RUS') < 12, `Russia is number ${rank.indexOf('RUS') + 1}: ${rank.slice(0, 14)}`);
});

test('technology changes the quality of the forces, and only that', () => {
  const plain = createWar({ attacker: 'KOR', defender: 'PRK', seed: 1 }, { ...data, tech: undefined });
  const [with1, without] = [start('KOR', 'PRK'), plain].map((s) => s.sides.attacker.members[0]);
  near(with1.quality / without.quality, techFactor(data.tech.KOR, data.industry.KOR.makes));
  assert.deepEqual(with1.counts, without.counts);
});

test('the thousand wars tell the military and civilian casualties', () => {
  const { losses: spread } = simulate({ attacker: 'IND', defender: 'PAK' }, data, { runs: 20, seed: 1 });
  for (const kind of ['troops', 'civilians', 'soldiers', 'aircraft', 'ships']) {
    assert.ok(spread.defender[kind].p10 <= spread.defender[kind].p90, kind);
    assert.ok(spread.defender[kind].p50 > 0, kind);
  }
});

test('a game saved by the version before cannot go on with these rules', () => {
  assert.equal(STATE_VERSION, 6);
});
