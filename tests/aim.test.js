// Choosing on the map where the missiles of a campaign fall.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as topojson from 'topojson-client';
import { createWar, playWeek } from '../app/js/engine/campaign.js';
import { createRealm, warConfig } from '../app/js/engine/realm.js';
import { worldOf } from '../app/js/engine/world.js';
import { works } from '../app/js/engine/salvo.js';
import { createLand } from '../app/js/anim/land.js';
import { buildScene } from '../app/js/anim/scene.js';
import { aimAt, marks, named, zones } from '../app/js/anim/aim.js';
import { dist } from '../app/js/anim/paths.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech', 'context', 'air', 'airbases', 'climate', 'science', 'world']
  .map((name) => [name, load(name)]));
data.land = createLand(data, topojson);
const ORDERS = { land: 0.8, air: 1, sea: 1, posture: 'equilibrada' };
const begin = (you, target, more = {}) => {
  const realm = createRealm({ you }, data);
  Object.assign(realm.tech, { missiles: 3 });
  Object.assign(realm.extra, { cruise: 5000, hyper: 5000 }, more);
  const world = { ...worldOf(data, realm), land: data.land };
  return { world, war: playWeek(createWar(warConfig(realm, target, data), world), { attacker: ORDERS }) };
};

test('all that the enemy has can be chosen, and nothing of anybody else', () => {
  const { world, war } = begin('CHN', 'JPN');
  const list = marks(war, buildScene(war, world), world, 'attacker');
  const enemies = war.sides.defender.members.map((m) => m.id);
  assert.ok(list.every(({ who, at }) => enemies.includes(who) && at.every(Number.isFinite)));
  assert.deepEqual([...new Set(list.map(({ what }) => what))].sort(), ['air', 'ground', 'navy', 'works'].filter((what) => what !== 'ground' || war.sides.defender.members.some((m) => m.ground.theater > 0)));
  // The bases and the ports of the data, each with its name.
  const bases = list.filter(({ what, who }) => what === 'air' && who === 'JPN');
  assert.deepEqual(bases.map(({ name }) => name), data.airbases.JPN.map(([name]) => name));
  assert.ok(data.sea.ports.JPN.every(([port]) => list.some(({ what, name }) => what === 'navy' && name === port)));
});

test('the arms factories are drawn inside their country, always in the same places, and only if it makes arms', () => {
  const { world, war } = begin('CHN', 'JPN');
  const list = marks(war, buildScene(war, world), world, 'attacker').filter(({ what, who }) => what === 'works' && who === 'JPN');
  assert.deepEqual(list.map(({ at }) => at), zones('JPN', world));
  assert.ok(list.length > 1 && list.every(({ at }) => data.land.owner(at) === 'JPN'));
  const poor = begin('PER', 'ECU');
  assert.equal(works(poor.war.sides.defender.members[0]), 0);
  assert.ok(marks(poor.war, buildScene(poor.war, poor.world), poor.world, 'attacker').every(({ what }) => what !== 'works'));
});

test('a touch goes to the closest thing of the enemy and the missiles fall where it was', () => {
  const list = [{ what: 'air', who: 'ECU', at: [-80, -2], name: 'Taura' }, { what: 'navy', who: 'ECU', at: [-80, -4], name: 'Puerto' }];
  const near = [-80.3, -2.4];
  assert.deepEqual(aimAt(list, near), { mark: list[0], at: near });
  assert.equal(aimAt(list, [-80, -3.6]).mark, list[1]);
  // Too far from anything there is nothing to hit; with a finger on a map seen from afar, on the thing itself.
  assert.equal(aimAt(list, [-60, -2]), null);
  const far = aimAt(list, [-80, 2], 600);
  assert.deepEqual(far, { mark: list[0], at: [-80, -2] });
  assert.equal(aimAt([], near), null);
});

test('what is chosen is said in words', () => {
  assert.equal(named({ what: 'air', name: 'Taura' }, 'Ecuador'), 'la base aérea Taura, de Ecuador');
  assert.equal(named({ what: 'navy', name: 'Manta' }, 'Ecuador'), 'el puerto de Manta, de Ecuador');
  assert.equal(named({ what: 'navy', name: null }, 'Ecuador'), 'los buques de Ecuador');
  assert.equal(named({ what: 'ground', name: null }, 'Ecuador'), 'las tropas de Ecuador');
  assert.equal(named({ what: 'air', name: null }, 'Ecuador'), 'los aviones de Ecuador');
  assert.equal(named({ what: 'works', name: null }, 'Ecuador'), 'las fábricas de armas de Ecuador');
});

test('the explosions are where the player chose, from any place and against anything', () => {
  const { world, war } = begin('CHN', 'JPN');
  const at = [139.4, 35.7];
  for (const from of ['land', 'sea', 'air']) {
    for (const what of ['air', 'navy', 'works']) {
      const after = playWeek(war, { attacker: { ...ORDERS, salvo: { [from]: { kind: 'hyper', n: 40, what, who: 'JPN', at } } } });
      const [salvo] = after.history.at(-1).salvos ?? [];
      if (!salvo) continue; // nothing to launch from there yet
      const scene = buildScene(after, world);
      const hits = scene.hits.filter((hit) => hit.missile);
      assert.ok(hits.length > 1, `${from} ${what}`);
      for (const hit of hits) {
        assert.equal(hit.member, 'JPN');
        assert.equal(hit.kind, { air: 'air', navy: 'sea', works: 'works' }[what]);
        assert.ok(dist(hit.at, at) < 300, `${from} ${what} ${dist(hit.at, at)}`);
        assert.ok(hit.size > 0 && hit.start > 0 && hit.start < 1);
      }
    }
  }
});

test('without a place, those against the factories fall where the game draws them', () => {
  const { world, war } = begin('CHN', 'JPN');
  const after = playWeek(war, { attacker: { ...ORDERS, salvo: { air: { kind: 'hyper', n: 40, what: 'works' } } } });
  const hits = buildScene(after, world).hits.filter((hit) => hit.missile);
  assert.ok(hits.length > 1);
  for (const { at } of hits) assert.ok(zones('JPN', world).some((spot) => dist(spot, at) < 300));
});
