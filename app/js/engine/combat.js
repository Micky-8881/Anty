// One week of fighting: who is there, then air, sea and land.
import { R } from './params.js';
import { lognormal } from './rng.js';
import { squareLaw, mixedLaw } from './lanchester.js';
import { SIDES, other, sum, clamp, groundAlive, bury } from './roster.js';
import { garrison } from './occupation.js';

function airShareOf(state, side, member) {
  const way = member.access;
  if (member.id === state.defender || way.airHome) return 1;
  // Bases abroad within range fill up week by week.
  const forward = way.airNear
    ? Math.min(R.hostBaseShare, R.airForwardShare + R.airRamp * (state.week - member.joinWeek))
    : 0;
  if (state.week < member.joinWeek + way.weeks) return forward;
  if (way.land || (side === 'defender' && way.sea)) return R.hostBaseShare;
  const carriers = way.sea && member.air.initial
    ? Math.min(R.carrierAirCap,
      (member.counts.carriers * R.carrierWing * member.quality * member.edge.air * member.apiece) / member.air.initial)
    : 0;
  return Math.max(forward, carriers);
}

function seaShareOf(state, member) {
  const way = member.access;
  if (member.id === state.defender) return 1;
  if (!way.sea) return 0;
  // In a closed sea the ships that are lost cannot be replaced.
  if (state.front && member.id === state.attacker) {
    return Math.max(0, state.front.fleet * member.navy.initial - member.lost.navy) / Math.max(1, member.navy.pts);
  }
  const most = member.expeditionary ? R.expeditionNavy : 1;
  if (state.week >= member.joinWeek + way.weeks) return most;
  return way.basedTroops > 0 ? R.basedNavyShare : 0;
}

// An attacker cannot empty its other borders, and an ally bound to a distant war sends a contingent.
export function commitment(side, member) {
  const most = side === 'attacker' ? R.attackCommit : 1;
  return member.contingent ? Math.min(most, R.contingent) : most;
}

/**
 * The part of the aircraft (`air`) and of the ships (`sea`) in the theater that
 * would be of each side if everyone sent all it can: { attacker, defender }.
 */
export function prospects(state) {
  const all = (side) => {
    let [air, sea] = [0, 0];
    for (const m of state.sides[side].members) {
      if (m.role === 'socio') continue;
      const most = commitment(side, m);
      air += m.air.pts * Math.min(most, airShareOf(state, side, m));
      sea += m.navy.pts * Math.min(most, seaShareOf(state, m));
    }
    return { air, sea };
  };
  const [a, d] = [all('attacker'), all('defender')];
  const part = (own, enemy) => (own + enemy > 0 ? own / (own + enemy) : 0.5);
  return { attacker: { air: part(a.air, d.air), sea: part(a.sea, d.sea) },
    defender: { air: part(d.air, a.air), sea: part(d.sea, a.sea) } };
}

/** Aircraft and ships each side has in the theater this week. */
export function present(state, orders) {
  for (const side of SIDES) {
    for (const member of state.sides[side].members) {
      const active = member.role !== 'socio';
      const most = commitment(side, member);
      member.airNow = active
        ? member.air.pts * Math.min(most, airShareOf(state, side, member)) * orders[side].air : 0;
      member.seaNow = active
        ? member.navy.pts * Math.min(most, seaShareOf(state, member)) * orders[side].sea : 0;
    }
  }
}

function posture(order, enemyOrder) {
  const own = { ofensiva: R.offenseOwn, equilibrada: 1, defensiva: R.defenseOwn }[order.posture];
  const exposed = { ofensiva: R.offenseExposed, equilibrada: 1, defensiva: R.defenseExposed };
  return own * exposed[enemyOrder.posture];
}

// Material from partners, measured by what they spend compared with the principal.
function aid(side) {
  const given = sum(side.members.filter((m) => m.role === 'socio'), (m) => m.milex);
  if (!given) return 1;
  const own = side.members[0].milex;
  return 1 + (own ? Math.min(R.aidMax, (R.aidScale * given) / own) : R.aidMax);
}

// Spread the losses of a coalition over its members, in proportion to `key`.
function suffer(members, total, loss, take) {
  if (total <= 0 || loss <= 0) return;
  for (const member of members) take(member, loss / total);
}

// The two domains where each member has a part of its forces there this week.
const flying = (m) => m.airNow;
const sailing = (m) => m.seaNow;
function downed(m, part) {
  const lost = Math.min(m.air.pts, m.airNow * part);
  bury(m, 'air', lost, m.air.pts);
  m.air.pts -= lost;
  m.lost.air += lost;
  m.airNow -= lost;
}
function sunk(m, part) {
  const lost = Math.min(m.navy.pts, m.seaNow * part);
  bury(m, 'navy', lost, m.navy.pts);
  m.navy.pts -= lost;
  m.lost.navy += lost;
  m.seaNow -= lost;
}

// In the air and at sea the weaker side still hurts: a few aircraft or a submarine are enough.
const airSeaLaw = (a, b, alpha, beta, t) => mixedLaw(a, b, alpha, beta, t, R.airSeaLaw);

function fire(law, rates, [a, b]) {
  const after = law(a, b, rates.attacker, rates.defender, 1);
  return { left: { attacker: after.a, defender: after.b }, lost: { attacker: a - after.a, defender: b - after.b } };
}

// Whether the two sides are face to face this week, in the air, at sea or on land.
function meets(state, teams) {
  const both = (has) => SIDES.every((side) => teams[side].some(has));
  return both((m) => m.airNow > 0) || both((m) => m.seaNow > 0) || both((m) => m.ground.theater > 0);
}

/** A war that has gone on for years between the same two, without anybody new. */
export const settled = (state) => Boolean(state.front)
  && SIDES.every((side) => state.sides[side].members.every((m) => m.role !== 'aliado'));

/** Air, sea and land battles of the week, on `state` itself. */
export function fight(state, orders, rng, teams) {
  const rate = {};
  for (const side of SIDES) {
    rate[side] = state.sides[side].effect * lognormal(rng, R.sigmaWeek) * aid(state.sides[side]) * state.sides[side].members[0].edge.fire
      * posture(orders[side], orders[other(side)]);
  }
  // Who attacks hits first: once, in the first week with any fighting.
  if (state.struck === null && meets(state, teams)) {
    state.struck = state.week;
    rate.attacker *= R.strikeOwn;
    rate.defender *= R.strikeSurprise;
  }
  const share = (left) => {
    const total = left.attacker + left.defender;
    return total > 0 ? left.attacker / total : 0.5;
  };

  // Air, then sea, then land.
  const domain = (now, take, rates) => {
    const totals = SIDES.map((side) => sum(teams[side], now));
    const result = fire(airSeaLaw, rates, totals);
    SIDES.forEach((side, i) => suffer(teams[side], totals[i], result.lost[side], take));
    return result.left;
  };
  const lull = settled(state) ? R.longWarPace : 1; // in the air and at sea each one keeps its distance
  state.airShare = share(domain(flying, downed, {
    attacker: lull * R.airRate * rate.attacker,
    defender: lull * R.airRate * rate.defender * R.airDefenseBonus,
  }));
  const overSea = (s) => 0.75 + 0.5 * s;
  state.seaShare = share(domain(sailing, sunk, {
    attacker: lull * R.seaRate * rate.attacker * overSea(state.airShare),
    defender: lull * R.seaRate * rate.defender * overSea(1 - state.airShare),
  }));

  const inTheater = {};
  const atFront = {};
  const engaged = {};
  // Who keeps watch over the land occupied is not at the front.
  const free = { attacker: 1 - garrison(state).part, defender: 1 };
  for (const side of SIDES) {
    inTheater[side] = sum(teams[side], (m) => m.ground.theater);
    atFront[side] = free[side] * inTheater[side];
  }
  for (const side of SIDES) {
    const reach = atFront[other(side)] > 0 ? R.engageRatio * atFront[other(side)] : Infinity;
    engaged[side] = Math.min(atFront[side], state.frontCap, reach);
  }
  // Air defences survive, so control of the air is never total on the ground.
  const cap = R.airSupportCap;
  const support = (s) => 1 + R.airGroundEffect * (2 * clamp(s, 1 - cap, cap) - 1);
  const landing = landingPenalty(state, inTheater.attacker);
  if (state.ammo) spendShells(state, orders, engaged);
  const groundRate = {
    attacker: R.groundRate * rate.attacker * support(state.airShare) * landing * state.sides.attacker.supply,
    defender: R.groundRate * rate.defender * support(1 - state.airShare) * R.defenderBonus
      * state.sides.defender.supply,
  };
  // On a front of years the side with fewer troops is dug in, and falls less.
  const shots = { ...groundRate };
  if (settled(state)) for (const side of SIDES) shots[side] *= R.longWarGround;
  if (state.front) shots[inTheater.attacker < inTheater.defender ? 'defender' : 'attacker'] *= R.dugInLosses;
  let left = engaged;
  if (engaged.attacker > 0 && engaged.defender > 0) {
    const result = fire(squareLaw, shots, [engaged.attacker, engaged.defender]);
    left = result.left;
    for (const side of SIDES) {
      suffer(teams[side], inTheater[side], result.lost[side], (m, part) => {
        const lost = m.ground.theater * part;
        if (lost > 0) bury(m, 'ground', lost, groundAlive(m));
        m.ground.theater -= lost;
        m.lost.ground += lost;
      });
    }
  }
  // The whole army on the spot pushes the front, not only the part in contact.
  const mass = {};
  for (const side of SIDES) {
    mass[side] = Math.min(state.frontCap, free[side] * sum(teams[side], (m) => m.ground.theater));
  }
  return { left, groundRate, mass };
}

// Troops in contact fire their shells; without enough of them they fight worse.
function spendShells(state, orders, engaged) {
  const contact = engaged.attacker > 0 && engaged.defender > 0;
  const pace = { ofensiva: R.shellOffense, equilibrada: 1, defensiva: R.shellDefense };
  for (const side of SIDES) {
    const s = state.sides[side];
    const need = contact ? R.shellsPerPoint * engaged[side] * pace[orders[side].posture] : 0;
    const used = Math.min(s.shells, need);
    s.supply = need > 0 ? R.shellShortFloor + (1 - R.shellShortFloor) * (used / need) : 1;
    s.shells -= used;
  }
}

// Landing from the sea is hardest at first and eases as the beachhead grows.
// Those who crossed a border, also that of an ally, do not suffer it.
function landingPenalty(state, ashore) {
  const { members } = state.sides.attacker;
  const [principal] = members;
  const crosses = ({ land, via }) => land || via !== null;
  if (crosses(principal.access)) return 1;
  let across = 0;
  for (const m of members) if (crosses(m.access)) across += m.ground.theater;
  const share = ashore > 0 ? across / ashore : 0;
  return share + (1 - share) * beachhead(state, principal, ashore);
}

function beachhead(state, principal, ashore) {
  if (ashore <= 0) {
    principal.ashoreSince = null;
    return R.amphibiousPenalty;
  }
  principal.ashoreSince ??= state.week;
  const settled = Math.min(1, (state.week - principal.ashoreSince) / R.beachheadWeeks);
  return R.amphibiousPenalty + settled * (R.amphibiousLate - R.amphibiousPenalty);
}
