// What the scoreboard, the losses and the technology panels say.
// Run: node --test tests/panels.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, losses } from '../app/js/engine/campaign.js';
import { casualties, population } from '../app/js/engine/tally.js';
import { techIndex, techLevels } from '../app/js/engine/technology.js';
import { scores } from '../app/js/ui/facts.js';
import { technologyHtml } from '../app/js/ui/technology.js';
import { peopleHtml, branchesHtml, rebuildHtml } from '../app/js/ui/report.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'air', 'tech', 'sources'].map((name) => [name, read(name)]));
const byId = Object.fromEntries(data.countries.map((c) => [c.id, c]));
const invasion = { attacker: { land: 1, air: 1, sea: 1, posture: 'ofensiva' } };
const war = (attacker, defender, weeks) => {
  let state = createWar({ attacker, defender, seed: 1 }, data);
  for (let i = 0; i < weeks && !state.over; i++) state = playWeek(state, invasion);
  return state;
};
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

test('the scoreboard has the same losses as the table of countries, week by week', () => {
  for (const [a, d] of [['RUS', 'UKR'], ['CHN', 'JPN'], ['IND', 'PAK']]) {
    const state = war(a, d, 8);
    const now = scores(state);
    const rows = casualties(state);
    for (const side of ['attacker', 'defender']) {
      for (const kind of ['troops', 'civilians', 'aircraft', 'ships']) {
        assert.equal(now[side][kind], rows[side].reduce((sum, row) => sum + row[kind], 0), `${a}>${d} ${side} ${kind}`);
      }
    }
    // At the end of an earlier week it had what the war had then.
    assert.deepEqual(scores(state, 4), scores(war(a, d, 4)));
    assert.deepEqual(scores(state, 0).attacker, { troops: 0, civilians: 0, aircraft: 0, ships: 0 });
  }
});

test('the first strike is told with the same figures as the scoreboard', () => {
  for (let seed = 1; seed <= 25; seed++) {
    let state = createWar({ attacker: 'CHN', defender: 'JPN', seed }, data);
    while (state.struck === null || state.struck > state.week || state.week === 0) state = playWeek(state, invasion);
    const { text } = state.log.find((entry) => /da el primer golpe/.test(entry.text));
    assert.equal(Number(/pierde ([\d.]+) militares/.exec(text)[1].replaceAll('.', '')), scores(state).defender.troops, `${seed}: ${text}`);
  }
});

test('what a war cost says how long each country needs to have it again', () => {
  const state = war('USA', 'CHN', 30);
  const said = plain(rebuildHtml(state, byId));
  assert.match(said, /País Tanques Aviones Buques .*Estados Unidos .*China /);
  const usa = casualties(state).attacker.find(({ id }) => id === 'USA');
  assert.match(said, new RegExp(`Estados Unidos .*\\d (años|meses) perdió ${usa.aircraft.toLocaleString('es-ES', { useGrouping: 'always' })} hizo [\\d,]+`));
  // Who has lost nothing yet has nothing to replace.
  assert.equal(rebuildHtml(war('USA', 'CHN', 0), byId), '');
  // Who does not build what it lost, says so; and only the two countries at war if it is asked.
  assert.match(plain(rebuildHtml(war('RUS', 'UKR', 10), byId, { few: true })), /Ucrania .*no los fabrica/);
  assert.doesNotMatch(plain(rebuildHtml(state, byId, { few: true })), /Japón/);
});

test('the losses say how many soldiers, sailors and airmen, and how many are thought dead', () => {
  const state = war('CHN', 'JPN', 6);
  const said = plain(branchesHtml(state, byId));
  const { sailors, airmen } = losses(state, 'defender');
  for (const [text, n] of [['mar', sailors], ['aire', airmen]]) {
    assert.ok(said.includes(new Intl.NumberFormat('es-ES', { useGrouping: 'always' }).format(Math.round(n))), `${text}: ${said}`);
  }
  assert.match(said, /Tierra Mar Aire Muertos/);
  assert.match(said, /China .*Japón/);
});

test('the people of the country attacked: hurt, under occupation and displaced', () => {
  const quiet = plain(peopleHtml(war('CHN', 'JPN', 0), byId));
  assert.match(quiet, /Japón, 123,4 millones de habitantes/);
  assert.match(quiet, /Bajo ocupación 0 %/);
  const state = war('VEN', 'GUY', 8);
  const { pop, occupied, displaced } = population(state);
  assert.ok(occupied > 0 && displaced > 0);
  const said = plain(peopleHtml(state, byId));
  assert.match(said, /Guyana, 835\.986 habitantes/);
  assert.match(said, /Desplazados/);
  assert.ok(said.includes(`${Math.round((100 * occupied) / pop)} %`), said);
  assert.doesNotMatch(said, /NaN|undefined|null/);
});

test('the technology of a country: what it publishes, what it changes and what it makes', () => {
  const html = technologyHtml(['CHN', 'JPN'], { byId, data });
  const said = plain(html);
  assert.ok(said.includes(`${Math.round(100 * techIndex(data.tech.CHN, data.industry.CHN.makes))}`), said);
  assert.match(said, /561/);
  assert.match(said, /47/);
  assert.match(said, /No hay cifra oficial del J-20/);
  for (const made of ['J-20', 'Type 055', 'HQ-9', 'Larga Marcha 5', 'Mogami', 'Taigei']) assert.ok(said.includes(made), made);
  for (const [, url] of html.matchAll(/href="([^"]*)"/g)) assert.match(url, /^https:\/\//);
  assert.doesNotMatch(said, /NaN|undefined|null/);
});

test('the weapons of its own are part of the level, and the most advanced ones are named', () => {
  const said = plain(technologyHtml(['RUS', 'USA'], { byId, data }));
  assert.match(said, /13 de 13 Armamento propio, por tipos 13 de 13/);
  for (const made of ['Su-57', 'Tu-160', '3M22 Zircon', 'GLONASS', 'Yasen', 'F-22 Raptor', 'GPS']) assert.ok(said.includes(made), made);
  const { civil } = techLevels(data.tech.RUS);
  assert.ok(said.includes(`${Math.round(100 * civil)} Ciencia e industria civil`), said);
  // It makes weapons, but what it spends on research is not known.
  const korea = plain(technologyHtml(['PRK', 'KOR'], { byId, data }));
  assert.match(korea, /sin dato Nivel tecnológico/);
  assert.match(korea, /\d+ de 13 Armamento propio/);
});

test('every pair of countries has its technology panel, with what is not known said', () => {
  for (const { id } of data.countries) {
    const said = plain(technologyHtml([id, 'USA'], { byId, data }));
    assert.doesNotMatch(said, /NaN|undefined|null|Infinity/, id);
    if (!data.tech[id]?.rd) assert.match(said, /sin dato/, id);
  }
});
