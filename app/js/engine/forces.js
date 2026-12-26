// From a country's figures to strength points in each domain.
import { R } from './params.js';

const n = (figure) => figure ?? 0;

// Figures that tell how well a country is documented.
const KEY_FIELDS = ['milex', 'active', 'tanks', 'aircraft', 'frigates'];

// In dollars of what things cost in the United States: `prices` is how dear they are there.
const spendPerSoldier = (c) => (c.milex * 1e6) / (c.prices ?? R.pricesUnknown) / c.active;

export function medianSpendPerSoldier(countries) {
  const spends = countries
    .filter((c) => c.milex > 0 && c.active > 0)
    .map(spendPerSoldier)
    .sort((a, b) => a - b);
  if (spends.length === 0) return 0;
  const mid = Math.floor(spends.length / 2);
  return spends.length % 2 ? spends[mid] : (spends[mid - 1] + spends[mid]) / 2;
}

export function qualityFactor(country, median) {
  if (!(country.milex > 0 && country.active > 0 && median > 0)) return 1;
  const ratio = spendPerSoldier(country) / median;
  return Math.min(R.qualityMax, Math.max(R.qualityMin, ratio ** R.qualityExponent));
}

/** `boost` multiplies the quality (technology.js). */
export function forcePool(country, median, boost = 1) {
  const quality = qualityFactor(country, median) * boost;
  const c = country;
  // The tanks and the fighters of the generations to come are among the others, and each one is worth
  // several (arsenal.js); the drones are apart.
  const tanks = n(c.tanks) + n(c.tank2) * (R.perTank2 - 1) + n(c.tank3) * (R.perTank3 - 1) + n(c.tank4) * (R.perTank4 - 1)
    + n(c.uav) * R.perUav + n(c.hive) * R.perHive + n(c.auto) * R.perAuto + n(c.robots) * R.perRobots;
  const ground = R.perActive * n(c.active) + R.perParamilitary * n(c.paramilitary)
    + R.perTank * tanks + R.perAttackHeli * n(c.attackHelis);
  const reserve = R.perReserve * n(c.reserve);
  const ahead = n(c.gen6) * (R.perGen6 - 1) + n(c.gen7) * (R.perGen7 - 1) + n(c.gen8) * (R.perGen8 - 1);
  const air = R.perAircraft * (n(c.aircraft) + ahead);
  const navy = R.perCarrier * n(c.carriers) + R.perCruiser * n(c.cruisers)
    + R.perDestroyer * n(c.destroyers) + R.perFrigate * n(c.frigates)
    // Those with ballistic missiles stay hidden and do not fight.
    + R.perCorvette * n(c.corvettes) + R.perSubNuclear * (n(c.subsNuclear) - n(c.subsBallistic))
    + R.perSubConv * n(c.subsConv) + R.perAmphib * n(c.amphib);
  return {
    ground: ground * quality,
    reserve: reserve * quality,
    air: air * quality,
    navy: navy * quality,
    // Ships and civil transport available to move troops across the sea.
    lift: R.liftPerAmphib * n(c.amphib) + R.liftPerBillion * (n(c.milex) / 1000),
    quality,
    known: KEY_FIELDS.filter((field) => c[field] !== null && c[field] !== undefined).length / KEY_FIELDS.length,
  };
}
