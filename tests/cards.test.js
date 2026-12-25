// The warnings about the figures of a war. Run: node --test tests/cards.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar } from '../app/js/engine/campaign.js';
import { renderDiplomacy, renderWarnings } from '../app/js/ui/cards.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'context'].map((name) => [name, read(name)]));
const byId = Object.fromEntries(data.countries.map((c) => [c.id, c]));

function warnings(attacker, defender) {
  const element = {};
  renderWarnings(element, createWar({ attacker, defender, seed: 1 }, data), { byId, countries: data.countries, context: data.context });
  return [...element.innerHTML.matchAll(/<p>(.*?)<\/p>/g)].map(([, text]) => text);
}

test('countries with the same warning share one line', () => {
  const said = warnings('RUS', 'UKR');
  assert.equal(said.filter((text) => /cambian rápido/.test(text)).length, 1, said.join('\n'));
  assert.match(said[0], /^Rusia y Ucrania\. En guerra: sus cifras cambian rápido\.$/);
  assert.match(said[1], /^Rusia y Ucrania están en guerra desde 2022.*<a href="https:/);
  assert.equal(said.length, 2);
});

test('two countries with little data are named together', () => {
  assert.deepEqual(warnings('TUV', 'VAT'),
    ['Hay pocos datos militares de Tuvalu y Ciudad del Vaticano: el resultado es poco fiable.']);
});

test('a war between countries with good figures has no warnings', () => {
  assert.deepEqual(warnings('CHN', 'JPN'), []);
});

const treaties = data.treaties;
function diplomacy(attacker, defender, choices) {
  const element = { querySelectorAll: () => [] };
  const config = { attacker, defender, seed: 1, choices: { ambiguous: {}, excluded: [], joined: { attacker: [], defender: [] }, ...choices } };
  renderDiplomacy(element, config, createWar(config, data), { byId, treaties });
  const [, one, two] = element.innerHTML.split('<section class="bloc ');
  return { all: element.innerHTML, attacker: one, defender: two };
}

test('either side offers the alliances and the countries that can join it', () => {
  const { attacker, defender } = diplomacy('USA', 'IRN');
  assert.match(attacker, /<option value="nato">OTAN \(31 países\)<\/option>/);
  assert.match(defender, /<option value="nato">OTAN \(32 países\)<\/option>/); // whatever it is, it can be tried
  assert.match(attacker, /<option value="eu">Unión Europea \(27 países\)<\/option>/);
  assert.match(attacker, /<option value="BRA">/);
  assert.doesNotMatch(attacker + defender, /<option value="(USA|IRN)">/);
  assert.match(attacker, /data-add="attacker"/);
  assert.ok(attacker.indexOf('data-add') < attacker.indexOf('Envían material'), 'before who only helps');
});

test('an alliance that joined is named with its source, its members and a way to take it out', () => {
  const { attacker, defender } = diplomacy('USA', 'IRN', { excluded: ['ESP'], joined: { attacker: ['nato', 'ISR'], defender: [] } });
  assert.match(attacker, /wiki\/North_Atlantic_Treaty"[^>]*>OTAN<\/a>/);
  assert.match(attacker, /data-drop="nato"/);
  assert.match(attacker, /id="ally-GBR" data-ally="GBR" checked/);
  assert.match(attacker, /id="ally-ESP" data-ally="ESP" >/);
  assert.match(attacker, /data-drop="ISR"/);
  assert.doesNotMatch(attacker, /<option value="(nato|ISR|GBR)">/);
  assert.match(defender, /<option value="GBR">/);
  assert.match(attacker, /Ningún tratado obliga a atacar/);
  assert.doesNotMatch(defender, /Ningún tratado obliga a atacar/);
});
