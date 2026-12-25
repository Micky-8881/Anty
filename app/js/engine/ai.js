// Orders for a side the player does not command.
import { R } from './params.js';
import { sum, fighting } from './roster.js';

// Rough overall strength, only to choose a posture.
function strength(side) {
  return sum(fighting(side), (m) => m.ground.home + m.ground.theater + m.ground.reserve
    + 100 * (m.air.pts + m.navy.pts));
}

export function aiOrders(state, side) {
  const enemy = side === 'attacker' ? 'defender' : 'attacker';
  const own = state.sides[side];
  const ratio = strength(own) / Math.max(1, strength(state.sides[enemy]));
  const air = side === 'attacker' ? state.airShare : 1 - state.airShare;
  const sea = side === 'attacker' ? state.seaShare : 1 - state.seaShare;
  const orders = {
    air: air < 0.35 ? 0.5 : 0.9,
    sea: sea < 0.35 ? 0.4 : 0.9,
    sanctions: true,
  };

  if (side === 'defender') {
    const counter = ratio > 1.3 && state.control > 0.05;
    return { ...orders, land: 1, posture: counter ? 'ofensiva' : 'defensiva' };
  }

  // An invasion by sea needs control of air and sea first, and enough ships.
  // Once troops are ashore they are not called back. An ally with a border needs neither.
  const principal = own.members[0];
  const front = Math.min(state.frontCap, sum(fighting(state.sides.defender), (m) => m.ground.theater));
  const ashore = principal.ground.theater > 0 || principal.ground.transit.length > 0;
  const superior = air >= R.invasionControl && sea >= R.invasionControl;
  const across = sum(fighting(own).filter((m) => m.access.land), (m) => m.ground.theater);
  const canLand = principal.access.land || (across > 0 && across >= 0.3 * front)
    || (principal.access.sea && (ashore || superior)
      && principal.lift * R.stalledAfter >= 0.3 * front);
  return {
    ...orders,
    land: canLand ? (own.morale < 60 ? 1 : 0.8) : 0,
    posture: ratio > 1.1 ? 'ofensiva' : 'equilibrada',
  };
}
