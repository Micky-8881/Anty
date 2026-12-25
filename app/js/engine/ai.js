// Orders for a side the player does not command.
import { R } from './params.js';
import { sum, fighting } from './roster.js';
import { prospects } from './combat.js';

// Rough overall strength, only to choose a posture.
function strength(side) {
  let total = 0;
  for (const { role, ground: g, air, navy } of side.members) {
    if (role !== 'socio') total += g.home + g.theater + g.reserve + 100 * (air.pts + navy.pts);
  }
  return total;
}

/** What both sides look at before giving their orders; the same for the two. */
export const survey = (state) => ({ could: prospects(state),
  strength: { attacker: strength(state.sides.attacker), defender: strength(state.sides.defender) } });

export function aiOrders(state, side, seen = survey(state)) {
  const enemy = side === 'attacker' ? 'defender' : 'attacker';
  const own = state.sides[side];
  const ratio = seen.strength[side] / Math.max(1, seen.strength[enemy]);
  const air = side === 'attacker' ? state.airShare : 1 - state.airShare;
  const sea = side === 'attacker' ? state.seaShare : 1 - state.seaShare;
  // Behind in the air or at sea it sends less, and with no chance who attacks keeps
  // what it has at home. Who is attacked cannot: the war is at its bases and ports.
  const could = seen.could[side];
  const send = (part) => (part < R.hopeless && side === 'attacker' ? 0.1 : part < 0.35 ? 0.4 : 0.9);
  const orders = {
    air: send(could.air),
    sea: send(could.sea),
    sanctions: true,
  };

  if (side === 'defender') {
    const counter = ratio > 1.3 && state.control > 0.05;
    return { ...orders, land: 1, posture: counter ? 'ofensiva' : 'defensiva' };
  }

  // An invasion by sea needs control of air and sea first, and ships enough for an army.
  // Through the ports of an ally it only needs to reach them. Once troops are ashore
  // they are not called back. An ally with a border needs neither.
  const principal = own.members[0];
  const front = Math.min(state.frontCap, sum(fighting(state.sides.defender), (m) => m.ground.theater));
  const ashore = principal.ground.theater > 0 || principal.ground.transit.length > 0;
  const superior = air >= R.invasionControl && sea >= R.invasionControl;
  const across = sum(fighting(own).filter((m) => m.access.land), (m) => m.ground.theater);
  const carried = sum(fighting(own), (m) => (m.access.land ? 0 : m.lift));
  const canLand = principal.access.land || (across > 0 && across >= 0.3 * front)
    || (principal.access.sea && (ashore || superior || (principal.access.via !== null && sea >= R.hopeless))
      && carried * R.stalledAfter >= R.landingForce * front);
  return {
    ...orders,
    land: canLand ? (own.morale < 60 ? 1 : 0.8) : 0,
    posture: ratio > 1.1 ? 'ofensiva' : 'equilibrada',
  };
}
