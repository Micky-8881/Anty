// One week of fighting: who is there, then air, sea and land.
import { PARAMS } from './params.js';
import { lognormal } from './rng.js';
import { squareLaw } from './lanchester.js';
import { SIDES, other, sum, clamp, groundAlive, bury } from './roster.js';

const v = (name) => PARAMS[name].value;

function airShareOf(state, side, member) {
  const way = member.access;
  if (member.id === state.defender || way.airHome) return 1;
  // Bases abroad within range fill up week by week.
  const forward = way.airNear
    ? Math.min(v('hostBaseShare'), v('airForwardShare') + v('airRamp') * (state.week - member.joinWeek))
    : 0;
  if (state.week < member.joinWeek + way.weeks) return forward;
  if (way.land || (side === 'defender' && way.sea)) return v('hostBaseShare');
  const carriers = way.sea && member.air.initial
    ? Math.min(v('carrierAirCap'),
      (member.counts.carriers * v('carrierWing') * member.quality) / member.air.initial)
    : 0;
  return Math.max(forward, carriers);
}

function seaShareOf(state, member) {
  const way = member.access;
  if (member.id === state.defender) return 1;
  if (!way.sea) return 0;
  const most = member.expeditionary ? v('expeditionNavy') : 1;
  if (state.week >= member.joinWeek + way.weeks) return most;
  return way.basedTroops > 0 ? v('basedNavyShare') : 0;
}

// An attacker cannot empty its other borders, and a distant country keeps more.
export const commitment = (side, member) => (side === 'attacker' ? v('attackCommit') : 1);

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
  const own = { ofensiva: v('offenseOwn'), equilibrada: 1, defensiva: v('defenseOwn') }[order.posture];
  const exposed = { ofensiva: v('offenseExposed'), equilibrada: 1, defensiva: v('defenseExposed') };
  return own * exposed[enemyOrder.posture];
}

// Material from partners, measured by what they spend compared with the principal.
function aid(side) {
  const given = sum(side.members.filter((m) => m.role === 'socio'), (m) => m.milex);
  if (!given) return 1;
  const own = side.members[0].milex;
  return 1 + (own ? Math.min(v('aidMax'), (v('aidScale') * given) / own) : v('aidMax'));
}

// Spread the losses of a coalition over its members, in proportion to `key`.
function suffer(members, total, loss, take) {
  if (total <= 0 || loss <= 0) return;
  for (const member of members) take(member, loss / total);
}

function fire(state, rates, amounts) {
  const [a, b] = amounts;
  const after = squareLaw(a, b, rates.attacker, rates.defender, 1);
  return { left: { attacker: after.a, defender: after.b }, lost: { attacker: a - after.a, defender: b - after.b } };
}

/** Air, sea and land battles of the week, on `state` itself. */
export function fight(state, orders, rng, teams) {
  const rate = {};
  for (const side of SIDES) {
    rate[side] = state.sides[side].effect * lognormal(rng, v('sigmaWeek')) * aid(state.sides[side])
      * posture(orders[side], orders[other(side)]);
  }
  const share = (left) => {
    const total = left.attacker + left.defender;
    return total > 0 ? left.attacker / total : 0.5;
  };

  // Air, then sea, then land.
  const domain = (kind, now, rates) => {
    const totals = SIDES.map((side) => sum(state.sides[side].members, (m) => m[now]));
    const result = fire(state, rates, totals);
    SIDES.forEach((side, i) => {
      suffer(state.sides[side].members, totals[i], result.lost[side], (m, part) => {
        const lost = Math.min(m[kind].pts, m[now] * part);
        bury(m, kind, lost, m[kind].pts);
        m[kind].pts -= lost;
        m.lost[kind] += lost;
        m[now] -= lost;
      });
    });
    return result.left;
  };
  state.airShare = share(domain('air', 'airNow', {
    attacker: v('airRate') * rate.attacker,
    defender: v('airRate') * rate.defender * v('airDefenseBonus'),
  }));
  const overSea = (s) => 0.75 + 0.5 * s;
  state.seaShare = share(domain('navy', 'seaNow', {
    attacker: v('seaRate') * rate.attacker * overSea(state.airShare),
    defender: v('seaRate') * rate.defender * overSea(1 - state.airShare),
  }));

  const inTheater = {};
  const engaged = {};
  for (const side of SIDES) inTheater[side] = sum(teams[side], (m) => m.ground.theater);
  for (const side of SIDES) {
    const reach = inTheater[other(side)] > 0 ? v('engageRatio') * inTheater[other(side)] : Infinity;
    engaged[side] = Math.min(inTheater[side], state.frontCap, reach);
  }
  // Air defences survive, so control of the air is never total on the ground.
  const cap = v('airSupportCap');
  const support = (s) => 1 + v('airGroundEffect') * (2 * clamp(s, 1 - cap, cap) - 1);
  const landing = landingPenalty(state, inTheater.attacker);
  if (state.ammo) spendShells(state, orders, engaged);
  const groundRate = {
    attacker: v('groundRate') * rate.attacker * support(state.airShare) * landing * state.sides.attacker.supply,
    defender: v('groundRate') * rate.defender * support(1 - state.airShare) * v('defenderBonus')
      * state.sides.defender.supply,
  };
  let left = engaged;
  if (engaged.attacker > 0 && engaged.defender > 0) {
    const result = fire(state, groundRate, [engaged.attacker, engaged.defender]);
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
    mass[side] = Math.min(state.frontCap, sum(teams[side], (m) => m.ground.theater));
  }
  return { left, groundRate, mass };
}

// Troops in contact fire their shells; without enough of them they fight worse.
function spendShells(state, orders, engaged) {
  const contact = engaged.attacker > 0 && engaged.defender > 0;
  const pace = { ofensiva: v('shellOffense'), equilibrada: 1, defensiva: v('shellDefense') };
  for (const side of SIDES) {
    const s = state.sides[side];
    const need = contact ? v('shellsPerPoint') * engaged[side] * pace[orders[side].posture] : 0;
    const used = Math.min(s.shells, need);
    s.supply = need > 0 ? v('shellShortFloor') + (1 - v('shellShortFloor')) * (used / need) : 1;
    s.shells -= used;
  }
}

// Landing from the sea is hardest at first and eases as the beachhead grows.
function landingPenalty(state, ashore) {
  const principal = state.sides.attacker.members[0];
  if (principal.access.land) return 1;
  if (ashore <= 0) {
    principal.ashoreSince = null;
    return v('amphibiousPenalty');
  }
  principal.ashoreSince ??= state.week;
  const settled = Math.min(1, (state.week - principal.ashoreSince) / v('beachheadWeeks'));
  return v('amphibiousPenalty') + settled * (v('amphibiousLate') - v('amphibiousPenalty'));
}
