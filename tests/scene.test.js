import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { geoContains } from 'd3';
import * as topojson from 'topojson-client';
import { createWar, playWeek } from '../app/js/engine/campaign.js';
import { PARAMS } from '../app/js/engine/params.js';
import { casualties } from '../app/js/engine/tally.js';
import { drafted } from '../app/js/ui/facts.js';
import { buildScene, place } from '../app/js/anim/scene.js';
import { createLand } from '../app/js/anim/land.js';
import { distanceKm } from '../app/js/engine/geodesy.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = {
  countries: load('countries'), bases: load('bases'), points: load('points'), treaties: load('treaties'),
  industry: load('industry'), sea: load('sea'), airbases: load('airbases'), world: load('world'),
};
data.land = createLand(data, topojson);
const km = (a, b) => distanceKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });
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
    // In columns beside the route, so not exactly on it.
    for (const icon of icons) assert.ok(offPath(convoy.path, [icon.lng, icon.lat]) < 3, `${convoy.member}`);
  }
});

test('a country without forces puts no icons on the map', () => {
  const state = war('USA', 'TUV');
  const scene = buildScene(state, data);
  const tuvalu = place(scene, 0).filter((icon) => icon.member === 'TUV');
  assert.deepEqual(tuvalu, []);
});

test('every icon has a place on the globe at any moment, with or without map data', () => {
  const bare = { ...data, airbases: undefined, sea: undefined, land: undefined };
  for (const [a, d] of pairs) {
    for (const from of [data, bare]) {
      const scene = buildScene(war(a, d, 5, invasion), from);
      for (const t of [0, 0.37, 1, 2.5]) {
        for (const icon of place(scene, t)) {
          assert.ok(Number.isFinite(icon.lng) && Number.isFinite(icon.lat), `${a}>${d} ${icon.kind} ${icon.lng},${icon.lat}`);
          assert.ok(Math.abs(icon.lat) <= 90 && Math.abs(icon.lng) <= 180, `${a}>${d} ${icon.kind}`);
          assert.ok(['air', 'carrier', 'ship', 'sub', 'convoy', 'troop'].includes(icon.kind));
        }
      }
    }
  }
});

test('the map tells the losses of each country that has some, the same as the table', () => {
  const state = war('RUS', 'POL', 6);
  const { tolls } = buildScene(state, data);
  assert.equal(tolls.find((t) => t.id === 'RUS').side, 'attacker');
  const rows = Object.values(casualties(state)).flat();
  for (const { id, troops, civilians, aircraft, ships } of rows) {
    const toll = tolls.find((t) => t.id === id);
    if (!(troops + civilians + aircraft + ships)) assert.equal(toll, undefined, id);
    else assert.deepEqual([toll.troops, toll.civilians, toll.aircraft, toll.ships], [troops, civilians, aircraft, ships], id);
  }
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
  const half = scene.convoys.filter((c) => !c.land && c.p1 >= 0.5);
  assert.ok(half.length >= 3, `${half.length}`);
  const icons = place({ ...scene, convoys: half }, 1).filter((s) => s.kind === 'convoy');
  for (const [k, icon] of icons.entries()) {
    assert.ok(icon.progress >= half[k].p1 - 0.25, `icono ${k}: ${icon.progress} de ${half[k].p1}`);
  }
});

// How far a point is from where the attackers came in.
const depth = (scene, at) => Math.min(...scene.occupied.entry.map((p) => km(p, at)));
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

test('the land drawn as occupied is the share the war says', () => {
  let seen = 0;
  for (const [a, d, ...moments] of [['RUS', 'UKR', 0, 18, 30], ['USA', 'IRN', 21, 29], ['USA', 'CUB', 6, 12], ['VEN', 'GUY', 3, 9]]) {
    const points = spread(d, 2000);
    for (const weeks of moments) {
      const state = war(a, d, weeks, invasion);
      const scene = buildScene(state, data);
      const drawn = points.filter((at) => depth(scene, at) <= scene.occupied.km).length / points.length;
      assert.ok(Math.abs(drawn - state.control) <= 0.012, `${a}>${d} s${weeks}: ${drawn} ${state.control}`);
      if (state.control === 0) assert.equal(scene.occupied.km, 0);
      if (state.control > 0.05 && state.control < 0.95) seen++;
    }
  }
  assert.ok(seen >= 4, `only ${seen} partly occupied countries looked at`);
});

test('troops stand on land, each army on its side of the front', () => {
  for (const [a, d, weeks] of [['CHN', 'JPN', 0], ['CHN', 'JPN', 6], ['RUS', 'UKR', 0], ['RUS', 'UKR', 8],
    ['USA', 'IRN', 12], ['CHN', 'TWN', 6]]) {
    const scene = buildScene(war(a, d, weeks, invasion), data);
    const inside = (at) => geoContains(data.land.shape(d), at);
    for (const troop of scene.troops) {
      const where = `${a}>${d} s${weeks} ${troop.member} ${troop.at.map((x) => x.toFixed(2))}`;
      if (troop.side === 'defender') {
        assert.ok(inside(troop.at), `${where} is off the land`);
        assert.ok(depth(scene, troop.at) > scene.occupied.km, `${where} stands on occupied land`);
      } else if (weeks === 0) {
        assert.ok(!inside(troop.at), `${where} is already across the border`);
        assert.ok(km(troop.at, data.land.border(d, [a]).reduce((best, p) => (km(p, troop.at) < km(best, troop.at) ? p : best))) < 120,
          `${where} is far from the border`);
      } else {
        assert.ok(inside(troop.at) || geoContains(data.land.shape(a), troop.at), `${where} is off the land`);
      }
    }
  }
});

test('an army that crosses a friendly country comes in from it', () => {
  // By land through North Korea, and to a landlocked country from the port of a neighbour.
  for (const [a, d, via] of [['CHN', 'KOR', 'PRK'], ['RUS', 'ARM', 'IRN']]) {
    const state = war(a, d, 4, invasion);
    assert.equal(state.sides.attacker.members[0].access.via, via, `${a}>${d}`);
    const scene = buildScene(state, data);
    assert.deepEqual(scene.occupied.entry, data.land.border(d, [via]), `${a}>${d}`);
    for (const { side, member, at } of scene.troops) assert.ok(data.land.dry(at), `${a}>${d} ${side} ${member} at ${at}`);
  }
});

test('the convoys that cross a friendly country go through it', () => {
  const state = war('RUS', 'POL', 1);
  const via = new Map(state.sides.defender.members.map((m) => [m.id, m.access.via]));
  const convoys = buildScene(state, data).convoys.filter((c) => c.land && c.member !== 'POL' && via.get(c.member));
  assert.ok(convoys.length > 0);
  for (const { member, path } of convoys) {
    assert.ok(path.slice(1, -1).some((at) => geoContains(data.land.shape(via.get(member)), at)), `${member} ${path}`);
  }
});

test('in a war with a country without a coast the fleet of the other one waits at sea', () => {
  for (const [a, d, member] of [['KAZ', 'RUS', 'RUS'], ['BOL', 'CHL', 'CHL'], ['MNG', 'CHN', 'CHN'], ['RUS', 'BLR', 'RUS']]) {
    const ships = place(buildScene(war(a, d, 2, invasion), data), 0).filter((s) => s.kind === 'ship' && s.member === member);
    assert.ok(ships.length > 3, `${a}>${d}: ${ships.length}`);
    const aground = ships.filter((s) => data.land.dry([s.lng, s.lat]));
    assert.ok(aground.length <= ships.length * 0.1, `${a}>${d}: ${aground.length} of ${ships.length} on land`);
  }
});

test('ships sail on the sea, apart from each other and by their route', () => {
  for (const [a, d, weeks] of [['CHN', 'JPN', 2], ['USA', 'IRN', 2], ['USA', 'IRN', 6], ['CHN', 'TWN', 3],
    ['RUS', 'UKR', 2], ['RUS', 'POL', 3], ['IND', 'PAK', 2], ['GBR', 'ARG', 1], ['ISR', 'IRN', 3]]) {
    const scene = buildScene(war(a, d, weeks, invasion), data);
    const ships = place(scene, 0).filter((s) => s.kind === 'ship').map((s, i) => ({ ...s, way: scene.fleets[i].way }));
    assert.ok(ships.length > 3, `${a}>${d}: ${ships.length}`);
    // Canals and a few straits are narrower than the map can draw.
    const aground = ships.filter((s) => data.land.dry([s.lng, s.lat]));
    assert.ok(aground.length <= Math.max(1, ships.length * 0.1),
      `${a}>${d} s${weeks}: ${aground.length} of ${ships.length} on land, ${aground.slice(0, 4).map((s) => `${s.member} ${s.lng.toFixed(1)},${s.lat.toFixed(1)}`)}`);
    for (const ship of ships) {
      const off = Math.min(...ship.way.points.map((p) => km(p, [ship.lng, ship.lat])));
      assert.ok(off < 900, `${a}>${d} ${ship.member}: ${off.toFixed(0)} km from its route`);
    }
    const spots = new Set(ships.map((s) => `${s.lng.toFixed(1)},${s.lat.toFixed(1)}`));
    assert.ok(spots.size >= ships.length * 0.75, `${a}>${d} s${weeks}: ${spots.size} places for ${ships.length} ships`);
  }
});

test('fleets on station spread over the open water, also when many navies meet on a small sea', () => {
  for (const [a, d, weeks] of [['RUS', 'POL', 3], ['RUS', 'FIN', 2], ['SWE', 'DNK', 2], ['CHN', 'JPN', 4], ['USA', 'IRN', 8]]) {
    const scene = buildScene(war(a, d, weeks, invasion), data);
    for (const t of [0, 0.4, 0.9]) {
      const ships = place(scene, t).filter((s) => s.kind === 'ship').map((s) => [s.lng, s.lat]);
      assert.ok(ships.length > 3, `${a}>${d}: ${ships.length}`);
      const wet = ships.filter((at) => !data.land.dry(at));
      assert.ok(wet.length >= ships.length * 0.9, `${a}>${d} t${t}: ${wet.length} of ${ships.length} afloat`);
      const close = ships.filter((at, i) => ships.some((other, j) => j !== i && km(at, other) < 9));
      assert.ok(close.length <= ships.length * 0.1, `${a}>${d} t${t}: ${close.length} of ${ships.length} on top of each other`);
    }
  }
});

test('a fleet under way closes up in the straits instead of crossing the land', () => {
  let [n, ashore] = [0, 0];
  for (const [a, d, weeks] of [['RUS', 'POL', 1], ['RUS', 'POL', 3], ['RUS', 'FIN', 1], ['USA', 'IRN', 1], ['USA', 'IRN', 3], ['CHN', 'JPN', 2]]) {
    const scene = buildScene(war(a, d, weeks, invasion), data);
    for (let t = 0; t <= 1.001; t += 0.05) {
      const moving = place(scene, t).filter((s) => (s.kind === 'ship' && s.sailing) || (s.kind === 'convoy' && !s.land && s.progress > 0.05 && s.progress < 0.95));
      const dry = moving.filter((s) => data.land.dry([s.lng, s.lat]));
      assert.ok(dry.length <= 3, `${a}>${d} s${weeks} t${t.toFixed(2)}: ${dry.map((s) => `${s.member} ${s.lng.toFixed(1)},${s.lat.toFixed(1)}`)}`);
      n += moving.length;
      ashore += dry.length;
    }
  }
  assert.ok(n > 500 && ashore < 0.02 * n, `${ashore} of ${n}`);
});

test('a carrier sails with its fleet, and its aircraft fly from it once it is there', () => {
  const { weeks } = war('USA', 'IRN').sides.attacker.members[0].access;
  assert.ok(weeks >= 2, `${weeks}`);
  const [carrier, later] = [0, weeks].map((week) => {
    const scene = buildScene(war('USA', 'IRN', week, invasion), data);
    const [icon] = place(scene, 0).filter((s) => s.kind === 'carrier' && s.member === 'USA');
    const fleet = place(scene, 0).filter((s) => s.kind === 'ship' && s.member === 'USA' && s.sailing);
    return { icon, fleet, afloat: scene.air.filter((f) => f.member === 'USA' && !f.base).length, front: scene.focus[0] };
  });
  assert.ok(carrier.fleet.length > 0);
  assert.ok(Math.min(...carrier.fleet.map((s) => km([s.lng, s.lat], [carrier.icon.lng, carrier.icon.lat]))) < 400, 'with its fleet');
  assert.equal(carrier.afloat, 0, 'nothing takes off at the front from a carrier that is still at home');
  assert.ok(km([later.icon.lng, later.icon.lat], later.front) < 1200, 'at the front when it arrives');
  assert.ok(later.afloat > 0);
});

test('on the framed map the ships and the troops do not cover each other', () => {
  // Pixels in a km on a map that shows the focus of the scene in the free part of the screen.
  const zoom = (focus, small) => {
    const lats = focus.map((p) => p[1]);
    const [south, north] = [Math.min(...lats), Math.max(...lats)];
    const turns = focus.map((p) => ((p[0] - focus[0][0] + 540) % 360) - 180);
    const wide = (Math.max(...turns) - Math.min(...turns)) * 111.2 * Math.cos((((south + north) / 2) * Math.PI) / 180);
    const [width, height] = small ? [330, 290] : [816, 580];
    return Math.min(width / wide, height / ((north - south) * 111.2));
  };
  // Whether two icons, seen from above, cover each other: the ships by their length and beam.
  const covers = (a, b, px, scale) => {
    const [east, north] = [((b.lng - a.lng + 540) % 360) - 180, b.lat - a.lat].map((x, k) => x * 111.2 * px * (k ? 1 : Math.cos((a.lat * Math.PI) / 180)));
    if (a.kind === 'troop') return Math.hypot(east, north) < 13 * scale;
    const course = [(((a.next[0] - a.lng + 540) % 360) - 180) * Math.cos((a.lat * Math.PI) / 180), a.next[1] - a.lat];
    const size = Math.hypot(...course);
    const along = Math.abs(east * course[0] + north * course[1]) / size;
    const across = Math.abs(east * course[1] - north * course[0]) / size;
    return along < 26 * scale && across < 7 * scale;
  };
  const both = ['ship', 'troop'];
  for (const [a, d, weeks, kinds] of [['CHN', 'JPN', 0, both], ['CHN', 'JPN', 4, both], ['RUS', 'UKR', 20, both],
    ['USA', 'IRN', 8, both], ['CHN', 'TWN', 3, both], ['VEN', 'GUY', 2, both],
    ['RUS', 'POL', 3, ['ship']]]) { // the army of Kaliningrad has no room on this map
    const state = war(a, d, weeks, invasion);
    for (const small of [false, true]) {
      const scene = buildScene(state, data, {}, { small });
      const [px, scale] = [zoom(scene.focus, small), small ? 0.76 : 1];
      for (const kind of kinds) {
        const icons = place(scene, 0).filter((s) => s.kind === kind);
        const covered = icons.filter((icon, i) => icons.some((other, j) => j < i && covers(icon, other, px, scale)));
        assert.ok(covered.length <= icons.length * 0.2,
          `${a}>${d} s${weeks}${small ? ' small' : ''}: ${covered.length} of ${icons.length} ${kind}s covered`);
      }
    }
  }
});

test('the fleet of an ally comes to where the war is, not to the closest port of the country', () => {
  const state = war('CHN', 'JPN', 0);
  const landing = state.sides.attacker.members[0].access.route.path.at(-1);
  const scene = buildScene(state, data);
  const allied = scene.fleets.filter((f) => f.member === 'USA');
  assert.ok(allied.length > 0);
  for (const { way } of allied) assert.ok(km(way.points.at(-1), landing) < 5, `${way.points.at(-1)} is not ${landing}`);
});

test('transports sail on the sea too', () => {
  for (const [a, d, weeks] of [['CHN', 'JPN', 4], ['USA', 'IRN', 3], ['CHN', 'TWN', 2], ['USA', 'CUB', 1]]) {
    const scene = buildScene(war(a, d, weeks, invasion), data);
    const transports = place(scene, 0.5).filter((s) => s.kind === 'convoy' && !s.land && s.progress > 0.1 && s.progress < 0.9);
    const aground = transports.filter((s) => data.land.dry([s.lng, s.lat]));
    assert.ok(aground.length <= transports.length * 0.15, `${a}>${d}: ${aground.length} of ${transports.length} on land`);
  }
});

test('the sea lanes drawn are the ones somebody is sailing', () => {
  const scene = buildScene(war('CHN', 'JPN', 12, invasion), data);
  const sailing = [...scene.fleets.filter((f) => f.sailing).map((f) => f.way.points), ...scene.convoys.map((c) => c.path)];
  for (const { points } of scene.routes) assert.ok(sailing.includes(points));
  const first = buildScene(war('CHN', 'JPN'), data);
  assert.ok(first.routes.some((r) => r.side === 'attacker'));
  assert.ok(!first.routes.some((r) => km(r.points.at(-1), [121, 38]) < 900 && r.side === 'defender'), 'the fleet at home sails nowhere');
});

test('the map is framed on the front: the land fought over, the bases in use and the ships there', () => {
  for (const [a, d, weeks, widest] of [['RUS', 'UKR', 8, 2600], ['CHN', 'JPN', 2, 3200], ['USA', 'IRN', 12, 3600],
    ['VEN', 'GUY', 2, 1600], ['UKR', 'RUS', 4, 3600], ['CHN', 'TWN', 2, 1600]]) {
    const { focus, troops } = buildScene(war(a, d, weeks, invasion), data);
    const wide = Math.max(...focus.flatMap((p) => focus.map((q) => km(p, q))));
    assert.ok(wide < widest, `${a}>${d}: ${wide.toFixed(0)} km across`);
    const [west, east] = [Math.min(...focus.map((p) => p[0])), Math.max(...focus.map((p) => p[0]))];
    const [south, north] = [Math.min(...focus.map((p) => p[1])), Math.max(...focus.map((p) => p[1]))];
    for (const { at } of troops) {
      assert.ok(at[0] > west - 1.5 && at[0] < east + 1.5 && at[1] > south - 1.5 && at[1] < north + 1.5,
        `${a}>${d}: troops at ${at.map((x) => x.toFixed(1))} out of the frame`);
    }
  }
});

test('a war with a country the map does not draw is framed too', () => {
  const { focus } = buildScene(war('AUS', 'TUV'), data);
  assert.ok(focus.length > 0 && focus.every((p) => p.every(Number.isFinite)));
});

test('who sends troops by land does it in columns of tanks and trucks that end at the front', () => {
  const posts = { ...data, posts: load('posts') };
  for (const [a, d, weeks] of [['RUS', 'UKR', 1], ['IND', 'PAK', 1], ['CHN', 'IND', 2], ['RUS', 'UKR', 8]]) {
    const state = war(a, d, weeks, invasion);
    const scene = buildScene(state, posts);
    for (const [side, id] of [['attacker', a], ['defender', d]]) {
      const column = scene.convoys.filter((c) => c.member === id && c.land);
      assert.ok(column.length >= 3 && column.length <= 12, `${a}>${d} s${weeks} ${id}: ${column.length}`);
      assert.ok(column.some((c) => c.shape === 'tank') && column.some((c) => c.shape === 'truck'), `${a}>${d} ${id}`);
      // They say what the week says.
      const { sent, tanks } = drafted(state, side);
      if (state.sides[side].members.filter((m) => m.role !== 'socio').length === 1) {
        assert.ok(Math.abs(column[0].count - sent) < 1 && Math.abs(column[0].tanks - tanks) < 1, `${id} ${column[0].count} ${sent}`);
      }
      const front = (at) => Math.min(...scene.front.map((p) => km(p, at)));
      const at = (t) => place(scene, t).filter((i) => i.kind === 'convoy' && i.member === id && i.land).map((i) => [i.lng, i.lat]);
      const [before, after] = [at(0), at(1)];
      const mean = (list) => list.reduce((sum, spot) => sum + front(spot), 0) / list.length;
      assert.ok(mean(after) < mean(before), `${a}>${d} ${id} does not come closer`);
      for (const t of [0, 0.3, 0.7, 1]) {
        for (const spot of at(t)) assert.ok(data.land.dry(spot), `${a}>${d} s${weeks} ${id} at ${spot} is not on land`);
      }
    }
    assert.ok(scene.roads.length >= 2, 'the roads they take are drawn');
  }
  assert.deepEqual(buildScene(war('RUS', 'UKR', 0), posts).roads, []);
});

test('a column goes over the land its side holds, not through the other one', () => {
  const posts = { ...data, posts: load('posts') };
  for (const [a, d, weeks] of [['RUS', 'UKR', 1], ['RUS', 'UKR', 18], ['RUS', 'UKR', 30], ['VEN', 'GUY', 7], ['IND', 'PAK', 3], ['CHN', 'IND', 2]]) {
    const scene = buildScene(war(a, d, weeks, invasion), posts);
    for (const { side, points } of scene.roads) {
      const spots = points.slice(1).flatMap((to, i) => [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]
        .map((f) => [points[i][0] + (to[0] - points[i][0]) * f, points[i][1] + (to[1] - points[i][1]) * f]));
      const wrong = spots.filter((at) => geoContains(data.land.shape(d), at)
        && (side === 'attacker' ? depth(scene, at) > scene.occupied.km : depth(scene, at) <= scene.occupied.km));
      assert.ok(wrong.length <= 0.15 * spots.length, `${a}>${d} s${weeks} ${side}: ${wrong.length} of ${spots.length} at ${points}`);
    }
  }
});

test('an advance moves the troops and the land occupied from where they were', () => {
  let state = war('VEN', 'GUY', 1, invasion);
  let seen = 0;
  for (let i = 0; i < 12 && !state.over; i++) {
    const before = state.control;
    state = playWeek(state, invasion);
    const scene = buildScene(state, data);
    assert.deepEqual(scene.occupied.share, [before, state.control]);
    const old = buildScene({ ...state, control: before, history: state.history.slice(0, -1) }, data);
    if (before > 0) assert.equal(scene.occupied.before, old.occupied.km);
    if (state.control === before) assert.ok(scene.troops.every((t) => t.from === t.at));
    else {
      assert.ok(scene.occupied.before < scene.occupied.km);
      if (scene.troops.some((t) => t.from !== t.at)) seen++;
    }
    for (const [i, icon] of place(scene, 1).filter((x) => x.kind === 'troop').entries()) {
      assert.deepEqual([icon.lng, icon.lat], scene.troops[i].at, 'the week ends with each one at its place');
    }
  }
  assert.ok(seen >= 3, `${seen} weeks with troops on the move`);
});

test('the name of what is occupied goes on the land occupied', () => {
  const state = war('RUS', 'UKR', 18, invasion);
  assert.ok(state.control > 0.02);
  const { occupied } = buildScene(state, data);
  assert.ok(geoContains(data.land.shape('UKR'), occupied.label));
  assert.ok(depth({ occupied }, occupied.label) <= occupied.km);
  assert.equal(buildScene(war('RUS', 'UKR', 0), data).occupied.label, null);
});
