import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, stepWeek } from '../app/js/engine/campaign.js';
import { R } from '../app/js/engine/params.js';
import { convene, demand } from '../app/js/engine/peace.js';
import { briefing } from '../app/js/ui/briefing.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech', 'context'].map((name) => [name, load(name)]));
const start = (attacker, defender, seed = 1, choices = {}) => createWar({ attacker, defender, seed, choices }, data);
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const nato = { joined: { attacker: [], defender: ['nato'] } };

// `runs` wars until the end; `year` is how each one was after 52 weeks, if it got there.
function play(attacker, defender, choices, runs) {
  return Array.from({ length: runs }, (_, i) => {
    const war = Object.assign(start(attacker, defender, 100 + i, choices), { lite: true });
    let year = null;
    while (!war.over) {
      stepWeek(war);
      if (war.week === 52) year = { control: war.control, toll: ['attacker', 'defender'].map((side) => war.sides[side].members[0].toll.soldiers) };
    }
    return { war, year };
  });
}

test('the war between Russia and Ukraine starts as it is today', () => {
  const war = start('RUS', 'UKR');
  assert.equal(war.control, 0.19);
  assert.equal(war.deepest, 0.19);
  assert.match(war.log[0].text, /^La guerra sigue desde 2022: \{RUS\} ya ocupa el 19 % de \{UKR\}\.$/);
  const army = war.sides.attacker.members[0].ground;
  assert.ok(army.theater > army.home, 'its army is already there');
  // Turkey closed the straits in 2022: only the fleet of the Black Sea can fight.
  const [russia] = start('RUS', 'UKR').sides.attacker.members;
  stepWeek(war, { attacker: { land: 1, air: 1, sea: 1, posture: 'ofensiva' } });
  assert.ok(war.sides.attacker.members[0].seaNow < 0.11 * russia.navy.pts);
  // Nobody is taken by surprise after years at war.
  const week = stepWeek(start('RUS', 'UKR'));
  assert.equal(week.log.some((e) => /primer golpe/.test(e.text)), false);
  for (const [a, d] of [['UKR', 'RUS'], ['RUS', 'POL'], ['CHN', 'JPN']]) assert.equal(start(a, d).control, 0, `${a} ${d}`);
});

test('on its own it goes on like the real one: slowly, and the attacker loses more', () => {
  const wars = play('RUS', 'UKR', {}, 60);
  const years = wars.map((w) => w.year).filter(Boolean);
  assert.ok(years.length >= 57, `${years.length} last a year`);
  const [russia, ukraine] = [0, 1].map((k) => median(years.map((y) => y.toll[k])) / 52);
  // CSIS: 1.4 million and 525,000-625,000 in 227 weeks; some 7,700 and 1,000 a week in the first half of 2026.
  assert.ok(russia > 5500 && russia < 8500, `Russia ${russia}`);
  assert.ok(ukraine > 1000 && ukraine < 3500, `Ukraine ${ukraine}`);
  // From November 2022 to December 2026 the part occupied went from 18 % to 19 %.
  const moved = median(years.map((y) => y.control)) - 0.19;
  assert.ok(moved > -0.01 && moved < 0.01, `moved ${moved}`);
  const won = (result) => wars.filter((w) => w.war.over.result === result).length / wars.length;
  assert.ok(won('defensor') < 0.15, `Ukraine wins ${won('defensor')}`);
});

test('with the whole of NATO fighting the front moves back, and the nuclear risk is real', () => {
  const wars = play('RUS', 'UKR', nato, 60).map((w) => w.war);
  const share = (result) => wars.filter((w) => w.over.result === result).length / wars.length;
  assert.ok(median(wars.map((w) => w.control)) < 0.17);
  // No ship can come through the straits to replace those lost.
  for (const { sides: { attacker: { members: [m] } } } of wars) assert.ok(m.lost.navy <= 0.1 * m.navy.initial + 1e-6);
  assert.equal(share('agresor'), 0);
  assert.ok(share('nuclear') > 0.03 && share('nuclear') < 0.4, `nuclear ${share('nuclear')}`);
});

test('a war without an invasion lasts more than a few months', () => {
  const wars = play('CHN', 'JPN', {}, 60).map((w) => w.war);
  const weeks = median(wars.map((war) => war.week));
  assert.ok(weeks > 35, `${weeks} weeks`);
  const stopped = wars.filter((war) => ['sin_invasion', 'renuncia', 'paz_impuesta'].includes(war.over.cause));
  assert.ok(stopped.length > 20 && stopped.every((war) => war.week >= R.airCeasefireAfter));
});

test('the report says that the war was already going on', () => {
  const [first] = briefing(start('RUS', 'UKR'));
  assert.match(first.text, /^\{RUS\} y \{UKR\} siguen en guerra desde 2022: \{RUS\} ya ocupa el 19\s% de \{UKR\}\.$/);
  assert.match(briefing(start('RUS', 'POL'))[0].text, /^\{RUS\} ataca a \{POL\}/);
});

test('who has held land for years does not give half of it back for a signature', () => {
  const refused = (attacker, defender) => {
    const war = Object.assign(start(attacker, defender), { control: 0.19, over: { result: 'estancada', cause: 'dos_anos', reason: '' } });
    convene(war, { attacker: false, defender: false });
    war.peace.limit = 0.15; // it has already heard two noes
    return demand(war);
  };
  assert.ok(refused('RUS', 'UKR') >= 0.17, `asks for ${refused('RUS', 'UKR')}`);
  assert.ok(refused('RUS', 'POL') < 0.13, `asks for ${refused('RUS', 'POL')}`);
});
