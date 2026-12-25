// What it takes to hold the land that is occupied. Pure.
import { R } from './params.js';
import { occupiedNow } from './peace.js';
import { fighting, sum } from './roster.js';
import { strength } from './tally.js';

/**
 * The garrison of the land occupied: the `people` who live there, the soldiers
 * `needed` to watch them, the `soldiers` that do and the `part` of the invaders
 * in the country that they are. They do not fight at the front.
 */
export function garrison(state) {
  const people = occupiedNow(state) * state.sides.defender.members[0].pop;
  const needed = (people * R.garrisonPer1000) / 1000;
  if (!(needed > 0)) return { people: 0, needed: 0, soldiers: 0, part: 0 };
  const there = sum(fighting(state.sides.attacker), (m) => (m.ground.theater > 0 ? strength(m).front : 0));
  const part = there > 0 ? Math.min(R.garrisonMax, needed / there) : 0;
  return { people, needed, soldiers: part * there, part };
}
