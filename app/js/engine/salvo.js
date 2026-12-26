// The missiles that the player of a campaign has bought (arsenal.js), launched
// for a week from the land, the sea or the air against one arm of the enemy or
// its arms factories, as the player chooses. What they destroy is worth a part
// of what they cost: a share of all there is, wherever they fall. The point of
// the map only goes with the order. On `state` itself.
import { R } from './params.js';
import { MISSILES } from './arsenal.js';
import { bury, fighting, groundAlive, other, sum } from './roster.js';

const WHOLE = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
const PART = 4; // the computer launches this fraction of what it had, each week

/** Where they can be launched from, and against what if the player does not say. */
export const PLACES = {
  land: { name: 'tierra', what: 'ground' },
  sea: { name: 'el mar', what: 'navy' },
  air: { name: 'el aire', what: 'air' },
};
/** What they can be launched against: `worth` is the price in millions of dollars of a point of that force. */
export const AIMS = {
  ground: { name: 'sus tropas', worth: R.priceTank / R.perTank, there: (m) => m.ground.theater },
  navy: { name: 'sus buques', worth: R.priceFrigate / R.perFrigate, there: (m) => m.seaNow },
  air: { name: 'sus aviones', worth: R.priceAircraft / R.perAircraft, there: (m) => m.airNow },
  works: { name: 'sus fábricas de armas' },
};
const TOLL = { ground: ['soldiers', 'soldado', 'soldados'], navy: ['ships', 'buque', 'buques'], air: ['aircraft', 'avión', 'aviones'] };
/** What those from a place have been told to hit: `what` of AIMS and `who`, one country of the other side, or nobody in particular. */
export const aimOf = (from, { what, who } = {}) => ({ what: Object.hasOwn(AIMS, what ?? '') ? what : PLACES[from].what, who });

/** What the arms factories of a member are worth, in millions of dollars: what it costs to build others. */
export const works = ({ rates: { tanks, aircraft, ships } }) => (
  R.icor * (tanks.perYear * R.priceTank + aircraft.perYear * R.priceAircraft + ships.perYear * R.priceFrigate));

/** Whom they fall on: the country that was told, while it fights, or else all; of the factories, those of the main one. */
export function under(state, side, { what, who }) {
  const team = fighting(state.sides[other(side)]);
  const told = team.filter(({ id }) => id === who);
  if (told.length) return told;
  return what === 'works' ? team.filter(({ id }) => id === state[other(side)]) : team;
}

/** The missiles of each type that a side has left. */
export const stock = (state, side) => state.sides[side].members[0].missiles ?? {};

/** From where the main country of a side can launch now: { land, sea, air }. */
export function reach(state, side) {
  const [{ access, ground, seaNow, airNow }] = state.sides[side].members;
  return { land: Boolean(access.land) || ground.theater > 0, sea: seaNow > 0, air: airNow > 0 };
}

// What there is to hit, in millions of dollars.
function facing(state, side, aim) {
  const { worth, there } = AIMS[aim.what];
  return sum(under(state, side, aim), (m) => (aim.what === 'works' ? works(m) : (worth * there(m)) / (m.quality || 1)));
}

/** The most missiles of a type that do something in a week against an aim (aimOf): there is only so much of it. */
export const useful = (state, side, aim, kind) => (
  Math.max(0, Math.ceil((R.salvoMost * facing(state, side, aim)) / (MISSILES[kind].price * MISSILES[kind].worth) - 1e-9)));

// What the computer launches: a part of what it had, the same from everywhere it can.
function volley(state, side) {
  const { first } = state.sides[side].members[0];
  const ways = Object.entries(reach(state, side)).filter(([, can]) => can).map(([from]) => from);
  // The best of those that are left.
  const kind = Object.keys(MISSILES).filter((type) => stock(state, side)[type] >= 1).at(-1);
  return Object.fromEntries(ways.map((from) => [from, { kind, n: Math.ceil((first[kind] ?? 0) / PART / ways.length) }]));
}

const point = (at) => Array.isArray(at) && at.length === 2 && at.every(Number.isFinite);

/**
 * `side` launches what it has been told, { land, sea, air } each { kind, n, what, who, at (the point of
 * the map) }, or `'auto'`: [{ by, from, what, at, kind, n, hurt: { country: what it loses of that arm, or the part of its
 * factories } }], without those that could not be launched.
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
    const aim = aimOf(from, plan[from]);
    const { what } = aim;
    const count = Math.min(Math.floor(Number(n) || 0), Math.floor(member.missiles[kind] ?? 0), useful(state, side, aim, kind));
    if (count < 1) continue;
    member.missiles[kind] -= count;
    const money = count * MISSILES[kind].price * MISSILES[kind].worth;
    const hurt = (what === 'works' ? wreck : strike)(state, side, aim, money);
    const { at } = plan[from];
    done.push({ by: side, from, what, ...(point(at) && { at: [...at] }), kind, n: count, hurt });
    state.log.push({ week: state.week, text: `{${member.id}} lanza ${WHOLE.format(count)} ${MISSILES[kind].names[count === 1 ? 0 : 1]} desde ${PLACES[from].name}: ${
      told(what, Object.keys(hurt).length === 1 ? Object.keys(hurt)[0] : null, state[other(side)], sum(Object.values(hurt), (x) => x))}.` });
  }
  return done;
}

const PERCENT = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
function told(what, only, rival, lost) {
  if (what === 'works') return `{${only}} pierde el ${PERCENT.format(100 * lost)} % de sus fábricas de armas`;
  const [, one, many] = TOLL[what];
  const n = Math.round(lost);
  return `${only ? `{${only}}` : `el bando de {${rival}}`} pierde ${n ? `${WHOLE.format(n)} ${n === 1 ? one : many}` : `menos de 1 ${one}`}`;
}

// Takes what is worth `money` out of the arms factories of a country of the enemy: they make less from then on.
function wreck(state, side, aim, money) {
  const [m] = under(state, side, aim);
  const share = Math.min(R.salvoMost, money / works(m));
  const civilians = R.salvoCivil * share * works(m);
  // The rates belong to every copy of the war: those of this one are new.
  m.rates = Object.fromEntries(Object.entries(m.rates).map(([kind, rate]) => [kind, { ...rate, perYear: rate.perYear && rate.perYear * (1 - share),
    ...(rate.points && { points: rate.points * (1 - share) }) }]));
  m.toll.civilians = Math.min(m.pop, m.toll.civilians + civilians);
  return { [m.id]: share };
}

/** What the missiles launched at the factories of others add to the rejection of the world. */
export const blame = (state) => R.salvoAlarm * sum(state.history, ({ salvos = [] }) => salvos.filter(({ what }) => what === 'works').length);

// Takes what is worth `money` out of an arm of the enemy.
function strike(state, side, aim, money) {
  const { what: kind } = aim;
  const { worth, there } = AIMS[kind];
  const team = under(state, side, aim).filter((m) => there(m) > 0);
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
