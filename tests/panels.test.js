// What the scoreboard, the losses and the technology panels say.
// Run: node --test tests/panels.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, losses } from '../app/js/engine/campaign.js';
import { casualties, population } from '../app/js/engine/tally.js';
import { techIndex } from '../app/js/engine/technology.js';
import { scores } from '../app/js/ui/facts.js';
import { technologyHtml } from '../app/js/ui/technology.js';
import { peopleHtml, branchesHtml } from '../app/js/ui/report.js';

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
  assert.ok(said.includes(`${Math.round(100 * techIndex(data.tech.CHN))}`), said);
  assert.match(said, /561/);
  assert.match(said, /47/);
  assert.match(said, /No hay cifra oficial del J-20/);
  for (const made of ['J-20', 'Type 055', 'HQ-9', 'Larga Marcha 5', 'Mogami', 'Taigei']) assert.ok(said.includes(made), made);
  for (const [, url] of html.matchAll(/href="([^"]*)"/g)) assert.match(url, /^https:\/\//);
  assert.doesNotMatch(said, /NaN|undefined|null/);
});

test('every pair of countries has its technology panel, with what is not known said', () => {
  for (const { id } of data.countries) {
    const said = plain(technologyHtml([id, 'USA'], { byId, data }));
    assert.doesNotMatch(said, /NaN|undefined|null|Infinity/, id);
    if (!data.tech[id]?.rd) assert.match(said, /sin dato/, id);
  }
});
