// What the player of a campaign can buy once it is researched, its missiles and its nuclear weapons.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, losses } from '../app/js/engine/campaign.js';
import { FIGHTERS, FLEET, MISSILES, VEHICLES, mastered } from '../app/js/engine/arsenal.js';
import { ARMS, act, checkedRealm, createRealm, delay, limits, missing, price, settle, wait, warConfig } from '../app/js/engine/realm.js';
import { capacity, rank, worldOf } from '../app/js/engine/world.js';
import { nuclearRisk, silos, survives } from '../app/js/engine/escalation.js';
import { AIMS, aimOf, blame, reach, stock, useful, works } from '../app/js/engine/salvo.js';
import { scout } from '../app/js/engine/scout.js';
import { epilogue, briefing } from '../app/js/ui/briefing.js';
import { pack, unpack } from '../app/js/ui/store.js';
import { R } from '../app/js/engine/params.js';
import { needed } from '../app/js/engine/atom.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech', 'context', 'air', 'climate', 'science']
  .map((name) => [name, load(name)]));
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const real = (id) => data.countries.find((c) => c.id === id);
const start = (you = 'PER', { tech = {}, extra = {}, ...more } = {}) => {
  const realm = createRealm({ you }, data);
  return { ...realm, tech: { ...realm.tech, ...tech }, extra: { ...realm.extra, ...extra }, ...more };
};
const war = (realm, target) => createWar(warConfig(realm, target, data), worldOf(data, realm));
const me = (state) => state.sides.attacker.members[0];
const row = (realm, id = realm.you) => worldOf(data, realm).countries.find((c) => c.id === id);
const ORDERS = { land: 0.8, air: 1, sea: 1, posture: 'equilibrada' };

// ---------------------------------------------------------------- buying

test('each kind of ship can be bought and joins the fleet when it is finished', () => {
  const realm = start('PER', { chest: 1e6, tech: { ships: 1 } });
  for (const kind of ['carriers', 'destroyers', 'frigates', 'amphib', 'subsConv', 'subsNuclear']) {
    const bought = act(realm, { do: 'buy', kind, n: 2 }, data);
    near(realm.chest - bought.chest, 2 * price(realm, kind, data));
    assert.equal(row(bought)[kind] ?? 0, real('PER')[kind] ?? 0); // not yet
    const done = wait(bought, Math.ceil(52 * delay(realm, kind, 2, data)) + 1, data);
    assert.equal(row(done)[kind] ?? 0, (real('PER')[kind] ?? 0) + 2, kind);
    const [before, after] = [war(realm, 'ECU'), war(done, 'ECU')].map(me);
    assert.ok(after.navy.initial > before.navy.initial && after.counts.ships === before.counts.ships + 2, kind);
  }
});

test('a dearer ship takes longer in the same shipyard', () => {
  const realm = start('ITA');
  near(delay(realm, 'carriers', 1, data) / delay(realm, 'frigates', 1, data), R.priceCarrier / R.priceFrigate);
});

test('amphibious ships land more soldiers each week', () => {
  const [plain, more] = [start('PER'), start('PER', { extra: { amphib: 4 } })].map((realm) => me(war(realm, 'CHL')));
  assert.ok(more.lift > plain.lift);
  // And they are there sooner: Mexico lands in Cuba twice as many in the first month.
  const [slow, fast] = [0, 12].map((amphib) => {
    let state = war(start('MEX', { extra: { amphib } }), 'CUB');
    for (let i = 0; i < 4; i++) state = playWeek(state);
    return me(state).ground.theater;
  });
  assert.ok(slow > 0 && fast > 2 * slow, `${slow} ${fast}`);
});

test('what has not been researched cannot be bought', () => {
  const realm = start('PER', { chest: 1e6 });
  const later = Object.keys(VEHICLES).filter((kind) => VEHICLES[kind].level);
  for (const kind of [...later, ...Object.keys(FIGHTERS), ...Object.keys(MISSILES), ...Object.keys(FLEET), 'warheads', 'subsNuclear']) {
    const [branch, level] = missing(realm, kind, data);
    assert.equal(limits(realm, data).buy[kind], 0);
    assert.equal(act(realm, { do: 'buy', kind, n: 1 }, data), realm, kind);
    const ready = start('PER', { chest: 1e6, tech: { [branch]: level } });
    assert.equal(missing(ready, kind, data), null);
    assert.notEqual(act(ready, { do: 'buy', kind, n: 1 }, data), ready, kind);
    if (level > 1) assert.deepEqual(missing(start('PER', { tech: { [branch]: level - 1 } }), kind, data), [branch, level]);
  }
  for (const kind of ['constructor', 'cosa', undefined]) assert.equal(act(realm, { do: 'buy', kind, n: 1 }, data), realm);
});

test('a country without a coast has no use for ships until it conquers one', () => {
  const inland = start('BOL', { chest: 1e6 });
  assert.equal(missing(inland, 'frigates', data), 'mar');
  assert.equal(act(inland, { do: 'buy', kind: 'frigates', n: 1 }, data), inland);
  assert.equal(missing({ ...inland, lands: { CHL: { share: 1, loose: 1, grown: 0 } } }, 'frigates', data), null);
});

test('a tank of a generation to come is worth several of today, and a drone adds to the ground force', () => {
  const plain = me(war(start('PER'), 'ECU'));
  const base = plain.ground.initial;
  for (const [kind, { worth, branch }] of Object.entries(VEHICLES)) {
    const realm = start('PER', { extra: { [kind]: 100 } });
    const strong = me(war(realm, 'ECU'));
    assert.equal(strong.counts.tanks, plain.counts.tanks + (branch === 'land' ? 100 : 0), kind);
    assert.equal(strong.counts.drones, branch === 'drones' ? 100 : 0, kind);
    near(strong.ground.initial - base, 100 * worth * R.perTank * strong.quality, 1e-6);
    assert.ok(rank(worldOf(data, realm), 'PER').strength > rank(worldOf(data, start('PER')), 'PER').strength);
  }
  // The ones that fly are on the map.
  assert.equal(worldOf(data, start('PER', { extra: { uav: 12 } })).air.PER.kinds.drone, 12 + (data.air.PER.kinds.drone ?? 0));
});

test('anybody can buy a combat drone, and only who has researched them the rest', () => {
  const realm = start('PER', { chest: 1e6 });
  assert.equal(missing(realm, 'uav', data), null);
  near(capacity(realm, data).drones.own, 0);
  near(capacity(realm, data).drones.abroad, R.importDrones);
  near(capacity(start('PER', { tech: { drones: 1 } }), data).drones.own, R.droneYear);
  const done = wait(act(realm, { do: 'buy', kind: 'uav', n: 24 }, data), 53, data);
  assert.equal(row(done).uav, 24);
  assert.ok(checkedRealm(JSON.parse(JSON.stringify(done)), data));
  // Its own plant makes more of them, and it is paid like any other.
  const plant = wait(act(realm, { do: 'plant', kind: 'drones', n: 30 }, data), 53, data);
  near(capacity(plant, data).drones.own, 30);
});

test('the drones that are lost in a war do not come back', () => {
  const realm = start('PER', { extra: { uav: 200, tank2: 100 } });
  let state = war(realm, 'ECU');
  for (let i = 0; i < 8 && !state.over; i++) state = playWeek(state, { attacker: { ...ORDERS, posture: 'ofensiva' } });
  const { toll, counts } = me(state);
  assert.ok(toll.drones > 0 && toll.drones < 200);
  near(toll.drones / 200, toll.soldiers / (toll.soldiers + (counts.soldiers + me(state).recruits - toll.soldiers)), 0.5);
  Object.assign(state, { over: { result: 'alto_el_fuego', cause: 'x', reason: 'Fin.' } });
  const after = settle(realm, state, data);
  near(after.extra.uav, 200 * (1 - toll.drones / counts.drones));
  assert.ok(after.extra.tank2 < 100);
});

test('a fighter of a generation to come is worth several of today', () => {
  const plain = me(war(start('PER'), 'ECU'));
  for (const [kind, { worth }] of Object.entries(FIGHTERS)) {
    const realm = start('PER', { extra: { [kind]: 10 } });
    const strong = me(war(realm, 'ECU'));
    assert.equal(strong.counts.aircraft, plain.counts.aircraft + 10);
    near(strong.air.initial, plain.air.initial * ((plain.counts.aircraft + 10 * worth) / plain.counts.aircraft));
    assert.equal(worldOf(data, realm).air.PER.kinds[FIGHTERS[kind].kind], 10);
    assert.ok(rank(worldOf(data, realm), 'PER').strength > rank(worldOf(data, start('PER')), 'PER').strength);
  }
  assert.equal(plain.apiece, 1);
});

test('factories without staff make arms cheaper and faster', () => {
  const [plain, robots] = [start('KOR'), start('KOR', { tech: { industry: 3 } })];
  const steps = 3 - mastered('KOR', data).industry;
  assert.equal(steps, 2); // it already makes its tanks, aircraft and ships
  near(capacity(robots, data).tanks.own, capacity(plain, data).tanks.own * (1 + R.techMore * steps));
  assert.ok(price(robots, 'cruise', data) < price(plain, 'cruise', data));
  near(price(robots, 'cruise', data) / price(plain, 'cruise', data), 1 - R.techCheap * steps);
});

test('nobody sells missiles or warheads: they come from its own factories, whatever the sanctions', () => {
  const realm = start('PER', { chest: 1e6, alarm: 100, tech: { missiles: 1, nuclear: 1 } });
  assert.equal(capacity(realm, data).missiles.abroad, 0);
  near(delay(realm, 'cruise', R.missileYear, data), 1);
  near(delay(realm, 'warheads', R.warheadYear, data), 1);
  const more = wait(act(realm, { do: 'plant', kind: 'missiles', n: 100 }, data), 52, data);
  near(capacity(more, data).missiles.own, R.missileYear + 100);
});

// -------------------------------------------------------------- missiles

const armed = (extra = {}, you = 'PER') => start(you, { tech: { missiles: 3 }, extra: { cruise: 400, hyper: 40, swarm: 100, ...extra } });

test('missiles go from the land, the sea and the air, each against one arm of the enemy', () => {
  const before = playWeek(war(armed(), 'ECU'), { attacker: ORDERS });
  assert.deepEqual(reach(before, 'attacker'), { land: true, sea: true, air: true });
  const kinds = { land: 'soldiers', sea: 'ships', air: 'aircraft' };
  const plain = playWeek(before, { attacker: ORDERS });
  for (const [from, key] of Object.entries(kinds)) {
    const n = useful(before, 'attacker', aimOf(from), 'hyper');
    const after = playWeek(before, { attacker: { ...ORDERS, salvo: { [from]: { kind: 'hyper', n } } } });
    const [salvo] = after.history.at(-1).salvos;
    assert.equal(salvo.from, from);
    assert.equal(stock(after, 'attacker').hyper, 40 - salvo.n);
    assert.ok(losses(after, 'defender')[key] > losses(plain, 'defender')[key], from);
    assert.match(briefing(after).map((line) => line.text).join(' '), /hipersónicos? desde/);
  }
  // The war before the order is as it was.
  assert.equal(stock(before, 'attacker').hyper, 40);
});

test('the player says what they hit and where on the map, from anywhere', () => {
  const before = playWeek(war(armed(), 'ECU'), { attacker: ORDERS });
  const plain = playWeek(before, { attacker: ORDERS });
  const key = { ground: 'soldiers', navy: 'ships', air: 'aircraft' };
  for (const from of ['land', 'sea', 'air']) {
    for (const what of Object.keys(key)) {
      const after = playWeek(before, { attacker: { ...ORDERS, salvo: { [from]: { kind: 'hyper', n: 40, what, who: 'ECU', at: [-79.9, -2.2], name: 'x' } } } });
      const [salvo] = after.history.at(-1).salvos;
      assert.deepEqual([salvo.from, salvo.what, salvo.at], [from, what, [-79.9, -2.2]]);
      assert.ok(losses(after, 'defender')[key[what]] > losses(plain, 'defender')[key[what]], `${from} ${what}`);
    }
  }
  // Nonsense goes to what there would be without it.
  for (const wrong of [{ what: 'constructor' }, { what: 7 }, { at: 'x' }, { at: [1, NaN] }, { who: 'XXX' }]) {
    const [salvo] = playWeek(before, { attacker: { ...ORDERS, salvo: { air: { kind: 'hyper', n: 5, ...wrong } } } }).history.at(-1).salvos;
    assert.equal(salvo.what, 'air');
    assert.equal(salvo.at, undefined);
  }
});

test('those that go to one country of the other side only hurt that one', () => {
  const realm = start('CHN', { tech: { missiles: 3 }, extra: { hyper: 5000 } });
  let state = war(realm, 'JPN');
  for (let i = 0; i < 3; i++) state = playWeek(state, { attacker: ORDERS });
  const allies = state.sides.defender.members.filter((m) => m.airNow > 0).map((m) => m.id);
  assert.ok(allies.length > 1);
  for (const who of allies) {
    const after = playWeek(state, { attacker: { ...ORDERS, salvo: { land: { kind: 'hyper', n: 50, what: 'air', who } } } });
    assert.deepEqual(Object.keys(after.history.at(-1).salvos[0].hurt), [who]);
  }
});

test('missiles against the arms factories: the enemy makes less, civilians die and the world rejects it', () => {
  const realm = start('CHN', { tech: { missiles: 3 }, extra: { hyper: 1e5 } });
  const before = playWeek(war(realm, 'KOR'), { attacker: ORDERS });
  const enemy = (state) => state.sides.defender.members[0];
  const n = useful(before, 'attacker', { what: 'works' }, 'hyper');
  const after = playWeek(before, { attacker: { ...ORDERS, salvo: { land: { kind: 'hyper', n: 1e5, what: 'works' } } } });
  const [salvo] = after.history.at(-1).salvos;
  assert.equal(salvo.n, n);
  near(salvo.hurt.KOR, R.salvoMost);
  for (const kind of ['tanks', 'aircraft', 'ships']) near(enemy(after).rates[kind].perYear, enemy(before).rates[kind].perYear * (1 - R.salvoMost));
  near(works(enemy(after)), works(enemy(before)) * (1 - R.salvoMost));
  const plain = playWeek(before, { attacker: ORDERS });
  assert.ok(enemy(after).toll.civilians - enemy(plain).toll.civilians > 0.9 * R.salvoCivil * R.salvoMost * works(enemy(before)));
  assert.match(briefing(after).map((line) => line.text).join(' '), /pierde el 15 % de sus fábricas de armas/);
  // The war before the order keeps its factories.
  assert.notEqual(enemy(before).rates, enemy(after).rates);
  assert.equal(blame(plain), 0);
  assert.equal(blame(after), R.salvoAlarm);
  const ended = (state) => ({ ...structuredClone(state), over: { result: 'alto_el_fuego', cause: 'x', reason: 'Fin.' } });
  near(settle(realm, ended(after), data).alarm - settle(realm, ended(plain), data).alarm, R.salvoAlarm);
  // Against who makes no arms there is nothing to launch.
  assert.equal(useful(playWeek(war(armed(), 'ECU'), { attacker: ORDERS }), 'attacker', { what: 'works' }, 'cruise'), 0);
  assert.equal(Object.keys(AIMS).length, 4);
});

test('there is a limit to what a week of missiles destroys', () => {
  const realm = armed({ cruise: 1e6 });
  const before = playWeek(war(realm, 'ECU'), { attacker: ORDERS });
  const after = playWeek(before, { attacker: { ...ORDERS, salvo: { land: { kind: 'cruise', n: 1e6 } } } });
  const [{ n, hurt }] = after.history.at(-1).salvos;
  assert.ok(n < 1e6 && hurt.ECU > 0);
  const { counts, recruits, toll } = before.sides.defender.members[0];
  assert.ok(hurt.ECU <= R.salvoMost * (counts.soldiers + recruits - toll.soldiers) + 1);
});

test('a better missile destroys more for what it costs', () => {
  const worth = Object.values(MISSILES).map((m) => m.worth);
  assert.deepEqual(worth, [...worth].sort((a, b) => a - b));
});

test('nothing is launched without missiles, with a wrong order or from where there is nothing', () => {
  const none = war(start('PER'), 'ECU');
  assert.deepEqual(playWeek(none, { attacker: { ...ORDERS, salvo: { land: { kind: 'cruise', n: 5 } } } }).sides, playWeek(none, { attacker: ORDERS }).sides);
  const realm = armed();
  const state = war(realm, 'ECU');
  for (const salvo of [{ land: { kind: 'constructor', n: 5 } }, { land: { kind: 'cruise', n: -5 } }, { land: { kind: 'cruise', n: 'x' } }, { moon: { kind: 'cruise', n: 5 } }, { land: null }, 'nada', 7]) {
    assert.equal(playWeek(state, { attacker: { ...ORDERS, salvo } }).history.at(-1).salvos, undefined, JSON.stringify(salvo));
  }
  const grounded = playWeek(state, { attacker: { ...ORDERS, air: 0, salvo: { air: { kind: 'cruise', n: 5 } } } });
  assert.equal(grounded.history.at(-1).salvos, undefined);
});

test('the missiles that are left go back to the country, and the quick wars use them', () => {
  const realm = armed();
  let state = war(realm, 'ECU');
  state = playWeek(state, { attacker: { ...ORDERS, salvo: { land: { kind: 'hyper', n: 3 } } } });
  const n = 40 - stock(state, 'attacker').hyper;
  assert.ok(n > 0);
  Object.assign(state, { over: { result: 'alto_el_fuego', cause: 'x', reason: 'Fin.' } });
  near(settle(realm, state, data).extra.hyper, 40 - n);
  near(settle(realm, state, data).extra.cruise, 400);
  const win = (r) => {
    const steps = scout(warConfig(r, 'ECU', data), worldOf(data, r), { runs: 40 });
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value.win;
  };
  const same = start('PER', { tech: { missiles: 3 } });
  assert.ok(win(armed({ cruise: 0, hyper: 0, swarm: 2000 })) >= win(same));
});

// ------------------------------------------------------- nuclear weapons

const nuclear = (you, level = 1, warheads = 20, more = {}) => start(you, { tech: { nuclear: level }, extra: { warheads }, ...more });

test('who has the money and the people can make its own nuclear weapons, and the world rejects it', () => {
  assert.equal(act(start('PER', { chest: 1e6 }), { do: 'research', branch: 'nuclear' }, data).works.length, 0); // too few scientists
  const realm = start('PER', { chest: 1e6, minds: needed(1) });
  const { ready } = act(realm, { do: 'research', branch: 'nuclear' }, data).works[0];
  const done = wait(act(realm, { do: 'research', branch: 'nuclear' }, data), ready + 6 * R.atomSetback * 52, data);
  assert.equal(done.tech.nuclear, 1);
  assert.ok(done.log.some(({ text }) => text.includes(`el rechazo mundial sube ${R.nuclearAlarm}`)));
  assert.equal(row(done).nukes ?? 0, 0);
  const bought = wait(act(done, { do: 'buy', kind: 'warheads', n: 10 }, data), 53, data);
  assert.equal(row(bought).nukes, 10);
  assert.ok(checkedRealm(JSON.parse(JSON.stringify(bought)), data));
});

test('who has no answer loses its people and most of its forces, and the campaign goes on with the world against it', () => {
  const realm = nuclear('PER', 2);
  const before = war(realm, 'ECU');
  assert.deepEqual(silos(before, 'attacker'), { land: true, sea: true, air: true });
  const state = playWeek(before, { attacker: { ...ORDERS, nuke: 'sea' } });
  assert.equal(state.over.result, 'nuclear');
  assert.deepEqual(state.over.launch, { by: 'PER', answer: null, from: 'sea' });
  assert.ok(survives(state.over));
  const after = settle(realm, state, data);
  assert.equal(after.over, null);
  assert.equal(after.alarm, 100);
  assert.equal(after.extra.warheads, 20 - R.nuclearSpent);
  near(after.gone.ECU, R.nuclearPeople * real('ECU').pop, 0.02);
  near(row(after, 'ECU').pop, real('ECU').pop - after.gone.ECU);
  assert.ok(row(after, 'ECU').active < 0.25 * real('ECU').active);
  assert.equal(after.ruin, 0);
  assert.deepEqual(after.lands, {});
  assert.match(epilogue(state).headline, /tu país|PER|\{PER\}/i);
  assert.doesNotMatch(epilogue(state).headline, /pierden todos/);
});

test('a worse bomb kills fewer people', () => {
  const lost = [1, 2, 3].map((level) => {
    const realm = nuclear('PER', level);
    return settle(realm, playWeek(war(realm, 'ECU'), { attacker: { ...ORDERS, nuke: 'land' } }), data).gone.ECU / real('ECU').pop;
  });
  near(lost[0], R.nuclearAtomic, 0.02);
  near(lost[1], R.nuclearPeople, 0.02);
  near(lost[2], R.nuclearFusion, 0.02);
});

test('against a nuclear power everybody loses, unless the shield holds', () => {
  const launch = (realm) => {
    const state = playWeek(war(realm, 'PAK'), { attacker: { ...ORDERS, nuke: 'land' } });
    assert.equal(state.over.launch.answer, 'PAK');
    return settle(realm, state, data);
  };
  assert.equal(launch(nuclear('IND', 0, 0)).over, 'nuclear');
  const held = launch(nuclear('IND', 0, 0, { tech: { shield: 5 } }));
  assert.equal(held.over, null);
  assert.ok(held.gone.IND > 0 && held.gone.PAK > held.gone.IND);
  // Those that it had at the start are spent too.
  assert.equal(held.spent, R.nuclearSpent);
  assert.equal(row(held).nukes, real('IND').nukes - R.nuclearSpent);
});

test('the player only launches if it orders it, and nobody else can', () => {
  const realm = nuclear('PER', 1);
  const state = structuredClone(war(realm, 'ECU'));
  state.sides.attacker.morale = 1;
  state.brink.attacker = 1e6;
  assert.equal(nuclearRisk(state, 'attacker'), 0);
  assert.equal(silos(state, 'defender').land, false);
  // Without warheads, with nuclear weapons off or from an unknown place, the order does nothing.
  for (const [r, nuke] of [[start('PER'), 'land'], [nuclear('PER', 1, 20, { nuclear: false }), 'land'], [realm, 'luna'], [realm, 'constructor'], [realm, true]]) {
    assert.notEqual(playWeek(war(r, 'ECU'), { attacker: { ...ORDERS, nuke } }).over?.result, 'nuclear');
  }
  // Nor outside a campaign.
  const plain = createWar({ attacker: 'RUS', defender: 'UKR', seed: 1 }, data);
  assert.notEqual(playWeek(plain, { attacker: { ...ORDERS, nuke: 'land' } }).over?.result, 'nuclear');
});

test('a war with missiles and warheads is kept and played again', () => {
  const realm = armed({ warheads: 12 });
  const setup = { me: 'PER', rival: 'ECU', who: 'attacker', mode: 'conquest', nuclear: true, seed: 1, scope: 'all',
    choices: { ambiguous: {}, excluded: [], joined: { attacker: [], defender: [] }, helping: { attacker: [], defender: [] } } };
  const moves = [{ do: 'week', orders: { ...ORDERS, salvo: { land: { kind: 'cruise', n: 50 } } } }, { do: 'week', orders: { ...ORDERS, nuke: 'land' } }];
  const played = moves.reduce((state, move) => playWeek(state, { attacker: move.orders }), war(realm, 'ECU'));
  const back = unpack(JSON.parse(JSON.stringify(pack({ setup, moves, orders: ORDERS, war: played, realm, fighting: true }))), data);
  assert.ok(back);
  assert.deepEqual(back.war.over, played.over);
  assert.deepEqual(stock(back.war, 'attacker'), stock(played, 'attacker'));
});

test('every kind of arms has a price and a factory', () => {
  for (const [kind, { price: cost, plant }] of Object.entries(ARMS)) assert.ok(cost > 0 && capacity(start('PER'), data)[plant], kind);
});
