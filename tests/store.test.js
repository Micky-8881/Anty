import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, proposeCeasefire, askPartner } from '../app/js/engine/campaign.js';
import { act } from '../app/js/engine/statecraft.js';
import { play, replay } from '../app/js/engine/replay.js';
import { act as act_, createRealm, wait, warConfig } from '../app/js/engine/realm.js';
import { worldOf } from '../app/js/engine/world.js';
import { createStore, pack, unpack } from '../app/js/ui/store.js';
import { newSetup, configOf, sideOf, checkedSetup } from '../app/js/ui/setup.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const setup = { me: 'JPN', rival: 'CHN', who: 'rival', mode: 'command', nuclear: true, seed: 3,
  choices: { ambiguous: {}, excluded: ['USA'], joined: { attacker: ['PRK'], defender: ['PHL'] }, helping: { attacker: ['IRN'], defender: ['eu'] } }, scope: 'principal' };
const config = { attacker: 'CHN', defender: 'JPN', seed: 3, choices: { ...setup.choices, nuclear: true } };
const orders = (sea) => ({ land: 1, air: 0.8, sea, posture: 'defensiva', sanctions: sea > 0.5 });
const moves = [{ do: 'week', orders: orders(0.4) }, { do: 'ayuda', target: 'AUS' }, { do: 'week', orders: orders(1) },
  { do: 'alto' }, { do: 'mediacion', target: 'CHE' }, { do: 'alianza', target: 'nato' },
  { do: 'week', orders: orders(0.2) }];

// A browser's storage that lives in memory.
function memory(start = {}) {
  const kept = new Map(Object.entries(start));
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)),
    removeItem: (key) => kept.delete(key), kept };
}

test('a war is played again from the decisions alone', () => {
  let war = createWar(config, data);
  war = playWeek(war, { defender: orders(0.4) });
  war = act(war, 'defender', { kind: 'ayuda', target: 'AUS' }, data).state;
  war = playWeek(war, { defender: orders(1) });
  war = proposeCeasefire(war, 'defender').state;
  war = act(war, 'defender', { kind: 'mediacion', target: 'CHE' }, data).state;
  war = act(war, 'defender', { kind: 'alianza', target: 'nato' }, data).state;
  war = playWeek(war, { defender: orders(0.2) });
  assert.deepEqual(replay(config, 'defender', moves, data), war);
});

test('asking a partner to fight is one of the decisions', () => {
  const start = createWar({ attacker: 'RUS', defender: 'UKR', seed: 1 }, data);
  const partner = start.sides.defender.members.find((m) => m.role === 'socio').id;
  const asked = askPartner(start, 'defender', partner);
  const done = play(start, 'defender', { do: 'combatir', target: partner }, data);
  assert.deepEqual(done, asked);
});

test('what was agreed at the peace table is saved with the game', () => {
  const over = { ...setup, me: 'VEN', rival: 'GUY', who: 'me', seed: 1, choices: { ambiguous: {}, excluded: [] } };
  const now = { land: 1, air: 1, sea: 1, posture: 'ofensiva', sanctions: false };
  let war = createWar(configOf(over), data);
  const made = [];
  const make = (move) => { war = play(war, sideOf(over), move, data).state; made.push(move); };
  while (!war.over) make({ do: 'week', orders: now });
  const open = pack({ setup: over, moves: [...made], orders: now, war });
  make({ do: 'levantarse' });
  assert.equal(war.peace.closed, true);
  const game = pack({ setup: over, moves: made, orders: now, war });
  assert.notEqual(game.check, open.check);
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(game)), data).war, war);
  // Another agreement is another war.
  assert.equal(unpack({ ...game, moves: made.slice(0, -1) }, data), null);
});

test('a saved game comes back as the same war', () => {
  const store = createStore(memory());
  const war = replay(config, 'defender', moves, data);
  store.save(pack({ setup, moves, orders: orders(0.2), war }));
  const back = unpack(store.load(), data);
  assert.deepEqual(back.setup, setup);
  assert.deepEqual(back.war, war);
  assert.deepEqual(back.moves, moves);
  assert.deepEqual(back.orders, orders(0.2));
});

test('what is saved are the decisions, not the state of the war', () => {
  const storage = memory();
  createStore(storage).save(pack({ setup, moves, orders: orders(1), war: replay(config, 'defender', moves, data) }));
  const [text] = [...storage.kept.values()];
  assert.ok(text.length < 2000, `${text.length}`);
  assert.doesNotMatch(text, /history|members/);
});

test('a broken save, one of another version or one that gives another war is not used', () => {
  const war = replay(config, 'defender', moves, data);
  const good = pack({ setup, moves, orders: orders(1), war });
  assert.ok(unpack(good, data));
  for (const bad of [null, undefined, 7, 'x', [], {}, { ...good, version: 1 }, { ...good, check: 'otra' }, { ...good, moves: 'x' },
    { ...good, moves: [{ do: 'week' }, null] }, { ...good, orders: null }, { ...good, orders: { land: 'x' } },
    { ...good, setup: { ...setup, me: 'XXX' } }, { ...good, setup: { ...setup, me: 'CHN' } }, { ...good, setup: undefined },
    { war: {}, orders: {}, setup }]) {
    assert.equal(unpack(bad, data), null, JSON.stringify(bad)?.slice(0, 80));
  }
  // The rules or the data changed: the same decisions give another war.
  const other = { ...data, countries: data.countries.map((c) => (c.id === 'JPN' ? { ...c, aircraft: 10 } : c)) };
  assert.equal(unpack(good, other), null);
});

test('the countries and options of a game that cannot go on are kept, without anything strange', () => {
  assert.deepEqual(checkedSetup(setup, data.countries), setup);
  assert.equal(checkedSetup({ ...setup, rival: '<b>' }, data.countries), null);
  assert.equal(checkedSetup(undefined, data.countries), null);
  assert.deepEqual(checkedSetup({ me: 'ESP', rival: 'MAR', who: 'x', mode: 9, seed: 'a', scope: 1, choices: { ambiguous: { USA: 'quizá', XXX: 'si', FRA: 'no' }, excluded: 'USA' } }, data.countries),
    { ...newSetup(), me: 'ESP', rival: 'MAR', choices: { ambiguous: { FRA: 'no' }, excluded: [], joined: { attacker: [], defender: [] }, helping: { attacker: [], defender: [] } } });
  assert.deepEqual(checkedSetup({ me: 'ESP', rival: 'MAR', nuclear: false, choices: null }, data.countries),
    { ...newSetup(), me: 'ESP', rival: 'MAR', nuclear: false });
});

test('who attacks decides the war and the side of the player', () => {
  assert.deepEqual(configOf(setup), config);
  assert.equal(sideOf(setup), 'defender');
  const mine = { ...setup, who: 'me', nuclear: false };
  assert.deepEqual(configOf(mine), { attacker: 'JPN', defender: 'CHN', seed: 3, choices: { ...setup.choices, nuclear: false } });
  assert.equal(sideOf(mine), 'attacker');
});

test('without storage, or with one that fails, the game goes on without saving', () => {
  const failing = { getItem() { throw new Error('no'); }, setItem() { throw new Error('lleno'); }, removeItem() { throw new Error('no'); } };
  for (const storage of [null, failing]) {
    const store = createStore(storage);
    assert.equal(store.load(), null);
    assert.equal(store.save({ a: 1 }), false);
  }
  assert.equal(createStore(memory({ 'simulador-de-guerra': '{roto' })).load(), null);
});

// ----------------------------------------------------------- campaigns

const conquest = { ...newSetup(), me: 'PER', rival: 'BOL', who: 'me', mode: 'conquest' };
const attack = { land: 1, air: 1, sea: 1, posture: 'ofensiva' };
const empire = () => wait(act_({ ...createRealm({ you: 'PER' }, data), lands: { ECU: { share: 1, loose: 1, grown: 0 } } },
  { do: 'civil', money: 5000 }, data), 26, data);

test('a campaign is saved with its war, played on the world it has made', () => {
  const realm = empire();
  const world = worldOf(data, realm);
  let war = createWar(warConfig(realm, 'BOL', data), world);
  const made = [];
  for (let i = 0; i < 4; i++) {
    war = play(war, 'attacker', { do: 'week', orders: attack }, world).state;
    made.push({ do: 'week', orders: attack });
  }
  const game = pack({ setup: conquest, moves: made, orders: attack, war, realm, fighting: true });
  const back = unpack(JSON.parse(JSON.stringify(game)), data);
  assert.deepEqual(back.war, war);
  assert.deepEqual([back.realm, back.fighting, back.setup.mode], [realm, true, 'conquest']);
  // At peace there is only the realm and who it looks at.
  const calm = pack({ setup: conquest, moves: [], orders: attack, war: createWar(warConfig(realm, 'BOL', data), world), realm, fighting: false });
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(calm)), data).realm, realm);
  // While another mode is played it is kept aside.
  const plain = createWar(config, data);
  const aside = unpack(JSON.parse(JSON.stringify(pack({ setup, moves: [], orders: attack, war: plain, realm, fighting: false }))), data);
  assert.deepEqual([aside.realm, aside.war], [realm, plain]);
});

test('if the rules of the war have changed, the campaign goes on from before it', () => {
  const realm = empire();
  const world = worldOf(data, realm);
  const war = play(createWar(warConfig(realm, 'BOL', data), world), 'attacker', { do: 'week', orders: attack }, world).state;
  const game = JSON.parse(JSON.stringify(pack({ setup: conquest, moves: [{ do: 'week', orders: attack }], orders: attack, war, realm, fighting: true })));
  const back = unpack({ ...game, check: 'otra' }, data);
  assert.deepEqual([back.realm, back.fighting, back.moves, back.war.week], [realm, false, [], 0]);
});

test('a campaign that is broken or of other rules is not used', () => {
  const realm = empire();
  const war = createWar(warConfig(realm, 'BOL', data), worldOf(data, realm));
  const game = JSON.parse(JSON.stringify(pack({ setup: conquest, moves: [], orders: attack, war, realm, fighting: false })));
  assert.ok(unpack(game, data));
  for (const wrong of [{ version: 0 }, { you: 'XXX' }, { chest: 'mucho' }, { chest: null }, { lands: { ECU: { share: 7, loose: 0, grown: 0 } } }, { works: 3 }, { left: null }]) {
    assert.equal(unpack({ ...game, realm: { ...game.realm, ...wrong } }, data), null, JSON.stringify(wrong));
  }
  assert.equal(unpack({ ...game, realm: undefined }, data), null);
  assert.equal(unpack({ ...game, setup: { ...game.setup, me: 'CHL' } }, data), null); // another country's campaign
});
