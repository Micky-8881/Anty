import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, cloneState } from '../app/js/engine/campaign.js';
import { act } from '../app/js/engine/statecraft.js';
import { aiOrders } from '../app/js/engine/ai.js';
import { STATIONS, survey } from '../app/js/ui/stations.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'air', 'posts']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const byId = Object.fromEntries(data.countries.map((c) => [c.id, c]));

function war(attacker, defender, weeks = 0, { orders, choices } = {}) {
  let state = createWar({ attacker, defender, seed: 1, choices }, data);
  for (let i = 0; i < weeks && !state.over; i++) state = playWeek(state, orders);
  return state;
}
const html = (id, state, side, { orders = aiOrders(state, side), kept = true, names = byId } = {}) => STATIONS
  .find((s) => s.id === id).show(survey({ war: state, orders, side, kept }, { byId: names, data, icon: (kind) => `icon:${kind}` }));
const text = (...args) => html(...args).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

test('there are eight stations, from general to diplomacy', () => {
  assert.deepEqual(STATIONS.map((s) => s.name),
    ['General', 'Aire', 'Mar', 'Submarinos', 'Tierra', 'Nuclear', 'Inteligencia', 'Diplomacia']);
});

test('general: how the war goes and what each posture does, with the figures of the rules', () => {
  const state = war('CHN', 'JPN', 3);
  const said = text('general', state, 'defender');
  assert.match(said, /Territorio de Japón ocupado 0 %/);
  assert.match(said, new RegExp(`Moral de Japón ${Math.round(state.sides.defender.morale)} .*Moral de China ${Math.round(state.sides.attacker.morale)}`));
  assert.match(said, /Ofensiva Golpea 10 % más, recibe 10 % más y avanza 30 % más/);
  assert.match(said, /Defensiva Golpea 5 % menos, recibe 15 % menos y avanza 50 % menos/);
  assert.match(html('general', state, 'defender'), /value="defensiva" checked/);
});

test('general: the staff gives its advice only when your orders are different', () => {
  const state = war('CHN', 'JPN');
  assert.match(text('general', state, 'defender'), /Tus órdenes son las que propone el Estado Mayor/);
  const orders = { ...aiOrders(state, 'defender'), air: 0.2, posture: 'ofensiva' };
  const other = text('general', state, 'defender', { orders });
  assert.match(other, /El Estado Mayor propone postura defensiva, ejército al 100 %, aviación al 40 % y flota al 90 %\. Seguir el consejo/);
  const over = war('BOL', 'JPN');
  assert.doesNotMatch(text('general', over, 'attacker'), /Estado Mayor|Avanzar 4 semanas/);
  assert.match(html('general', over, 'attacker'), /<fieldset class="orders postures" disabled>/);
});

test('general: it says whether the game is saved in this browser', () => {
  const state = war('CHN', 'JPN');
  assert.match(text('general', state, 'defender'), /se guarda sola en este navegador/);
  assert.match(text('general', state, 'defender', { kept: false }), /no permite guardar la partida/);
});

test('air: the aircraft of your country by type and those of your allies', () => {
  const said = text('air', war('CHN', 'JPN', 2), 'defender');
  assert.match(said, /Aviación en combate 90 %/);
  assert.match(said, /Cazas furtivos F-35 \(47\) 47 /);
  assert.match(said, /Aviones radar E-2 \(20\), E-767 \(4\) 24/);
  assert.match(said, /Estados Unidos 2\.855 aviones/);
  assert.match(html('air', war('CHN', 'JPN'), 'defender'), /src="icon:stealth"/);
});

test('air: without a breakdown, or without aircraft, it says so', () => {
  const plain = data.countries.find((c) => c.aircraft > 0 && !data.air[c.id] && c.borders.length);
  assert.match(text('air', war(plain.id, plain.borders[0]), 'attacker'), /Aviones de combate Sin desglose por tipo: el mapa dibuja un caza genérico/);
  assert.match(text('air', war('VAT', 'ITA'), 'attacker'), /No tiene aviones de combate/);
});

test('sea: the ships of both sides by class, and what a blockade would do', () => {
  const state = war('CHN', 'JPN', 2);
  const said = text('sea', state, 'defender');
  assert.match(said, /Portaaviones 13 3 /); // Japan and the United States, 2 + 11; China, 3
  assert.match(said, /Submarinos que combaten 73 60 /); // 23 + 64 − 14 and 48 + 18 − 6: those with nuclear missiles do not fight
  assert.match(said, /Japón depende del mar: si China domina el 80 %, lo bloquea/);
  assert.match(text('sea', war('RUS', 'UKR'), 'attacker'), /Ucrania tiene salida por tierra: no se le puede bloquear por mar/);
});

test('submarines: yours by what they do, those that deter, and the enemy out of sight', () => {
  const said = text('subs', war('CHN', 'JPN'), 'defender');
  assert.match(said, new RegExp(`Japón, convencionales ${byId.JPN.subsConv}`));
  assert.match(said, /Estados Unidos, nucleares de ataque 47 .*con misiles de crucero 3/);
  assert.match(said, /Disuasión: 14 submarinos de Estados Unidos con misiles nucleares, ocultos en el mar Activa/);
  assert.match(said, /China y sus aliados .*Con misiles nucleares, ocultos 6 .*no los ves hasta que atacan/);
  assert.match(text('subs', war('BOL', 'PRY'), 'attacker'), /Tu bando no tiene submarinos/);
});

test('land: the front, what is on the way and what limits an attacker', () => {
  const invader = text('land', war('CHN', 'JPN'), 'attacker');
  assert.match(invader, /como mucho el 70 % de tu ejército/);
  assert.match(invader, /Para desembarcar conviene dominar antes el aire y el mar/);
  assert.match(text('land', war('CHN', 'JPN'), 'defender'), /Todavía no hay tropas enemigas en Japón/);
  assert.match(text('land', war('USA', 'IRN'), 'attacker'), /como mucho el 60 % de tu ejército/);
  const neighbour = text('land', war('RUS', 'UKR', 2), 'attacker');
  assert.doesNotMatch(neighbour, /desembarcar/);
  assert.match(neighbour, /Soldados en el frente [\d.]+ .*Reserva de obuses [\d,]+ semanas/);
  assert.match(neighbour, /Llamados a filas esta semana [\d.]+ .*Tanques en el frente [\d.]+ .*Tanques en casa [\d.]+/);
});

test('land: what is occupied, who lives there and how many soldiers watch them', () => {
  let state = war('RUS', 'UKR', 1);
  while (state.control < 0.05) state = playWeek(state);
  for (const side of ['attacker', 'defender']) {
    const said = text('land', state, side);
    assert.match(said, /Ocupado de Ucrania \d+(,\d)? % · [\d,]+ millones de habitantes/);
    assert.match(said, /Vigilan lo ocupado [\d.]+ de [\d.]+ necesarios/);
    assert.match(said, /20 soldados por cada 1\.000 habitantes/);
  }
  assert.doesNotMatch(text('land', war('RUS', 'UKR'), 'attacker'), /Vigilan lo ocupado/);
});

test('before the first week the general station says who fights with each side and leads to the alliances', () => {
  const said = text('general', war('RUS', 'POL'), 'attacker');
  assert.match(said, /Alianzas Combaten con Rusia: nadie Envían material: China, Irán y 2 países más Combaten con Polonia: Estados Unidos, Alemania y 30 países más Envían material: Austria, Irlanda y Malta Elegir quién apoya a cada bando/);
  assert.match(text('general', war('CHN', 'JPN'), 'defender'), /Combaten con China: nadie Envían material: [^:]+ Combaten con Japón: Estados Unidos/);
  assert.doesNotMatch(text('general', war('RUS', 'POL', 1), 'attacker'), /Alianzas/);
});

test('once the peace is signed the stations tell what is ceded, not what was occupied', () => {
  const over = Object.assign(cloneState(war('RUS', 'UKR', 1)), { control: 0.2, over: { result: 'agresor', cause: 'x', reason: '.' } });
  const settle = (peace) => ({ ...over, peace: { winner: 'attacker', victory: true, held: 0.2, most: 0.2, round: 1, limit: null, ask: null, closed: true, ...peace } });
  const signed = settle({ signed: true, land: 0.15 });
  assert.match(text('general', signed, 'attacker'), /Territorio que cede Ucrania 15 %/);
  assert.doesNotMatch(text('land', signed, 'attacker'), /Vigilan lo ocupado/);
  const held = settle({ signed: false, land: 0.2 });
  assert.match(text('general', held, 'attacker'), /Territorio de Ucrania ocupado 20 %/);
  assert.match(text('land', held, 'attacker'), /Vigilan lo ocupado/);
});

test('nuclear: the risk of the coming week, who has them and the rule', () => {
  const calm = text('nuclear', war('CHN', 'JPN'), 'defender');
  assert.match(calm, /Riesgo de que Japón las use esta semana 0 % Riesgo de que China las use esta semana 0 %/);
  assert.match(calm, /Ojivas de Estados Unidos [\d.]+ .*Submarinos con misiles nucleares 14/);
  assert.match(calm, /No hay una orden para usarlas/);
  const state = war('RUS', 'POL');
  const worn = { ...state, sides: { ...state.sides, attacker: { ...state.sides.attacker, morale: 10 } } };
  assert.match(text('nuclear', worn, 'attacker'), /Riesgo de que Rusia las use esta semana 0,9 %/); // 3 % × 0.3
  assert.match(text('nuclear', worn, 'attacker'), /En 10 semanas así, de que las use alguno 8,6 %/);
  const drop = { ...state, sides: { ...state.sides, attacker: { ...state.sides.attacker, morale: 80 } } };
  assert.match(text('nuclear', drop, 'attacker'), /Riesgo de que Rusia las use esta semana 0,1 %/); // 3 % × 0.3 × 0.25²
  const edge = { ...worn, brink: { attacker: 4, defender: 0 } };
  assert.match(text('nuclear', edge, 'attacker'), /Rusia lleva 4 semanas seguidas al borde/);
  assert.doesNotMatch(text('nuclear', worn, 'attacker'), /Rusia lleva/);
  const off = text('nuclear', war('CHN', 'JPN', 0, { choices: { nuclear: false } }), 'defender');
  assert.match(off, /están desactivadas/);
  assert.doesNotMatch(off, /Riesgo/);
  assert.match(text('nuclear', war('BRA', 'ARG'), 'attacker'), /Tu bando Sin armas nucleares\. El rival Sin armas nucleares\./);
});

test('nuclear: the alert is a ladder with the level of now marked', () => {
  const at = (control) => html('nuclear', Object.assign(cloneState(war('USA', 'RUS')), { control }), 'attacker');
  const marked = (page) => page.match(/<li[^>]*aria-current="true"[^>]*>([^<]+)</)[1];
  assert.deepEqual([0, 0.1, 0.2, 0.3, 0.4].map((c) => marked(at(c))), ['Calma', 'Vigilancia', 'Tensión', 'Crisis', 'Al borde']);
});

test('nuclear: the red telephone, with the odds of an answer, only between the two that have it', () => {
  const crisis = Object.assign(cloneState(war('USA', 'RUS')), { control: 0.3 });
  assert.match(text('nuclear', crisis, 'attacker'), /Teléfono rojo .*Llamar a Rusia \(80 %\)/);
  assert.match(html('nuclear', crisis, 'attacker'), /<button[^>]*id="hotline"/);
  // Ukraine has no line of its own: it asks the United States.
  assert.match(text('nuclear', war('RUS', 'UKR'), 'defender'), /Pedir a Estados Unidos que llame a Rusia/);
  assert.doesNotMatch(html('nuclear', war('CHN', 'JPN'), 'attacker'), /id="hotline"/);
  assert.match(text('nuclear', war('CHN', 'JPN'), 'attacker'), /solo une a Estados Unidos y Rusia/);
  const ringing = Object.assign(cloneState(crisis), { hotline: { left: 0, ringing: 'defender' } });
  assert.match(text('nuclear', ringing, 'attacker'), /Rusia está llamando\. Contestar/);
  const { state: talking } = act(ringing, 'attacker', { kind: 'telefono', target: 'RUS' }, data);
  assert.match(text('nuclear', talking, 'attacker'), /están hablando: quedan 4 semanas/);
  assert.doesNotMatch(html('nuclear', talking, 'attacker'), /id="hotline"/);
});

test('intelligence: what the rival has, what is on its way and the orders it will give', () => {
  const state = war('CHN', 'JPN', 1);
  const plan = aiOrders(state, 'attacker');
  const said = text('intel', state, 'defender');
  assert.match(said, /Inteligencia sobre China/);
  assert.match(said, new RegExp(`Postura ${plan.posture} Ejército en el frente ${100 * plan.land} % Aviación en combate ${100 * plan.air} %`));
  assert.match(said, /siempre acierta: es una regla del juego/);
  assert.match(text('intel', state, 'attacker'), /soldados de Estados Unidos en \d+ semanas?/);
});

test('no station shows a broken figure, whoever fights and however it goes', () => {
  for (const [a, d] of [['CHN', 'JPN'], ['RUS', 'UKR'], ['USA', 'CHN'], ['TUV', 'VAT'], ['VAT', 'ITA'], ['BOL', 'JPN'],
    ['CHN', 'TUV'], ['AND', 'FRA'], ['BRA', 'ARG'], ['SWZ', 'LSO'], ['ISL', 'GBR'], ['PRK', 'KOR']]) {
    for (const weeks of [0, 1, 5, 104]) {
      const state = war(a, d, weeks);
      for (const side of ['attacker', 'defender']) {
        for (const { id, show } of STATIONS) {
          if (show) assert.doesNotMatch(html(id, state, side), /NaN|undefined|null|Infinity|∞|-0\b/, `${a}>${d} ${side} ${id}, week ${weeks}`);
        }
      }
    }
  }
});

test('the names of the countries go escaped', () => {
  const names = { ...byId, JPN: { ...byId.JPN, name: 'Ja<b>pón' } };
  for (const { id, show } of STATIONS) {
    if (show) assert.doesNotMatch(html(id, war('CHN', 'JPN', 2), 'attacker', { names }), /Ja<b>/, id);
  }
});

test('nuclear: once they have been used it says who did it, and no longer a risk', () => {
  const state = { ...war('USA', 'RUS', 1), brink: { attacker: 0, defender: 3 }, over: { result: 'nuclear', cause: 'nuclear', reason: 'x', launch: { by: 'RUS', answer: 'USA' } } };
  const said = text('nuclear', state, 'attacker');
  assert.match(said, /Rusia lanzó el primer ataque y Estados Unidos respondió\. /);
  assert.doesNotMatch(said, /Calma|Riesgo de que|al borde/);
});
