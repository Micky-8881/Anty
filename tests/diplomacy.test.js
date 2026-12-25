import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coalitions } from '../app/js/engine/diplomacy.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const treaties = load('treaties');
const run = (attacker, defender, choices) => coalitions({ attacker, defender, choices }, treaties);
const ids = (list, role) => list.filter((x) => !role || x.role === role).map((x) => x.id).sort();
const member = (list, id) => list.find((x) => x.id === id);

test('China attacks Japan: the United States joins Japan at once', () => {
  const { defenders, attackers } = run('CHN', 'JPN');
  assert.equal(member(defenders, 'USA').role, 'aliado');
  assert.match(member(defenders, 'USA').via, /Japón/);
  assert.equal(member(defenders, 'JPN').role, 'principal');
  assert.equal(member(attackers, 'CHN').role, 'principal');
});

test('Japan attacks China: the US treaty does not apply, North Korea is bound to China', () => {
  const { defenders } = run('JPN', 'CHN');
  assert.equal(member(defenders, 'USA'), undefined);
  assert.equal(member(defenders, 'PRK').role, 'aliado');
});

test('Greece attacks Turkey: NATO is not triggered and the note says why', () => {
  const result = run('GRC', 'TUR');
  assert.equal(member(result.defenders, 'USA'), undefined);
  assert.ok(result.notes.some((n) => /OTAN/.test(n) && /no se activa/.test(n)), result.notes.join('|'));
  assert.deepEqual(ids(result.defenders, 'aliado'), ['AZE', 'PAK', 'SAU']);
});

test('an ambiguous commitment is decided by the player', () => {
  const open = run('CHN', 'TWN');
  assert.deepEqual(open.ambiguous.map((x) => x.id).sort(), ['JPN', 'USA']);
  assert.equal(member(open.defenders, 'USA'), undefined);
  const no = run('CHN', 'TWN', { ambiguous: { USA: 'no' } });
  assert.equal(member(no.defenders, 'USA'), undefined);
  const yes = run('CHN', 'TWN', { ambiguous: { USA: 'si' } });
  assert.equal(member(yes.defenders, 'USA').role, 'aliado');
});

test('an attack on a NATO member brings the whole alliance', () => {
  const { defenders } = run('RUS', 'POL');
  assert.ok(ids(defenders, 'aliado').length >= 31, `${ids(defenders, 'aliado').length}`);
});

test('the aggressor gets no treaty allies, only possible supporters', () => {
  const { attackers, defenders } = run('PRK', 'KOR');
  assert.ok(attackers.every((x) => x.role !== 'aliado'));
  assert.equal(member(attackers, 'CHN').role, 'socio');
  assert.equal(member(attackers, 'RUS').role, 'socio');
  assert.equal(member(defenders, 'USA').role, 'aliado');
});

test('big alliances of the aggressor do not send it support', () => {
  const { attackers } = run('RUS', 'UKR');
  assert.equal(member(attackers, 'BLR').role, 'socio'); // bilateral treaty
  assert.equal(member(attackers, 'KAZ'), undefined);    // CSTO only
});

test('an ally of the aggressor does not help the victim as a partner', () => {
  const { defenders } = run('GBR', 'ARG');
  assert.equal(member(defenders, 'USA'), undefined);
  assert.equal(member(defenders, 'BRA').role, 'socio');
});

test('Pacific treaties protect the United States only against a Pacific attacker', () => {
  assert.equal(member(run('CHN', 'USA').defenders, 'KOR').role, 'aliado');
  assert.equal(member(run('FRA', 'USA').defenders, 'KOR'), undefined);
});

test('nobody is on both sides and nobody appears twice', () => {
  const pairs = [['CHN', 'JPN'], ['RUS', 'POL'], ['TUR', 'CYP'], ['PRK', 'KOR'], ['IND', 'PAK'],
    ['USA', 'IRN'], ['RUS', 'FIN'], ['CHN', 'PHL'], ['MAR', 'ESP'], ['SAU', 'PAK'], ['GRC', 'TUR']];
  for (const [a, b] of pairs) {
    const r = run(a, b, { ambiguous: { USA: 'si', JPN: 'si', AUS: 'si' } });
    const all = [...r.attackers, ...r.defenders].map((x) => x.id);
    assert.equal(new Set(all).size, all.length, `${a}>${b}: ${all}`);
  }
});

test('every treaty has a source, a valid level and known countries', () => {
  const known = new Set(load('countries').map((c) => c.id));
  assert.ok(treaties.length >= 25);
  for (const t of treaties) {
    assert.ok(['defense', 'ambiguous', 'partner'].includes(t.level), t.id);
    assert.ok(t.name && t.year > 1900 && t.url.startsWith('https://'), t.id);
    assert.ok(t.protects.length && t.guarantors.length, t.id);
    for (const c of [...t.protects, ...t.guarantors]) assert.ok(known.has(c), `${t.id}: ${c}`);
  }
});
