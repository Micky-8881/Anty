// From a country's figures to strength points in each domain.
import { PARAMS } from './params.js';

const v = (name) => PARAMS[name].value;
const n = (figure) => figure ?? 0;

// Figures that tell how well a country is documented.
const KEY_FIELDS = ['milex', 'active', 'tanks', 'aircraft', 'frigates'];

export function medianSpendPerSoldier(countries) {
  const spends = countries
    .filter((c) => c.milex > 0 && c.active > 0)
    .map((c) => (c.milex * 1e6) / c.active)
    .sort((a, b) => a - b);
  if (spends.length === 0) return 0;
  const mid = Math.floor(spends.length / 2);
  return spends.length % 2 ? spends[mid] : (spends[mid - 1] + spends[mid]) / 2;
}

export function qualityFactor(country, median) {
  if (!(country.milex > 0 && country.active > 0 && median > 0)) return 1;
  const ratio = (country.milex * 1e6) / country.active / median;
  return Math.min(v('qualityMax'), Math.max(v('qualityMin'), ratio ** v('qualityExponent')));
}

export function forcePool(country, median) {
  const quality = qualityFactor(country, median);
  const c = country;
  const ground = v('perActive') * n(c.active) + v('perParamilitary') * n(c.paramilitary)
    + v('perTank') * n(c.tanks) + v('perAttackHeli') * n(c.attackHelis);
  const reserve = v('perReserve') * n(c.reserve);
  const air = v('perAircraft') * n(c.aircraft);
  const navy = v('perCarrier') * n(c.carriers) + v('perCruiser') * n(c.cruisers)
    + v('perDestroyer') * n(c.destroyers) + v('perFrigate') * n(c.frigates)
    + v('perCorvette') * n(c.corvettes) + v('perSubNuclear') * n(c.subsNuclear)
    + v('perSubConv') * n(c.subsConv) + v('perAmphib') * n(c.amphib);
  return {
    ground: ground * quality,
    reserve: reserve * quality,
    air: air * quality,
    navy: navy * quality,
    // Ships and civil transport available to move troops across the sea.
    lift: v('liftPerAmphib') * n(c.amphib) + v('liftPerBillion') * (n(c.milex) / 1000),
    quality,
    known: KEY_FIELDS.filter((field) => c[field] !== null && c[field] !== undefined).length / KEY_FIELDS.length,
  };
}
