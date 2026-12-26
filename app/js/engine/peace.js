// The table where a war that is over is settled: who won asks for land and the
// other one signs or not. Without a treaty, who occupies land stays in it and
// nobody recognises it. Game rules, not estimates. Pure.
import { R } from './params.js';
import { makeRng } from './rng.js';
import { SIDES, clamp, other } from './roster.js';

const WINNERS = { agresor: 'attacker', defensor: 'defender' };
const DISTANT = ['paz_impuesta', 'renuncia']; // won in the air and at sea, without setting foot in the other country
const TRUCES = ['alto_el_fuego', 'estancada'];
const STEP = 0.005; // between the demands that the computer compares
const SHARE = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

const round = (x) => Math.round(x * 1000) / 1000;
const percent = (x) => `${SHARE.format(100 * x)} %`;
const name = (state, side) => `{${state[side]}}`;
const say = (state, text) => state.log.push({ week: state.week, text });

// What is agreed about or, after a truce, only the land that the attacker holds.
function seats({ over, control, conquest }) {
  const held = control >= R.peaceLeast ? round(control) : 0;
  const winner = WINNERS[over.result];
  if (winner) {
    // Nobody advances into the country of the attacker: who defends itself holds nothing there.
    const own = winner === 'attacker' ? held : 0;
    const most = DISTANT.includes(over.cause) ? own : Math.max(own, R.peaceBeyond);
    // In a campaign (realm.js) who attacks and wins can take the whole country, whether it signs or not.
    const annex = Boolean(conquest) && winner === 'attacker';
    return most || annex ? { winner, victory: true, held: own, most, annex } : null;
  }
  return TRUCES.includes(over.result) && held ? { winner: 'attacker', victory: false, held, most: held } : null;
}

/** The chance that who lost signs giving up `land`, a part (0 to 1) of its country. */
export function odds(state, land) {
  if (!(land > 0)) return R.peaceNothing;
  const { winner, victory, held } = state.peace;
  const loser = state.sides[other(winner)];
  const despair = 1 - loser.morale / 100;
  const armed = state.nuclear && loser.members[0].nukes > 0;
  const back = held > 0 ? Math.max(0, held - land) / held : 0;
  const beyond = Math.max(0, land - held) / land;
  const blamed = state.resolution === state[winner] || state.condemned.includes(state[winner]);
  return clamp(R.peaceBase + R.peaceDespair * despair - R.peaceLand * land + R.peaceReturn * back - R.peaceUnheld * beyond
    - (armed ? R.peaceArmed : 0) - (victory ? 0 : R.peaceTruce) + (state.mediator ? R.mediationBonus : 0) - (blamed ? R.peaceCondemned : 0), 0.02, R.peaceNothing);
}

// What the land that it occupies is worth to a computer without a treaty: almost
// all of it if it has held it for years.
const unsigned = ({ peace: { held }, front }) => (front ? R.longWarGrip : R.peaceDeFacto) * held;

/** The chance that a computer that won takes `land` instead of what it asks for. */
export function offerOdds(state, land) {
  const { peace } = state;
  if (land >= peace.ask) return 1;
  const least = unsigned(state);
  return peace.ask > least ? clamp((R.peaceOffer * (land - least)) / (peace.ask - least), 0.02, R.peaceOffer) : 0.02;
}

/** What a computer asks for: what it expects the most from, and less after each no. */
export function demand(state) {
  const { peace } = state;
  const least = unsigned(state);
  if (peace.limit !== null) return round(Math.max(least, R.peaceYield * peace.limit));
  let best = { land: 0, worth: -1 };
  for (let land = STEP; land < peace.most + STEP; land += STEP) {
    const asked = Math.min(land, peace.most);
    const chance = odds(state, asked);
    const worth = chance * asked + (1 - chance) * least;
    if (worth > best.worth) best = { land: asked, worth };
  }
  return round(best.land);
}

function close(state, signed, land) {
  const { winner, held } = state.peace;
  const [taker, giver] = [name(state, winner), name(state, other(winner))];
  state.peace = { ...state.peace, closed: true, signed, land: signed ? land : held };
  if (signed) {
    say(state, land > 0 ? `${giver} firma la paz y cede a ${taker} el ${percent(land)} de su territorio.`
      : `${giver} y ${taker} firman la paz: las fronteras quedan como antes.`);
  } else {
    say(state, held > 0 ? `No hay tratado: ${taker} se queda con el ${percent(held)} de ${giver} que ocupa, sin reconocimiento.`
      : 'No hay tratado: las fronteras quedan como antes.');
  }
}

// A no to `land`: next time it has to be less, until the rounds run out.
function refuse(state, land) {
  state.peace = { ...state.peace, limit: land, round: state.peace.round + 1 };
  return state.peace.round <= R.peaceRounds;
}

// A steady number from 0 to 1 for each round of these talks.
const draw = ({ seed, week, peace }) => makeRng(seed ^ Math.imul(week + 1, 0x165667b1) ^ Math.imul(peace.round, 0x9e3779b1))();

const refused = (state, land) => say(state, land > 0
  ? `${name(state, other(state.peace.winner))} rechaza ceder el ${percent(land)} de su territorio.`
  : `${name(state, other(state.peace.winner))} rechaza firmar la paz.`);

// Who lost answers to a demand. Changes `state` itself.
function answer(state, land) {
  const signs = draw(state) < odds(state, land);
  if (signs) close(state, true, land);
  else {
    refused(state, land);
    // Who can take it all does not lose it for want of a signature.
    if (!refuse(state, land) && !state.peace.annex) close(state, false);
  }
  return signs;
}

// Who won a war of a campaign takes the whole country. Changes `state` itself.
function annexed(state) {
  const { winner } = state.peace;
  state.peace = { ...state.peace, closed: true, signed: false, land: 1 };
  say(state, `${name(state, winner)} se anexiona ${name(state, other(winner))} entero, sin tratado ni reconocimiento.`);
}

/**
 * Opens the table of a war that has just ended, in `state` itself: `state.peace`
 * is null if there is nothing to talk about or { winner (who asks for land; after
 * a truce, who holds it), victory, held and most (what it occupies and the most it
 * may ask for, parts of the other country), annex (whether it can take it whole), round, limit (what was refused), ask
 * (what a computer wants, null if a person asks), closed, signed, land }. The
 * sides of `machine` are played by the computer: both of them settle it at once.
 */
export function convene(state, machine) {
  const found = state.over && seats(state);
  state.peace = found ? { ...found, round: 1, limit: null, ask: null, closed: false, signed: null, land: null } : null;
  if (!found || !machine[found.winner]) return;
  if (found.annex) {
    annexed(state);
    return;
  }
  if (SIDES.every((side) => machine[side])) {
    while (!state.peace.closed) answer(state, demand(state));
    return;
  }
  state.peace.ask = demand(state);
  say(state, `${name(state, found.winner)} pide quedarse con el ${percent(state.peace.ask)} del territorio de ${name(state, other(found.winner))}.`);
}

/**
 * A move of `side` at the table: { state, accepted, probability }. Who won may
 * ask for land ({ do: 'paz', land }); who lost, sign what is asked ({ do: 'firmar' })
 * or offer less ({ do: 'ofrecer', land }); and both, leave ({ do: 'levantarse' }).
 * In a campaign who won may also take it all without a treaty ({ do: 'anexar' }).
 * `state` is not changed; a move that cannot be made returns it as it is.
 */
export function negotiate(state, side, move) {
  const { peace } = state;
  const nothing = { state, accepted: false, probability: 0 };
  if (!peace || peace.closed) return nothing;
  const next = { ...state, log: state.log.slice() };
  const asks = side === peace.winner;
  if (move.do === 'levantarse') {
    close(next, false);
    return { state: next, accepted: true, probability: 1 };
  }
  if (move.do === 'anexar' && asks && peace.annex) {
    annexed(next);
    return { state: next, accepted: true, probability: 1 };
  }
  if (move.do === 'firmar' && !asks) {
    close(next, true, peace.ask);
    return { state: next, accepted: true, probability: 1 };
  }
  if (move.do !== (asks ? 'paz' : 'ofrecer') || !(move.land >= 0) || typeof move.land !== 'number') return nothing;
  if (peace.round > R.peaceRounds) return nothing; // there is nothing more to say about a treaty
  const land = round(move.land);
  if (land > (asks ? peace.most : peace.ask) || land >= (asks ? peace.limit ?? Infinity : peace.ask)) return nothing;
  if (asks) {
    const probability = odds(state, land);
    return { accepted: answer(next, land), state: next, probability };
  }

  const probability = offerOdds(state, land);
  const accepted = draw(state) < probability;
  if (accepted) close(next, true, land);
  else if (refuse(next, peace.ask)) {
    next.peace.ask = Math.max(demand(next), land);
    say(next, `${name(next, peace.winner)} rechaza la oferta y ahora pide el ${percent(next.peace.ask)}.`);
  } else {
    say(next, `${name(next, peace.winner)} rechaza la oferta.`);
    close(next, false);
  }
  return { state: next, accepted, probability };
}

/** The part of the country attacked that is under occupation: none after a treaty, or if who defends itself won. */
export const occupiedNow = ({ control, peace }) => (!peace?.closed ? control
  : peace.signed || peace.winner === 'defender' ? 0 : peace.land);

/**
 * How the map is left, or null while there is nothing settled: { winner, loser,
 * land (the part of the country of the loser that the winner keeps), signed,
 * people (who live there), watch (soldiers needed to watch them, without a treaty) }.
 */
export function outcome({ peace, sides }) {
  if (!peace?.closed) return null;
  const { winner, land, signed } = peace;
  const loser = other(winner);
  const people = land * sides[loser].members[0].pop;
  return { winner, loser, land, signed, people, watch: signed ? 0 : (people * R.garrisonPer1000) / 1000 };
}
