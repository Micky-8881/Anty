import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seaRoute } from '../app/js/engine/sea.js';
import { distanceKm, access } from '../app/js/engine/geography.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const sea = load('sea');
const byId = Object.fromEntries(load('countries').map((c) => [c.id, c]));
const data = { byId, bases: load('bases'), points: load('points') };

const along = (path) => path.slice(1).reduce((sum, [lng, lat], i) =>
  sum + distanceKm({ lat: path[i][1], lng: path[i][0] }, { lat, lng }), 0);
const naval = (cid) => new Set(sea.ports[cid].filter((port) => port[4]).map((port) => port[0]));

test('China reaches Japan by sea between two of their ports', () => {
  const route = seaRoute(sea, ['CHN'], 'JPN');
  assert.ok(route.km >= 700 && route.km <= 2500, `${route.km}`);
  assert.ok(sea.ports.CHN.some(([name]) => name === route.from));
  assert.ok(sea.ports.JPN.some(([name]) => name === route.to));
  assert.deepEqual(route.path[0], sea.ports.CHN.find(([name]) => name === route.from).slice(1, 3));
  assert.deepEqual(route.path.at(-1), sea.ports.JPN.find(([name]) => name === route.to).slice(1, 3));
});

test('Britain reaches India through Suez', () => {
  const route = seaRoute(sea, ['GBR'], 'IND');
  assert.ok(route.path.some(([lng, lat]) => Math.abs(lng - 32.5) <= 3 && Math.abs(lat - 30) <= 3));
  assert.ok(route.km > 9000 && route.km < 13000, `${route.km}`);
});

test('the reported length is the length of the drawn path', () => {
  for (const [from, to] of [['CHN', 'JPN'], ['USA', 'DEU'], ['RUS', 'USA'], ['BRA', 'ZAF']]) {
    const route = seaRoute(sea, [from], to);
    assert.ok(Math.abs(route.km - along(route.path)) <= route.km * 0.02, `${from}-${to} ${route.km} ${along(route.path)}`);
  }
});

test('warships sail from a naval base when the country has one marked', () => {
  const route = seaRoute(sea, ['USA'], 'JPN', { naval: true });
  assert.ok(naval('USA').has(route.from), route.from);
});

test('no port, no route', () => {
  assert.equal(seaRoute(sea, ['BOL'], 'JPN'), null);
  assert.equal(seaRoute(sea, ['JPN'], 'BOL'), null);
});

test('access measures the sea route when the network is given', () => {
  const straight = access(byId.GBR, byId.IND, { ...data, friends: [] });
  assert.equal(straight.route, null);
  const sailed = access(byId.GBR, byId.IND, { ...data, friends: [], sea });
  assert.ok(sailed.km > straight.km + 2000, `${sailed.km} ${straight.km}`);
  assert.ok(sailed.route.path.length > 20);
  assert.ok(sailed.weeks >= 3, `${sailed.weeks}`);
});

test('without ports the straight-line distance is used', () => {
  const way = access(byId.CHN, byId.JPN, { ...data, friends: [], sea: { ...sea, ports: {} } });
  assert.equal(way.route, null);
  assert.equal(way.km, Math.round(distanceKm(byId.CHN, byId.JPN)));
  assert.equal(way.sea, true);
});

test('a route can go to one port of a country instead of the closest', () => {
  const closest = seaRoute(sea, ['USA'], 'JPN');
  const chosen = sea.ports.JPN.map(([name]) => name).filter((name) => name !== closest.to)[0];
  const route = seaRoute(sea, ['USA'], 'JPN', { port: chosen });
  assert.equal(route.to, chosen);
  assert.ok(route.km >= closest.km);
  assert.deepEqual(seaRoute(sea, ['USA'], 'JPN'), closest);
  assert.equal(seaRoute(sea, ['USA'], 'JPN', { port: 'no such port' }), null);
});
