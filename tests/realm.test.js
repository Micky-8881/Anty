import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as topojson from 'topojson-client';
import { createWar, playWeek } from '../app/js/engine/campaign.js';
import { distanceKm } from '../app/js/engine/geodesy.js';
import { scout } from '../app/js/engine/scout.js';
import { createLand } from '../app/js/anim/land.js';
import { theatre } from '../app/js/anim/theatre.js';
import { holdings } from '../app/js/anim/empire.js';
import { play } from '../app/js/engine/replay.js';
import { act, begun, budget, capacity, createRealm, fears, price, prize, settle, wait, warConfig, watch, withdraw } from '../app/js/engine/realm.js';
import { landsOf, rank, worldOf } from '../app/js/engine/world.js';
import { coalitions } from '../app/js/engine/diplomacy.js';
import { R } from '../app/js/engine/params.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech', 'context']
  .map((name) => [name, load(name)]));
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const of = (world, id) => world.countries.find((c) => c.id === id);
const real = (id) => of(data, id);
const start = (you = 'PER', more = {}) => ({ ...createRealm({ you }, data), ...more });
const land = (share = 1, more = {}) => ({ share, loose: share, grown: 0, ...more });

// A war that is over, without playing it: the losses and the land are the ones given.
function fought(realm, target, { result = 'agresor', share = 0, signed = false, week = 30, toll = {}, winner = 'attacker' } = {}) {
  const war = structuredClone(createWar(warConfig(realm, target, data), worldOf(data, realm)));
  Object.assign(war, { week, over: { result, cause: 'x', reason: 'Fin.' } });
  war.peace = share ? { winner, closed: true, signed, land: share, victory: true, held: share, most: share, round: 1 } : null;
  for (const [id, lost] of Object.entries(toll)) {
    const member = [...war.sides.attacker.members, ...war.sides.defender.members].find((m) => m.id === id);
    Object.assign(member.toll, lost);
  }
  return settle(realm, war, data);
}

test('a campaign starts with the real figures and a year of income', () => {
  const realm = start();
  near(realm.chest, (R.chestShare * real('PER').gdp) / 1e6);
  const world = worldOf(data, realm);
  for (const key of ['pop', 'gdp', 'milex', 'active', 'reserve', 'tanks', 'aircraft', 'frigates', 'amphib', 'areaKm2']) {
    assert.equal(of(world, 'PER')[key], real('PER')[key], key);
  }
  assert.deepEqual(of(world, 'ECU'), real('ECU'));
  assert.deepEqual(world.treaties, data.treaties);
  assert.deepEqual(landsOf(realm), []);
});

test('nothing that happens in a campaign changes the data or the realm it comes from', () => {
  const before = JSON.stringify([data.countries, data.industry, data.treaties]);
  const realm = start('PER', { lands: { ECU: land(), BOL: land(0.2) } });
  const kept = JSON.stringify(realm);
  worldOf(data, realm);
  act(realm, { do: 'civil', money: 100 }, data);
  wait(realm, 52, data);
  assert.equal(JSON.stringify(realm), kept);
  assert.equal(JSON.stringify([data.countries, data.industry, data.treaties]), before);
});

// ------------------------------------------------------------------ money

test('the income of a year is a part of the output, and time brings it', () => {
  const realm = start();
  const { own, lands, civil, upkeep, sanctions, total } = budget(realm, data);
  near(own, (R.chestShare * real('PER').gdp) / 1e6);
  assert.deepEqual([lands, civil, upkeep, sanctions], [0, 0, 0, 0]);
  near(total, own);
  near(wait(realm, 52, data).chest, realm.chest + own);
  assert.equal(wait(realm, 52, data).week, 52);
});

test('money put into civil industry comes back every year once it is built', () => {
  const realm = start();
  const spent = act(realm, { do: 'civil', money: 5000 }, data);
  near(spent.chest, realm.chest - 5000);
  near(budget(spent, data).civil, 0); // still being built
  const built = wait(spent, R.buildWeeks, data);
  near(built.civil, 5000 / R.icor);
  near(budget(built, data).civil, (R.civilTake * 5000) / R.icor);
  near(of(worldOf(data, built), 'PER').gdp, real('PER').gdp + (5000 / R.icor) * 1e6);
  // It pays for itself in under eight years, and not in one.
  const years = 5000 / budget(built, data).civil;
  assert.ok(years > 3 && years < 8, `${years}`);
});

test('nobody spends what is not in the chest, nor less than nothing', () => {
  const realm = start();
  for (const move of [{ do: 'civil', money: realm.chest + 1 }, { do: 'civil', money: -5 }, { do: 'civil', money: NaN },
    { do: 'buy', kind: 'aircraft', n: 1e6 }, { do: 'buy', kind: 'nukes', n: 1 }, { do: 'plant', kind: 'tanks', n: 1e6 },
    { do: 'recruit', n: 1e9 }, { do: 'otra' }]) {
    assert.equal(act(realm, move, data), realm, JSON.stringify(move));
  }
});

// ------------------------------------------------------- arms and factories

test('who does not build a weapon pays the price of importing it and waits for it', () => {
  const realm = start(); // Peru builds no tanks
  near(price(realm, 'tanks', data), R.priceTank * R.importFactor);
  const bought = act(realm, { do: 'buy', kind: 'tanks', n: 120 }, data);
  near(bought.chest, realm.chest - 120 * R.priceTank * R.importFactor);
  assert.equal(of(worldOf(data, bought), 'PER').tanks, real('PER').tanks); // not one yet
  assert.equal(of(worldOf(data, wait(bought, 52, data)), 'PER').tanks, real('PER').tanks + R.importTanks);
  const all = wait(bought, 156, data);
  assert.equal(of(worldOf(data, all), 'PER').tanks, real('PER').tanks + 120);
  near(all.orders.tanks, 0);
});

test('a factory of your own makes them cheaper and faster, also in a war', () => {
  const realm = start('PER', { chest: 50_000 });
  const works = act(realm, { do: 'plant', kind: 'tanks', n: 60 }, data);
  near(realm.chest - works.chest, R.icor * 60 * R.priceTank * real('PER').prices);
  const built = wait(works, R.buildWeeks, data);
  assert.equal(built.plants.tanks, 60);
  assert.equal(capacity(built, data).tanks.own, 60);
  assert.ok(price(built, 'tanks', data) < price(realm, 'tanks', data));
  const row = worldOf(data, built).industry.PER;
  assert.equal(row.tanks.perYear, 60);
  assert.equal(createWar(warConfig(built, 'ECU', data), worldOf(data, built)).sides.attacker.members[0].rates.tanks.perYear, 60);
  // It cannot grow without limit: at most it doubles every year.
  assert.equal(act(built, { do: 'plant', kind: 'tanks', n: 61 }, data), built);
  assert.notEqual(act(built, { do: 'plant', kind: 'tanks', n: 60 }, data), built);
});

test('the factories of China are the real ones and what is added to them', () => {
  const realm = start('CHN');
  assert.equal(capacity(realm, data).aircraft.own, data.industry.CHN.aircraft.perYear);
  near(capacity(realm, data).ships.own, Object.values(data.industry.CHN.ships).reduce((a, b) => a + b));
  const more = wait(act(realm, { do: 'plant', kind: 'aircraft', n: 100 }, data), R.buildWeeks, data);
  assert.equal(worldOf(data, more).industry.CHN.aircraft.perYear, data.industry.CHN.aircraft.perYear + 100);
  const yards = wait(act(realm, { do: 'plant', kind: 'ships', n: 4 }, data), R.buildWeeks, data);
  near(worldOf(data, yards).industry.CHN.ships.frigates, data.industry.CHN.ships.frigates + 4);
});

test('soldiers are called up, train for months and are paid every year', () => {
  const realm = start();
  const called = act(realm, { do: 'recruit', n: 50_000 }, data);
  assert.equal(of(worldOf(data, called), 'PER').active, real('PER').active);
  const ready = wait(called, R.recruitWeeks, data);
  assert.equal(of(worldOf(data, ready), 'PER').active, real('PER').active + 50_000);
  const each = (R.soldierShare * real('PER').milex) / real('PER').active;
  near(budget(ready, data).upkeep, 50_000 * each);
  // They are as good as those there were: the spending on each one is the same.
  const row = of(worldOf(data, ready), 'PER');
  near(row.milex / row.active, real('PER').milex / real('PER').active);
  // No more than a part of the people can be soldiers.
  assert.equal(act(realm, { do: 'recruit', n: Math.ceil(R.recruitYear * real('PER').pop) + 1 }, data), realm);
  assert.equal(of(worldOf(data, act(ready, { do: 'dismiss', n: 20_000 }, data)), 'PER').active, real('PER').active + 30_000);
});

// ------------------------------------------------------------------ land

test('a country that is annexed adds its people, its output and its factories, and leaves the map', () => {
  const realm = start('PER', { lands: { ECU: land(1, { grown: 1 }) } });
  const world = worldOf(data, realm);
  near(of(world, 'PER').pop, real('PER').pop + real('ECU').pop);
  near(of(world, 'PER').gdp, real('PER').gdp + real('ECU').gdp);
  near(world.industry.PER.mva, data.industry.PER.mva + data.industry.ECU.mva);
  near(of(world, 'PER').areaKm2, real('PER').areaKm2 + real('ECU').areaKm2);
  assert.equal(of(world, 'ECU').annexed, 'PER');
  assert.equal(of(world, 'ECU').active, 0);
  assert.ok(!world.treaties.some((t) => t.protects.includes('ECU') || t.guarantors.includes('ECU')));
  near(budget(realm, data).lands, (R.tributeShare * real('ECU').gdp) / 1e6);
  assert.deepEqual(landsOf(realm), ['ECU']);
});

test('land just taken yields little and grows with the years if it is watched', () => {
  const realm = start('CHN', { lands: { LAO: land() } });
  const first = budget(realm, data).lands;
  near(first, (R.landYield * R.tributeShare * real('LAO').gdp) / 1e6);
  assert.equal(watch(realm, data).cover, 1);
  const later = wait(realm, 5 * 52, data);
  near(later.lands.LAO.grown, 5 / R.integrationYears, 0.01);
  assert.ok(budget(later, data).lands > 1.5 * first);
});

test('watching what is taken keeps soldiers out of the next war', () => {
  const realm = start('CHN', { lands: { LAO: land() } });
  const { need, posted, cover } = watch(realm, data);
  near(need, (R.garrisonPer1000 * real('LAO').pop) / 1000);
  near(posted, need);
  assert.equal(cover, 1);
  assert.equal(of(worldOf(data, realm), 'CHN').active, real('CHN').active - Math.round(need));
  // With a treaty its people accept the new border: it takes fewer.
  near(watch(start('CHN', { lands: { LAO: land(1, { loose: 0 }) } }), data).need, R.treatyWatch * need);
});

test('a country too big to be watched rises up; one that is watched does not', () => {
  const lands = { COL: land() };
  const thin = start('PER', { lands });
  assert.ok(watch(thin, data).cover < 0.1);
  let risings = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const later = wait({ ...thin, seed }, 4 * 52, data);
    if ((later.lands.COL?.share ?? 0) < 1) risings += 1;
  }
  assert.ok(risings > 20 && risings < 40, `${risings}`);
  for (let seed = 1; seed <= 10; seed++) {
    assert.equal(wait({ ...start('CHN', { lands: { LAO: land() } }), seed }, 520, data).lands.LAO.share, 1);
  }
});

test('from a country that is annexed the army goes on to the next one by land', () => {
  assert.equal(createWar(warConfig(start(), 'VEN', data), worldOf(data, start())).sides.attacker.members[0].access.land, false);
  const realm = start('PER', { lands: { COL: land() } });
  const { access } = createWar(warConfig(realm, 'VEN', data), worldOf(data, realm)).sides.attacker.members[0];
  assert.equal(access.land, true);
  assert.equal(access.via, 'COL');
});

test('a landlocked country that takes a coast can go to sea', () => {
  const realm = start('BOL', { lands: { CHL: land() } });
  const world = worldOf(data, realm);
  assert.equal(of(world, 'BOL').landlocked, false);
  const { access } = createWar(warConfig(realm, 'ECU', data), world).sides.attacker.members[0];
  assert.equal(access.sea, true);
  assert.ok(access.route.km > 1000);
});

// ------------------------------------------------------------ after a war

test('a war takes its time and its losses, and the losses are made up slowly', () => {
  const realm = start();
  const after = fought(realm, 'BOL', { result: 'defensor', toll: { PER: { tanks: 120, aircraft: 9.5 }, BOL: { tanks: 27 } } });
  assert.equal(after.week, 30);
  near(after.chest, realm.chest); // in a war everything goes to the front
  const world = worldOf(data, after);
  assert.equal(of(world, 'PER').tanks, 120);
  assert.equal(of(world, 'BOL').tanks, 27);
  const later = worldOf(data, wait(after, 52, data));
  near(of(later, 'PER').tanks, 120 + 240 / R.renewalYears, 0.01);
  assert.equal(of(worldOf(data, wait(after, 52 * 60, data)), 'PER').tanks, 240);
});

test('land signed away or taken without a treaty is yours after the war', () => {
  const signed = fought(start(), 'BOL', { share: 0.13, signed: true });
  assert.deepEqual([signed.lands.BOL.share, signed.lands.BOL.loose], [0.13, 0]);
  const world = worldOf(data, signed);
  near(of(world, 'BOL').pop, 0.87 * real('BOL').pop);
  near(of(world, 'BOL').gdp, 0.87 * real('BOL').gdp);
  assert.equal(of(world, 'BOL').annexed, undefined);
  assert.ok(world.treaties.length === data.treaties.length);
  // A second war takes a part of what was left.
  const again = fought(signed, 'BOL', { share: 0.5 });
  near(again.lands.BOL.share, 0.13 + 0.87 * 0.5);
  near(again.lands.BOL.loose, 0.87 * 0.5);
});

test('taking a whole country captures some of its arms and scares the world more than a treaty', () => {
  const treaty = fought(start(), 'BOL', { share: 0.13, signed: true });
  const whole = fought(start(), 'BOL', { share: 1 });
  assert.ok(whole.alarm > treaty.alarm + 10, `${whole.alarm} ${treaty.alarm}`);
  assert.equal(of(worldOf(data, whole), 'PER').tanks, real('PER').tanks + Math.round(R.capturedShare * real('BOL').tanks));
  assert.ok(budget(whole, data).sanctions > budget(treaty, data).sanctions);
  assert.ok(wait(whole, 5 * 52, data).alarm < whole.alarm);
});

test('who attacks and loses gives up land of its own', () => {
  const after = fought(start(), 'ECU', { result: 'defensor', winner: 'defender', share: 0.1, signed: true });
  near(after.lost, 0.1);
  near(of(worldOf(data, after), 'PER').gdp, 0.9 * real('PER').gdp);
  near(budget(after, data).own, (0.9 * R.chestShare * real('PER').gdp) / 1e6);
});

test('a nuclear war ends the campaign', () => {
  const after = fought(start('IND'), 'PAK', { result: 'nuclear' });
  assert.equal(after.over, 'nuclear');
  assert.equal(act(after, { do: 'civil', money: 1 }, data), after);
  assert.equal(wait(after, 52, data), after);
});

// ------------------------------------------------------- the rest of the world

test('the more a country takes, the more others join its next victim', () => {
  const calm = start();
  assert.deepEqual(fears(calm, 'ECU', data), []);
  const count = (alarm) => {
    let total = 0;
    for (let seed = 1; seed <= 30; seed++) total += fears({ ...calm, seed, alarm }, 'ECU', data).length;
    return total / 30;
  };
  assert.ok(count(30) > 0.3, `${count(30)}`);
  assert.ok(count(90) > 2 * count(30), `${count(90)}`);
  const scared = { ...calm, seed: 3, alarm: 90 };
  const list = fears(scared, 'ECU', data);
  assert.deepEqual(fears(scared, 'ECU', data), list); // the same each time it is looked at
  assert.ok(!list.includes('PER') && !list.includes('ECU'));
  const config = warConfig(scared, 'ECU', data);
  assert.deepEqual(config.choices.joined, { attacker: [], defender: list });
  const line = coalitions(config, data.treaties).defenders.map((d) => d.id);
  for (const id of list) assert.ok(line.includes(id), id);
});

test('the place in the world goes up with what is taken', () => {
  const alone = rank(worldOf(data, start()), 'PER');
  const grown = rank(worldOf(data, start('PER', { lands: { COL: land(1, { grown: 1 }), CHL: land(1, { grown: 1 }) } })), 'PER');
  assert.ok(alone.gdp > 40 && alone.gdp < 60, `${alone.gdp}`);
  assert.ok(grown.gdp < alone.gdp - 10, `${grown.gdp}`);
  assert.equal(rank(worldOf(data, start('USA')), 'USA').force, 1);
});

test('the war of a campaign is played with the engine there was', () => {
  const realm = start('IND');
  let war = createWar(warConfig(realm, 'BGD', data), worldOf(data, realm));
  assert.equal(war.attacker, 'IND');
  while (!war.over) war = playWeek(war);
  const after = settle(realm, war, data);
  assert.equal(after.week, war.week);
  assert.equal(after.wars.length, 1);
  assert.equal(after.wars[0].against, 'BGD');
  assert.notEqual(warConfig(after, 'BGD', data).seed, warConfig(realm, 'BGD', data).seed);
});

test('a war that was already going on is not started again after it is settled', () => {
  const realm = start('RUS');
  assert.ok(createWar(warConfig(realm, 'UKR', data), worldOf(data, realm)).front);
  const after = fought(realm, 'UKR', { result: 'alto_el_fuego' });
  assert.equal(createWar(warConfig(after, 'UKR', data), worldOf(data, after)).front, null);
});

// ---------------------------------------------------- the land on the map

const drawn = { ...data, land: createLand({ ...data, world: load('world') }, topojson) };

test('the map knows how much of each country is held, and the front goes on from there', () => {
  const realm = start('PER', { lands: { ECU: land(0.3) } });
  const world = { ...worldOf(data, realm), land: drawn.land };
  assert.deepEqual(world.held, { ECU: 0.3 });
  const war = createWar(warConfig(realm, 'ECU', data), world);
  // With half of what was left, 0.3 + 0.7 / 2 of the country.
  const here = theatre({ ...war, control: 0.5 }, world).occupied.km;
  const whole = theatre({ ...createWar(warConfig(start(), 'ECU', data), drawn), control: 0.65 }, drawn).occupied.km;
  near(here, whole);
});

test('what is held is drawn next to the empire: whole countries and strips of others', () => {
  const realm = start('PER', { lands: { ECU: land(), COL: land(0.2), CHL: land(0.1), JPN: land(0.1) } });
  const all = Object.fromEntries(holdings(realm, drawn).map((h) => [h.id, h]));
  assert.deepEqual([all.ECU.whole, all.COL.whole], [true, false]);
  // The strip of Colombia is as wide as its share asks for, from the border with Ecuador or Peru.
  const points = drawn.land.patches('COL');
  const inside = points.filter(({ at }) => Math.min(...all.COL.entry.map((p) => distanceKm({ lng: p[0], lat: p[1] }, { lng: at[0], lat: at[1] }))) <= all.COL.km);
  const weight = (list) => list.reduce((sum, p) => sum + p.weight, 0);
  assert.ok(Math.abs(weight(inside) / weight(points) - 0.2) < 0.05, `${weight(inside) / weight(points)}`);
  assert.ok(all.JPN.entry.length > 0); // across the sea, from its nearest coast
});

// ------------------------------------------------------- before a war

test('a few quick wars say how likely it is to win and what it costs', () => {
  const seen = (you, target) => {
    const steps = scout(warConfig(start(you), target, data), data, { runs: 40 });
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
  };
  const strong = seen('BRA', 'URY');
  assert.ok(strong.win > 0.9 && strong.annex > 0.9, JSON.stringify(strong));
  assert.ok(strong.weeks > 0 && strong.soldiers > 0);
  const weak = seen('URY', 'BRA');
  assert.ok(weak.win < 0.1, JSON.stringify(weak));
  assert.equal(strong.runs, 40);
  assert.deepEqual(seen('BRA', 'URY'), strong);
});

test('the prize of a target is what it would add now and once it is integrated', () => {
  const { now, later, soldiers, people } = prize(start(), 'ECU', data);
  const { gdp, pop } = real('ECU');
  near(now, (R.tributeShare * R.landYield * gdp) / 1e6);
  near(later, (R.tributeShare * gdp) / 1e6);
  near(people, pop);
  near(soldiers, (pop * R.garrisonPer1000) / 1000);
  // Of a country already held in part, only the rest.
  near(prize(start('PER', { lands: { ECU: land(0.25) } }), 'ECU', data).later, (0.75 * R.tributeShare * gdp) / 1e6);
});

test('the scouts say whether the army has a way to get there', () => {
  const realm = createRealm({ you: 'PER' }, data);
  const see = (target) => {
    const steps = scout(warConfig(realm, target, data), worldOf(data, realm), { runs: 4 });
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
  };
  assert.equal(see('BOL').way, 'land');
  assert.deepEqual([see('SUR').way, see('SUR').stuck, see('SUR').win], ['sea', 1, 0]); // a sea away from its bases
  assert.deepEqual([see('PRY').way, see('PRY').stuck, see('PRY').win], [null, 1, 0]); // no coast and no common border
});

test('one can withdraw from a war: its losses and its rejection stay, and no land is won', () => {
  const realm = createRealm({ you: 'BRA' }, data);
  const world = worldOf(data, realm);
  let war = createWar(warConfig(realm, 'URY', data), world);
  for (let i = 0; i < 5; i++) war = play(war, 'attacker', { do: 'week', orders: { land: 1, air: 1, sea: 1, posture: 'ofensiva' } }, world).state;
  assert.equal(war.over, null);
  const after = settle(realm, withdraw(war), data);
  assert.deepEqual(after.lands, {});
  assert.ok(after.alarm > 0 && after.left.BRA.people < 1);
  assert.deepEqual([after.week, after.wars[0].result, after.wars[0].cause], [5, 'alto_el_fuego', 'retirada']);
  assert.match(after.log.at(-1).text, /Te retiras de la guerra contra \{URY\}/);
  assert.equal(war.over, null); // the war itself is not touched
});

test('a war that changes no border is in the annals too, and a campaign has begun with its first decision', () => {
  const realm = createRealm({ you: 'PER' }, data);
  const world = worldOf(data, realm);
  let war = createWar(warConfig(realm, 'SUR', data), world);
  while (!war.over) war = play(war, 'attacker', { do: 'week', orders: { land: 0, air: 0, sea: 0, posture: 'defensiva' } }, world).state;
  assert.match(settle(realm, war, data).log.at(-1).text, /guerra contra \{SUR\}[^.]*sin cambiar la frontera/);
  assert.equal(begun(realm), false);
  assert.equal(begun(act(realm, { do: 'buy', kind: 'tanks', n: 1 }, data)), true);
  assert.equal(begun(act(realm, { do: 'civil', money: 5 }, data)), true);
  assert.equal(begun(wait(realm, 13, data)), true);
});
