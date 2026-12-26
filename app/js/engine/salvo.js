// The missiles that the player of a campaign has bought (arsenal.js), launched
// for a week from the land, the sea or the air. Those from each place go to one
// arm of the enemy, and what they destroy is worth a part of what they cost: no
// targets, only shares of a force. On `state` itself.
import { R } from './params.js';
import { MISSILES } from './arsenal.js';
import { bury, fighting, groundAlive, other, sum } from './roster.js';

const WHOLE = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
const PART = 4; // the computer launches this fraction of what it had, each week

/** Where they can be launched from and against what: `worth` is the price in millions of dollars of a point of that force. */
export const PLACES = {
  land: { name: 'tierra', kind: 'ground', worth: R.priceTank / R.perTank, there: (m) => m.ground.theater },
  sea: { name: 'el mar', kind: 'navy', worth: R.priceFrigate / R.perFrigate, there: (m) => m.seaNow },
  air: { name: 'el aire', kind: 'air', worth: R.priceAircraft / R.perAircraft, there: (m) => m.airNow },
};
const TOLL = { ground: ['soldiers', 'soldado', 'soldados'], navy: ['ships', 'buque', 'buques'], air: ['aircraft', 'avión', 'aviones'] };

/** The missiles of each type that a side has left. */
export const stock = (state, side) => state.sides[side].members[0].missiles ?? {};

/** From where the main country of a side can launch now: { land, sea, air }. */
export function reach(state, side) {
  const [{ access, ground, seaNow, airNow }] = state.sides[side].members;
  return { land: Boolean(access.land) || ground.theater > 0, sea: seaNow > 0, air: airNow > 0 };
}

/** The most missiles of a type that do something in a week from a place: there is only so much in front of them. */
export function useful(state, side, from, kind) {
  const { worth, there } = PLACES[from];
  const points = sum(fighting(state.sides[other(side)]), (m) => there(m) / (m.quality || 1));
  return Math.ceil((R.salvoMost * points * worth) / (MISSILES[kind].price * MISSILES[kind].worth) - 1e-9);
}

// What the computer launches: a part of what it had, the same from everywhere it can.
function volley(state, side) {
  const { first } = state.sides[side].members[0];
  const ways = Object.entries(reach(state, side)).filter(([, can]) => can).map(([from]) => from);
  // The best of those that are left.
  const kind = Object.keys(MISSILES).filter((type) => stock(state, side)[type] >= 1).at(-1);
  return Object.fromEntries(ways.map((from) => [from, { kind, n: Math.ceil((first[kind] ?? 0) / PART / ways.length) }]));
}

/**
 * `side` launches what it has been told, { land, sea, air } each { kind, n }, or `'auto'`: [{ by, from, kind,
 * n, hurt: { country: what it loses of the arm they go to } }], without those that could not be launched.
 */
export function fire(state, side, order) {
  const [member] = state.sides[side].members;
  if (!order || !Object.values(stock(state, side)).some((n) => n >= 1)) return [];
  const plan = order === 'auto' ? volley(state, side) : order;
  const ways = reach(state, side);
  const done = [];
  for (const from of Object.keys(PLACES)) {
    const { kind, n } = plan[from] ?? {};
    if (!Object.hasOwn(MISSILES, kind ?? '') || !ways[from]) continue;
    const count = Math.min(Math.floor(Number(n) || 0), Math.floor(member.missiles[kind] ?? 0), useful(state, side, from, kind));
    if (count < 1) continue;
    member.missiles[kind] -= count;
    done.push({ by: side, from, kind, n: count, hurt: strike(state, side, from, count * MISSILES[kind].price * MISSILES[kind].worth) });
    const { hurt } = done.at(-1);
    const [, one, many] = TOLL[PLACES[from].kind];
    const lost = Math.round(sum(Object.values(hurt), (x) => x));
    state.log.push({ week: state.week, text: `{${member.id}} lanza ${WHOLE.format(count)} ${MISSILES[kind].names[count === 1 ? 0 : 1]} desde ${PLACES[from].name}: el bando de {${
      state[other(side)]}} pierde ${lost ? `${WHOLE.format(lost)} ${lost === 1 ? one : many}` : `menos de 1 ${one}`}.` });
  }
  return done;
}

// Takes what is worth `money` out of the arm of the enemy that those of a place go to.
function strike(state, side, from, money) {
  const { kind, worth, there } = PLACES[from];
  const team = fighting(state.sides[other(side)]).filter((m) => there(m) > 0);
  const all = sum(team, (m) => there(m) / (m.quality || 1));
  const share = Math.min(R.salvoMost, money / worth / all);
  const hurt = {};
  for (const m of team) {
    const lost = share * there(m);
    const [key] = TOLL[kind];
    const before = m.toll[key];
    bury(m, kind, lost, kind === 'ground' ? groundAlive(m) : m[kind].pts);
    if (kind === 'ground') m.ground.theater -= lost;
    else {
      m[kind].pts -= lost;
      m[kind === 'air' ? 'airNow' : 'seaNow'] -= lost;
    }
    m.lost[kind] += lost;
    hurt[m.id] = m.toll[key] - before;
  }
  return hurt;
}
