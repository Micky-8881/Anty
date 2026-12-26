// The bombs without radiation of a campaign (arsenal.js): a few in each war,
// ordered for a week. What one does is a share of the troops and points of
// morale. On `state` itself.
import { R } from './params.js';
import { BRANCHES, POWER } from './arsenal.js';
import { SIDES, bury, fighting, groundAlive, other, sum } from './roster.js';

const WHOLE = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });

/**
 * `side` drops one if it has any left and its aircraft are there: { by, level,
 * power, hurt: { country: the soldiers it loses } }, or null if it cannot.
 */
export function drop(state, side) {
  const [member] = state.sides[side].members;
  if (!(member.bombsLeft > 0)) return null;
  if (!(member.airNow > 0)) {
    state.log.push({ week: state.week, text: `{${member.id}} no lanza la bomba sin radiación: no tiene aviones en el teatro.` });
    return null;
  }
  member.bombsLeft -= 1;
  const power = POWER[member.bombs];
  const rival = other(side);
  const hurt = {};
  for (const m of fighting(state.sides[rival])) {
    const lost = R.bombTroops * power * m.ground.theater;
    if (!(lost > 0)) continue;
    const before = m.toll.soldiers;
    bury(m, 'ground', lost, groundAlive(m));
    m.ground.theater -= lost;
    m.lost.ground += lost;
    hurt[m.id] = m.toll.soldiers - before;
  }
  const [target] = state.sides[rival].members;
  target.toll.civilians = Math.min(target.pop, target.toll.civilians + R.bombCivilians * power);
  state.log.push({ week: state.week, text: `{${member.id}} lanza una bomba sin radiación («${BRANCHES.bombs.levels[member.bombs - 1]}»): el bando de {${
    target.id}} pierde ${WHOLE.format(Math.round(sum(Object.values(hurt), (n) => n)))} soldados.` });
  return { by: side, level: member.bombs, power, hurt };
}

/** What the bombs that the player has dropped add to the rejection of the world. */
export const outcry = (state) => SIDES.reduce((sum, side) => {
  const [{ bombs, bombsLeft }] = state.sides[side].members;
  return sum + (bombs ? R.bombAlarm * POWER[bombs] * (R.bombsPerWar - bombsLeft) : 0);
}, 0);
