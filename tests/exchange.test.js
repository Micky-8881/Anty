import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { geoInterpolate, geoDistance } from 'd3';
import * as topojson from 'topojson-client';
import { createWar } from '../app/js/engine/campaign.js';
import { createLand } from '../app/js/anim/land.js';
import { attacks as waves } from '../app/js/engine/escalation.js';
import { exchange, flightAt } from '../app/js/anim/exchange.js';
import { createCamera } from '../app/js/ui/camera.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = { countries: load('countries'), bases: load('bases'), points: load('points'), treaties: load('treaties'), world: load('world') };
data.land = createLand(data, topojson);
const ended = (attacker, defender, by, answer, { seed = 1, choices } = {}) => ({ ...createWar({ attacker, defender, seed, choices }, data),
  over: { result: 'nuclear', cause: 'nuclear', reason: 'x', launch: { by, answer } } });

test('only a war that ends with nuclear weapons has an attack to show', () => {
  const war = createWar({ attacker: 'USA', defender: 'RUS', seed: 1 }, data);
  assert.equal(exchange(war, data), null);
  assert.equal(exchange({ ...war, over: { result: 'agresor', cause: 'moral', reason: 'x' } }, data), null);
  assert.deepEqual(waves(war), []);
});

test('first goes who launches and then who answers, each to the countries of the other side', () => {
  const nato = ended('RUS', 'UKR', 'RUS', 'USA', { choices: { joined: { attacker: [], defender: ['nato'] } } });
  const [first, second] = waves(nato);
  assert.deepEqual([first.by, first.side, second.by, second.side], ['RUS', 'attacker', 'USA', 'defender']);
  // The main country and those with nuclear weapons, not the thirty of the alliance.
  assert.deepEqual([...first.to].sort(), ['FRA', 'GBR', 'UKR', 'USA']);
  assert.deepEqual(second.to, ['RUS']);
  assert.deepEqual(waves(ended('PRK', 'KOR', 'PRK', null)).map((w) => w.by), ['PRK'], 'nobody answers');
});

test('the points are drawn by lot inside each country: another war has others', () => {
  const plan = exchange(ended('USA', 'RUS', 'RUS', 'USA'), data);
  assert.ok(plan.flights.length >= 12 && plan.flights.length <= 60);
  for (const { by, to, from, at } of plan.flights) {
    assert.ok(data.land.holds(by, from), `${by} ${from}`);
    assert.ok(data.land.holds(to, at), `${to} ${at}`);
  }
  assert.deepEqual(exchange(ended('USA', 'RUS', 'RUS', 'USA'), data), plan, 'the same war, the same picture');
  const other = exchange(ended('USA', 'RUS', 'RUS', 'USA', { seed: 2 }), data);
  assert.equal(plan.flights.filter(({ at }) => other.flights.some((f) => f.at.join() === at.join())).length <= 2, true);
});

test('what a country has across the ocean is left out', () => {
  const plan = exchange(ended('RUS', 'FRA', 'RUS', 'FRA'), data);
  const paris = [2.35, 48.86];
  const french = plan.flights.flatMap((f) => [...(f.to === 'FRA' ? [f.at] : []), ...(f.by === 'FRA' ? [f.from] : [])]);
  assert.ok(french.length > 10 && french.every((at) => geoDistance(at, paris) * 6371 < 6000));
});

test('the answer flies after the first attack has arrived and everything ends before the end', () => {
  const plan = exchange(ended('IND', 'PAK', 'PAK', 'IND'), data);
  const of = (id) => plan.flights.filter((f) => f.by === id);
  assert.ok(Math.max(...of('PAK').map((f) => f.end)) <= Math.min(...of('IND').map((f) => f.start)));
  for (const { start, end } of plan.flights) assert.ok(start >= 0 && end > start && end < 1);
});

test('a missile follows the shortest way over the globe, high in the middle', () => {
  const flight = { from: [100, 60], at: [-100, 40] };
  const way = geoInterpolate(flight.from, flight.at);
  for (const part of [0, 0.25, 0.5, 0.9, 1]) assert.ok(geoDistance(flightAt(flight, part).at, way(part)) < 1e-6);
  assert.equal(flightAt(flight, 0).high, 0);
  assert.ok(Math.abs(flightAt(flight, 1).high) < 1e-9);
  assert.ok(flightAt(flight, 0.5).high > 0.1);
  assert.ok(flightAt({ from: [77, 28], at: [70, 30] }, 0.5).high < 0.05, 'a near one flies lower');
});

test('what is high over the globe is seen beyond its edge, and not behind it', () => {
  const camera = createCamera({ lng: 0, lat: 0, scale: 100, x: 200, y: 200 });
  assert.deepEqual(camera.above([10, 20], 0), camera.project([10, 20]));
  const [x] = camera.above([90, 0], 0.2);
  assert.ok(Math.abs(x - 320) < 1e-6);
  assert.equal(camera.above([180, 0], 0.2), null);
  assert.equal(camera.above([91, 0], 0), null);
  assert.ok(camera.above([95, 0], 0.2));
});
