// What each country has left in a war and what it has lost. Pure.
import { groundAlive } from './roster.js';

const KINDS = ['soldiers', 'tanks', 'aircraft', 'ships'];

// Whole numbers that add up to the total as it is rounded: the amounts with the
// largest fractions are the ones rounded up.
function whole(amounts) {
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const out = amounts.map(Math.floor);
  const missing = Math.round(sum(amounts)) - sum(out);
  const rest = amounts.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of rest.slice(0, missing)) out[i]++;
  return out;
}

/**
 * What each country that fights has lost so far, by side: { id, role, soldiers,
 * tanks, aircraft, ships }, in whole numbers that add up to the losses of the
 * side. The country at war comes first, then its allies, the hardest hit first.
 */
export function casualties(war) {
  const rows = (side) => {
    const members = war.sides[side].members.filter((m) => m.role !== 'socio');
    const lost = KINDS.map((kind) => whole(members.map((m) => m.toll[kind])));
    const [first, ...allies] = members.map(({ id, role }, i) => (
      { id, role, ...Object.fromEntries(KINDS.map((kind, k) => [kind, lost[k][i]])) }));
    return [first, ...allies.sort((a, b) => b.soldiers - a.soldiers || b.aircraft - a.aircraft || b.ships - a.ships)];
  };
  return { attacker: rows('attacker'), defender: rows('defender') };
}

/**
 * What a member of a coalition has now, in people and equipment: all of it, and
 * the part at the front, flying and sailing. `perPoint` is soldiers per point of land.
 */
export function strength(member) {
  const { ground, air, navy, counts, built, toll } = member;
  const points = groundAlive(member);
  const soldiers = counts.soldiers + member.recruits - toll.soldiers;
  const perPoint = points > 0 ? soldiers / points : 0;
  const aircraft = counts.aircraft + built.aircraft - toll.aircraft;
  const ships = counts.ships + built.ships - toll.ships;
  return {
    perPoint,
    soldiers,
    front: ground.theater * perPoint,
    tanks: counts.tanks + built.tanks - toll.tanks,
    aircraft,
    flying: air.pts > 0 ? aircraft * (member.airNow / air.pts) : 0,
    ships,
    sailing: navy.pts > 0 ? ships * (member.seaNow / navy.pts) : 0,
  };
}

/** What a country lost in each week, from the running totals of the history. */
export function weekly(history, id, kind) {
  const total = (entry) => entry.members[id]?.[kind] ?? 0;
  return history.slice(1).map((entry, i) => ({ week: entry.week, value: total(entry) - total(history[i]) }));
}
