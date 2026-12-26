import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, cloneState, proposeCeasefire } from '../app/js/engine/campaign.js';
import { convene, negotiate, odds, offerOdds, outcome } from '../app/js/engine/peace.js';
import { play, replay } from '../app/js/engine/replay.js';
import { R } from '../app/js/engine/params.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'tech']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const near = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);

// A war that has just ended as it is told; `player` is the side a person commands, if any.
function ended(result, { control = 0, attacker = 50, defender = 0, player = null, seed = 1, ids = ['PER', 'ECU'], cause = 'x' } = {}) {
  const state = cloneState(createWar({ attacker: ids[0], defender: ids[1], seed }, data));
  Object.assign(state, { week: 30, control, over: { result, cause, reason: 'Fin.' } });
  state.sides.attacker.morale = attacker;
  state.sides.defender.morale = defender;
  convene(state, { attacker: player !== 'attacker', defender: player !== 'defender' });
  return state;
}
const won = (options) => ended('agresor', { control: 0.2, player: 'attacker', ...options });
const say = (state, land) => negotiate(state, state.peace.winner, { do: 'paz', land });
// The first seed with which the answer to `make(seed)` is the one wanted.
function seeded(make, wanted) {
  for (let seed = 1; seed < 400; seed++) {
    const found = make(seed);
    if (found.accepted === wanted) return found;
  }
  throw new Error('no seed gives that answer');
}

test('who won asks for land, as much as it occupies or as Germany lost in 1919', () => {
  const { peace } = won();
  assert.equal(peace.winner, 'attacker');
  assert.equal(peace.victory, true);
  near(peace.held, 0.2);
  near(peace.most, 0.2);
  near(won({ control: 0.02 }).peace.most, R.peaceBeyond);
  // A defender that wins gets its land back and may ask for some of the other's.
  const defended = ended('defensor', { control: 0.01, attacker: 0, defender: 60, player: 'defender' }).peace;
  assert.equal(defended.winner, 'defender');
  near(defended.held, 0);
  near(defended.most, R.peaceBeyond);
});

test('a war won without setting foot in the other country moves no border', () => {
  assert.equal(ended('agresor', { cause: 'paz_impuesta', player: 'attacker' }).peace, null);
  assert.equal(ended('defensor', { cause: 'renuncia', player: 'defender', defender: 60 }).peace, null);
});

test('after a ceasefire who attacked talks about the land it holds, if there is some', () => {
  for (const result of ['alto_el_fuego', 'estancada']) {
    const { peace } = ended(result, { control: 0.07, player: 'attacker' });
    assert.equal(peace.winner, 'attacker');
    assert.equal(peace.victory, false);
    near(peace.most, 0.07);
    assert.equal(ended(result, { control: 0.004 }).peace, null);
  }
  for (const result of ['nuclear', 'sin_alcance']) assert.equal(ended(result, { control: 0.3 }).peace, null);
});

test('the odds of a signature fall with the land lost and grow with despair, a mediator or land given back', () => {
  const state = won();
  const all = [0.02, 0.05, 0.1, 0.15, 0.2].map((land) => odds(state, land));
  all.slice(1).forEach((p, i) => assert.ok(p < all[i], `${p} >= ${all[i]}`));
  near(odds(state, 0), R.peaceNothing);
  // By hand: base + despair - land lost + land given back.
  near(odds(state, 0.1), R.peaceBase + R.peaceDespair - R.peaceLand * 0.1 + R.peaceReturn * 0.5);
  assert.ok(odds(won({ defender: 60 }), 0.1) < odds(state, 0.1));
  near(odds({ ...state, mediator: 'CHE' }, 0.1) - odds(state, 0.1), R.mediationBonus);
  near(odds(state, 0.1) - odds({ ...state, condemned: ['PER'] }, 0.1), R.peaceCondemned);
  near(odds(state, 0.1) - odds({ ...state, resolution: 'PER' }, 0.1), R.peaceCondemned);
  // Land that nobody occupies is harder to get, and so is any if nobody won.
  const empty = won({ control: 0 });
  near(odds(empty, 0.1), R.peaceBase + R.peaceDespair - R.peaceLand * 0.1 - R.peaceUnheld);
  const truce = ended('alto_el_fuego', { control: 0.2, player: 'attacker' });
  // A country with nuclear weapons hardly ever gives up land, if they are allowed.
  const armed = won({ ids: ['IND', 'PAK'] });
  near(odds(armed, 0.1), odds(state, 0.1) - R.peaceArmed);
  near(odds({ ...armed, nuclear: false }, 0.1), odds(state, 0.1));
  near(odds(state, 0.1) - odds(truce, 0.1), R.peaceTruce);
});

test('a signature closes the table with the land that was asked for', () => {
  const { state, probability } = seeded((seed) => say(won({ seed }), 0.1), true);
  near(probability, odds(won(), 0.1));
  assert.deepEqual([state.peace.closed, state.peace.signed, state.peace.land], [true, true, 0.1]);
  assert.match(state.log.at(-1).text, /^\{ECU\} firma la paz y cede a \{PER\} el 10 % de su territorio\.$/);
  // There is nothing more to talk about.
  assert.equal(say(state, 0.05).state, state);
  assert.equal(negotiate(state, 'attacker', { do: 'levantarse' }).state, state);
});

test('after a no one can only ask for less, and the third one ends the talks without a treaty', () => {
  const first = seeded((seed) => say(won({ seed }), 0.2), false).state;
  assert.equal(first.peace.closed, false);
  assert.equal(first.peace.round, 2);
  near(first.peace.limit, 0.2);
  assert.match(first.log.at(-1).text, /^\{ECU\} rechaza ceder el 20 % de su territorio\.$/);
  for (const land of [0.2, 0.5, NaN, -1, '0.1']) assert.equal(say(first, land).state, first, String(land));
  let last = null;
  for (let seed = 1; !last && seed < 4000; seed++) {
    let state = won({ seed });
    for (const land of [0.2, 0.19, 0.18]) ({ state } = say(state, land));
    if (!state.peace.signed) last = state;
  }
  assert.deepEqual([last.peace.closed, last.peace.signed], [true, false]);
  near(last.peace.land, 0.2); // it stays in what it occupied
  assert.match(last.log.at(-1).text, /^No hay tratado: \{PER\} se queda con el 20 % de \{ECU\} que ocupa, sin reconocimiento\.$/);
});

test('the winner can leave the table and stay in what it occupies', () => {
  const state = negotiate(won(), 'attacker', { do: 'levantarse' }).state;
  assert.deepEqual([state.peace.closed, state.peace.signed, state.peace.land], [true, false, 0.2]);
  // A defender that won holds nothing of the other one.
  const defended = negotiate(ended('defensor', { attacker: 0, defender: 60, player: 'defender' }), 'defender', { do: 'levantarse' }).state;
  near(defended.peace.land, 0);
  assert.equal(defended.log.at(-1).text, 'No hay tratado: las fronteras quedan como antes.');
});

test('a peace that gives everything back leaves the borders as they were', () => {
  const { state } = seeded((seed) => say(won({ seed }), 0), true);
  assert.deepEqual([state.peace.signed, state.peace.land], [true, 0]);
  assert.equal(state.log.at(-1).text, '{ECU} y {PER} firman la paz: las fronteras quedan como antes.');
});

test('a computer that wins says what it wants and the player signs, offers less or leaves', () => {
  const lost = (seed = 1) => ended('agresor', { control: 0.2, player: 'defender', seed });
  const state = lost();
  const { ask } = state.peace;
  assert.ok(ask > 0 && ask <= 0.2, `asks for ${ask}`);
  assert.match(state.log.at(-1).text, /^\{PER\} pide quedarse con el .* % del territorio de \{ECU\}\.$/);
  const signed = negotiate(state, 'defender', { do: 'firmar' }).state;
  assert.deepEqual([signed.peace.signed, signed.peace.land], [true, ask]);
  const left = negotiate(state, 'defender', { do: 'levantarse' }).state;
  assert.deepEqual([left.peace.signed, left.peace.land], [false, 0.2]);

  // The more it is offered, the more likely it takes it; what it already holds is worth something.
  assert.ok(offerOdds(state, 0.9 * ask) > offerOdds(state, 0.7 * ask));
  near(offerOdds(state, 0), 0.02);
  near(offerOdds(state, ask), 1);
  const offer = (seed) => negotiate(lost(seed), 'defender', { do: 'ofrecer', land: 0.6 * lost(seed).peace.ask });
  const taken = seeded(offer, true).state.peace;
  assert.equal(taken.signed, true);
  near(taken.land, 0.6 * ask, 0.001);
  const refused = seeded(offer, false).state.peace;
  assert.equal(refused.closed, false);
  assert.equal(refused.round, 2);
  assert.ok(refused.ask < ask && refused.ask > taken.land, `now asks for ${refused.ask}`);
  // Nobody offers more than what is asked.
  assert.equal(negotiate(state, 'defender', { do: 'ofrecer', land: ask }).state, state);
});

test('each side only makes its own moves', () => {
  const winner = won();
  assert.equal(negotiate(winner, 'attacker', { do: 'firmar' }).state, winner);
  assert.equal(negotiate(winner, 'defender', { do: 'paz', land: 0.1 }).state, winner);
  const loser = ended('agresor', { control: 0.2, player: 'defender' });
  assert.equal(negotiate(loser, 'defender', { do: 'paz', land: 0.1 }).state, loser);
  const before = JSON.stringify(winner);
  say(winner, 0.1);
  assert.equal(JSON.stringify(winner), before); // what it is given is not changed
});

test('two computers settle it by themselves, always the same way', () => {
  const one = ended('agresor', { control: 0.2 });
  assert.equal(one.peace.closed, true);
  assert.deepEqual(ended('agresor', { control: 0.2 }).peace, one.peace);
  const many = Array.from({ length: 200 }, (_, i) => ended('agresor', { control: 0.2, seed: i + 1 }).peace);
  const signed = many.filter((peace) => peace.signed);
  assert.ok(signed.length > 40 && signed.length < 200, `${signed.length} of 200 signed`);
  assert.ok(signed.every(({ land }) => land >= 0 && land <= 0.2));
  assert.ok(many.filter((peace) => !peace.signed).every(({ land }) => land === 0.2));
});

test('the outcome counts who lives there and what it takes to watch them without a treaty', () => {
  const { pop } = data.countries.find((c) => c.id === 'ECU');
  assert.equal(outcome(won()), null); // still talking
  const left = outcome(negotiate(won(), 'attacker', { do: 'levantarse' }).state);
  assert.deepEqual([left.winner, left.loser, left.signed], ['attacker', 'defender', false]);
  near(left.people, 0.2 * pop, 1);
  near(left.watch, (0.2 * pop * R.garrisonPer1000) / 1000, 1);
  assert.equal(outcome(seeded((seed) => say(won({ seed }), 0.1), true).state).watch, 0);
});

test('a war played to its end opens the table and can be played again with what was decided there', () => {
  const config = { attacker: 'VEN', defender: 'GUY', seed: 1 };
  const orders = { land: 1, air: 1, sea: 1, posture: 'ofensiva' };
  const moves = [];
  let war = createWar(config, data);
  assert.equal(war.peace, null);
  const make = (move) => { war = play(war, 'attacker', move, data).state; moves.push(move); };
  while (!war.over) make({ do: 'week', orders });
  assert.equal(war.over.result, 'agresor');
  assert.equal(war.peace.closed, false);
  assert.equal(war.peace.ask, null); // the player is the one who asks
  make({ do: 'paz', land: 0.3 });
  if (!war.peace.closed) make({ do: 'levantarse' });
  assert.deepEqual(replay(config, 'attacker', moves, data), war);

  // With the computer on both sides it is over at once.
  let alone = createWar(config, data);
  while (!alone.over) alone = playWeek(alone);
  assert.equal(alone.peace.closed, true);
});

test('a ceasefire that the player gets opens the table too', () => {
  let found = null;
  for (let seed = 1; !found && seed < 80; seed++) {
    let war = createWar({ attacker: 'RUS', defender: 'UKR', seed }, data);
    for (let i = 0; i < 12 && !war.over; i++) war = playWeek(war, { defender: { land: 1, air: 1, sea: 1, posture: 'defensiva' } });
    if (war.over || war.control < 0.005) continue;
    const { state, accepted } = proposeCeasefire(war, 'defender');
    if (accepted) found = state;
  }
  assert.equal(found.peace.victory, false);
  assert.equal(found.peace.winner, 'attacker');
  assert.ok(found.peace.ask > 0); // the computer holds the land and says how much it wants
});

// ------------------------------------------------------------ conquest

const conquered = ({ control = 0.3, cause = 'defensor_rendido', conquest = true } = {}) => {
  const state = cloneState(createWar({ attacker: 'PER', defender: 'ECU', seed: 1, conquest }, data));
  Object.assign(state, { week: 30, control, over: { result: 'agresor', cause, reason: 'Fin.' } });
  convene(state, { attacker: false, defender: true });
  return state;
};

test('in a campaign, a country that surrenders can be taken whole, without a treaty', () => {
  const state = conquered();
  assert.equal(state.peace.annex, true);
  const { state: after, accepted, probability } = negotiate(state, 'attacker', { do: 'anexar' });
  assert.deepEqual([accepted, probability], [true, 1]);
  assert.deepEqual([after.peace.closed, after.peace.signed, after.peace.land], [true, false, 1]);
  const { land, signed, people, watch } = outcome(after);
  assert.deepEqual([land, signed], [1, false]);
  const { pop } = data.countries.find((c) => c.id === 'ECU');
  near(people, pop);
  near(watch, (pop * R.garrisonPer1000) / 1000);
  assert.match(after.log.at(-1).text, /\{PER\} se anexiona \{ECU\}/);
  assert.equal(play(state, 'attacker', { do: 'anexar' }, data).state.peace.land, 1);
});

test('whoever wins the war of a campaign takes the country, however it won and whatever it occupies', () => {
  for (const setup of [{ control: 0 }, { control: 0.05 }, { control: 0.67, cause: 'territorio' }, { cause: 'paz_impuesta', control: 0 }, { cause: 'defensor_sin_gente' }]) {
    const state = conquered(setup);
    assert.equal(state.peace.annex, true, JSON.stringify(setup));
    assert.deepEqual([outcome(negotiate(state, 'attacker', { do: 'anexar' }).state).land], [1]);
  }
});

test('a treaty that is refused does not take the victory away', () => {
  let state = conquered();
  let noes = 0;
  for (let i = 0; i < 40 && noes < R.peaceRounds; i++) {
    state = conquered();
    state.seed = i;
    for (noes = 0; noes < R.peaceRounds; noes++) {
      const { state: next, accepted } = negotiate(state, 'attacker', { do: 'paz', land: 0.13 - noes * 0.01 });
      if (accepted) break;
      state = next;
    }
  }
  assert.equal(noes, R.peaceRounds);
  assert.equal(state.peace.closed, false);
  assert.equal(negotiate(state, 'attacker', { do: 'paz', land: 0.01 }).state, state); // no more talks
  assert.equal(negotiate(state, 'attacker', { do: 'anexar' }).state.peace.land, 1);
});

test('it cannot be taken whole in a war of its own, by who loses or after a truce', () => {
  const truce = conquered();
  Object.assign(truce, { over: { result: 'alto_el_fuego', cause: 'agotamiento', reason: 'Fin.' } });
  convene(truce, { attacker: false, defender: true });
  for (const state of [conquered({ conquest: false }), truce]) {
    assert.ok(state.peace && !state.peace.annex);
    assert.equal(negotiate(state, 'attacker', { do: 'anexar' }).state, state);
  }
  assert.equal(negotiate(conquered(), 'defender', { do: 'anexar' }).accepted, false);
});

test('a computer that wins a war of a campaign takes the country at once', () => {
  const state = conquered();
  convene(state, { attacker: true, defender: true });
  assert.deepEqual([state.peace.closed, state.peace.signed, state.peace.land], [true, false, 1]);
});
