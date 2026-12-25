// What the scene says of each unit: types of aircraft and ships, submarines,
// headquarters and the explosions of the week.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as topojson from 'topojson-client';
import { createWar, playWeek } from '../app/js/engine/campaign.js';
import { buildScene, place } from '../app/js/anim/scene.js';
import { deal } from '../app/js/anim/squadrons.js';
import { createLand } from '../app/js/anim/land.js';
import { distanceKm } from '../app/js/engine/geodesy.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'airbases', 'world', 'air', 'posts']
  .map((name) => [name, load(name)]));
data.land = createLand(data, topojson);
const byId = Object.fromEntries(data.countries.map((c) => [c.id, c]));
const km = (a, b) => distanceKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });
const invasion = { attacker: { land: 1, air: 1, sea: 1 } };
const war = (attacker, defender, weeks = 0, orders = invasion) => {
  let state = createWar({ attacker, defender, seed: 1 }, data);
  for (let i = 0; i < weeks && !state.over; i++) state = playWeek(state, orders);
  return state;
};
const FIGHTERS = ['stealth', 'heavy', 'light', 'delta'];

test('icons are dealt in proportion, mixed, and one at least to each type if there is room', () => {
  const count = (list) => list.reduce((all, x) => ({ ...all, [x]: (all[x] ?? 0) + 1 }), {});
  assert.deepEqual(count(deal({ a: 60, b: 40 }, 10, 5)), { a: 6, b: 4 });
  assert.deepEqual(count(deal({ a: 97, b: 2, c: 1 }, 10, 5)), { a: 10, b: 1, c: 1 });
  assert.deepEqual(count(deal({ a: 97, b: 2, c: 1 }, 10, 1)), { a: 10, b: 1 });
  assert.deepEqual(deal({ a: 0, b: 0 }, 3, 5), []);
  assert.deepEqual(deal({ a: 5 }, 0, 0), []);
  assert.notEqual(deal({ a: 50, b: 50 }, 4, 0).join(''), 'aabb');
});

test('each type of aircraft of the two countries flies, and none that they do not have', () => {
  for (const [a, d, weeks] of [['CHN', 'JPN', 3], ['RUS', 'UKR', 3], ['USA', 'IRN', 8], ['IND', 'PAK', 2], ['BOL', 'CHL', 1]]) {
    const scene = buildScene(war(a, d, weeks), data);
    for (const id of [a, d]) {
      const flying = new Set([...scene.air, ...scene.patrols].filter((f) => f.member === id).map((f) => f.shape));
      const own = Object.keys(data.air[id]?.kinds ?? {});
      if (own.length) for (const kind of own) assert.ok(flying.has(kind), `${a}>${d}: no ${kind} of ${id}`);
      else assert.ok([...flying].every((kind) => ['light', 'heli'].includes(kind)), `${id} ${[...flying]}`);
      for (const kind of flying) {
        assert.ok(kind === 'heli' ? byId[id].attackHelis > 0 : !own.length || own.includes(kind), `${id} has no ${kind}`);
      }
    }
  }
});

test('the more a country has of a type, the more of its icons', () => {
  const scene = buildScene(war('CHN', 'JPN', 3), data);
  const china = scene.air.filter((f) => f.member === 'CHN');
  const n = (shape) => china.filter((f) => f.shape === shape).length;
  assert.ok(n('heavy') > n('delta') && n('delta') > n('attack'), `${['heavy', 'delta', 'attack'].map(n)}`);
});

test('only fighters fly from a carrier', () => {
  for (const weeks of [6, 10]) {
    const scene = buildScene(war('USA', 'IRN', weeks), data);
    const afloat = scene.air.filter((f) => !f.base);
    assert.ok(afloat.length > 0);
    for (const { shape, member } of afloat) assert.ok(FIGHTERS.includes(shape), `${member} ${shape}`);
  }
});

test('radar aircraft and tankers stay behind, over their own side of the front', () => {
  for (const [a, d, weeks] of [['CHN', 'JPN', 3], ['RUS', 'UKR', 3], ['USA', 'IRN', 3], ['IND', 'PAK', 3], ['CHN', 'IND', 0],
    ['CHN', 'TWN', 2], ['RUS', 'POL', 2]]) {
    const scene = buildScene(war(a, d, weeks), data);
    const behind = scene.patrols.filter((p) => ['radar', 'tanker'].includes(p.shape));
    assert.ok(behind.length >= 2, `${a}>${d}`);
    for (const { side, member, shape, at } of behind) {
      const closest = (list) => Math.min(...list.map((b) => km([b.lng, b.lat], at)));
      const [own, enemy] = [side, side === 'attacker' ? 'defender' : 'attacker']
        .map((s) => closest(scene.bases.filter((b) => b.side === s)));
      assert.ok(own < enemy, `${a}>${d} ${member} ${shape}: ${own.toFixed(0)} km from its bases, ${enemy.toFixed(0)} from the enemy's`);
    }
  }
});

test('the ships of each class are told apart', () => {
  const CLASSES = { destroyer: ['cruisers', 'destroyers'], frigate: ['frigates', 'corvettes'], amphib: ['amphib'] };
  const has = (id, shape) => CLASSES[shape].some((key) => byId[id][key] > 0);
  for (const [a, d, weeks] of [['CHN', 'JPN', 0], ['CHN', 'JPN', 4], ['USA', 'IRN', 6], ['RUS', 'POL', 3], ['GBR', 'ARG', 1]]) {
    const { fleets } = buildScene(war(a, d, weeks), data);
    assert.ok(fleets.length > 3);
    for (const { member, shape } of fleets) assert.ok(has(member, shape), `${a}>${d}: ${member} has no ${shape}`);
    for (const id of [a, d]) {
      const own = fleets.filter((f) => f.member === id);
      if (own.length < 4) continue;
      for (const shape of Object.keys(CLASSES).filter((s) => has(id, s))) {
        assert.ok(own.some((f) => f.shape === shape), `${a}>${d}: no ${shape} of ${id}`);
      }
    }
  }
});

test('you see your submarines and those of your allies; the ones of the enemy, only while they attack', () => {
  let [contacts, hurt, state] = [0, 0, war('CHN', 'JPN')];
  for (let week = 0; week <= 14; week++) {
    const scene = buildScene(state, data, {}, { viewer: 'defender' });
    const mine = scene.subs.filter((s) => s.side === 'defender');
    assert.ok(mine.some((s) => s.member === 'JPN') && mine.some((s) => s.member === 'USA'), `${mine.map((s) => s.member)}`);
    assert.ok(mine.every((s) => s.contact === undefined));
    hurt += scene.hits.filter((h) => h.kind === 'sea' && h.side === 'defender').length;
    for (const sub of scene.subs.filter((s) => s.side === 'attacker')) {
      const hit = scene.hits.find((h) => h.kind === 'sea' && h.side === 'defender' && h.start === sub.contact);
      assert.ok(hit && km(hit.from, sub.at) < 1 && km(hit.at, sub.at) < 700, `week ${week}: nobody was hit from there`);
      assert.equal(sub.shape, 'sub');
      // From just before it attacks to the end of the week, and on the map at rest.
      const seen = (t, resting) => place(scene, t, resting)
        .some((s) => s.kind === 'sub' && s.side === 'attacker' && km([s.lng, s.lat], sub.at) < 60);
      assert.deepEqual([sub.contact - 0.2, sub.contact, 1].map((t) => seen(t)), [false, true, true], `week ${week}`);
      assert.ok(seen(1, true));
      contacts++;
    }
    state = playWeek(state, invasion);
  }
  // About one vessel of China in six is a submarine, and so is who sinks a ship.
  assert.ok(contacts >= 1 && contacts <= hurt / 2, `${contacts} of ${hurt}`);
  // In a war the computer plays, nobody is hidden.
  assert.deepEqual([...new Set(buildScene(state, data).subs.map((s) => s.side))].sort(), ['attacker', 'defender']);
});

test('the submarines with nuclear missiles are told apart, counted, and only where there are some', () => {
  for (const [a, d] of [['CHN', 'JPN'], ['RUS', 'UKR'], ['GBR', 'ARG'], ['BOL', 'CHL']]) {
    const { subs } = buildScene(war(a, d, 2), data);
    for (const { member, shape, count } of subs) {
      const c = byId[member];
      if (shape === 'missileSub') assert.equal(count, c.subsBallistic, member);
      else {
        assert.equal(shape, 'sub');
        assert.ok(count > 0 && count <= c.subsConv + c.subsNuclear - (c.subsBallistic ?? 0), `${member} ${count}`);
      }
    }
    for (const id of [a, d]) {
      assert.equal(subs.filter((s) => s.member === id && s.shape === 'missileSub').length, byId[id].subsBallistic > 0 ? 1 : 0, id);
    }
  }
});

test('the ships of a fleet on station keep one course', () => {
  for (const [a, d, weeks] of [['CHN', 'JPN', 4], ['USA', 'IRN', 8], ['RUS', 'POL', 4]]) {
    const scene = buildScene(war(a, d, weeks), data);
    const icons = place(scene, 0).filter((s) => s.kind === 'ship');
    const courses = new Map();
    for (const [i, { lng, lat, next }] of icons.entries()) {
      const { member, spot } = scene.fleets[i];
      if (!spot) continue;
      const turn = Math.atan2(next[1] - lat, (next[0] - lng) * Math.cos((lat * Math.PI) / 180));
      courses.set(member, [...(courses.get(member) ?? []), turn]);
    }
    assert.ok(courses.size > 0);
    for (const [member, turns] of courses) {
      const off = turns.map((turn) => Math.abs(Math.atan2(Math.sin(turn - turns[0]), Math.cos(turn - turns[0]))));
      assert.ok(Math.max(...off) < 0.7, `${a}>${d} ${member}: ${off.map((x) => x.toFixed(1))}`);
    }
  }
});

test('submarines are at sea, away from the ships', () => {
  for (const [a, d, weeks] of [['CHN', 'JPN', 0], ['CHN', 'JPN', 4], ['GBR', 'ARG', 2], ['RUS', 'POL', 2]]) {
    const scene = buildScene(war(a, d, weeks), data);
    const icons = place(scene, 0.3);
    const subs = icons.filter((s) => s.kind === 'sub');
    assert.equal(subs.length, scene.subs.length);
    const aground = subs.filter((s) => data.land.dry([s.lng, s.lat]));
    assert.ok(aground.length <= subs.length * 0.1, `${a}>${d}: ${aground.map((s) => s.member)} on land`);
  }
});

test('both countries have their headquarters on the map, and nobody has one in enemy land', () => {
  for (const [a, d] of [['CHN', 'JPN'], ['USA', 'IRN'], ['USA', 'DEU'], ['RUS', 'POL'], ['AUS', 'TUV'], ['GBR', 'IRL']]) {
    const state = war(a, d);
    const { posts } = buildScene(state, data);
    const sideOf = new Map(Object.entries(state.sides).flatMap(([side, s]) => (
      s.members.filter((m) => m.role !== 'socio').map((m) => [m.id, side]))));
    for (const id of [a, d]) assert.ok(posts.some((p) => p.member === id && p.branch === 'chief'), `${a}>${d}: ${id}`);
    assert.equal(new Set(posts.map((p) => p.id)).size, posts.length);
    for (const post of posts) {
      const { host } = data.posts[post.member].find((p) => p.name === post.name && p.branch === post.branch);
      assert.ok(!host || sideOf.get(host) !== (post.side === 'attacker' ? 'defender' : 'attacker'), `${post.member} ${post.name}`);
      assert.equal(post.side, sideOf.get(post.member));
    }
  }
  const { posts } = buildScene(war('USA', 'DEU'), data);
  assert.ok(!posts.some((p) => p.member === 'USA' && /Alemania/.test(p.place)));
});

test('of each ally only the headquarters by the war is shown', () => {
  const state = war('CHN', 'JPN');
  const { posts, focus } = buildScene(state, data);
  const allied = posts.filter((p) => !['CHN', 'JPN'].includes(p.member));
  assert.deepEqual(allied.map((p) => [p.member, p.name]), [['USA', '7.ª Flota']]);
  assert.ok(Math.min(...focus.map((at) => km(at, [allied[0].lng, allied[0].lat]))) < 1200);
});

test('explosions are where the week gave losses, and nowhere else', () => {
  let some = 0;
  for (const [a, d] of [['CHN', 'JPN'], ['RUS', 'UKR'], ['USA', 'IRN'], ['BOL', 'CHL'], ['CHN', 'TWN']]) {
    let state = war(a, d);
    assert.deepEqual(buildScene(state, data).hits, [], 'nothing before the war');
    for (let week = 1; week <= 8 && !state.over; week++) {
      state = playWeek(state, invasion);
      const { hits } = buildScene(state, data);
      const [before, last] = [state.history.at(-2)?.members ?? {}, state.history.at(-1).members];
      for (const side of ['attacker', 'defender']) {
        const ids = state.sides[side].members.filter((m) => m.role !== 'socio').map((m) => m.id);
        for (const [kind, key] of [['ground', 'soldiers'], ['air', 'aircraft'], ['sea', 'ships']]) {
          const lost = ids.reduce((sum, id) => sum + last[id][key] - (before[id]?.[key] ?? 0), 0);
          const drawn = hits.filter((h) => h.side === side && h.kind === kind);
          const where = `${a}>${d} s${week} ${side} ${kind}: ${lost.toFixed(1)} lost, ${drawn.length} drawn`;
          if (lost < 0.5) assert.equal(drawn.length, 0, where);
          else assert.ok(drawn.length >= 1 && drawn.length <= 5, where);
          some += drawn.length;
          for (const hit of drawn) {
            assert.ok(hit.start >= 0 && hit.start < 1 && hit.at.every(Number.isFinite), where);
            assert.ok(last[hit.member][key] > (before[hit.member]?.[key] ?? 0), `${hit.member} lost nothing: ${where}`);
          }
        }
      }
    }
  }
  assert.ok(some > 60, `${some}`);
});

test('in the week of the first strike the attacker hits first, and from somewhere', () => {
  let seen = 0;
  for (const [a, d] of [['CHN', 'JPN'], ['RUS', 'POL'], ['USA', 'IRN'], ['CHN', 'TWN'], ['IND', 'PAK'], ['BOL', 'CHL']]) {
    let state = war(a, d);
    for (let week = 1; week <= 12 && !state.over; week++) {
      state = playWeek(state, invasion);
      const { hits, bases } = buildScene(state, data);
      const where = `${a}>${d} s${week}`;
      if (state.struck !== week) {
        assert.ok(hits.every((h) => !h.first), `${where}: only one strike is the first`);
        continue;
      }
      seen += 1;
      const [struck, own] = ['defender', 'attacker'].map((side) => hits.filter((h) => h.side === side));
      assert.ok(struck.length >= 1 && struck.every((h) => h.first), `${where}: the defender is struck`);
      assert.ok(own.every((h) => !h.first), where);
      assert.ok(Math.max(...struck.map((h) => h.start)) < Math.min(...own.map((h) => h.start), 0.5), `${where}: before it can answer`);
      for (const hit of struck) assert.ok(hit.from?.every(Number.isFinite), `${where}: ${hit.kind} from nowhere`);
      // The aircraft of a country with air bases on the map are caught there.
      for (const hit of struck.filter((h) => h.kind === 'air')) {
        const fields = bases.filter((b) => b.side === 'defender' && b.member === hit.member);
        if (fields.length) assert.ok(Math.min(...fields.map((b) => km([b.lng, b.lat], hit.at))) < 60, `${where}: away from its bases`);
      }
    }
  }
  assert.ok(seen >= 5, `${seen}`);
});

test('the more an explosion stands for the larger it is, and one of each says how many', () => {
  const sizes = [];
  for (const [a, d] of [['RUS', 'UKR'], ['CHN', 'JPN'], ['BOL', 'CHL'], ['USA', 'IRN']]) {
    let state = war(a, d);
    for (let week = 1; week <= 6 && !state.over; week++) {
      state = playWeek(state, invasion);
      const { hits } = buildScene(state, data);
      for (const hit of hits) {
        assert.ok(hit.size >= 0.8 && hit.size <= 1.5, `${hit.size}`);
        const same = hits.filter((h) => h.member === hit.member && h.side === hit.side && h.kind === hit.kind);
        assert.equal(same.filter((h) => h.says).length, 1, 'one figure for each country and kind of loss');
        assert.equal(new Set(same.map((h) => h.size)).size, 1);
        sizes.push(hit.size);
      }
    }
  }
  assert.ok(Math.max(...sizes) > 1.1 && Math.min(...sizes) < 0.9, `${Math.min(...sizes)} ${Math.max(...sizes)}`);
});

test('without the new data the map still has its aircraft and ships', () => {
  const { air, posts, ...rest } = data;
  const scene = buildScene(war('CHN', 'JPN', 3), rest);
  assert.ok(scene.air.length > 5 && scene.air.every((f) => f.shape === 'light'));
  assert.deepEqual(scene.posts, []);
  assert.ok(scene.fleets.length > 5);
});
