// The figures that the stations of the command post show. Pure: they come from
// the state of the war and the data of each country.
import { losses, nuclearAlert } from '../engine/campaign.js';
import { answers, danger, line, rung } from '../engine/escalation.js';
import { SIDES, fighting, groundAlive, other } from '../engine/roster.js';
import { strength } from '../engine/tally.js';

const n = (country, ...keys) => keys.reduce((sum, key) => sum + (country[key] ?? 0), 0);

/**
 * The aircraft of a country by type, [{ kind, n, models }], armed helicopters
 * last. Without a breakdown they all go as `generic` fighters.
 */
export function aircraftTypes(id, { byId, air }) {
  const { aircraft, attackHelis } = byId[id];
  const row = air?.[id];
  const kinds = row ? Object.entries(row.kinds).map(([kind, count]) => ({ kind, n: count,
    models: row.models.filter((model) => model[1] === kind).map(([name, , many]) => `${name} (${many})`).join(', ') }))
    : aircraft > 0 ? [{ kind: 'light', n: aircraft, models: '', generic: true }] : [];
  return attackHelis > 0 ? [...kinds, { kind: 'heli', n: attackHelis, models: '' }] : kinds;
}

// The tanks of a country go with its troops: those of so many of its points of land.
const tanksOf = (member, { tanks }) => (points) => {
  const all = groundAlive(member);
  return all > 0 ? tanks * (points / all) : 0;
};

/** What a side has now, where it is, and what it has lost. */
export function deployed(state, side) {
  const out = { front: 0, coming: 0, home: 0, tanks: 0, tanksFront: 0, tanksComing: 0, aircraft: 0, allAircraft: 0, ships: 0, allShips: 0 };
  for (const member of fighting(state.sides[side])) {
    const force = strength(member);
    const points = member.ground.transit.reduce((sum, t) => sum + t.pts, 0);
    const coming = points * force.perPoint;
    const rolling = tanksOf(member, force);
    out.tanksFront += rolling(member.ground.theater);
    out.tanksComing += rolling(points);
    out.front += force.front;
    out.coming += coming;
    out.home += force.soldiers - force.front - coming;
    out.tanks += force.tanks;
    out.aircraft += force.flying;
    out.allAircraft += force.aircraft;
    out.ships += force.sailing;
    out.allShips += force.ships;
  }
  return { ...out, tanksHome: out.tanks - out.tanksFront - out.tanksComing, lost: losses(state, side) };
}

/** What a side called up in the last week and sent to the front: { called, sent, tanks }, people and tanks. */
export function drafted(state, side) {
  const out = { called: 0, sent: 0, tanks: 0 };
  for (const member of fighting(state.sides[side])) {
    const force = strength(member);
    out.called += member.ground.called * force.perPoint;
    out.sent += member.ground.sent * force.perPoint;
    out.tanks += tanksOf(member, force)(member.ground.sent);
  }
  return out;
}

const TROOPS = ['soldiers', 'sailors', 'airmen'];
/** What each side had lost at the end of a week, in whole numbers: { troops, civilians, aircraft, ships }. */
export function scores(state, week = state.week) {
  const then = state.history[week]?.members ?? {};
  return Object.fromEntries(SIDES.map((side) => {
    const sum = (kind) => Math.round(fighting(state.sides[side]).reduce((all, { id }) => all + (then[id]?.[kind] ?? 0), 0));
    return [side, { troops: TROOPS.reduce((all, kind) => all + sum(kind), 0), civilians: sum('civilians'),
      aircraft: sum('aircraft'), ships: sum('ships') }];
  }));
}

/**
 * Who is on the way: troops [{ id, soldiers, weeks }], the first to arrive
 * first, and fleets [{ id, weeks }].
 */
export function arrivals(state, side) {
  const troops = [];
  const fleets = [];
  for (const member of fighting(state.sides[side])) {
    const { perPoint, ships } = strength(member);
    for (const { pts, arrives } of member.ground.transit) {
      const weeks = Math.max(1, arrives - state.week);
      const same = troops.find((t) => t.id === member.id && t.weeks === weeks);
      if (same) same.soldiers += pts * perPoint;
      else if (pts * perPoint >= 1) troops.push({ id: member.id, soldiers: pts * perPoint, weeks });
    }
    const weeks = member.joinWeek + member.access.weeks - state.week;
    if (member.id !== state.defender && member.access.sea && ships >= 1 && weeks > 0) fleets.push({ id: member.id, weeks });
  }
  const soonest = (a, b) => a.weeks - b.weeks;
  return { troops: troops.sort(soonest), fleets: fleets.sort(soonest) };
}

/** The submarines each country of a side had at the start, by what they do. */
export const submarines = (state, side, byId) => fighting(state.sides[side]).map(({ id }) => {
  const c = byId[id];
  return { id, conventional: n(c, 'subsConv'), attack: n(c, 'subsNuclear') - n(c, 'subsBallistic', 'subsCruise'),
    cruise: n(c, 'subsCruise'), ballistic: n(c, 'subsBallistic') };
}).filter((c) => c.conventional + c.attack + c.cruise + c.ballistic > 0);

/** The ships a side had at the start, by class; the submarines are those that fight. */
export function warships(state, side, byId) {
  const all = fighting(state.sides[side]).map(({ id }) => byId[id]);
  const count = (...keys) => all.reduce((sum, c) => sum + n(c, ...keys), 0);
  return { carriers: count('carriers'), large: count('cruisers', 'destroyers'), small: count('frigates', 'corvettes'),
    amphib: count('amphib'), submarines: count('subsNuclear', 'subsConv') - count('subsBallistic') };
}

const DOMAINS = { air: ['airShare', 'airNow'], sea: ['seaShare', 'seaNow'] };
/** The part of the 'air' or the 'sea' a side holds, 0 to 1; null before any fighting or if nobody is there. */
export function hold(state, side, domain) {
  const [share, there] = DOMAINS[domain];
  const all = SIDES.flatMap((s) => fighting(state.sides[s])).reduce((sum, member) => sum + member[there], 0);
  if (!state.week || !(all > 0)) return null;
  return side === 'attacker' ? state[share] : 1 - state[share];
}

const SOON = 10; // weeks

/**
 * How close the war is to nuclear weapons. `level` is 'off' (not allowed),
 * 'none' (neither of the two countries has them) or 'on'; then `step` is an
 * index of the LEVELS of escalation.js and `steps` that of each side, `used` that they ended the war, `risk` the
 * chance of each side in the coming week and `soon` that of any of them in ten
 * weeks like it.
 */
export function alert(state) {
  const each = (of) => Object.fromEntries(SIDES.map((side) => [side, of(side)]));
  const risk = each((side) => nuclearAlert(state, side));
  const steps = each((side) => rung(danger(state, side)));
  const armed = SIDES.some((side) => state.sides[side].members[0].nukes > 0);
  return { level: !state.nuclear ? 'off' : armed ? 'on' : 'none', step: Math.max(steps.attacker, steps.defender), steps, used: state.over?.result === 'nuclear', risk,
    soon: 1 - ((1 - risk.attacker) * (1 - risk.defender)) ** SOON };
}

/**
 * The red telephone seen from `side`, or null if there is none in this war:
 * who holds it on each side (`mine`, `theirs`), the `odds` of an answer, the
 * weeks of talks `left` and its `status`: 'talking', 'ringing' (the other one is
 * calling), 'silent' (nobody answered this week) or 'ready'.
 */
export function hotline(state, side) {
  const ends = state.over ? null : line(state);
  if (!ends) return null;
  const rival = other(side);
  const { left, ringing } = state.hotline;
  return { mine: ends[side], theirs: ends[rival], left, odds: answers(state, side),
    status: left ? 'talking' : ringing === rival ? 'ringing' : state.asked[`telefono-${side}`] === state.week ? 'silent' : 'ready' };
}
