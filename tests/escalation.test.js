import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, cloneState, nuclearAlert, proposeCeasefire } from '../app/js/engine/campaign.js';
import { closeWeek, danger, ladder, line } from '../app/js/engine/escalation.js';
import { options, act } from '../app/js/engine/statecraft.js';
import { replay } from '../app/js/engine/replay.js';
import { R } from '../app/js/engine/params.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const start = (attacker, defender, seed = 1, choices) => createWar({ attacker, defender, seed, choices }, data);
const near = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
// A war as it stands with other figures: control of the attacker and morale of each side.
function at(state, { control = 0, attacker = 100, defender = 100 }) {
  const next = Object.assign(cloneState(state), { control });
  next.sides.attacker.morale = attacker;
  next.sides.defender.morale = defender;
  return next;
}

test('the danger grows step by step up to the limits of the model', () => {
  const war = start('USA', 'RUS');
  near(danger(at(war, {}), 'defender'), 0);
  near(danger(at(war, { control: R.existentialControl / 2 }), 'defender'), 0.5);
  near(danger(at(war, { control: 0.9 }), 'defender'), 1);
  near(danger(at(war, { defender: R.existentialMorale }), 'defender'), 1);
  near(danger(at(war, { defender: 60 }), 'defender'), 40 / (100 - R.existentialMorale));
  // Land lost weighs on the country invaded; who attacks only sees its morale.
  near(danger(at(war, { control: 0.9 }), 'attacker'), 0);
  near(danger(at(war, { attacker: 60 }), 'attacker'), 40 / (100 - R.existentialMorale));
});

test('the risk of each week is the most of the model times the square of the danger', () => {
  const war = start('USA', 'RUS');
  const half = at(war, { control: R.existentialControl / 2, attacker: 60 });
  near(nuclearAlert(half, 'defender'), R.nuclearExistential * 0.25 * R.deterrence);
  // Two nuclear powers face to face: as much for who attacks as for who is attacked.
  near(nuclearAlert(half, 'attacker'), R.nuclearExistential * danger(half, 'attacker') ** 2 * R.deterrence);
  // Nobody to answer it: without the reduction.
  const alone = at(start('RUS', 'UKR'), { attacker: 20 });
  near(nuclearAlert(alone, 'attacker'), R.nuclearAttacker);
});

test('there is no danger without nuclear weapons, with them switched off or once it is over', () => {
  assert.equal(danger(at(start('BRA', 'ARG'), { control: 0.6 }), 'defender'), 0);
  const off = at(start('USA', 'RUS', 1, { nuclear: false }), { control: 0.6 });
  assert.equal(danger(off, 'defender'), 0);
  assert.equal(nuclearAlert(off, 'defender'), 0);
  const over = Object.assign(at(start('USA', 'RUS'), { control: 0.6 }), { over: { result: 'agresor' } });
  assert.equal(nuclearAlert(over, 'defender'), 0);
});

test('the alert has five levels, and the log says when it goes up', () => {
  const war = start('USA', 'RUS');
  const level = (control) => ladder(at(war, { control }));
  assert.deepEqual([0, 0.09, 0.1, 0.2, 0.3, 0.39, 0.4, 0.8].map(level), [0, 0, 1, 2, 3, 3, 4, 4]);
  let state = at(war, { control: 0.31, defender: 80 });
  state = playWeek(state, { attacker: { land: 0.5 } });
  assert.equal(state.log.filter((e) => e.text === 'La alerta nuclear sube a «crisis».').length, 1);
  state = playWeek(state, { attacker: { land: 0.5 } });
  assert.equal(state.log.filter((e) => /alerta nuclear sube a «crisis»/.test(e.text)).length, 1);
});

test('the red telephone joins the United States and Russia only when they are on opposite sides', () => {
  assert.deepEqual(line(start('USA', 'RUS')), { attacker: 'USA', defender: 'RUS' });
  assert.deepEqual(line(start('RUS', 'UKR')), { attacker: 'RUS', defender: 'USA' }); // it sends material to Ukraine
  assert.equal(line(start('CHN', 'JPN')), null);
  assert.equal(line(start('IND', 'PAK')), null);
  assert.equal(line(start('USA', 'RUS', 1, { nuclear: false })), null);
  const offer = (state, side) => options(state, side, data).filter((o) => o.kind === 'telefono');
  assert.equal(offer(start('CHN', 'JPN'), 'defender').length, 0);
  const [call] = offer(start('USA', 'RUS'), 'attacker');
  assert.equal(call.target, 'RUS');
  near(call.probability, R.hotlineAnswer);
  // The closer to the brink, the more likely that they answer.
  const [urgent] = offer(at(start('USA', 'RUS'), { control: 0.4 }), 'attacker');
  near(urgent.probability, Math.min(0.9, R.hotlineAnswer + R.hotlineUrgency));
});

// The first seed in which they pick up the phone, or do not.
function called(wanted) {
  for (let seed = 1; seed <= 60; seed++) {
    const before = at(start('USA', 'RUS', seed), { control: 0.35 });
    const result = act(before, 'attacker', { kind: 'telefono', target: 'RUS' }, data);
    if (result.accepted === wanted) return { before, ...result };
  }
  throw new Error('never');
}

test('a call that is answered lowers the risk for some weeks and eases a ceasefire', () => {
  const { before, state } = called(true);
  assert.equal(state.hotline.left, R.hotlineWeeks);
  near(nuclearAlert(state, 'defender'), nuclearAlert(before, 'defender') * R.hotlineCalm);
  near(proposeCeasefire(state, 'attacker').probability, Math.min(0.9, proposeCeasefire(before, 'attacker').probability + R.hotlineCeasefire));
  assert.match(state.log.at(-1).text, /^\{RUS\} contesta el teléfono rojo/);
  assert.equal(options(state, 'attacker', data).find((o) => o.kind === 'telefono').used, true); // they are talking already
  // It lasts what it says and then they can call again.
  let next = state;
  for (let i = 0; i < R.hotlineWeeks; i++) {
    assert.equal(next.hotline.left, R.hotlineWeeks - i);
    next = Object.assign(playWeek(next, { attacker: { land: 0, air: 0, sea: 0 }, defender: { land: 0.5 } }), { over: null });
  }
  assert.equal(next.hotline.left, 0);
  assert.equal(options(next, 'attacker', data).find((o) => o.kind === 'telefono').used, false);
  assert.equal(before.hotline.left, 0, 'the state before is not touched');
});

test('a call without an answer changes nothing but the log, and there is one a week', () => {
  const { before, state } = called(false);
  assert.equal(state.hotline.left, 0);
  near(nuclearAlert(state, 'defender'), nuclearAlert(before, 'defender'));
  assert.equal(state.log.at(-1).text, '{RUS} no contesta el teléfono rojo.');
  const again = act(state, 'attacker', { kind: 'telefono', target: 'RUS' }, data);
  assert.equal(again.state, state);
});

test('it does not calm the weapons of a third country', () => {
  const war = at(start('CHN', 'IND'), { attacker: 20 });
  war.hotline.left = 3;
  near(nuclearAlert(war, 'attacker'), R.nuclearExistential * R.deterrence);
});

test('each week in a row at the edge brings the first launch closer, and talking resets it', () => {
  const risk = (war) => nuclearAlert(war, 'attacker');
  let war = at(start('CHN', 'IND'), { attacker: 10 });
  const first = risk(war);
  for (const weeks of [1, 2, 3]) {
    war = cloneState(war);
    closeWeek(war, { attacker: true, defender: true });
    assert.equal(war.brink.attacker, weeks);
    near(risk(war), first * (1 + weeks * R.brinkGrowth));
  }
  war = at(war, { attacker: 60 }); // away from the edge
  closeWeek(war, { attacker: true, defender: true });
  assert.equal(war.brink.attacker, 0);
  const talks = at(start('USA', 'RUS'), { attacker: 10 });
  talks.hotline.left = 3;
  closeWeek(talks, { attacker: false, defender: false });
  assert.equal(talks.brink.attacker, 0);
});

test('the end says who launched first and who answers', () => {
  const end = (a, d, side, seed) => {
    let war = at(start(a, d, seed), { attacker: side === 'attacker' ? 5 : 90, defender: side === 'defender' ? 5 : 90 });
    war.brink[side] = 1e6;
    war = playWeek(war);
    return war.over;
  };
  const answered = end('CHN', 'IND', 'attacker', 1);
  assert.equal(answered.reason, '{CHN} lanza el primer ataque nuclear y {IND} responde: pierden todos.');
  assert.deepEqual(answered.launch, { by: 'CHN', answer: 'IND' });
  const alone = end('PRK', 'KOR', 'attacker', 1);
  assert.match(alone.reason, /^\{PRK\} lanza el primer ataque nuclear/);
});

test('in a crisis the computer calls, and the player decides whether to answer', () => {
  let rang = null;
  for (let seed = 1; seed <= 40 && !rang; seed++) {
    const state = playWeek(at(start('USA', 'RUS', seed), { control: 0.36 }), { attacker: { land: 0.6 } });
    if (state.hotline.ringing && !state.over) rang = state;
  }
  assert.equal(rang.hotline.ringing, 'defender');
  assert.equal(rang.log.at(-1).text, '{RUS} llama por el teléfono rojo.');
  const [offer] = options(rang, 'attacker', data).filter((o) => o.kind === 'telefono');
  assert.deepEqual([offer.probability, offer.used], [1, false]);
  const { state, accepted } = act(rang, 'attacker', { kind: 'telefono', target: 'RUS' }, data);
  assert.ok(accepted);
  assert.equal(state.hotline.left, R.hotlineWeeks);
  assert.equal(state.hotline.ringing, null);
  assert.match(state.log.at(-1).text, /^\{USA\} contesta el teléfono rojo/);
  // Left ringing, it stops when the week goes by.
  const ignored = playWeek(rang, { attacker: { land: 0.6 } });
  assert.ok(ignored.log.some((e) => e.week === rang.week && e.text === '{USA} no contesta el teléfono rojo.'));
});

test('with the computer on both sides they call each other when the alert is high', () => {
  let [calls, calm] = [0, 0];
  for (let seed = 1; seed <= 100; seed++) {
    const state = playWeek(at(start('USA', 'RUS', seed), { control: 0.36 }));
    assert.equal(state.hotline.ringing, null);
    if (state.log.some((e) => /teléfono rojo/.test(e.text))) calls += 1;
    if (state.hotline.left) calm += 1;
  }
  assert.ok(calls > 60 && calls < 90 && calm > 45 && calm < calls, `${calls} ${calm}`);
  assert.equal(playWeek(start('USA', 'RUS')).log.filter((e) => /teléfono rojo/.test(e.text)).length, 0);
});

test('a war with calls can be played again from its moves', () => {
  const week = { do: 'week', orders: { land: 1, air: 1, sea: 1, posture: 'ofensiva' } };
  const moves = [week, week, { do: 'telefono', target: 'RUS' }, week, week];
  const config = { attacker: 'USA', defender: 'RUS', seed: 3 };
  assert.deepEqual(replay(config, 'attacker', moves, data), replay(config, 'attacker', moves, data));
  assert.ok(replay(config, 'attacker', moves, data).log.some((e) => /teléfono rojo/.test(e.text)));
});
