import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { distanceKm, gapKm, access } from '../app/js/engine/geography.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const byId = Object.fromEntries(load('countries').map((c) => [c.id, c]));
const data = { byId, bases: load('bases'), points: load('points') };
const go = (from, to, friends = []) => access(byId[from], byId[to], { ...data, friends });

test('great-circle distance between Tokyo and Osaka is about 400 km', () => {
  const km = distanceKm({ lat: 35.68, lng: 139.69 }, { lat: 34.69, lng: 135.5 });
  assert.ok(km > 385 && km < 410, `${km}`);
});

test('the gap between two countries is measured between their territories', () => {
  assert.ok(gapKm('CHN', 'JPN', data) < 1000);
  assert.ok(gapKm('CHN', 'USA', data) > 2000);
  assert.ok(gapKm('FRA', 'DEU', data) < 30);
  assert.ok(gapKm('TUV', 'AUS', data) > 1000); // no outline: uses the centre
});

test('China reaches Japan by sea only, with its air force in range', () => {
  const way = go('CHN', 'JPN');
  assert.equal(way.land, false);
  assert.equal(way.sea, true);
  assert.equal(way.airNear, true);
  assert.ok(way.weeks >= 1 && way.weeks <= 2, `${way.weeks}`);
});

test('neighbours cross by land at once', () => {
  const way = go('FRA', 'DEU');
  assert.equal(way.land, true);
  assert.equal(way.weeks, 0);
  assert.equal(way.airNear, true);
});

test('an ally next door lends its air bases and its ports to who attacks', () => {
  const alone = go('USA', 'IRN');
  assert.deepEqual([alone.port, alone.via], ['IRN', null]);
  const hosted = access(byId.USA, byId.IRN, { ...data, friends: ['IRQ'], hosts: ['IRQ'] });
  assert.deepEqual([hosted.port, hosted.via, hosted.land], ['IRQ', 'IRQ', false]);
  const cuba = access(byId.CHN, byId.USA, { ...data, friends: ['CUB'], hosts: ['CUB'] });
  assert.deepEqual([cuba.airNear, cuba.port], [true, 'USA']); // within range, but an island
  assert.equal(access(byId.CHN, byId.USA, { ...data, friends: ['CUB'] }).airNear, false); // it only sends material
});

test('a landlocked country far away cannot reach an island', () => {
  const way = go('BOL', 'JPN');
  assert.equal(way.land, false);
  assert.equal(way.sea, false);
  assert.equal(way.airNear, false);
});

test('the United States already has troops and aircraft around Japan', () => {
  const way = go('USA', 'JPN');
  assert.ok(way.basedTroops >= 56601, `${way.basedTroops}`);
  assert.equal(way.airNear, true);
  assert.ok(way.weeks >= 2, `${way.weeks}`);
});

test('China has no air base within range of the United States', () => {
  assert.equal(go('CHN', 'USA').airNear, false);
});

test('allied territory opens a land route', () => {
  assert.equal(go('FRA', 'POL').land, false);
  const way = go('FRA', 'POL', ['DEU']);
  assert.equal(way.land, true);
  assert.equal(way.weeks, 1);
});

test('a landlocked country can be reached through the ports of a friendly neighbour', () => {
  assert.equal(go('USA', 'CZE').sea, false);
  const way = go('USA', 'CZE', ['DEU']);
  assert.equal(way.sea, true);
  assert.ok(way.weeks >= 3, `${way.weeks}`);
});

test('a way through a third country says from which one the war is entered', () => {
  assert.equal(go('RUS', 'UKR').via, null);
  assert.equal(go('CHN', 'JPN').via, null);
  assert.equal(go('CHN', 'KOR', ['PRK']).via, 'PRK');
  assert.equal(go('FRA', 'UKR', ['DEU', 'POL']).via, 'POL');
  assert.equal(go('USA', 'CZE', ['DEU']).via, 'DEU'); // from the port of a neighbour
});

test('air range from home is told apart from range from bases abroad', () => {
  const near = go('CHN', 'JPN');
  const far = go('USA', 'JPN');
  assert.equal(near.airHome, true);
  assert.equal(far.airHome, false);
  assert.equal(far.airNear, true);
});
