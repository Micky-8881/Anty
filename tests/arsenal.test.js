import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, stepWeek, losses } from '../app/js/engine/campaign.js';
import { BRANCHES, FIELDS, edgeOf, mastered, stageOf, stopsOf, topOf } from '../app/js/engine/arsenal.js';
import { act, budget, checkedRealm, createRealm, delay, limits, mindPrice, missing, price, project, settle, wait, warConfig } from '../app/js/engine/realm.js';
import { arsenalOf, capacity, rank, worldOf } from '../app/js/engine/world.js';
import { scout } from '../app/js/engine/scout.js';
import { exchange } from '../app/js/anim/exchange.js';
import { createLand } from '../app/js/anim/land.js';
import { epilogue, briefing } from '../app/js/ui/briefing.js';
import { pack, unpack } from '../app/js/ui/store.js';
import * as topojson from 'topojson-client';
import { scientists } from '../app/js/engine/atom.js';
import { R } from '../app/js/engine/params.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech', 'context', 'air']
  .map((name) => [name, load(name)]));
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const real = (id) => data.countries.find((c) => c.id === id);
const NAMES = Object.keys(BRANCHES);
const start = (you = 'PER', more = {}) => ({ ...createRealm({ you }, data), ...more });
const whole = { share: 1, loose: 1, grown: 0 };
const all = (level) => Object.fromEntries(NAMES.map((branch) => [branch, Math.min(level, topOf(branch))]));
const war = (realm, target) => createWar(warConfig(realm, target, data), worldOf(data, realm));
const me = (state) => state.sides.attacker.members[0];

// -------------------------------------------------------------- research

test('any country can research the sixteen branches, one level after another, if it has what they ask for', () => {
  assert.equal(NAMES.length, 16);
  const longer = { fighters: 4, land: 4, drones: 4, shield: 5 };
  for (const [branch, { levels, costs, field }] of Object.entries(BRANCHES)) {
    assert.equal(levels.length, longer[branch] ?? 3);
    assert.ok(costs.length >= 2 && costs.every((cost) => cost > 0));
    assert.ok(FIELDS.includes(field));
    assert.equal(stageOf(branch, levels.length), 'futurista');
  }
  assert.equal(stageOf('nuclear', 2), 'existe hoy');
  assert.deepEqual([1, 2, 3, 4, 5].map((level) => stageOf('shield', level)), ['existe hoy', 'en desarrollo', 'futurista', 'futurista', 'futurista']);
  assert.deepEqual([1, 2, 3, 4].map((level) => stageOf('drones', level)), ['existe hoy', 'en desarrollo', 'en desarrollo', 'futurista']);
  for (const { id } of data.countries) {
    const realm = { ...createRealm({ you: id }, data), chest: 1e9, minds: 1e6 };
    for (const branch of NAMES) {
      const { level, next, price, weeks } = project(realm, branch, data);
      assert.equal(level, mastered(id, data)[branch], `${id} ${branch}`);
      assert.equal(next, level + 1);
      assert.ok(price > 0 && weeks >= 52, `${id} ${branch}`);
      // Each level costs more than the one before.
      const prices = BRANCHES[branch].levels.map((_, i) => project({ ...realm, tech: { ...realm.tech, [branch]: i } }, branch, data)).filter((p) => p.next).map((p) => p.price);
      assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
      assert.notEqual(act(realm, { do: 'research', branch }, data), realm, `${id} ${branch}`);
    }
  }
});

test('what a country already makes counts as mastered', () => {
  assert.deepEqual(mastered('USA', data), { fighters: 1, bombers: 1, ships: 1, land: 1, drones: 1, missiles: 2, shield: 1, bombs: 1, nuclear: 2, industry: 1, clean: 0, medicine: 0,
    thinking: 1, education: 0, transport: 1, space: 1 });
  assert.deepEqual(mastered('PER', data), all(0));
  assert.equal(mastered('FRA', data).ships, 1);
  assert.equal(mastered('ISR', data).shield, 1);
  assert.equal(mastered('KOR', data).land, 1);
  assert.equal(mastered('TUR', data).drones, 1);
  assert.deepEqual(['DEU', 'JPN', 'BRA'].map((id) => mastered(id, data).thinking), [1, 0, 0]);
  assert.deepEqual(['ESP', 'JPN', 'BRA'].map((id) => mastered(id, data).transport), [1, 1, 0]);
  // Everybody with nuclear weapons in the data has mastered them, and nobody else.
  for (const { id, nukes } of data.countries) assert.equal(mastered(id, data).nuclear > 0, nukes > 0, id);
});

test('a programme is paid at the start, takes years and only one runs in each branch', () => {
  const realm = start('PER');
  const { price, weeks } = project(realm, 'fighters', data);
  near(price, R.techFighters1 * real('PER').prices);
  const paid = act(realm, { do: 'research', branch: 'fighters' }, data);
  near(realm.chest - paid.chest, price);
  assert.equal(act(paid, { do: 'research', branch: 'fighters' }, data), paid);
  assert.equal(project(paid, 'fighters', data).ready, weeks);
  assert.equal(arsenalOf(wait(paid, weeks - 1, data), data).fighters, 0);
  const done = wait(paid, weeks, data);
  assert.equal(arsenalOf(done, data).fighters, 1);
  assert.match(done.log.at(-1).text, /caza furtivo/i);
  assert.equal(done.works.length, 0);
  // The next level is dearer and slower; the last one costs twice the second.
  const second = project(done, 'fighters', data);
  assert.ok(second.price > price && second.weeks > weeks);
  near(project({ ...done, tech: { ...done.tech, fighters: 2 } }, 'fighters', data).price, R.techFuture * second.price);
});

test('nobody researches without the money, beyond the last level or in an unknown branch', () => {
  const realm = start('PER', { chest: 10 });
  assert.equal(act(realm, { do: 'research', branch: 'fighters' }, data), realm);
  const top = start('PER', { chest: 1e9, tech: all(5) });
  for (const branch of [...NAMES, 'constructor', 'otra', undefined]) assert.equal(act(top, { do: 'research', branch }, data), top);
  assert.equal(project(top, 'fighters', data).next, null);
});

test('a more advanced country researches faster', () => {
  const weeks = (you) => project(start(you), 'land', data).weeks;
  assert.ok(project(start('KOR'), 'fighters', data).weeks < project(start('PER'), 'fighters', data).weeks);
  assert.equal(weeks('PRK') % 1, 0); // without data
});

test('the civil branches help the rest: research, scientists, conquered land and space', () => {
  const realm = (tech) => start('PER', { chest: 1e7, minds: 1e5, tech: { ...all(0), ...tech } });
  const weeks = (tech) => project(realm(tech), 'fighters', data).weeks;
  near(weeks({ thinking: 3 }), weeks({}) * (1 - 3 * R.thinkFast), 0.01);
  near(mindPrice(realm({ education: 2 }), data), mindPrice(realm({}), data) * (1 - 2 * R.teachCheap));
  assert.ok(limits(realm({ education: 2 }), data).train >= 1.99 * limits(realm({}), data).train);
  const grown = (tech) => wait({ ...realm(tech), lands: { ECU: whole } }, 52, data).lands.ECU.grown;
  near(grown({ transport: 2 }), grown({}) * (1 + 2 * R.roadsFast), 0.01);
  const [none, two] = [realm({ shield: 2 }), realm({ shield: 2, space: 2 })];
  near(price(two, 'interceptors', data), price(none, 'interceptors', data) * (1 - 2 * R.spaceCheap));
  near(capacity(two, data).space.own, capacity(none, data).space.own * (1 + 2 * R.spaceMore));
  // The other arms cost the same.
  near(price(two, 'tanks', data), price(none, 'tanks', data));
  assert.ok(scientists(none, data).total >= 1e5);
});

test('a campaign of the version before goes on with the drones and the shield that it had', () => {
  const { drones, thinking, education, transport, space, ...tech } = { ...all(0), land: 3, shield: 3 };
  const work = { kind: 'tech', branch: 'shield', gain: 3, ready: 99 };
  const kept = checkedRealm(JSON.parse(JSON.stringify(start('PER', { tech, works: [work] }))), data);
  assert.deepEqual(kept.tech, { ...all(0), land: 3, drones: 2, shield: 5 });
  assert.equal(kept.works[0].gain, 5);
  const now = start('PER', { tech: { ...all(0), shield: 3 } });
  assert.equal(checkedRealm(JSON.parse(JSON.stringify(now)), data).tech.shield, 3);
});

test('a country taken whole teaches what it masters', () => {
  const before = start('PER', { lands: { ISR: { share: 0.6, loose: 0.6, grown: 0 } } });
  assert.equal(arsenalOf(before, data).shield, 0);
  assert.equal(arsenalOf({ ...before, lands: { ISR: whole } }, data).shield, 1);
  // Its own research goes on from there.
  assert.equal(project({ ...before, lands: { ISR: whole } }, 'shield', data).next, 2);
});

test('the realm that was kept before there was research goes on', () => {
  const { tech, ruin, gone, spent, ...old } = start('PER', { lands: { ECU: whole }, week: 60 });
  for (const table of [old.extra, old.orders]) for (const kind of Object.keys(table)) if (!['soldiers', 'tanks', 'aircraft', 'frigates', 'amphib'].includes(kind)) delete table[kind];
  delete old.plants.missiles;
  const kept = checkedRealm(JSON.parse(JSON.stringify(old)), data);
  assert.deepEqual(arsenalOf(kept, data), all(0));
  near(budget(kept, data).total, budget(start('PER', { lands: { ECU: whole }, week: 60 }), data).total);
  assert.deepEqual(kept.extra, start('PER').extra);
  // It kept the part of its own people that had died.
  near(checkedRealm({ ...old, dead: 0.1 }, data).gone.PER, 0.1 * real('PER').pop);
  const busy = act(start('PER'), { do: 'research', branch: 'missiles' }, data);
  assert.ok(checkedRealm(JSON.parse(JSON.stringify(busy)), data));
  for (const broken of [{ tech: { ...all(0), fighters: 9 } }, { tech: { fighters: 'x' } }, { ruin: 2 }, { dead: -1 }, { gone: { PER: -1 } }, { gone: { XXX: 1 } }, { gone: { PER: 1e12 } }, { extra: null }, { orders: { cruise: 'x' } }, { spent: -1 },
    { works: [{ kind: 'tech', branch: 'otra', gain: 1, ready: 9 }] }, { works: [{ kind: 'tech', branch: 'ships', gain: 7, ready: 9 }] }]) {
    assert.equal(checkedRealm({ ...busy, ...broken }, data), null, JSON.stringify(broken));
  }
});

// --------------------------------------------------------------- in a war

test('without research nothing changes in a war', () => {
  assert.deepEqual(edgeOf('PER', all(0), data), { air: 1, navy: 1, ground: 1, bombing: 1, fire: 1 });
  // What it already masters is in its technology level: it does not count twice.
  assert.deepEqual(edgeOf('USA', mastered('USA', data), data), { air: 1, navy: 1, ground: 1, bombing: 1, fire: 1 });
});

test('each branch makes its part of the forces stronger', () => {
  const plain = me(war(start('PER'), 'ECU'));
  const strong = me(war(start('PER', { tech: { ...all(0), fighters: 2, ships: 1, land: 3, drones: 2 } }), 'ECU'));
  near(strong.air.initial, plain.air.initial * (1 + 2 * R.techEdge));
  near(strong.navy.initial, plain.navy.initial * (1 + R.techEdge));
  near(strong.ground.initial, plain.ground.initial * (1 + 3 * R.techEdge + 2 * R.techDrone));
  assert.deepEqual(strong.counts, plain.counts); // the same people and machines
  assert.equal(strong.quality, plain.quality);
});

test('research wins wars that were lost, and the place in the world goes up', () => {
  const odds = (realm, target) => {
    const steps = scout(warConfig(realm, target, data), worldOf(data, realm), { runs: 40 });
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value.win;
  };
  const [plain, modern] = [start('PER'), start('PER', { tech: all(3) })];
  const [before, after] = [plain, modern].map((realm) => odds(realm, 'ECU'));
  assert.ok(before < 0.2 && after > 0.6, `${before} → ${after}`);
  assert.ok(rank(worldOf(data, modern), 'PER').force < rank(worldOf(data, plain), 'PER').force);
});

test('better bombers and missiles hurt more', () => {
  const run = (tech) => {
    let state = war(start('USA', { tech: { ...all(0), ...tech } }), 'IRN');
    for (let i = 0; i < 6; i++) state = playWeek(state);
    return state;
  };
  const plain = run({});
  assert.ok(plain.airShare > R.bombingThreshold);
  assert.ok(run({ bombers: 3 }).history.at(-1).why.defender.bombing < plain.history.at(-1).why.defender.bombing);
  assert.ok(losses(run({ missiles: 3 }), 'defender').troops > losses(plain, 'defender').troops);
});

test('the aircraft on the map are the new ones', () => {
  const { air } = worldOf(data, start('PER', { tech: { ...all(0), fighters: 1, bombers: 2 } }));
  assert.ok(air.PER.kinds.stealth > 0 && air.PER.kinds.wing > 0);
  const sum = (kinds) => Object.values(kinds).reduce((a, b) => a + b, 0);
  assert.equal(sum(air.PER.kinds), sum(data.air.PER.kinds));
  assert.equal(air.CHL, data.air.CHL);
  assert.equal(worldOf(data, start('PER')).air, data.air);
});

// ------------------------------------------------- bombs without radiation

test('a bomb without radiation takes troops and morale, and there are three for each war', () => {
  const orders = { land: 0.8, air: 1, sea: 1, posture: 'equilibrada' };
  const begin = (level) => war(start('PER', { tech: { ...all(0), bombs: level } }), 'ECU');
  const [with3, with1] = [begin(3), begin(1)];
  assert.equal(me(with3).bombsLeft, R.bombsPerWar);
  const plain = playWeek(with3, { attacker: orders });
  const hit = playWeek(with3, { attacker: { ...orders, bomb: true } });
  assert.equal(me(hit).bombsLeft, R.bombsPerWar - 1);
  assert.equal(me(plain).bombsLeft, R.bombsPerWar);
  assert.ok(losses(hit, 'defender').soldiers > 2 * losses(plain, 'defender').soldiers);
  near(hit.history[1].why.defender.bomb, -R.bombMorale);
  assert.ok(losses(hit, 'defender').civilians >= losses(plain, 'defender').civilians + 0.9 * R.bombCivilians);
  assert.match(briefing(hit).map((line) => line.text).join(' '), /bomba de plasma/i);
  assert.match(hit.log.find(({ text }) => /primer golpe/.test(text)).text, /bomba sin radiación incluida/);
  const small = playWeek(with1, { attacker: { ...orders, bomb: true } });
  assert.ok(losses(small, 'defender').soldiers < losses(hit, 'defender').soldiers);
  // The fourth one does not exist.
  let state = with3;
  for (let i = 0; i < 5 && !state.over; i++) state = playWeek(state, { attacker: { ...orders, bomb: true } });
  assert.ok(me(state).bombsLeft === 0);
  assert.ok(state.history.filter((entry) => entry.bomb).length <= R.bombsPerWar);
});

test('without the research, or without aircraft there, the order does nothing', () => {
  const none = war(start('PER'), 'ECU');
  assert.deepEqual(playWeek(none, { attacker: { bomb: true } }), playWeek(none));
  const grounded = war(start('PER', { tech: { ...all(0), bombs: 3 } }), 'ECU');
  const after = playWeek(grounded, { attacker: { land: 1, air: 0, sea: 1, posture: 'ofensiva', bomb: true } });
  assert.equal(me(after).bombsLeft, R.bombsPerWar);
});

test('each bomb adds to the rejection of the world', () => {
  const realm = start('PER', { tech: { ...all(0), bombs: 3 } });
  const state = structuredClone(war(realm, 'ECU'));
  Object.assign(state, { week: 13, over: { result: 'alto_el_fuego', cause: 'x', reason: 'Fin.' } });
  const calm = settle(realm, state, data).alarm;
  me(state).bombsLeft = 1;
  near(settle(realm, state, data).alarm, calm + 2 * R.bombAlarm);
});

// ------------------------------------------------------------- the shield

// A war that ends with a nuclear attack of `by`.
function nuclear(realm, target, by) {
  const state = structuredClone(war(realm, target));
  if (by === realm.you) stepWeek(state, { attacker: { nuke: 'land' } });
  else {
    state.sides.defender.morale = 1;
    state.brink.defender = 1e6;
    stepWeek(state);
  }
  assert.equal(state.over?.result, 'nuclear');
  assert.equal(state.over.launch.by, by);
  return state;
}

test('with a good shield the campaign goes on after a nuclear attack, hurt by what gets through', () => {
  const realm = start('IND', { tech: { ...all(0), shield: 2 }, civil: 1000, chest: 50_000 });
  const state = nuclear(realm, 'PAK', 'PAK');
  assert.deepEqual(state.over.shield, { id: 'IND', stops: R.shield2, hit: true, holds: true });
  assert.match(state.over.reason, /escudo de \{IND\} detiene el 60 %/);
  const after = settle(realm, state, data);
  assert.equal(after.over, null);
  const through = 1 - R.shield2;
  near(after.ruin, through);
  // Those of the attack and the few of the war.
  near(after.gone.IND, R.nuclearAtomic * through * real('IND').pop, 0.01);
  near(after.civil, 1000 * R.shield2);
  assert.ok(budget(after, data).own < 0.61 * budget(realm, data).own);
  const [then, now] = [realm, after].map((r) => worldOf(data, r).countries.find((c) => c.id === 'IND'));
  assert.ok(now.pop < then.pop && now.aircraft < 0.7 * then.aircraft);
  // India answered: Pakistan is left without most of its forces, and no land changes hands.
  assert.ok(after.left.PAK.aircraft <= R.nuclearLeft + 1e-9);
  near(after.gone.PAK, R.nuclearAtomic * real('PAK').pop, 0.02);
  assert.deepEqual(after.lands, {});
  assert.ok(checkedRealm(JSON.parse(JSON.stringify(after)), data));
  // The economy is built again; the people take longer.
  const later = wait(after, 52 * R.rebuildYears, data);
  near(later.ruin, 0);
  const soon = wait(after, 52, data);
  near(after.gone.IND - soon.gone.IND, R.popGrowth * (real('IND').pop - after.gone.IND), 0.01);
  assert.equal(later.gone.IND, undefined);
});

test('the best shield stops almost everything', () => {
  const realm = start('IND', { tech: { ...all(0), shield: 5 } });
  const after = settle(realm, nuclear(realm, 'PAK', 'PAK'), data);
  near(after.ruin, 1 - R.shield5);
  assert.ok(budget(after, data).own > 0.94 * budget(realm, data).own);
});

test('each level of the shield stops more than the one before, and none of them everything', () => {
  const stops = [0, 1, 2, 3, 4, 5].map((level) => stopsOf(level));
  assert.deepEqual(stops, [0, R.shield1, R.shield2, R.shield3, R.shield4, R.shield5]);
  assert.deepEqual(stops, [...stops].sort((a, b) => a - b));
  assert.ok(stopsOf(5, { interceptors: 1e9, defenders: 1e9 }) < 1);
});

test('the fleet in space stops a part of what gets past the shield, each satellite less than the one before', () => {
  near(stopsOf(2, { interceptors: R.fleetHalf }), R.shield2 + (1 - R.shield2) * R.fleetMost * 0.5);
  near(stopsOf(4, { defenders: 2 }), stopsOf(4, { interceptors: 2 * R.perDefender }));
  const gains = [0, 1000, 2000, 3000].map((n) => stopsOf(2, { interceptors: n + 1000 }) - stopsOf(2, { interceptors: n }));
  assert.ok(gains.every((gain, i) => gain > 0 && (!i || gain < gains[i - 1])));
});

test('satellites and space ships are built at home, go to war with the country and are spent stopping an attack', () => {
  const realm = start('IND', { tech: { ...all(0), shield: 2 }, chest: 1e7, minds: 1e6 });
  assert.equal(capacity(realm, data).space.abroad, 0); // nobody sells them
  near(capacity(realm, data).space.own, R.spaceYear);
  assert.deepEqual(missing(realm, 'defenders', data), ['shield', 4]);
  const paid = act(realm, { do: 'buy', kind: 'interceptors', n: 200 }, data);
  near(realm.chest - paid.chest, 200 * price(realm, 'interceptors', data));
  assert.equal(me(war(paid, 'PAK')).orbit.interceptors, 0); // still on the ground
  const done = wait(paid, 52 * Math.ceil(delay(realm, 'interceptors', 200, data)) + 1, data);
  assert.equal(done.extra.interceptors, 200);
  assert.equal(me(war(done, 'PAK')).orbit.interceptors, 200);
  near(me(war(done, 'PAK')).shield, stopsOf(2, { interceptors: 200 }));
  const after = settle(done, nuclear(done, 'PAK', 'PAK'), data);
  near(after.extra.interceptors, 200 * (1 - R.fleetSpent));
  // In a war without nuclear weapons they stay up there.
  const calm = structuredClone(war(done, 'PAK'));
  Object.assign(calm, { week: 9, over: { result: 'alto_el_fuego', cause: 'x', reason: 'Fin.' } });
  assert.equal(settle(done, calm, data).extra.interceptors, 200);
});

test('with the shields of today, or none, everybody loses as before', () => {
  for (const you of ['IND', 'FRA']) {
    const realm = start(you);
    const state = nuclear(realm, 'PAK', 'PAK');
    assert.match(state.over.reason, /pierden todos/);
    assert.equal(settle(realm, state, data).over, 'nuclear');
    assert.match(epilogue(state).headline, /pierden todos/);
  }
  assert.equal(nuclear(start('IND'), 'PAK', 'PAK').over.shield.holds, false);
  assert.equal(nuclear(start('FRA'), 'PAK', 'PAK').over.shield, undefined);
});

test('who launches first is rejected by the whole world, whatever its shield', () => {
  const realm = start('IND', { tech: { ...all(0), shield: 3 } });
  const after = settle(realm, nuclear(realm, 'PAK', 'IND'), data);
  assert.equal(after.over, null);
  assert.equal(after.alarm, 100);
});

test('the ending says what the shield stopped and the map shows it', () => {
  const realm = start('IND', { tech: { ...all(0), shield: 2 } });
  const state = nuclear(realm, 'PAK', 'PAK');
  const { headline, reached, shield } = epilogue(state);
  assert.match(headline, /escudo/);
  assert.match(reached, /detiene el 60\s%/);
  assert.equal(shield, null);
  const world = { ...worldOf(data, realm), land: createLand({ ...data, world: load('world') }, topojson) };
  const { flights } = exchange(state, world);
  const mine = flights.filter(({ to }) => to === 'IND');
  assert.equal(mine.filter(({ stopped }) => stopped).length, Math.round(R.shield2 * mine.length));
  assert.ok(flights.filter(({ to }) => to === 'PAK').every(({ stopped }) => !stopped));
  // Its fleet in space is over it, if it has one.
  assert.deepEqual(exchange(state, world).fleet, []);
  const fleet = start('IND', { tech: { ...all(0), shield: 4 } });
  Object.assign(fleet.extra, { interceptors: 500, defenders: 2 });
  const over = exchange(nuclear(fleet, 'PAK', 'PAK'), world).fleet;
  assert.ok(over.length > 5 && over.length <= 18 && over.every(({ at, high }) => at.every(Number.isFinite) && high > 0));
  assert.equal(over.filter(({ ship }) => ship).length, 2);
});

test('a campaign with research is kept and played again', () => {
  const realm = start('PER', { tech: { ...all(1), bombs: 3 } });
  const setup = { me: 'PER', rival: 'ECU', who: 'attacker', mode: 'conquest', nuclear: true, seed: 1, scope: 'all',
    choices: { ambiguous: {}, excluded: [], joined: { attacker: [], defender: [] }, helping: { attacker: [], defender: [] } } };
  const orders = { land: 0.8, air: 1, sea: 1, posture: 'ofensiva' };
  const moves = [{ do: 'week', orders: { ...orders, bomb: true } }, { do: 'week', orders }];
  const played = moves.reduce((state, move) => playWeek(state, { attacker: move.orders }), war(realm, 'ECU'));
  const saved = JSON.parse(JSON.stringify(pack({ setup, moves, orders, war: played, realm, fighting: true })));
  const back = unpack(saved, data);
  assert.ok(back);
  assert.equal(me(back.war).bombsLeft, R.bombsPerWar - 1);
});
