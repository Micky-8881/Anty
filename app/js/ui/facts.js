// The figures that the stations of the command post show. Pure: they come from
// the state of the war and the data of each country.
import { losses, nuclearAlert } from '../engine/campaign.js';
import { SIDES, fighting } from '../engine/roster.js';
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

/** What a side has now, where it is, and what it has lost. */
export function deployed(state, side) {
  const out = { front: 0, coming: 0, home: 0, tanks: 0, aircraft: 0, allAircraft: 0, ships: 0, allShips: 0 };
  for (const member of fighting(state.sides[side])) {
    const force = strength(member);
    const coming = member.ground.transit.reduce((sum, t) => sum + t.pts, 0) * force.perPoint;
    out.front += force.front;
    out.coming += coming;
    out.home += force.soldiers - force.front - coming;
    out.tanks += force.tanks;
    out.aircraft += force.flying;
    out.allAircraft += force.aircraft;
    out.ships += force.sailing;
    out.allShips += force.ships;
  }
  return { ...out, lost: losses(state, side) };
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

/**
 * How close the war is to nuclear weapons: 'off' (not allowed), 'none' (neither
 * of the two countries has them), 'low' or 'high', with the risk of each side
 * in the coming week.
 */
export function alert(state) {
  const risk = Object.fromEntries(SIDES.map((side) => [side, nuclearAlert(state, side)]));
  const armed = SIDES.some((side) => state.sides[side].members[0].nukes > 0);
  const level = !state.nuclear ? 'off' : !armed ? 'none' : risk.attacker + risk.defender > 0 ? 'high' : 'low';
  return { level, risk };
}
