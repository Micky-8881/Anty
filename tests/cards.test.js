// The warnings about the figures of a war. Run: node --test tests/cards.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar } from '../app/js/engine/campaign.js';
import { renderWarnings } from '../app/js/ui/cards.js';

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
