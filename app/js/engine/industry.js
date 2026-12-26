// What a country builds while it fights, and what gets in the way of it.
// A published yearly rate is used as it is; where there is none, a rule of the
// model stands in for it (see PARAMS).
import { R } from './params.js';

const WEEKS_PER_YEAR = 52;

// Which weight turns each type of ship into points of sea power. The submarines
// with ballistic missiles (subsBallistic) have none: they do not fight.
const SHIP_WEIGHT = {
  carriers: 'perCarrier', amphib: 'perAmphib', cruisers: 'perCruiser', destroyers: 'perDestroyer',
  frigates: 'perFrigate', corvettes: 'perCorvette', subsNuclear: 'perSubNuclear', subsConv: 'perSubConv',
};
// How many times over wartime mobilisation can raise each kind.
const CEILING = { shells: R.shellSurgeMax, tanks: R.tankSurgeMax, aircraft: R.airSurgeMax, ships: R.shipSurgeMax };

/** How far its factories could cover its military spending, 0 to 1; null if unknown. */
export function depth(country, row) {
  if (!(row?.mva > 0) || !(country?.milex > 0)) return null;
  return Math.min(1, row.mva / (R.industryScale * country.milex * 1e6));
}

/** How far its civil shipyards can turn to warships, 0 to 1. */
export const yards = (row) => Math.min(1, (row?.yards ?? 0) / R.yardsFull);

function equipment(row, kind, inventory) {
  const published = row?.[kind];
  if (published) {
    return { perYear: published.perYear, basis: 'published', wartime: published.wartime,
      capacity: published.capacity };
  }
  if (row?.makes?.[kind]) return { perYear: (inventory ?? 0) / R.renewalYears, basis: 'renewal' };
  return { perYear: 0, basis: 'none' };
}

function shells(country, row, ground) {
  if (!row) return { perYear: 0, basis: 'none' };
  if (row.shells) {
    return { perYear: row.shells.perYear, basis: 'published', wartime: row.shells.wartime,
      capacity: row.shells.capacity };
  }
  // Its factories cover a share of what its own army fires.
  const share = depth(country, row) ?? R.mvaUnknownShare;
  return { perYear: share * R.shellsPerPoint * ground * WEEKS_PER_YEAR, basis: 'share', share };
}

/**
 * What `country` builds in a year before mobilising. `row` is its entry in
 * industry.json (null: industry is not modelled) and `ground` the points of its
 * whole army, which set how much ammunition it uses.
 */
export function productionRate(country, row, ground) {
  const fleet = Object.entries(row?.ships ?? {}).filter(([type]) => SHIP_WEIGHT[type]);
  return {
    tanks: equipment(row, 'tanks', country.tanks),
    aircraft: equipment(row, 'aircraft', country.aircraft),
    ships: {
      perYear: fleet.reduce((total, [, count]) => total + count, 0),
      points: fleet.reduce((total, [type, count]) => total + count * R[SHIP_WEIGHT[type]], 0),
      basis: row?.ships ? 'fleet' : 'unknown',
    },
    shells: shells(country, row, ground),
  };
}

/**
 * How many times the peace rate is reached in `week`: the deeper the industry
 * (`h`; for the ships, the shipyards), the more. Rates already measured in wartime, and maximum capacities,
 * stay as they are (`steady`).
 */
export function surge(kind, week, h, steady) {
  if (steady || !CEILING[kind]) return 1;
  return 1 + (CEILING[kind] - 1) * h * Math.min(1, week / R.surgeWeeks);
}

/** An island whose sea the attacker controls cannot import what it needs. */
export const blockaded = (state) => state.island && state.seaShare >= R.blockadeThreshold;

const gdpOf = (side) => {
  let total = 0;
  for (const m of side.members) total += m.gdp;
  return total;
};

/** The economic weight of those sanctioning `side`: the rival coalition and third countries. */
export function sanctionWeight(state, side) {
  const enemy = state.sides[side === 'attacker' ? 'defender' : 'attacker'];
  return (enemy.sanctions ? gdpOf(enemy) : 0) + state.sides[side].boycott.reduce((total, b) => total + b.gdp, 0);
}

/**
 * The part of a member's production that survives the war: occupation and
 * blockade of the invaded country, bombing within reach and sanctions on the
 * two countries at war (not applied to rates measured in wartime).
 */
export function damage(state, side, member, wartime = false) {
  const enemy = side === 'attacker' ? 'defender' : 'attacker';
  let factor = 1;
  if (member.id === state.defender) {
    factor *= 1 - state.control;
    if (blockaded(state)) factor *= 1 - R.blockadeProd;
  }
  const enemyAir = side === 'attacker' ? 1 - state.airShare : state.airShare;
  const bombed = member.id === state.defender || (member.id === state.attacker && member.access.airHome);
  if (bombed) {
    const over = Math.max(0, enemyAir - R.bombingThreshold) / (1 - R.bombingThreshold);
    factor *= 1 - Math.min(1, R.bombingProd * over * state.sides[enemy].members[0].edge.bombing);
  }
  if (!wartime && member.id === state[side]) {
    const against = sanctionWeight(state, side);
    if (against > 0) {
      const own = gdpOf(state.sides[side]);
      factor *= 1 - R.sanctionsProd * (against / (own + against));
    }
  }
  return factor;
}

/** What one member turns out this week: units, and points of sea power. */
export function weeklyOutput(state, side, member) {
  // Every kind suffers the same but those measured in wartime: worked out once, as every week needs it.
  let [peace, wartime] = [null, null];
  const suffers = (rate) => (rate.wartime ? wartime ??= damage(state, side, member, true)
    : peace ??= damage(state, side, member));
  const pace = (kind, rate, h) => (rate.perYear
    ? surge(kind, state.week, h, rate.wartime || rate.capacity) * suffers(rate) : 0);
  const { tanks, aircraft, ships, shells: rounds } = member.rates;
  const launched = pace('ships', ships, member.yards);
  return {
    tanks: (tanks.perYear / WEEKS_PER_YEAR) * pace('tanks', tanks, member.depth),
    aircraft: (aircraft.perYear / WEEKS_PER_YEAR) * pace('aircraft', aircraft, member.depth),
    ships: (ships.perYear / WEEKS_PER_YEAR) * launched,
    navy: (ships.points / WEEKS_PER_YEAR) * launched,
    shells: (rounds.perYear / WEEKS_PER_YEAR) * pace('shells', rounds, member.depth),
  };
}

/**
 * How long a member of `side` needs to have again the { tanks, aircraft, ships }
 * it has `lost` in the war, less what it has `built`, at the pace of this week:
 * `years` is Infinity if it does not build them and null if nobody knows.
 */
export function replacement(state, side, member) {
  const now = weeklyOutput(state, side, member);
  return Object.fromEntries(['tanks', 'aircraft', 'ships'].map((kind) => {
    const [lost, built] = [member.toll[kind], member.built[kind]];
    const left = Math.max(0, lost - built);
    const years = left === 0 ? 0 : member.rates[kind].basis === 'unknown' ? null : left / (WEEKS_PER_YEAR * now[kind]);
    return [kind, { lost, built, years }];
  }));
}

/**
 * How many weeks a side could fight with its shells if its whole army were in
 * combat; null if it has no army or industry is not modelled.
 */
export function shellWeeks(state, side) {
  const { shells, members } = state.sides[side];
  let points = 0;
  for (const { role, ground: g } of members) {
    if (role !== 'socio') points += g.home + g.theater + g.reserve + g.transit.reduce((sum, t) => sum + t.pts, 0);
  }
  return state.ammo && points > 0 ? shells / (R.shellsPerPoint * points) : null;
}
