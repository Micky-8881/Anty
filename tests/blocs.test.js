// Countries that the player joins to one side. Run: node --test tests/blocs.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BLOCS, membersOf, treatyOf } from '../app/js/engine/blocs.js';
import { CALLED, coalitions } from '../app/js/engine/diplomacy.js';
import { createWar, playWeek } from '../app/js/engine/campaign.js';
import { aiOrders } from '../app/js/engine/ai.js';
import { act, options } from '../app/js/engine/statecraft.js';
import { simulate } from '../app/js/engine/montecarlo.js';
import { PARAMS } from '../app/js/engine/params.js';
import { checkedSetup, configOf, newSetup } from '../app/js/ui/setup.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'airbases', 'tech'].map((n) => [n, load(n)]));
const { treaties } = data;
const run = (attacker, defender, joined, choices = {}) => coalitions({ attacker, defender, choices: { joined, ...choices } }, treaties);
const allies = (list) => list.filter((x) => x.role === 'aliado').map((x) => x.id);
const nato = membersOf('nato', treaties);

test('the alliances have their real members', () => {
  assert.equal(nato.length, 32);
  assert.equal(membersOf('eu', treaties).length, 27);
  assert.ok(membersOf('eu', treaties).includes('AUT'), 'also those that are neutral');
  assert.deepEqual([...membersOf('mecca', treaties)].sort(), ['PAK', 'SAU', 'TUR']);
  for (const { id, name } of BLOCS) {
    assert.ok(name && membersOf(id, treaties).length > 2, id);
    assert.match(treatyOf(id, treaties).url, /^https:/);
  }
});

test('an alliance can join who attacks, which no treaty obliges it to', () => {
  assert.deepEqual(allies(run('USA', 'IRN', undefined).attackers), []);
  const { attackers } = run('USA', 'IRN', { attacker: ['nato'], defender: [] });
  assert.equal(allies(attackers).length, 31);
  assert.equal(attackers.find((e) => e.id === 'GBR').via, 'OTAN');
});

test('an alliance can join a country that is not in it', () => {
  const { defenders } = run('RUS', 'UKR', { attacker: [], defender: ['nato'] });
  assert.equal(allies(defenders).length, 32);
  assert.ok(allies(defenders).includes('POL'), 'who sent material now fights');
});

test('a country joined by its name leaves any other commitment', () => {
  const { attackers, defenders } = run('CHN', 'JPN', { attacker: ['USA'], defender: [] });
  assert.deepEqual(allies(attackers), ['USA']);
  assert.deepEqual(allies(defenders), []);
  assert.deepEqual(run('CHN', 'TWN', { attacker: ['USA'], defender: [] }).ambiguous.map((e) => e.id), ['JPN']);
});

test('who comes with its alliance does not fight whom it is bound to defend', () => {
  const { attackers, defenders } = run('CHN', 'JPN', { attacker: ['nato'], defender: [] });
  assert.ok(allies(defenders).includes('USA'));
  assert.ok(!allies(attackers).includes('USA'));
  assert.equal(allies(attackers).length, 31);
});

test('a country in two alliances of opposite sides stays out', () => {
  const { attackers, defenders, notes } = run('IND', 'CHN', { attacker: ['nato'], defender: ['eu'] });
  const both = membersOf('eu', treaties).filter((id) => nato.includes(id));
  for (const id of both) assert.ok(![...attackers, ...defenders].some((e) => e.id === id), id);
  assert.ok(allies(attackers).includes('USA') && allies(defenders).includes('AUT'));
  assert.ok(notes.some((n) => n.includes('{FRA}') && /dos alianzas/.test(n)), notes.join('\n'));
  assert.ok(notes.length < 5, 'they share one note');
});

test('nobody is on both sides whatever is chosen', () => {
  const some = [...BLOCS.map((b) => b.id), 'USA', 'FRA', 'PAK'];
  for (const [a, d] of [['CHN', 'TWN'], ['RUS', 'UKR'], ['TUR', 'GRC'], ['PAK', 'IND'], ['FRA', 'DEU']]) {
    for (const one of some) {
      for (const two of some) {
        if (one === two) continue;
        const { attackers, defenders } = run(a, d, { attacker: [one], defender: [two] }, { ambiguous: { USA: 'si', JPN: 'si' } });
        const ids = [...attackers, ...defenders].map((e) => e.id);
        assert.equal(new Set(ids).size, ids.length, [a, d, one, two].join());
        assert.equal(attackers[0].id, a);
        assert.equal(defenders[0].id, d);
      }
    }
  }
});

test('a country or an alliance can support a side with material, without fighting', () => {
  const role = (list, id) => list.find((e) => e.id === id)?.role;
  const help = (a, d, helping, more = {}) => coalitions({ attacker: a, defender: d, choices: { helping: { attacker: [], defender: [], ...helping }, ...more } }, treaties);
  // Those who already send material and those who did not: all of them help, nobody fights.
  const { attackers, defenders } = help('RUS', 'UKR', { defender: ['nato'], attacker: ['IND'] });
  for (const id of nato) assert.equal(role(defenders, id), 'socio', id);
  assert.equal(role(attackers, 'IND'), 'socio');
  assert.equal(attackers.find((e) => e.id === 'IND').via, CALLED);
  // By its name a country leaves what it was bound to do, to the same side or to the other.
  assert.equal(role(help('CHN', 'JPN', { defender: ['USA'] }).defenders, 'USA'), 'socio');
  const turned = help('CHN', 'JPN', { attacker: ['USA'] });
  assert.equal(role(turned.attackers, 'USA'), 'socio');
  assert.equal(role(turned.defenders, 'USA'), undefined);
  // With its alliance, who is already fighting goes on fighting.
  assert.equal(role(help('CHN', 'JPN', { defender: ['nato'] }).defenders, 'USA'), 'aliado');
  const both = { joined: { attacker: [], defender: ['nato'] } };
  assert.equal(role(help('RUS', 'UKR', { defender: ['eu'] }, both).defenders, 'FRA'), 'aliado');
  assert.equal(role(help('RUS', 'UKR', { defender: ['eu'] }, both).defenders, 'AUT'), 'socio');
  // In two alliances of opposite sides, it stays out even if it was only going to help.
  const torn = help('IND', 'CHN', { attacker: ['eu'] }, { joined: { attacker: [], defender: ['nato'] } });
  assert.ok(![...torn.attackers, ...torn.defenders].some((e) => e.id === 'FRA'));
});

test('all the material of NATO helps Ukraine, and the setup keeps who helps', () => {
  const choices = { helping: { attacker: [], defender: ['nato'] }, excluded: ['HUN'] };
  const war = createWar({ attacker: 'RUS', defender: 'UKR', seed: 1, choices }, data);
  const helpers = war.sides.defender.members.filter((m) => m.role === 'socio').map((m) => m.id);
  assert.ok(nato.filter((id) => id !== 'HUN').every((id) => helpers.includes(id)));
  assert.ok(!helpers.includes('HUN'));
  assert.ok(war.sides.defender.members.every((m) => m.role !== 'aliado'));
  const setup = { ...newSetup(), me: 'RUS', rival: 'UKR', who: 'me' };
  assert.deepEqual(setup.choices.helping, { attacker: [], defender: [] });
  setup.choices = { ...setup.choices, joined: { attacker: ['PRK'], defender: [] }, helping: { attacker: ['PRK', 'IND'], defender: ['nato', 'IND', 'RUS', 9] } };
  const kept = checkedSetup(setup, data.countries).choices;
  assert.deepEqual([kept.joined, kept.helping], [{ attacker: ['PRK'], defender: [] }, { attacker: ['IND'], defender: ['nato'] }]);
});

test('the war is played with those who were joined, and it can leave one of them out', () => {
  const config = { attacker: 'USA', defender: 'IRN', seed: 3, choices: { joined: { attacker: ['nato', 'ISR'], defender: [] }, excluded: ['ESP'] } };
  let war = createWar(config, data);
  const ids = war.sides.attacker.members.filter((m) => m.role !== 'socio').map((m) => m.id);
  assert.equal(ids.length, 32);
  assert.ok(ids.includes('ISR') && !ids.includes('ESP'));
  assert.ok(war.log.some(({ text }) => text === '{GBR} entra en la guerra por «OTAN».'));
  assert.ok(war.log.some(({ text }) => text === '{ISR} se suma a la coalición.'));
  for (let i = 0; i < 4; i++) war = playWeek(war);
  assert.ok(war.sides.attacker.members.find((m) => m.id === 'GBR').airNow > 0);
});

test('a thousand wars with two alliances still take less than three seconds, and tell what they change', () => {
  const start = performance.now();
  const joined = { attacker: ['csto'], defender: ['nato'] };
  const result = simulate({ attacker: 'RUS', defender: 'UKR', choices: { joined } }, data, { runs: 1000, seed: 1 });
  const took = performance.now() - start;
  assert.ok(took < 3000, `${took} ms`);
  assert.ok(result.allies.includes('GBR'));
  assert.ok(result.outcomes.agresor < result.withoutAllies.outcomes.agresor, JSON.stringify([result.outcomes, result.withoutAllies.outcomes]));
});

test('the setup keeps who was joined and drops what makes no sense', () => {
  const setup = { ...newSetup(), me: 'USA', rival: 'IRN', who: 'me' };
  assert.deepEqual(setup.choices.joined, { attacker: [], defender: [] });
  setup.choices.joined = { attacker: ['nato', 'ISR'], defender: ['RUS'] };
  assert.deepEqual(checkedSetup(setup, data.countries).choices.joined, setup.choices.joined);
  assert.deepEqual(configOf(setup).choices.joined, setup.choices.joined);
  const odd = { ...setup, choices: { joined: { attacker: ['nato', 'nato', 'XXX', 7, 'IRN', 'RUS'], defender: ['nato', 'RUS'] } } };
  assert.deepEqual(checkedSetup(odd, data.countries).choices.joined, { attacker: ['nato', 'RUS'], defender: [] });
  assert.deepEqual(checkedSetup({ ...setup, choices: {} }, data.countries).choices.joined, { attacker: [], defender: [] });
});

const war = (attacker, defender, seed = 1) => createWar({ attacker, defender, seed }, data);
const offer = (state, side, kind, target) => options(state, side, data).find((o) => o.kind === kind && o.target === target);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);

test('to call a country to fight has its odds, by the rules in the list', () => {
  const { fightBase, fightTreaty, fightVictim, fightArmed, fightThreatened } = Object.fromEntries(
    Object.entries(PARAMS).map(([key, { value }]) => [key, value]));
  near(offer(war('USA', 'IRN'), 'attacker', 'coalicion', 'GBR').probability, fightBase + fightTreaty);
  near(offer(war('USA', 'IRN'), 'attacker', 'coalicion', 'BRA').probability, fightBase);
  near(offer(war('IRN', 'IRQ'), 'defender', 'coalicion', 'GBR').probability, fightBase + fightVictim);
  near(offer(war('IRN', 'IRQ'), 'defender', 'coalicion', 'ARM').probability, fightBase + fightVictim + fightThreatened);
  near(offer(war('CHN', 'VNM'), 'defender', 'coalicion', 'GBR').probability, fightBase + fightVictim - fightArmed);
  assert.ok(offer(war('CHN', 'JPN'), 'attacker', 'coalicion', 'PHL').probability <= 0.05);
});

test('a resolution of the Security Council makes it far easier, and lets them be asked again', () => {
  const before = war('IRN', 'KWT');
  const asked = act(before, 'defender', { kind: 'coalicion', target: 'GBR' }, data);
  assert.equal(offer(asked.state, 'defender', 'coalicion', 'GBR')?.used ?? true, true);
  const later = { ...asked.state, week: 2, resolution: 'IRN', asked: { ...asked.state.asked, 'consejo-defender': 1 } };
  if (!asked.accepted) {
    const again = offer(later, 'defender', 'coalicion', 'GBR');
    assert.equal(again.used, false);
    near(again.probability, asked.probability + PARAMS.fightResolution.value);
  }
});

test('an alliance is called once, and each member answers for itself', () => {
  let some = null;
  for (let seed = 1; seed < 30 && !some; seed++) {
    const state = war('USA', 'IRN', seed);
    const call = offer(state, 'attacker', 'alianza', 'nato');
    assert.equal(call.members, 30, 'Iceland has no army');
    assert.ok(call.expected > 2 && call.expected < 5, String(call.expected));
    const answer = act(state, 'attacker', { kind: 'alianza', target: 'nato' }, data);
    assert.equal(offer(answer.state, 'attacker', 'alianza', 'nato')?.used ?? true, true);
    // Who has answered with its alliance has answered.
    const { members } = answer.state.sides.attacker;
    const refused = nato.find((id) => !members.some((m) => m.id === id));
    assert.equal(offer(answer.state, 'attacker', 'coalicion', refused).used, true);
    if (answer.accepted) some = { state, answer };
  }
  const { state, answer } = some;
  const joined = answer.state.sides.attacker.members.slice(state.sides.attacker.members.length);
  assert.ok(joined.length && joined.every((m) => m.role === 'aliado' && m.via === 'OTAN'));
  assert.match(answer.state.log.at(-1).text, /^OTAN: (entra|entran) en la guerra \{/);
  assert.ok(!state.sides.attacker.members.some((m) => m.role === 'aliado'), 'the war before is not changed');
});

test('who comes to fight brings its shells and arrives after its journey', () => {
  let seed = 0;
  let state;
  let answer;
  do {
    state = war('IRN', 'KWT', ++seed);
    state = { ...state, resolution: 'IRN' };
    answer = act(state, 'defender', { kind: 'coalicion', target: 'GBR' }, data);
  } while (!answer.accepted);
  const side = answer.state.sides.defender;
  const newcomer = side.members.find((m) => m.id === 'GBR');
  assert.equal(newcomer.role, 'aliado');
  assert.ok(side.shells > state.sides.defender.shells);
  assert.ok(side.shellsStart - state.sides.defender.shellsStart === side.shells - state.sides.defender.shells);
  assert.equal(answer.state.log.at(-1).text, '{GBR} entra en la guerra al lado de {KWT}.');
  let next = answer.state;
  while (!next.over && next.week < 12) next = playWeek(next);
  assert.ok(next.over || newcomer.ground.initial > 0);
});

test('an ally with a border opens the way by land', () => {
  const start = (attacker) => createWar({ attacker: 'USA', defender: 'IRN', seed: 1, choices: { joined: { attacker, defender: [] } } }, data);
  assert.equal(aiOrders(start([]), 'attacker').land, 0, 'alone it needs the sea first');
  assert.equal(aiOrders(start(['JPN']), 'attacker').land, 0);
  assert.ok(aiOrders(start(['TUR']), 'attacker').land > 0);
  // Those who cross a border do not land from the sea: they do not fight at a disadvantage.
  const orders = { attacker: { land: 1, air: 0.5, sea: 0.5, posture: 'equilibrada' }, defender: { land: 1, air: 0.5, sea: 0.5, posture: 'equilibrada' } };
  const lost = (state) => playWeek(state, orders).sides.defender.members[0].toll.soldiers;
  const byLand = start(['TUR']);
  const bySea = structuredClone(byLand);
  for (const { access } of bySea.sides.attacker.members) Object.assign(access, { land: false, via: null });
  assert.ok(lost(byLand) > 1.3 * lost(bySea), `${lost(byLand)} ${lost(bySea)}`);
});

test('nobody can be called once the war is over', () => {
  const over = { ...war('USA', 'IRN'), over: { result: 'agresor', cause: 'x', reason: '' } };
  assert.deepEqual(options(over, 'attacker', data), []);
});
