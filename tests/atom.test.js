// What it takes to make nuclear weapons in a campaign, and what the world does about it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { R } from '../app/js/engine/params.js';
import { act, budget, capacity, checkedRealm, createRealm, delay, limits, project, wait } from '../app/js/engine/realm.js';
import { able, minds, needed, programme, scientists } from '../app/js/engine/atom.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech', 'context', 'air', 'climate', 'science']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const near = (a, b, part = 1e-9) => assert.ok(Math.abs(a - b) <= part * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const real = (id) => data.countries.find((c) => c.id === id);
const start = (you, more = {}) => {
  const realm = createRealm({ you, seed: more.seed ?? 1 }, data);
  return { ...realm, ...more, tech: { ...realm.tech, ...more.tech }, extra: { ...realm.extra, ...more.extra } };
};
const BOMB = { do: 'research', branch: 'nuclear' };
const working = (realm) => realm.works.find(({ branch }) => branch === 'nuclear');
const RICH = { chest: 1e7 };
/** The programme of Brazil under way, found out or not. */
const going = (more = {}) => act(start('BRA', { ...RICH, ...more }), BOMB, data);

test('the scientists of a country are those it publishes', () => {
  const [per, year] = data.science.CHL;
  const chile = minds('CHL', data);
  near(chile.n, (per * real('CHL').pop) / 1e6);
  assert.deepEqual([chile.year, chile.known], [year, true]);
});

test('who publishes none has an estimate that says so', () => {
  // From what it spends on research, at its prices.
  const peru = minds('PER', data);
  const { gdp, prices } = real('PER');
  assert.equal(peru.known, false);
  near(peru.n, (data.tech.PER.rd[0] / 100) * (gdp / 1e6) / (R.mindCost * prices));
  // Without that either, from the countries that are as rich.
  const haiti = minds('HTI', data);
  assert.equal(haiti.known, false);
  assert.ok(haiti.n > 100 && haiti.n < 5000, `${haiti.n}`);
  // Who already has the bomb had the people for it.
  assert.equal(minds('PRK', data).n, needed(1));
  for (const { id } of data.countries) assert.ok(Number.isFinite(minds(id, data).n) && minds(id, data).n >= 0, id);
});

test('not every country has the people: some could, most could not', () => {
  near(needed(1), R.atomTeam / R.atomPart);
  const can = able(data);
  assert.ok(can.has('IRN') && can.has('ZAF') && can.has('JPN') && can.has('BRA'));
  for (const id of ['CHL', 'PER', 'ECU', 'BOL', 'GTM', 'COL', 'HTI', 'URY']) assert.ok(!can.has(id), id);
  assert.ok(can.size > 30 && can.size < 0.35 * data.countries.length, `${can.size}`);
});

test('money is not enough: without scientists the bomb cannot be started', () => {
  const chile = start('CHL', RICH);
  assert.equal(project(chile, 'nuclear', data).minds, needed(1));
  assert.equal(project(chile, 'land', data).minds, 0);
  assert.equal(act(chile, BOMB, data), chile);
  assert.ok(working(act(start('CHL', { ...RICH, minds: needed(1) }), BOMB, data)));
  // A better bomb takes more of them.
  assert.ok(needed(2) > needed(1));
});

test('nor are scientists enough: the price is that of a real programme', () => {
  const { price } = project(start('IRN'), 'nuclear', data);
  near(price, R.techNuclear1 * real('IRN').prices);
  assert.equal(act(start('IRN', { chest: price - 1 }), BOMB, data).works.length, 0);
  assert.equal(act(start('IRN', { chest: price }), BOMB, data).works.length, 1);
  // It is many years of all the money of a poor country, and only months of a rich one.
  const years = (you) => project(start(you), 'nuclear', data).price / budget(start(you), data).total;
  assert.ok(years('BOL') > 5 && years('GTM') > 3 && years('DEU') < 0.5, `${years('BOL')} ${years('GTM')} ${years('DEU')}`);
});

test('scientists are trained in years, and only as many as there is someone to teach', () => {
  const realm = start('CHL', RICH);
  const most = limits(realm, data).train;
  assert.equal(most, Math.floor(R.mindGrow * scientists(realm, data).total));
  const taught = act(realm, { do: 'train', n: most }, data);
  near(realm.chest - taught.chest, most * R.mindYears * R.mindCost * real('CHL').prices);
  assert.equal(limits(taught, data).train, 0);
  assert.equal(act(realm, { do: 'train', n: most + 1 }, data), realm);
  assert.equal(limits(start('CHL', { chest: 0 }), data).train, 0);
  const early = wait(taught, 52, data);
  near(scientists(early, data).total, scientists(realm, data).total);
  const done = wait(taught, 52 * R.mindYears, data);
  near(scientists(done, data).total, scientists(realm, data).total + most);
  assert.match(done.log.at(-1).text, /Terminan su formación [\d.]+ científicos/);
  // Guatemala would never get there.
  assert.ok(limits(start('GTM', RICH), data).train < 20);
});

test('what is conquered brings its scientists, and the dead are missed', () => {
  const plain = scientists(start('CHL'), data).total;
  const lands = { ARG: { share: 1, loose: 0, grown: 1 } };
  near(scientists(start('CHL', { lands }), data).total, plain + minds('ARG', data).n);
  const fresh = scientists(start('CHL', { lands: { ARG: { ...lands.ARG, grown: 0 } } }), data).total;
  near(fresh, plain + R.landYield * minds('ARG', data).n);
  near(scientists(start('CHL', { gone: { CHL: real('CHL').pop / 4 } }), data).total, 0.75 * plain);
});

test('a programme starts in secret and may be found out while it goes on', () => {
  const secret = going();
  assert.equal(secret.found, null);
  let found = 0;
  for (let seed = 1; seed <= 300; seed++) found += wait(going({ seed }), 52, data).found !== null;
  assert.ok(Math.abs(found / 300 - R.atomFound) < 0.08, `${found / 300}`);
});

test('when it is found out the sanctions are those of Iran: less money and no arms from abroad', () => {
  const secret = going();
  const known = { ...secret, found: 0 };
  const [before, after] = [secret, known].map((realm) => budget(realm, data));
  assert.equal(before.nuclear, 0);
  near(after.nuclear, R.atomIncome * (after.own + after.lands + after.civil));
  near(after.total, before.total - after.nuclear);
  for (const kind of ['tanks', 'aircraft', 'ships']) {
    assert.ok(capacity(secret, data)[kind].abroad > 0);
    assert.equal(capacity(known, data)[kind].abroad, 0);
  }
  // Who makes no tanks can no longer get any.
  const mexico = start('MEX', { found: 0, tech: { nuclear: 1 } });
  assert.equal(delay(mexico, 'tanks', 1, data), null);
});

test('the bomb cannot be hidden: with it the sanctions come, and they stay', () => {
  const secret = { ...going(), seed: 1 };
  const { ready } = working(secret);
  assert.ok(ready >= 52 * R.nuclearYears);
  const done = wait({ ...secret, works: secret.works.map((work) => ({ ...work, ready: 13 })) }, 13, data);
  assert.equal(done.tech.nuclear, 1);
  assert.equal(done.found, 13);
  assert.ok(done.alarm >= R.nuclearAlarm - R.alarmFade);
  assert.match(done.log.map(({ text }) => text).join(' '), /sanciones/);
  const later = wait(done, 520, data);
  assert.equal(later.found, 13);
  assert.ok(budget(later, data).nuclear > 0);
  assert.equal(later.log.filter(({ text }) => /sanciones/.test(text)).length, 1);
});

test('a programme that is known may be bombed, which sets it back', () => {
  let hits = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const realm = { ...going({ seed }), found: 0 };
    const after = wait(realm, 52, data);
    const late = working(after).ready - working(realm).ready;
    assert.equal(late % Math.round(52 * R.atomSetback), 0);
    hits += late > 0;
    if (late) assert.match(after.log.map(({ text }) => text).join(' '), /bombardean/);
  }
  assert.ok(Math.abs(hits / 300 - R.atomStrike) < 0.06, `${hits / 300}`);
  // Nobody bombs who already has the bomb.
  for (let seed = 1; seed <= 60; seed++) {
    const armed = act(start('BRA', { ...RICH, seed, tech: { nuclear: 1 }, found: 0 }), BOMB, data);
    assert.equal(working(wait(armed, 52, data)).ready, working(armed).ready);
  }
});

test('who already had nuclear weapons has no such sanctions', () => {
  const india = act(start('IND', RICH), BOMB, data);
  assert.equal(programme(india, data).exempt, true);
  for (const realm of [wait(start('IND'), 520, data), wait(india, 520, data)]) {
    assert.equal(realm.found, null);
    assert.equal(budget(realm, data).nuclear, 0);
  }
});

test('a country can give it up, and the sanctions are lifted', () => {
  const armed = start('BRA', { ...RICH, found: 0, tech: { nuclear: 1, land: 1 }, extra: { warheads: 8 } });
  const orders = act(act(armed, { do: 'buy', kind: 'warheads', n: 5 }, data), BOMB, data);
  const free = act(orders, { do: 'disarm' }, data);
  assert.deepEqual([free.tech.nuclear, free.extra.warheads, free.orders.warheads, free.found, free.works.length], [0, 0, 0, null, 0]);
  assert.equal(free.tech.land, 1);
  assert.equal(budget(free, data).nuclear, 0);
  assert.ok(capacity(free, data).tanks.abroad > 0);
  assert.equal(free.chest, orders.chest); // the money is not given back
  assert.equal(wait(free, 520, data).found, null);
  // Nothing to give up.
  const none = start('BRA');
  assert.equal(act(none, { do: 'disarm' }, data), none);
  const india = start('IND');
  assert.equal(act(india, { do: 'disarm' }, data), india);
});

test('a campaign is kept with its programme, and those kept before it existed go on', () => {
  const realm = act({ ...going(), found: 0, minds: 500 }, { do: 'train', n: 100 }, data);
  const again = checkedRealm(JSON.parse(JSON.stringify(realm)), data);
  assert.deepEqual(again, realm);
  const { found, minds: taught, ...old } = JSON.parse(JSON.stringify(start('PER')));
  const back = checkedRealm(old, data);
  assert.deepEqual([back.found, back.minds], [null, 0]);
  assert.equal(checkedRealm({ ...realm, found: 'ayer' }, data), null);
  assert.equal(checkedRealm({ ...realm, minds: -1 }, data), null);
});
