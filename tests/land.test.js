import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { geoContains } from 'd3';
import * as topojson from 'topojson-client';
import { createLand } from '../app/js/anim/land.js';
import { distanceKm } from '../app/js/engine/geodesy.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const countries = load('countries');
const world = load('world');
const land = createLand({ countries, world }, topojson);
const byId = Object.fromEntries(countries.map((c) => [c.id, c]));
const shapes = new Map(topojson.feature(world, world.objects.countries).features.map((f) => [String(f.id), f]));
const shape = (id) => shapes.get(byId[id].ccn3);
const km = (a, b) => distanceKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });

test('the patches of a country add up to its real area', () => {
  for (const id of ['JPN', 'IRN', 'POL', 'IND', 'CUB']) {
    const patches = land.patches(id);
    const area = patches.reduce((sum, p) => sum + p.weight, 0) * patches.km2;
    const real = byId[id].areaKm2;
    assert.ok(Math.abs(area / real - 1) < 0.04, `${id}: ${Math.round(area)} km² of ${real}`);
    assert.ok(patches.length > 150 && patches.length < 1200, `${id}: ${patches.length} patches`);
  }
});

test('the point of each patch is on the land of the country', () => {
  for (const id of ['JPN', 'UKR', 'RUS']) {
    const patches = land.patches(id).filter((p) => p.weight > 0.3);
    assert.ok(patches.length > 100, `${id}: ${patches.length}`);
    const wet = patches.filter((p) => !geoContains(shape(id), p.at));
    assert.ok(wet.length <= patches.length * 0.01, `${id}: ${wet.length} of ${patches.length} at sea`);
  }
});

test('it knows whether a point is on the land of a country', () => {
  for (const [id, at, expected] of [['JPN', [138.5, 36.2], true], ['JPN', [135, 39.5], false], ['UKR', [30.5, 50.4], true],
    ['UKR', [37.6, 55.7], false], ['RUS', [37.6, 55.7], true], ['RUS', [-175, 66], true], ['ZAF', [28.3, -29.6], false]]) {
    assert.equal(land.holds(id, at), expected, `${id} ${at}`);
    assert.equal(geoContains(shape(id), at), expected, `d3 ${id} ${at}`);
  }
});

test('it tells dry land from the sea anywhere', () => {
  for (const [at, expected] of [[[138.5, 36.2], true], [[135, 39.5], false], [[45, 9.5], true], [[-30, 40], false],
    [[134, -25], true], [[178, 66.5], true], [[20.9, 42.6], true], [[56.5, 25.8], false]]) {
    assert.equal(land.dry(at), expected, `${at}`);
  }
});

test('a common border is the line both countries share', () => {
  const border = land.border('UKR', ['RUS']);
  assert.ok(border.length > 50, `${border.length}`);
  for (const [lng, lat] of border) assert.ok(lng > 22 && lng < 41 && lat > 44 && lat < 53, `${lng},${lat}`);
  assert.deepEqual(land.border('JPN', ['CHN']), []);
  const east = (points) => Math.max(...points.map((p) => p[0]));
  assert.ok(east(land.border('POL', ['RUS', 'BLR'])) > east(land.border('POL', ['RUS'])));
});

test('the points of a border are evenly spaced, also along a straight line in the desert', () => {
  for (const [id, neighbour] of [['LBY', 'EGY'], ['UKR', 'RUS'], ['CAN', 'USA'], ['GUY', 'VEN']]) {
    const border = land.border(id, [neighbour]);
    assert.ok(border.length > 30 && border.length < 320, `${id}: ${border.length}`);
    const gaps = border.map((p, i) => Math.min(...border.filter((_, j) => j !== i).map((q) => km(p, q)))).sort((a, b) => a - b);
    // A border can have a short stretch far from the rest, as Canada's south of Alaska.
    const gap = gaps[Math.floor(gaps.length * 0.98)];
    assert.ok(gap < 45, `${id}: ${gap.toFixed(0)} km from one point to the next`);
  }
});

test('the reach of an advance covers the share of the country that is asked for', () => {
  for (const [id, entry] of [['UKR', land.border('UKR', ['RUS'])], ['IRN', [[56.3, 27.2]]], ['GUY', land.border('GUY', ['VEN'])]]) {
    const reach = land.reach(id, entry);
    // Points spread evenly over the country, none of them from the code under test.
    const inside = [];
    const box = [0, 1].map((k) => shape(id).geometry.coordinates.flat(shape(id).geometry.type === 'Polygon' ? 1 : 2).map((p) => p[k]))
      .map((list) => [Math.min(...list), Math.max(...list)]);
    const [low, high] = box[1].map((lat) => Math.sin((lat * Math.PI) / 180));
    for (let i = 0; inside.length < 3000; i++) {
      const at = [box[0][0] + ((i * 0.7548776662) % 1) * (box[0][1] - box[0][0]),
        (Math.asin(low + ((i * 0.5698402909) % 1) * (high - low)) * 180) / Math.PI];
      if (geoContains(shape(id), at)) inside.push(Math.min(...entry.map((p) => km(p, at))));
    }
    for (const share of [0.01, 0.05, 0.17, 0.5, 0.9]) {
      const covered = inside.filter((d) => d <= reach(share)).length / inside.length;
      assert.ok(Math.abs(covered - share) < 0.008, `${id}: ${covered} instead of ${share}`);
    }
    assert.equal(reach(0), 0);
    assert.ok(reach(1) >= Math.max(...inside) - 20);
  }
});

test('Australia is the continent, not the islet that shares its number, and Kosovo is drawn', () => {
  for (const id of ['AUS', 'UNK']) {
    const patches = land.patches(id);
    const area = patches.reduce((sum, p) => sum + p.weight, 0) * patches.km2;
    assert.ok(Math.abs(area / byId[id].areaKm2 - 1) < 0.04, `${id}: ${Math.round(area)} of ${byId[id].areaKm2}`);
  }
  assert.ok(geoContains(land.shape('AUS'), [134, -25]));
});

test('a country the map does not draw has no patches', () => {
  assert.equal(land.patches('XXX').length, 0);
});
