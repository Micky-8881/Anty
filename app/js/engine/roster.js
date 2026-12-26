// Who fights on each side, with what, and how their losses are booked.
import { R } from './params.js';
import { DRONES } from './arsenal.js';
import { forcePool } from './forces.js';
import { CALLED } from './diplomacy.js';
import { depth, productionRate, yards } from './industry.js';
import { techFactor } from './technology.js';

const URBAN = 0.58; // the share of the world that lives in cities, for a country without data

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

// The ships that fight, with the crew of each one.
const CREWS = { carriers: R.crewCarrier, amphib: R.crewAmphib, cruisers: R.crewCruiser, destroyers: R.crewDestroyer,
  frigates: R.crewFrigate, corvettes: R.crewCorvette, subsNuclear: R.crewSubNuclear, subsConv: R.crewSubConv };

function fleet(country) {
  let ships = 0;
  let crew = 0;
  for (const [key, each] of Object.entries(CREWS)) {
    // Those with ballistic missiles do not fight.
    const n = (country[key] ?? 0) - (key === 'subsNuclear' ? country.subsBallistic ?? 0 : 0);
    ships += n;
    crew += n * each;
  }
  return { ships, crew: ships ? crew / ships : R.crewFrigate };
}

const PLAIN = { edge: { air: 1, navy: 1, ground: 1, bombing: 1, fire: 1 }, shield: 0, fleet: {}, bombs: 0, missiles: {}, nuclear: 0, cure: 0 };

/** `row` is its industry, `tech` its entry in tech.json and `kit` what its research is worth (arsenal.js); any can be missing. */
export function makeMember(entry, country, median, way, row, tech, { edge, shield, fleet: orbit, bombs, missiles, nuclear, cure } = PLAIN) {
  const pool = forcePool(country, median, techFactor(tech, row?.makes));
  for (const [part, by] of [['ground', 'ground'], ['reserve', 'ground'], ['air', 'air'], ['navy', 'navy']]) pool[part] *= edge[by];
  const { ships, crew } = fleet(country);
  const c = country;
  // Far from home: it keeps part of its forces elsewhere.
  const expeditionary = !way.land && !way.airHome;
  return {
    id: entry.id,
    role: entry.role,
    via: entry.via,
    access: way,
    pop: c.pop ?? 0,
    urban: tech?.urban ? tech.urban[0] / 100 : URBAN,
    crew,
    ashoreSince: null,
    expeditionary,
    // Bound by a treaty to a war across an ocean, where it has no bases: it sends what it did to the Gulf in 1991.
    contingent: expeditionary && Boolean(entry.via) && entry.via !== CALLED && way.weeks > 1 && !way.basedTroops,
    quality: pool.quality,
    edge, // what research adds to each branch of its forces
    shield, // the part of a nuclear attack that it stops
    orbit, // its fleet in space: { interceptors, defenders }
    bombs, // the level of its bombs without radiation, and how many are left for this war
    bombsLeft: bombs ? R.bombsPerWar : 0,
    missiles: { ...missiles }, // of each type (salvo.js), those that are left and those of the first day
    first: { ...missiles },
    nuclear, // the level of the nuclear weapons that it has researched
    cure, // the part of its dead that its medicine saves
    milex: c.milex ?? 0,
    gdp: c.gdp ?? 0,
    output: (c.gdp ?? 0) / (c.prices ?? R.pricesUnknown), // at the prices of the United States
    nukes: c.nukes ?? 0,
    lift: pool.lift / Math.max(1, way.weeks), // each week: the farther, the fewer voyages
    joinWeek: 0,
    arrived: false,
    ground: { home: pool.ground, theater: 0, transit: [], reserve: pool.reserve, reserve0: pool.reserve,
      initial: pool.ground + pool.reserve,
      // Of the last week: called up, sent to the front and there when it started.
      called: 0, sent: 0, before: 0 },
    air: { pts: pool.air, initial: pool.air },
    // What each of its aircraft is worth, more than 1 with fighters of the generations to come.
    apiece: c.aircraft > 0 ? pool.air / (R.perAircraft * c.aircraft * pool.quality * edge.air) : 1,
    navy: { pts: pool.navy, initial: pool.navy },
    airNow: 0,
    seaNow: 0,
    lost: { ground: 0, air: 0, navy: 0 }, // points
    // The same losses as people (killed and injured) and equipment.
    toll: { soldiers: 0, sailors: 0, airmen: 0, civilians: 0, tanks: 0, aircraft: 0, ships: 0, drones: 0 },
    // Industry: its pace, what it has built (units) and added (points).
    depth: depth(country, row) ?? 0,
    yards: yards(row),
    rates: productionRate(country, row, pool.ground + pool.reserve),
    built: { tanks: 0, aircraft: 0, ships: 0 },
    added: { ground: 0, air: 0, navy: 0 },
    recruits: 0,
    counts: {
      soldiers: R.perActive * (c.active ?? 0) + R.perReserve * (c.reserve ?? 0)
        + R.perParamilitary * (c.paramilitary ?? 0),
      tanks: c.tanks ?? 0,
      drones: sum(DRONES, (type) => c[type] ?? 0), // of a campaign
      aircraft: c.aircraft ?? 0,
      ships,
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
    toll.drones += share * (counts.drones - toll.drones);
  } else if (kind === 'air') {
    const aircraft = share * Math.max(0, counts.aircraft + built.aircraft - toll.aircraft);
    toll.aircraft += aircraft;
    toll.airmen += R.airmenLost * aircraft;
  } else {
    const ships = share * Math.max(0, counts.ships + built.ships - toll.ships);
    toll.ships += ships;
    toll.sailors += R.sailorsLost * member.crew * ships;
  }
}

/** Soldiers, sailors and airmen in one whole number: rounded one by one, as every table shows them. */
export const military = ({ soldiers, sailors, airmen }) => Math.round(soldiers) + Math.round(sailors) + Math.round(airmen);

/**
 * Losses of a coalition so far (or of one of its members), in people and
 * equipment. `troops` are the soldiers, sailors and aviators together.
 */
export function losses(state, side, id) {
  const total = { soldiers: 0, sailors: 0, airmen: 0, civilians: 0, tanks: 0, aircraft: 0, ships: 0, troops: 0 };
  for (const m of state.sides[side].members) {
    if (id && m.id !== id) continue;
    total.soldiers += m.toll.soldiers;
    total.sailors += m.toll.sailors;
    total.airmen += m.toll.airmen;
    total.civilians += m.toll.civilians;
    total.tanks += m.toll.tanks;
    total.aircraft += m.toll.aircraft;
    total.ships += m.toll.ships;
  }
  total.troops = total.soldiers + total.sailors + total.airmen;
  return total;
}
