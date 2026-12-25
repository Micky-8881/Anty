import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, proposeCeasefire } from '../app/js/engine/campaign.js';
import { options, act } from '../app/js/engine/statecraft.js';
import { damage } from '../app/js/engine/industry.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = {
  countries: load('countries'), bases: load('bases'), points: load('points'), treaties: load('treaties'),
  industry: load('industry'), sea: load('sea'),
};
const war = (attacker, defender, seed = 1) => createWar({ attacker, defender, seed }, data);
const offers = (state, side, kind) => options(state, side, data).filter((o) => o.kind === kind);
const members = (state) => [...state.sides.attacker.members, ...state.sides.defender.members].map((m) => m.id);

// The first seed (of 60) in which the action is accepted.
function accepted(attacker, defender, side, action) {
  for (let seed = 1; seed <= 60; seed++) {
    const start = war(attacker, defender, seed);
    const result = act(start, side, action, data);
    if (result.accepted) return { start, ...result };
  }
  throw new Error(`never accepted: ${action.kind} ${action.target}`);
}

test('China vetoes a complaint by Japan in the Security Council', () => {
  const state = war('CHN', 'JPN');
  const [complaint] = offers(state, 'defender', 'consejo');
  assert.equal(complaint.target, 'CHN');
  assert.equal(complaint.veto, 'CHN');
  assert.equal(complaint.probability, 0);
  const result = act(state, 'defender', complaint, data);
  assert.equal(result.accepted, false);
  assert.ok(result.state.log.some((e) => e.text.includes('{CHN} veta')));
});

test('the United States vetoes against the country it defends', () => {
  const [complaint] = offers(war('CHN', 'JPN'), 'attacker', 'consejo');
  assert.equal(complaint.veto, 'USA');
});

test('with no permanent member involved the Council can pass a resolution', () => {
  const [complaint] = offers(war('VEN', 'GUY'), 'defender', 'consejo');
  assert.equal(complaint.veto, null);
  assert.ok(complaint.probability > 0.5 && complaint.probability < 1, `${complaint.probability}`);
  const { state, start } = accepted('VEN', 'GUY', 'defender', { kind: 'consejo', target: 'VEN' });
  assert.ok(state.sides.attacker.morale < start.sides.attacker.morale);
  assert.ok(state.resolution);
});

test('the General Assembly has no veto and does not bind', () => {
  const [motion] = offers(war('CHN', 'JPN'), 'defender', 'asamblea');
  assert.ok(motion.probability > 0 && motion.probability < 1);
  const { state } = accepted('CHN', 'JPN', 'defender', motion);
  assert.equal(state.over, null);
  assert.ok(offers(state, 'defender', 'asamblea')[0].used);
});

test('only countries outside the war can be asked for material or sanctions', () => {
  const state = war('RUS', 'UKR');
  const inside = new Set(members(state));
  for (const kind of ['ayuda', 'sanciones', 'mediacion']) {
    const list = offers(state, 'defender', kind);
    assert.ok(list.length > 0, kind);
    for (const offer of list) {
      assert.ok(!inside.has(offer.target), `${kind} ${offer.target}`);
      assert.ok(offer.probability > 0 && offer.probability < 1, `${kind} ${offer.target} ${offer.probability}`);
    }
  }
});

test('a country bound to the enemy by a defence treaty is very unlikely to help', () => {
  const list = offers(war('RUS', 'UKR'), 'defender', 'ayuda');
  const kazakhstan = list.find((o) => o.target === 'KAZ');
  const india = list.find((o) => o.target === 'IND');
  assert.ok(kazakhstan.probability <= 0.05, `${kazakhstan.probability}`);
  assert.ok(india.probability > kazakhstan.probability);
});

test('an agreement of support binds who gives it, not who gets it', () => {
  const odds = (state, side, id) => offers(state, side, 'ayuda').find((o) => o.target === id).probability;
  const japan = war('CHN', 'JPN'); // Japan supports Ukraine
  assert.equal(odds(japan, 'defender', 'UKR'), odds(japan, 'defender', 'DEU'));
  const chile = war('CHL', 'NZL'); // the Rio treaty binds both ways
  assert.ok(odds(chile, 'attacker', 'ARG') > odds(chile, 'attacker', 'DEU') + 0.3);
});

test('a neutral that agrees to send material joins as a partner', () => {
  const { state } = accepted('CHN', 'JPN', 'defender', { kind: 'ayuda', target: 'IND' });
  const india = state.sides.defender.members.find((m) => m.id === 'IND');
  assert.equal(india.role, 'socio');
  const later = playWeek(playWeek(state));
  assert.ok(later.sides.defender.members.some((m) => m.id === 'IND' && m.role === 'socio'));
});

test('mediation raises the odds of a ceasefire', () => {
  const { state, start } = accepted('RUS', 'UKR', 'defender', { kind: 'mediacion', target: 'TUR' });
  assert.equal(state.mediator, 'TUR');
  assert.ok(proposeCeasefire(state, 'defender').probability > proposeCeasefire(start, 'defender').probability);
});

test('a third country that sanctions weighs on the rival economy', () => {
  const { state, start } = accepted('VEN', 'GUY', 'defender', { kind: 'sanciones', target: 'BRA' });
  assert.deepEqual(state.sides.attacker.boycott.map((b) => b.id), ['BRA']);
  const principal = (s) => damage(s, 'attacker', s.sides.attacker.members[0]);
  assert.ok(principal(state) < principal(start));
  assert.ok(!offers(state, 'defender', 'sanciones').some((o) => o.target === 'BRA'));
});

test('each kind of action once a week, the same seed gives the same answer', () => {
  const state = war('CHN', 'JPN');
  const action = { kind: 'ayuda', target: 'IND' };
  const first = act(state, 'defender', action, data);
  assert.equal(act(state, 'defender', action, data).accepted, first.accepted);
  assert.ok(offers(first.state, 'defender', 'ayuda').every((o) => o.used));
  assert.equal(act(first.state, 'defender', { kind: 'ayuda', target: 'BRA' }, data).state, first.state);
  assert.ok(offers(playWeek(first.state), 'defender', 'ayuda').every((o) => !o.used));
});

test('nothing can be asked once the war is over', () => {
  const state = war('BOL', 'JPN');
  assert.ok(state.over);
  assert.deepEqual(options(state, 'defender', data), []);
  assert.equal(act(state, 'defender', { kind: 'ayuda', target: 'IND' }, data).accepted, false);
});
