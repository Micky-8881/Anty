import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { geoContains } from 'd3';
import * as topojson from 'topojson-client';
import { cloneState, createWar } from '../app/js/engine/campaign.js';
import { convene, negotiate } from '../app/js/engine/peace.js';
import { distanceKm } from '../app/js/engine/geodesy.js';
import { frontier } from '../app/js/anim/frontier.js';
import { createLand } from '../app/js/anim/land.js';
import { buildScene } from '../app/js/anim/scene.js';
import { theatre } from '../app/js/anim/theatre.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'airbases', 'world']
  .map((name) => [name, load(name)]));
data.land = createLand(data, topojson);
const km = (a, b) => distanceKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });
// Points spread evenly over a country, found with d3 and not with the code under test.
function spread(id, n) {
  const shape = data.land.shape(id);
  const ring = shape.geometry.coordinates.flat(2);
  const [x, y] = [0, 1].map((k) => ring.map((p) => p[k])).map((list) => [Math.min(...list), Math.max(...list)]);
  const [low, high] = y.map((lat) => Math.sin((lat * Math.PI) / 180));
  const points = [];
  for (let i = 0; points.length < n; i++) {
    const at = [x[0] + ((i * 0.7548776662) % 1) * (x[1] - x[0]),
      (Math.asin(low + ((i * 0.5698402909) % 1) * (high - low)) * 180) / Math.PI];
    if (geoContains(shape, at)) points.push(at);
  }
  return points;
}

// A war that has just ended with a winner, who asks for land.
function settling(attacker, defender, { control = 0, result = 'agresor' } = {}) {
  const state = Object.assign(cloneState(createWar({ attacker, defender, seed: 1 }, data)), { week: 20, control, over: { result, cause: 'x', reason: 'Fin.' } });
  convene(state, { attacker: false, defender: false });
  return state;
}

test('the new border leaves the winner the share of land agreed, next to where it came from', () => {
  for (const [a, d, control, result, land] of [['RUS', 'UKR', 0.3, 'agresor', 0.18], ['USA', 'CUB', 0.6, 'agresor', 0.25],
    ['RUS', 'POL', 0, 'defensor', 0.05], ['PER', 'ECU', 0, 'defensor', 0.13], ['CHN', 'TWN', 0, 'defensor', 0.02]]) {
    const state = settling(a, d, { control, result });
    const line = frontier(state, data, land);
    const loser = result === 'agresor' ? d : a;
    assert.equal(line.id, loser, `${a}>${d}`);
    const nearest = (at) => Math.min(...line.entry.map((p) => km(p, at)));
    const points = spread(loser, 2000);
    const drawn = points.filter((at) => nearest(at) <= line.km).length / points.length;
    assert.ok(Math.abs(drawn - land) <= 0.012, `${a}>${d}: ${drawn} of ${land}`);
    assert.ok(geoContains(data.land.shape(loser), line.label), `${a}>${d}: the name is off the land`);
    assert.ok(line.spots.every((at) => nearest(at) <= line.km));
  }
  // What the attacker keeps grows from the same place as what it occupied.
  const state = settling('RUS', 'UKR', { control: 0.3 });
  assert.deepEqual(frontier(state, data, 0.18).entry, buildScene(state, data).occupied.entry);
});

test('without land that changes hands, or without its outline, there is no new border', () => {
  const state = settling('RUS', 'UKR', { control: 0.3 });
  assert.equal(frontier(state, data, 0), null);
  assert.equal(frontier({ ...state, peace: null }, data, 0.1), null);
  assert.equal(frontier(settling('FJI', 'TUV', { control: 0.5 }), data, 0.1), null); // too small for the map
});

test('once the peace is signed, the armies leave the land that is given back', () => {
  let signed = null;
  for (let seed = 1; !signed && seed < 60; seed++) {
    const state = { ...settling('RUS', 'UKR', { control: 0.3 }), seed };
    const next = negotiate(state, 'attacker', { do: 'paz', land: 0.1 }).state;
    if (next.peace.signed) signed = next;
  }
  const scene = buildScene(signed, data);
  assert.deepEqual(scene.occupied.share, [0.1, 0.1]);
  assert.equal(scene.occupied.before, scene.occupied.km);
  assert.ok(Math.abs(scene.occupied.km - frontier(signed, data, 0.1).km) < 1e-6);
  const left = negotiate(settling('RUS', 'UKR', { control: 0.3 }), 'attacker', { do: 'levantarse' }).state;
  assert.deepEqual(buildScene(left, data).occupied.share, [0.3, 0.3]);
  // A defender that wins gets back what was occupied of its country.
  const free = settling('RUS', 'UKR', { control: 0.05, result: 'defensor' });
  assert.equal(buildScene(negotiate(free, 'defender', { do: 'levantarse' }).state, data).occupied.km, 0);
});

test('with an ally at the border the front is there, not at the port of the principal', () => {
  const start = (attacker) => createWar({ attacker: 'USA', defender: 'IRN', seed: 1, choices: { joined: { attacker, defender: [] } } }, data);
  const turkey = data.land.border('IRN', ['TUR']);
  const away = (war) => Math.min(...theatre(war, data).front.map((spot) => Math.min(...turkey.map((q) => km(spot, q)))));
  assert.ok(away(start(['TUR'])) < 150, String(away(start(['TUR']))));
  assert.ok(away(start([])) > 800, String(away(start([]))));
});

test('a war already going on is drawn on its real front', () => {
  const today = { ...data, context: load('context') };
  const { occupied } = buildScene(createWar({ attacker: 'RUS', defender: 'UKR', seed: 1 }, today), today);
  const held = (at) => Math.min(...occupied.entry.map((p) => km(p, at))) <= occupied.km;
  for (const [city, at] of Object.entries({ Donetsk: [37.8, 48], Luhansk: [39.3, 48.57], Melitopol: [35.37, 46.85], Mariupol: [37.55, 47.1] })) {
    assert.ok(held(at), `${city} is occupied`);
  }
  for (const [city, at] of Object.entries({ Kherson: [32.6, 46.65], Zaporizhzhia: [35.15, 47.85], Kramatorsk: [37.55, 48.73], Kharkiv: [36.25, 50],
    Dnipro: [35.05, 48.45], Odesa: [30.7, 46.5], Kyiv: [30.5, 50.45], Sumy: [34.8, 50.9] })) {
    assert.ok(!held(at), `${city} is not occupied`);
  }
  // The submarines with nuclear missiles are with the Northern Fleet, not in a closed sea.
  const [hidden] = buildScene(createWar({ attacker: 'RUS', defender: 'UKR', seed: 1 }, today), today).subs.filter((s) => s.shape === 'missileSub' && s.member === 'RUS');
  assert.ok(hidden.at[1] > 65, `${hidden.at}`);
  // The map draws Crimea apart, so the part painted is the rest: 19 % less 4.5 %.
  const points = spread('UKR', 2000);
  const drawn = points.filter(held).length / points.length;
  assert.ok(Math.abs(drawn - 0.152) <= 0.012, `${drawn}`);
});
