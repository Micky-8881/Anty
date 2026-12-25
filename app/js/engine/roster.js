// Who fights on each side, with what, and how their losses are booked.
import { R } from './params.js';
import { forcePool } from './forces.js';
import { depth, productionRate } from './industry.js';


export const SIDES = ['attacker', 'defender'];
export const other = (side) => (side === 'attacker' ? 'defender' : 'attacker');
export function sum(list, f) {
  let total = 0;
  for (let i = 0; i < list.length; i++) total += f(list[i], i);
  return total;
}
export const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
/** The members that send forces; partners only send material. */
export const fighting = (side) => side.members.filter((m) => m.role !== 'socio');

export function makeMember(entry, country, median, way, row) {
  const pool = forcePool(country, median);
  const c = country;
  return {
    id: entry.id,
    role: entry.role,
    via: entry.via,
    access: way,
    pop: c.pop ?? 0,
    ashoreSince: null,
    // Far from home: it keeps part of its forces elsewhere.
    expeditionary: !way.land && !way.airHome,
    quality: pool.quality,
    milex: c.milex ?? 0,
    gdp: c.gdp ?? 0,
    nukes: c.nukes ?? 0,
    lift: pool.lift,
    joinWeek: 0,
    arrived: false,
    ground: { home: pool.ground, theater: 0, transit: [], reserve: pool.reserve, reserve0: pool.reserve,
      initial: pool.ground + pool.reserve },
    air: { pts: pool.air, initial: pool.air },
    navy: { pts: pool.navy, initial: pool.navy },
    airNow: 0,
    seaNow: 0,
    lost: { ground: 0, air: 0, navy: 0 }, // points
    toll: { soldiers: 0, tanks: 0, aircraft: 0, ships: 0 }, // the same losses as people and equipment
    // Industry: its pace, what it has built (units) and added (points).
    depth: depth(country, row) ?? 0,
    rates: productionRate(country, row, pool.ground + pool.reserve),
    built: { tanks: 0, aircraft: 0, ships: 0 },
    added: { ground: 0, air: 0, navy: 0 },
    recruits: 0,
    counts: {
      soldiers: R.perActive * (c.active ?? 0) + R.perReserve * (c.reserve ?? 0)
        + R.perParamilitary * (c.paramilitary ?? 0),
      tanks: c.tanks ?? 0,
      aircraft: c.aircraft ?? 0,
      ships: ['carriers', 'amphib', 'cruisers', 'destroyers', 'frigates', 'corvettes', 'subsNuclear',
        'subsConv'].reduce((total, key) => total + (c[key] ?? 0), -(c.subsBallistic ?? 0)), // those do not fight
      carriers: c.carriers ?? 0,
    },
  };
}

export const groundAlive = (m) => m.ground.home + m.ground.theater + m.ground.reserve
  + sum(m.ground.transit, (t) => t.pts);

// Books the loss of `pts` out of the `alive` points of a domain: the same
// share of the people and equipment still there is gone. Call before the
// points are taken away.
export function bury(member, kind, pts, alive) {
  if (!(pts > 0) || !(alive > 0)) return;
  const share = Math.min(1, pts / alive);
  const { toll, counts, built } = member;
  if (kind === 'ground') {
    toll.soldiers += share * Math.max(0, counts.soldiers + member.recruits - toll.soldiers);
    toll.tanks += share * Math.max(0, counts.tanks + built.tanks - toll.tanks);
  } else if (kind === 'air') {
    toll.aircraft += share * Math.max(0, counts.aircraft + built.aircraft - toll.aircraft);
  } else {
    toll.ships += share * Math.max(0, counts.ships + built.ships - toll.ships);
  }
}

/** Losses of a coalition so far (or of one of its members), in people and equipment. */
export function losses(state, side, id) {
  const total = { soldiers: 0, tanks: 0, aircraft: 0, ships: 0 };
  for (const m of state.sides[side].members) {
    if (id && m.id !== id) continue;
    total.soldiers += m.toll.soldiers;
    total.tanks += m.toll.tanks;
    total.aircraft += m.toll.aircraft;
    total.ships += m.toll.ships;
  }
  return total;
}
