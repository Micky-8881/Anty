// The factories, the missiles and the nuclear launch of a campaign as the screen draws them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek } from '../app/js/engine/campaign.js';
import { ARMS, createRealm, warConfig } from '../app/js/engine/realm.js';
import { worldOf } from '../app/js/engine/world.js';
import { MISSILES } from '../app/js/engine/arsenal.js';
import { useful } from '../app/js/engine/salvo.js';
import { park, sites } from '../app/js/anim/park.js';
import { createLand } from '../app/js/anim/land.js';
import { buildScene } from '../app/js/anim/scene.js';
import { padsOf } from '../app/js/anim/hits.js';
import { exchange } from '../app/js/anim/exchange.js';
import { ARMORY, GROUPS, opened } from '../app/js/ui/arms.js';
import { labPage } from '../app/js/ui/lab.js';
import { missiles, salvo, strike } from '../app/js/ui/launch.js';
import { counted, skyline } from '../app/js/ui/skyline.js';
import { UNITS } from '../app/js/ui/units.js';
import { SIZE } from '../app/js/ui/sprites.js';
import * as topojson from 'topojson-client';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'airbases', 'air', 'posts', 'tech', 'context', 'climate', 'science', 'world']
  .map((name) => [name, load(name)]));
data.land = createLand(data, topojson);
const start = (you, { tech = {}, extra = {}, ...more } = {}) => {
  const realm = createRealm({ you }, data);
  return { ...realm, tech: { ...realm.tech, ...tech }, extra: { ...realm.extra, ...extra }, ...more };
};
const war = (realm, target) => createWar(warConfig(realm, target, data), worldOf(data, realm));
const ALL = { land: 1, air: 1, sea: 1, posture: 'equilibrada' };
const armed = (you = 'BRA', target = 'ARG', more = {}) => {
  const realm = start(you, { tech: { missiles: 3, nuclear: 2 }, extra: { cruise: 400, hyper: 60, swarm: 80, warheads: 12 }, ...more });
  let state = war(realm, target);
  for (let i = 0; i < 2; i++) state = playWeek(state, { attacker: ALL });
  return { state, world: worldOf(data, realm) };
};

test('the new factories take the place of the old ones as more is invested', () => {
  const gdp = data.countries.find((c) => c.id === 'PER').gdp / 1e6;
  const seen = [0, 0.02, 0.2, 0.5, 1, 3].map((part) => park(start('PER', { civil: part * gdp }), data));
  const total = seen[0].old;
  assert.ok(total >= 3 && seen[0].fresh === 0);
  for (const { old, fresh } of seen) assert.equal(old + fresh, total);
  assert.ok(seen[1].fresh >= 1, 'the first investment already shows');
  assert.ok(seen.every(({ fresh }, i) => !i || fresh >= seen[i - 1].fresh));
  assert.equal(seen.at(-1).old, 0);
  assert.ok(seen.every(({ smog }, i) => !i || smog <= seen[i - 1].smog));
});

test('a larger industry has more factories, and what is being built shows', () => {
  assert.ok(park(start('CHN'), data).old > park(start('PER'), data).old);
  const busy = park(start('PER', { works: [{ kind: 'civil', gain: 100, ready: 50 }, { kind: 'tanks', gain: 5, ready: 50 }] }), data);
  assert.equal(busy.rising, 1);
  assert.deepEqual(busy.arms.find(({ kind }) => kind === 'tanks'), { kind: 'tanks', rising: true });
});

test('the picture of the industry has what it says, and its sky clears with clean energy', () => {
  const dirty = park(start('BRA'), data);
  const clean = park(start('BRA', { civil: 5e6, tech: { clean: 3 } }), data);
  for (const view of [dirty, clean]) {
    const drawn = (name) => (skyline(view).match(new RegExp(`<g class="${name}"`, 'g')) ?? []).length;
    assert.equal(drawn('old'), view.old);
    assert.equal(drawn('civil'), view.fresh);
    assert.doesNotMatch(skyline(view), /NaN|undefined/);
  }
  assert.match(skyline(dirty), /class="smoke"/);
  assert.doesNotMatch(skyline(clean), /class="smoke"/);
  assert.match(counted(dirty), /^\d fábricas viejas/);
  assert.match(counted({ old: 1, fresh: 1, rising: 1, arms: [{ kind: 'ships', rising: false }] }), /^1 fábrica vieja · 1 fábrica nueva · 1 planta de armas · 1 en obras$/);
});

test('the factories of the map are on the land of the country and of what it has taken', () => {
  for (const you of ['PER', 'CHN', 'SGP', 'TWN', 'MDV']) {
    const found = sites(start(you, { civil: 1000 }), data);
    const { old, fresh, rising, arms } = park(start(you, { civil: 1000 }), data);
    assert.ok(found.length >= 1 && found.length <= old + fresh + rising + arms.length, you);
    for (const { id, at, kind } of found) {
      assert.equal(id, you);
      assert.ok(at.every(Number.isFinite) && kind, you);
      if (data.land.patches(you).length > 20) assert.equal(data.land.owner(at), you);
    }
  }
  const taken = start('BRA', { lands: { URY: { share: 1, treaty: false, grown: 0.9 } }, civil: 1000 });
  const there = sites(taken, data).filter(({ id }) => id === 'URY');
  assert.equal(there.length, 1);
  assert.equal(data.land.owner(there[0].at), 'URY');
});

test('the salvos of the week have explosions of their own, and come from where they were launched', () => {
  const { state, world } = armed();
  const plan = { land: { kind: 'cruise', n: 200 }, sea: { kind: 'hyper', n: 30 } };
  const next = playWeek(state, { attacker: { ...ALL, salvo: plan } });
  const { salvos } = next.history.at(-1);
  assert.deepEqual(salvos.map(({ from }) => from), ['land', 'sea']);
  const scene = buildScene(next, world);
  for (const { from, kind, hurt } of salvos) {
    const mine = scene.hits.filter((hit) => hit.missile === kind);
    assert.ok(mine.length >= 2, from);
    const pads = padsOf(scene, 'attacker', from);
    for (const hit of mine) {
      assert.equal(hit.side, 'defender');
      assert.equal(hit.kind, { land: 'ground', sea: 'sea' }[from]);
      assert.ok(hit.start > 0 && hit.start < 1 && hit.at.every(Number.isFinite));
      assert.ok(pads.some((at) => at === hit.from || at.join() === hit.from.join()), from);
    }
    assert.equal(mine.filter((hit) => hit.says)[0].lost, Object.values(hurt)[0]);
  }
  // What the missiles destroy is not counted twice.
  const [before, last] = [next.history.at(-2).members.ARG, next.history.at(-1).members.ARG];
  const told = scene.hits.filter((hit) => hit.side === 'defender' && hit.member === 'ARG' && hit.kind === 'ground' && hit.says).reduce((sum, { lost }) => sum + lost, 0);
  assert.ok(Math.abs(told - (last.soldiers - before.soldiers)) < 1, `${told}`);
  assert.ok(!buildScene(playWeek(state, { attacker: ALL }), world).hits.some((hit) => hit.missile));
});

test('a nuclear attack leaves from where it was ordered', () => {
  const { state, world } = armed();
  const over = playWeek(state, { attacker: { ...ALL, nuke: 'sea' } });
  assert.equal(over.over.launch.from, 'sea');
  const pads = padsOf(buildScene(over, world), 'attacker', 'sea');
  assert.ok(pads.length);
  const plan = exchange(over, world, pads);
  assert.equal(plan.from, 'sea');
  assert.equal(plan.waves.length, 1); // nobody can answer
  for (const { from } of plan.flights) assert.ok(pads.includes(from));
  // Without ships on the map, from its land.
  for (const { from } of exchange(over, world).flights) assert.equal(data.land.owner(from), 'BRA');
});

test('all that can be bought has a name, a picture and a group, and says what it needs', () => {
  assert.deepEqual(Object.keys(ARMORY).sort(), Object.keys(ARMS).sort());
  const grouped = Object.values(GROUPS).flatMap(({ kinds }) => kinds);
  assert.deepEqual([...grouped, 'tanks', 'warheads'].sort(), Object.keys(ARMS).sort());
  for (const [kind, { icon, name, one, worth }] of Object.entries(ARMORY)) {
    assert.ok(name && one && worth && !/NaN|undefined/.test(worth), kind);
    assert.ok(SIZE[icon] || ['missile', 'nuclear'].includes(icon), kind);
  }
  assert.deepEqual(opened('missiles', 2), ['misiles hipersónicos']);
  assert.deepEqual(opened('fighters', 4), ['cazas de 8.ª generación']);
  for (const shape of ['sixth', 'seventh', 'eighth']) assert.ok(UNITS[shape]);
});

test('the page of the nuclear programme says what it asks for, what it risks and what it costs', () => {
  const page = (you, more) => labPage(start(you, more), data, (x) => x, 'Nuclear');
  const work = { kind: 'tech', branch: 'nuclear', gain: 1, ready: 200 };
  const [free, secret, known, armed, india] = [page('BRA', { chest: 1e6 }), page('BRA', { works: [work] }), page('BRA', { works: [work], found: 3 }),
    page('BRA', { tech: { nuclear: 1 }, found: 3 }), page('IND')];
  assert.match(free, /Tienes 192\.\d{3} \(Banco Mundial, 2014\)/);
  assert.match(free, /Si empiezas, cada año hay un 25\s% de que te descubran[\s\S]*como a Irán: pierdes el 20\s% de tus ingresos/);
  assert.doesNotMatch(free, /id="research-nuclear"[^>]*disabled/);
  assert.doesNotMatch(free, /id="disarm"/);
  assert.match(secret, /Tu programa es secreto/);
  assert.match(known, /Han descubierto tu programa nuclear: las sanciones te quitan [\s\S]*nadie te vende armas[\s\S]*bombardeen tus instalaciones/);
  assert.match(armed, /El mundo sabe que tienes armas nucleares/);
  assert.doesNotMatch(armed, /bombardeen/);
  for (const html of [secret, known, armed]) assert.match(html, /id="disarm"/);
  assert.match(india, /ya tenía armas nucleares antes de la campaña: no le imponen sanciones/);
  assert.doesNotMatch(india, /id="disarm"/);
  for (const html of [free, secret, known, armed, india]) assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test('the research page shows a field at a time with all its branches', () => {
  const pages = Object.fromEntries(['Armas', 'Nuclear', 'Civil'].map((field) => [field, labPage(start('PER', { chest: 1e6 }), data, (x) => x, field)]));
  assert.match(pages.Armas, /Caza de 8\.ª generación<small>futurista/);
  assert.match(pages.Nuclear, /Investigar «Bomba atómica»[\s\S]*Permite comprar ojivas nucleares/);
  // Peru has the money here, but not the people.
  assert.match(pages.Nuclear, /<li class="met"><strong>Dinero: [\s\S]*<li class="unmet"><strong>Científicos: 28\.000<span>te falta/);
  assert.match(pages.Nuclear, /cálculo del juego: tu país no publica la cifra/);
  assert.match(pages.Nuclear, /id="research-nuclear"[^>]*disabled/);
  assert.match(pages.Nuclear, /Hoy \d\d de los 197 países tienen los 28\.000 científicos/);
  assert.match(pages.Civil, /Energía de fusión/);
  assert.equal(Object.values(pages).reduce((sum, html) => sum + html.match(/class="levels"/g).length, 0), 11);
  for (const html of Object.values(pages)) assert.doesNotMatch(html, /NaN|undefined/);
});

test('the stations only offer the missiles that can be launched, and as many as do something', () => {
  const { state } = armed();
  const b = { war: state, side: 'attacker', orders: { ...ALL }, campaign: true, icon: (x) => x };
  const offered = salvo(state, 'attacker', b.orders, 'land');
  assert.equal(offered.kind, 'swarm'); // the best there is
  assert.equal(offered.most, Math.min(80, useful(state, 'attacker', 'land', 'swarm')));
  // Those that are going from elsewhere are no longer there.
  const spread = { ...ALL, salvo: { sea: { kind: 'swarm', n: 75 } } };
  assert.ok(salvo(state, 'attacker', spread, 'land').most <= 5);
  assert.match(missiles(b, 'land'), /id="salvo-land"/);
  assert.equal(missiles({ ...b, campaign: false }, 'land'), '');
  const none = armed('BRA', 'ARG', { extra: {} }).state;
  assert.match(missiles({ ...b, war: none }, 'land'), /No te quedan misiles/);
  // A country without a coast launches nothing from the sea.
  const inland = armed('BOL', 'PRY').state;
  assert.match(missiles({ ...b, war: inland }, 'sea'), /Todavía no tienes buques/);
  assert.deepEqual(Object.keys(MISSILES), ['cruise', 'hyper', 'swarm']);
});

test('before the first week the missiles can be ordered, and those that reach nobody are kept', () => {
  const realm = start('BRA', { tech: { missiles: 2 }, extra: { cruise: 100 } });
  const state = war(realm, 'ARG');
  const offered = salvo(state, 'attacker', ALL, 'sea');
  assert.equal(offered.most, 100);
  const next = playWeek(state, { attacker: { ...ALL, salvo: { sea: { kind: 'cruise', n: 100 } } } });
  const fired = next.history.at(-1).salvos?.reduce((sum, { n }) => sum + n, 0) ?? 0;
  assert.equal(next.sides.attacker.members[0].missiles.cruise, 100 - fired);
});

test('the station says who would answer a nuclear attack and whether the campaign goes on', () => {
  const name = (id) => id;
  const page = (you, target, more) => strike({ war: armed(you, target, more).state, side: 'attacker', orders: ALL, name, foe: target });
  assert.match(page('BRA', 'ARG'), /Nadie puede responder[\s\S]*tu campaña sigue/);
  assert.match(page('IND', 'PAK'), /PAK respondería y <strong>tu campaña terminaría/);
  assert.match(page('IND', 'PAK', { tech: { nuclear: 2, shield: 3 }, extra: {} }), /Tu escudo detiene el 95\s%: tu campaña sigue/);
  assert.match(page('BRA', 'ARG', { tech: {}, extra: {} }), /No tienes ojivas/);
  assert.match(page('BRA', 'ARG'), /unos 13,\d millones de habitantes/);
});
