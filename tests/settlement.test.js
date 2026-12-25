import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cloneState, createWar } from '../app/js/engine/campaign.js';
import { convene, negotiate, occupiedNow } from '../app/js/engine/peace.js';
import { population } from '../app/js/engine/tally.js';
import { garrison } from '../app/js/engine/occupation.js';
import { choices, inWars, precedent, settlement, standing } from '../app/js/ui/settlement.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const byId = Object.fromEntries(data.countries.map((c) => [c.id, c]));

function table(result, { control = 0.2, player = 'attacker', seed = 1, attacker = 50, defender = 0 } = {}) {
  const state = cloneState(createWar({ attacker: 'PER', defender: 'ECU', seed }, data));
  Object.assign(state, { week: 30, control, over: { result, cause: 'x', reason: 'Fin.' } });
  state.sides.attacker.morale = attacker;
  state.sides.defender.morale = defender;
  convene(state, { attacker: player !== 'attacker', defender: player !== 'defender' });
  return state;
}
function signed(options, land) {
  for (let seed = 1; seed < 400; seed++) {
    const { state, accepted } = negotiate(table('agresor', { ...options, seed }), 'attacker', { do: 'paz', land });
    if (accepted) return state;
  }
  throw new Error('nobody signs');
}
const leave = (state, side = 'attacker') => negotiate(state, side, { do: 'levantarse' }).state;

test('the amounts one can choose go from nothing to the most, in round steps', () => {
  const all = choices(table('agresor'));
  assert.equal(all[0], 0);
  assert.equal(all.at(-1), 0.2);
  assert.ok(all.slice(1).every((x, i) => x > all[i]));
  assert.ok(all.length >= 10 && all.length <= 80, `${all.length}`);
  // After a no, only less than that.
  let state = null;
  for (let seed = 1; !state && seed < 400; seed++) {
    const tried = negotiate(table('agresor', { seed }), 'attacker', { do: 'paz', land: 0.15 });
    if (!tried.accepted) ({ state } = tried);
  }
  assert.ok(choices(state).at(-1) < 0.15);
  // Who lost can go as far as what it is asked for.
  const lost = table('agresor', { player: 'defender' });
  assert.equal(choices(lost).at(-1), lost.peace.ask);
  // A strip of a few thousandths still has steps.
  const thin = choices(table('alto_el_fuego', { control: 0.008 }));
  assert.ok(thin.length >= 5 && thin.at(-1) === 0.008, `${thin}`);
});

test('the ending says what changes hands, in area and people, and what is given back', () => {
  const { text, title, kind } = settlement(signed({}, 0.1), byId);
  assert.equal(kind, 'signed');
  assert.equal(title, 'Cambia la frontera');
  const { areaKm2, pop } = byId.ECU;
  assert.ok(text.includes('{ECU} firma la paz y cede a {PER} el 10 % de su territorio'), text);
  assert.ok(text.includes(`${Math.round(areaKm2 / 10).toLocaleString('es-ES')} km²`), text);
  assert.ok(text.includes(`donde viven unos ${(pop / 1e7).toLocaleString('es-ES', { maximumFractionDigits: 1 })} millones de personas`), text);
  assert.ok(text.includes('{PER} devuelve el resto'), text);
  assert.ok(!settlement(signed({}, 0.2), byId).text.includes('devuelve'));
  assert.match(settlement(signed({}, 0), byId).text, /\{PER\} devuelve todo lo que ocupaba/);
});

test('land kept without a treaty is told apart: not recognised, and it has to be watched', () => {
  const { text, title, kind } = settlement(leave(table('agresor')), byId);
  assert.equal(kind, 'held');
  assert.equal(title, 'Ocupación sin tratado');
  assert.match(text, /\{PER\} se queda con el 20 % de \{ECU\}/);
  assert.match(text, /no reconoce/);
  assert.match(text, /73\.\d{3} soldados/); // 20 for every 1.000 of the fifth of 18,3 million
  const back = settlement(leave(table('defensor', { control: 0.01, attacker: 0, defender: 60, player: 'defender' }), 'defender'), byId);
  assert.equal(back.kind, 'same');
  assert.equal(settlement(table('agresor'), byId), null); // still talking
  assert.equal(settlement(createWar({ attacker: 'PER', defender: 'ECU', seed: 1 }, data), byId), null);
});

test('the scoreboard goes from what is occupied to what was agreed', () => {
  assert.equal(standing(createWar({ attacker: 'PER', defender: 'ECU', seed: 1 }, data)), 'Ocupado 0\u00a0%');
  assert.equal(standing(table('agresor')), 'Ocupado 20\u00a0%');
  assert.equal(standing(signed({}, 0.1)), 'Cedido 10\u00a0%');
  assert.equal(standing(signed({}, 0)), 'Paz firmada');
  assert.equal(standing(leave(table('agresor'))), 'Ocupado 20\u00a0%');
  assert.equal(standing(leave(table('defensor', { control: 0.01, player: 'defender', defender: 60 }), 'defender')), 'Ocupado 0\u00a0%');
});

test('nobody lives under occupation once the peace is signed', () => {
  const { pop } = byId.ECU;
  assert.equal(occupiedNow(table('agresor')), 0.2);
  assert.equal(population(table('agresor')).occupied, 0.2 * pop);
  assert.equal(population(signed({}, 0.1)).occupied, 0);
  assert.equal(garrison(signed({}, 0.1)).needed, 0);
  assert.equal(population(leave(table('agresor'))).occupied, 0.2 * pop);
});

test('each kind of demand has a real case that looks like it, with its source', () => {
  const of = (state, land) => precedent(state, land);
  assert.match(of(table('agresor'), 0.1).text, /Ecuador/);
  assert.match(of(table('agresor'), 0).text, /Sina/);
  assert.match(of(table('agresor', { control: 0 }), 0.1).text, /Alemania/);
  assert.match(of(table('alto_el_fuego'), 0.1).text, /Corea/);
  assert.match(of(table('agresor', { player: 'defender' }), 0.1).text, /Ecuador/);
  assert.match(of(leave(table('agresor')), 0.2).text, /Golán/);
  for (const [state, land] of [[table('agresor'), 0.1], [leave(table('agresor')), 0.2]]) assert.match(of(state, land).url, /^https:\/\//);
});

test('a thousand wars are told by who ends up with land of the other one', () => {
  const war = createWar({ attacker: 'RUS', defender: 'UKR', seed: 1 }, data);
  const none = { ceded: 0, held: 0, land: 0 };
  assert.deepEqual(inWars({ attacker: { ceded: 0.746, held: 0.21, land: 0.148 }, defender: none }, war),
    ['{RUS} se queda con territorio de {UKR} en 96\u00a0% de las guerras: por tratado en 75\u00a0% (el 14,8\u00a0% del país, mediana) y sin tratado en 21\u00a0%.']);
  assert.deepEqual(inWars({ attacker: none, defender: { ceded: 0.05, held: 0, land: 0.052 } }, war),
    ['{UKR} se queda con territorio de {RUS} en 5\u00a0% de las guerras, siempre por tratado (el 5,2\u00a0% del país, mediana).']);
  assert.deepEqual(inWars({ attacker: { ceded: 0, held: 0.1, land: 0 }, defender: none }, war),
    ['{RUS} se queda con territorio de {UKR} en 10\u00a0% de las guerras, siempre sin tratado.']);
  assert.deepEqual(inWars({ attacker: none, defender: none }, war), ['Ningún país se queda con territorio del otro.']);
});

test('a country taken whole in a campaign is told as an annexation, with what it costs to hold', () => {
  const state = cloneState(createWar({ attacker: 'PER', defender: 'ECU', seed: 1, conquest: true }, data));
  Object.assign(state, { week: 30, control: 0.3, over: { result: 'agresor', cause: 'defensor_rendido', reason: 'Fin.' } });
  convene(state, { attacker: false, defender: true });
  const { state: taken } = negotiate(state, 'attacker', { do: 'anexar' });
  const { kind, title, text } = settlement(taken, byId);
  assert.deepEqual([kind, title], ['held', 'Anexión']);
  assert.match(text, /^\{PER\} se anexiona todo \{ECU\}: 2\d\d\.\d{3} km² donde viven unos 1\d,\d millones de personas\./);
  assert.match(text, /vigilarlo pide 3\d\d\.\d{3} soldados/);
  assert.equal(standing(taken), 'Anexionado');
  assert.match(precedent(taken, 1).text, /Kuwait/);
});
