// How figures and names are written on screen (Spanish).
const whole = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
const oneDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, useGrouping: 'always' });

const precise = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 6, useGrouping: 'always' });

export const NO_DATA = 'sin dato';

// What is left of a subtraction can be a hair below zero, and would be written «-0».
const rounded = (x) => Math.round(x) + 0;
const tenths = (x) => oneDecimal.format(Math.abs(x) < 0.05 ? 0 : x);

export const num = (x) => (x === null || x === undefined ? NO_DATA : whole.format(rounded(x)));
export const decimal = tenths;
/** A constant of the model, with every decimal it has. */
export const exact = (x) => precise.format(x);
// A figure and its sign stay on the same line: the space between them does not break.
export const pct = (x) => `${whole.format(rounded(100 * x))}\u00a0%`;
export const pct1 = (x) => `${tenths(100 * x)}\u00a0%`;
/** The same for a chance: one that is not zero is never written as zero. */
export const chance = (x) => (x > 0 && x < 0.0005 ? 'menos del 0,1\u00a0%' : pct1(x));

/** A time in years: «7 meses», «8,4 años», «22 años», «más de 100 años». */
export function span(years) {
  const months = Math.max(1, Math.round(12 * years));
  if (months < 24) return `${months} ${months === 1 ? 'mes' : 'meses'}`;
  return years > 100 ? 'más de 100 años' : `${years < 10 ? tenths(years) : whole.format(years)} años`;
}

/** Large figures in words: 1,4 millones, 788.452 millones, 4,4 billones (10¹²). */
export function big(x) {
  if (x === null || x === undefined) return NO_DATA;
  const scaled = (size, one, many) => {
    const text = (x / size >= 10_000 ? whole : oneDecimal).format(x / size);
    return `${text} ${text === '1' ? one : many}`;
  };
  if (x >= 1e12) return scaled(1e12, 'billón', 'billones');
  if (x >= 1e6) return scaled(1e6, 'millón', 'millones');
  return whole.format(Math.round(x));
}

/** Money of the campaign, that goes in millions of dollars. */
export function dollars(millions) {
  if (Math.abs(millions) < 0.01) return '0 US$';
  // From a thousand millions on, without decimals.
  const text = big((Math.abs(millions) >= 1000 && Math.abs(millions) < 1e6 ? Math.round(millions) : millions) * 1e6);
  return `${text} ${/ill[oó]n/.test(text) ? 'de ' : ''}US$`;
}

export const escapeHtml = (text) => String(text).replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * A text of the engine as it is written on the screen: with the name of the
 * country in place of {ISO3}, and without breaking «25 %», «EE. UU.» or «art. 5».
 */
export const withNames = (text, byId) => text.replace(/\{([A-Z]{3})\}/g, (_, id) => byId[id]?.name ?? id)
  .replace(/\d (?=%)|EE\. (?=UU)|art\. (?=\d)/g, (part) => `${part.slice(0, -1)}\u00a0`);

/** «Rusia, China y Japón». */
export const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} y ${words.at(-1)}` : words[0]);

export const RESULT_NAMES = {
  agresor: 'Gana el atacante',
  defensor: 'Gana el defensor',
  alto_el_fuego: 'Alto el fuego',
  estancada: 'Estancamiento',
  nuclear: 'Guerra nuclear: pierden todos',
  sin_alcance: 'El atacante no puede llegar',
};

/** What a war costs, in the order in which it is told. */
export const LOSSES = [['troops', 'Militares'], ['civilians', 'Civiles'], ['tanks', 'Tanques'], ['aircraft', 'Aviones'], ['ships', 'Buques']];

export const METRICS = [
  { key: 'milex', label: 'Gasto militar (millones de US$)' },
  { key: 'active', label: 'Soldados activos' },
  { key: 'reserve', label: 'Reservistas' },
  { key: 'paramilitary', label: 'Paramilitares' },
  { key: 'tanks', label: 'Tanques' },
  { key: 'aircraft', label: 'Aviones de combate' },
  { key: 'attackHelis', label: 'Helicópteros de ataque' },
  { key: 'carriers', label: 'Portaaviones' },
  { key: 'destroyers', label: 'Destructores' },
  { key: 'frigates', label: 'Fragatas' },
  { key: 'corvettes', label: 'Corbetas' },
  { key: 'cruisers', label: 'Cruceros' },
  { key: 'amphib', label: 'Buques de asalto anfibio' },
  { key: 'subsNuclear', label: 'Submarinos nucleares' },
  { key: 'subsBallistic', label: 'De ellos, con misiles nucleares' },
  { key: 'subsConv', label: 'Submarinos convencionales' },
  { key: 'nukes', label: 'Ojivas nucleares' },
  { key: 'pop', label: 'Población' },
  { key: 'gdp', label: 'PIB (US$)' },
  { key: 'mva', label: 'Manufactura (US$ al año)' },
  { key: 'steel', label: 'Acero (millones de toneladas al año)' },
  { key: 'armsRevenue', label: 'Ventas de sus empresas de armas del top 100 (millones de US$)' },
];

export const figure = (key, value) => (['pop', 'gdp', 'mva'].includes(key) ? big(value)
  : key === 'steel' ? decimal(value) : num(value));

/**
 * The countries by code, each with the figures of its industry that METRICS
 * compares; `years` holds the year of a figure when it is not that of its source.
 */
export function withIndustry(countries, industry) {
  return Object.fromEntries(countries.map((country) => {
    const { mva, mvaYear, mvaSrc, steel, steelSrc, armsRevenue, armsSrc } = industry[country.id] ?? {};
    return [country.id, { ...country, mva, steel, armsRevenue, years: { mva: mvaYear },
      src: { ...country.src, mva: mvaSrc, steel: steelSrc, armsRevenue: armsSrc } }];
  }));
}
