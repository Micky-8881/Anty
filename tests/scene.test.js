import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek } from '../app/js/engine/campaign.js';
import { PARAMS } from '../app/js/engine/params.js';
import { buildScene, place } from '../app/js/anim/scene.js';
import { distanceKm } from '../app/js/engine/geodesy.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = {
  countries: load('countries'), bases: load('bases'), points: load('points'), treaties: load('treaties'),
  industry: load('industry'), sea: load('sea'), airbases: load('airbases'),
};
const war = (attacker, defender, weeks = 0, orders = {}) => {
  let state = createWar({ attacker, defender, seed: 1 }, data);
  for (let i = 0; i < weeks && !state.over; i++) state = playWeek(state, orders);
  return state;
};
const invasion = { attacker: { land: 1, air: 1, sea: 1 } };
const SIDES = ['attacker', 'defender'];
const KINDS = { air: 'aircraft', fleets: 'ships', convoys: 'soldiers', troops: 'soldiers' };
const round = (unit) => [1, 2, 5].some((m) => Number.isInteger(Math.log10(unit / m)));
const pairs = [['CHN', 'JPN'], ['RUS', 'UKR'], ['USA', 'IRN'], ['IND', 'PAK'], ['RUS', 'POL'], ['CHN', 'TWN'],
  ['BOL', 'CHL'], ['USA', 'TUV'], ['GBR', 'IRL']];

test('icons stand for a round quantity and never more than 40 of a kind per side', () => {
  for (const [a, d] of pairs) {
    for (const weeks of [0, 6]) {
      const scene = buildScene(war(a, d, weeks, invasion), data);
      for (const unit of Object.values(scene.unit)) assert.ok(round(unit), `${a}>${d} unit ${unit}`);
      for (const side of SIDES) {
        for (const list of ['air', 'fleets', 'convoys', 'troops']) {
          const n = scene[list].filter((icon) => icon.side === side).length;
          assert.ok(n <= 40, `${a}>${d} w${weeks} ${side} ${list} ${n}`);
        }
      }
    }
  }
});

test('the icons of a group add up to about what the group has', () => {
  const state = war('CHN', 'JPN', 4);
  const scene = buildScene(state, data);
  for (const side of SIDES) {
    for (const [list, kind] of [['air', 'aircraft'], ['troops', 'soldiers']]) {
      const icons = scene[list].filter((icon) => icon.side === side);
      if (!icons.length) continue;
      const totals = new Map(icons.map((icon) => [icon.member, icon.count]));
      const real = [...totals.values()].reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(icons.length * scene.unit[kind] - real) <= scene.unit[kind] * (totals.size + 1),
        `${side} ${list}: ${icons.length}×${scene.unit[kind]} vs ${real}`);
    }
  }
});

test('aircraft take off from a base of their side or from a carrier at sea', () => {
  for (const [a, d] of [['CHN', 'JPN'], ['USA', 'IRN'], ['RUS', 'UKR']]) {
    const state = war(a, d, 8, invasion);
    const scene = buildScene(state, data);
    assert.ok(scene.air.length > 0, `${a}>${d}`);
    const places = [...scene.bases.map((b) => [b.lng, b.lat]), ...scene.carriers.map((c) => c.at)];
    for (const flight of scene.air) {
      assert.ok(places.some(([lng, lat]) => lng === flight.from[0] && lat === flight.from[1]),
        `${a}>${d} ${flight.member}`);
    }
  }
});

test('a convoy moves along its route towards the theater', () => {
  const state = war('USA', 'IRN', 3, invasion);
  const scene = buildScene(state, data);
  assert.ok(scene.convoys.length > 0);
  // distance in degrees from a point to the nearest stretch of a path
  const offPath = (path, [x, y]) => Math.min(...path.slice(1).map(([bx, by], k) => {
    const [ax, ay] = path[k];
    const dx = bx - ax;
    const dy = by - ay;
    const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - f * dx, y - ay - f * dy);
  }));
  for (const [i, convoy] of scene.convoys.entries()) {
    const icons = [0, 0.5, 1].map((t) => place(scene, t).filter((s) => s.kind === 'convoy')[i]);
    assert.ok(icons[0].progress <= icons[1].progress && icons[1].progress <= icons[2].progress);
    assert.ok(icons[2].progress > icons[0].progress || icons[0].progress === 1);
    for (const icon of icons) assert.ok(offPath(convoy.path, [icon.lng, icon.lat]) < 0.5, `${convoy.member}`);
  }
});

test('a country without forces puts no icons on the map', () => {
  const state = war('USA', 'TUV');
  const scene = buildScene(state, data);
  const tuvalu = place(scene, 0).filter((icon) => icon.member === 'TUV');
  assert.deepEqual(tuvalu, []);
});

test('every icon has a place on the globe at any moment, with or without map data', () => {
  const bare = { ...data, airbases: undefined, sea: undefined };
  for (const [a, d] of pairs) {
    for (const from of [data, bare]) {
      const scene = buildScene(war(a, d, 5, invasion), from);
      for (const t of [0, 0.37, 1, 2.5]) {
        for (const icon of place(scene, t)) {
          assert.ok(Number.isFinite(icon.lng) && Number.isFinite(icon.lat), `${a}>${d} ${icon.kind} ${icon.lng},${icon.lat}`);
          assert.ok(Math.abs(icon.lat) <= 90 && Math.abs(icon.lng) <= 180, `${a}>${d} ${icon.kind}`);
          assert.ok(['air', 'ship', 'convoy', 'troop'].includes(icon.kind));
        }
      }
    }
  }
});

test('the map tells the losses of each country that has some', () => {
  const state = war('RUS', 'UKR', 10);
  const scene = buildScene(state, data);
  const russia = scene.tolls.find((t) => t.id === 'RUS');
  assert.ok(russia.soldiers > 0);
  assert.equal(russia.side, 'attacker');
});

test('a distant attacker flies from its bases near the war', () => {
  // The United States list of air bases includes those it uses abroad.
  const scene = buildScene(war('USA', 'IRN', 8, invasion), data);
  const used = scene.air.filter((f) => f.member === 'USA' && f.base).map((f) => f.base);
  assert.ok(used.some((name) => /Al Udeid|Al Dhafra|Ali Al Salem|Jaber|Mubarak|Prince Sultan/.test(name)),
    `${[...new Set(used)]}`);
});

test('a fleet ordered to stay home does not set sail', () => {
  const state = war('USA', 'IRN', 1, invasion);
  const sailing = (scene) => scene.fleets.filter((f) => f.member === 'USA' && f.sailing).length;
  assert.ok(sailing(buildScene(state, data)) > 0);
  assert.equal(sailing(buildScene(state, data, { attacker: { sea: 0 } })), 0);
});

test('the fleet on its way is the part that will fight', () => {
  const state = war('CHN', 'JPN');
  const scene = buildScene(state, data);
  const china = state.sides.attacker.members[0];
  const [coming] = scene.fleets.filter((f) => f.member === 'CHN' && f.sailing);
  assert.ok(coming, 'China has a fleet at sea on the first day');
  assert.ok(Math.abs(coming.count - PARAMS.attackCommit.value * china.counts.ships) < 0.5,
    `${coming.count} of ${china.counts.ships}`);
});

test('no icon of a convoy is left behind at its port', () => {
  const scene = buildScene(war('CHN', 'TWN', 1, invasion), data);
  const half = scene.convoys.filter((c) => c.p1 >= 0.5);
  assert.ok(half.length > 8, `${half.length}`);
  const icons = place({ ...scene, air: [], fleets: [], troops: [], convoys: half }, 1);
  for (const [k, icon] of icons.entries()) {
    assert.ok(icon.progress >= half[k].p1 - 0.25, `icono ${k}: ${icon.progress} de ${half[k].p1}`);
  }
});
