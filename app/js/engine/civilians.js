// The harm a war does to the people who live where it is fought: killed and
// injured. It follows from the fighting; no order aims at it. On `state` itself.
import { R } from './params.js';
import { SIDES, other, sum } from './roster.js';

/** Whether the war reaches the people of a member: is it where it lives? */
const reached = (state, member) => member.id === state.defender
  || (member.id === state.attacker && member.access.airHome);

/** Adds the week's harm; `fallen` is how many soldiers fell on land this week. */
export function harm(state, fallen) {
  for (const side of SIDES) {
    const member = state.sides[side].members[0];
    if (!reached(state, member)) continue;
    const enemyAir = side === 'attacker' ? 1 - state.airShare : state.airShare;
    const overhead = sum(state.sides[other(side)].members, (m) => m.airNow) * enemyAir;
    // The front is always in the country that is attacked.
    const front = member.id === state.defender ? R.civilGround * fallen : 0;
    member.toll.civilians = Math.min(member.pop, member.toll.civilians + member.urban * (R.civilAir * overhead + front));
  }
}
