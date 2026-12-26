// How close the war is to nuclear weapons and what can draw it back: the direct
// line between the United States and Russia. Game rules, not estimates. Pure.
import { R } from './params.js';
import { makeRng } from './rng.js';
import { SIDES, clamp, fighting, other } from './roster.js';
import { deadly } from './arsenal.js';
import { living } from './people.js';

/** The levels of the alert, from none to the most danger; each covers a quarter of it. */
export const LEVELS = ['calma', 'vigilancia', 'tensión', 'crisis', 'al borde'];
const TOLD = 2; // the log says when the alert goes up to this level or more
const LINE = ['USA', 'RUS'];

/**
 * From 0 to 1, how close the country at war on `side` is to the limit where the
 * model lets it use nuclear weapons: the land it has lost and its morale. 0
 * without them. In a campaign the country of the player only launches if told to.
 */
export function danger(state, side) {
  if (!state.nuclear || state.over || !state.sides[side].members[0].nukes || (state.conquest && side === 'attacker')) return 0;
  const despair = (100 - state.sides[side].morale) / (100 - R.existentialMorale);
  const lost = side === 'defender' ? state.control / R.existentialControl : 0;
  return clamp(Math.max(despair, lost), 0, 1);
}

/** From where the player of a campaign can launch a nuclear attack: { land, sea, air }, all false if it cannot. */
export function silos(state, side) {
  const [{ nukes, counts, built, toll }] = state.sides[side].members;
  const able = Boolean(state.conquest && state.nuclear && !state.over && side === 'attacker' && nukes >= 1);
  const left = (kind) => counts[kind] + built[kind] - toll[kind] >= 1;
  return { land: able, sea: able && left('ships'), air: able && left('aircraft') };
}

/** Whether the campaign of the player goes on after a nuclear attack: nobody could answer or its shield held. */
export const survives = (over) => Boolean(over?.spared || over?.shield?.holds);

/** Who would answer a nuclear attack of `side`: of those it is fighting, the country with the most weapons. */
export const answerer = (state, side) => fighting(state.sides[other(side)])
  .reduce((best, m) => (m.nukes > (best?.nukes ?? 0) ? m : best), null)?.id ?? null;

/**
 * The attacks of the end, in order: [{ by, side, to }], countries by their code. Each one goes to the main
 * country of the other side and to those with nuclear weapons that fight with it.
 */
export function attacks(state) {
  const { launch } = state.over ?? {};
  if (!launch) return [];
  const side = SIDES.find((s) => state[s] === launch.by);
  const reached = (s) => fighting(state.sides[s]).filter((m) => m.id === state[s] || m.nukes > 0).map((m) => m.id);
  return [{ by: launch.by, side, to: reached(other(side)) },
    ...(launch.answer ? [{ by: launch.answer, side: other(side), to: reached(side) }] : [])];
}

/** The people that the attacks of the end kill in a campaign, as its rules estimate: [{ by, id, n }]. */
export function victims(state) {
  const { shield } = state.over ?? {};
  const members = Object.fromEntries(SIDES.flatMap((side) => state.sides[side].members).map((m) => [m.id, m]));
  return attacks(state).flatMap(({ by, to }) => to.map((id) => (
    { by, id, n: Math.round(deadly(members[by]) * (id === shield?.id ? 1 - shield.stops : 1) * living(members[id])) })));
}

/**
 * The chance, each week, that `side` uses them as the war stands now. Fear of the
 * answer lowers it, and every week in a row at the edge without talking raises it.
 */
export function nuclearRisk(state, side) {
  const near = danger(state, side);
  if (!near) return 0;
  const deterred = answerer(state, side) !== null;
  // Two nuclear powers face to face: who attacks has as much to lose as who is attacked.
  const most = side === 'defender' || deterred ? R.nuclearExistential : R.nuclearAttacker;
  const talking = state.hotline.left > 0 && LINE.includes(state[side]);
  return Math.min(1, most * near ** 2 * (1 + R.brinkGrowth * state.brink[side])
    * (deterred ? R.deterrence : 1) * (talking ? R.hotlineCalm : 1));
}

const worst = (state) => Math.max(danger(state, 'attacker'), danger(state, 'defender'));

/** The level of the alert with so much danger, an index of LEVELS. */
export const rung = (near) => Math.min(LEVELS.length - 1, Math.floor(near * (LEVELS.length - 1) + 1e-9));
/** The level of the alert of the war: that of the side in more danger. */
export const ladder = (state) => rung(worst(state));

/**
 * Who picks up the red telephone on each side, { attacker, defender }, or null:
 * the United States and Russia have to be on opposite sides, and one of them at war.
 */
export function line(state) {
  if (!state.nuclear || !LINE.some((id) => id === state.attacker || id === state.defender)) return null;
  const [usa, rus] = LINE.map((id) => SIDES.find((side) => state.sides[side].members.some((m) => m.id === id)));
  return usa && rus && usa !== rus ? { [usa]: 'USA', [rus]: 'RUS' } : null;
}

/** How likely it is that they answer a call of `side`: sure if they are the ones calling. */
export const answers = (state, side) => (state.hotline.ringing === other(side) ? 1
  : Math.min(0.9, R.hotlineAnswer + R.hotlineUrgency * worst(state)));

/** `side` calls: `answered` says whether they talk. Changes `state` itself. */
export function talk(state, side, answered) {
  const ends = line(state);
  const back = state.hotline.ringing === other(side); // it answers the call of the other one
  const who = ends[back ? side : other(side)];
  state.hotline = { ...state.hotline, ringing: null, left: answered ? R.hotlineWeeks : 0 };
  state.log.push({ week: state.week, text: answered
    ? `{${who}} contesta el teléfono rojo: {USA} y {RUS} hablan durante ${R.hotlineWeeks} semanas y baja el riesgo nuclear.`
    : `{${who}} no contesta el teléfono rojo.` });
}

/** What was left ringing stops when the week starts. Changes `state` itself. */
export function hangUp(state) {
  if (!state.hotline.ringing) return;
  const { [other(state.hotline.ringing)]: who } = line(state) ?? {};
  state.hotline = { ...state.hotline, ringing: null };
  if (who) state.log.push({ week: state.week, text: `{${who}} no contesta el teléfono rojo.` });
}

/**
 * The end of a week: the talks run out, the log says if the alert went up and,
 * in a crisis, the sides that the computer plays (`machine`) may call. Changes
 * `state` itself.
 */
export function closeWeek(state, machine) {
  if (state.over) return;
  if (state.hotline.left) state.hotline = { ...state.hotline, left: state.hotline.left - 1 };
  const calm = (side) => state.hotline.left > 0 && LINE.includes(state[side]);
  state.brink = Object.fromEntries(SIDES.map((side) => [side, danger(state, side) >= 1 && !calm(side) ? state.brink[side] + 1 : 0]));
  const level = ladder(state);
  if (level > state.alarm) {
    state.alarm = level;
    if (level >= TOLD) state.log.push({ week: state.week, text: `La alerta nuclear sube a «${LEVELS[level]}».` });
  }
  if (state.hotline.left || worst(state) < R.hotlineAlarm || !line(state)) return;
  const rng = makeRng(state.seed ^ Math.imul(state.week, 0x85ebca6b) ^ 0x5ed);
  const caller = SIDES.find((side) => machine[side] && rng() < R.hotlineCall);
  if (!caller) return;
  if (machine[other(caller)]) talk(state, caller, rng() < answers(state, caller));
  else {
    state.hotline = { ...state.hotline, ringing: caller };
    state.log.push({ week: state.week, text: `{${line(state)[caller]}} llama por el teléfono rojo.` });
  }
}
