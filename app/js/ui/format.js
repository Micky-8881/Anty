// How figures and names are written on screen (Spanish).
const whole = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
const oneDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, useGrouping: 'always' });

const precise = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 6, useGrouping: 'always' });

export const NO_DATA = 'sin dato';

export const num = (x) => (x === null || x === undefined ? NO_DATA : whole.format(Math.round(x)));
export const decimal = (x) => oneDecimal.format(x);
/** A constant of the model, with every decimal it has. */
export const exact = (x) => precise.format(x);
export const pct = (x) => `${whole.format(Math.round(100 * x))} %`;
export const pct1 = (x) => `${oneDecimal.format(100 * x)} %`;

/** Large figures in words: 1,4 millones, 4,4 billones (10¹²). */
export function big(x) {
  if (x === null || x === undefined) return NO_DATA;
  const scaled = (size, one, many) => {
    const text = oneDecimal.format(x / size);
    return `${text} ${text === '1' ? one : many}`;
  };
  if (x >= 1e12) return scaled(1e12, 'billón', 'billones');
  if (x >= 1e6) return scaled(1e6, 'millón', 'millones');
  return whole.format(Math.round(x));
}

export const escapeHtml = (text) => String(text).replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Replace {ISO3} with the country's name. */
export const withNames = (text, byId) => text.replace(/\{([A-Z]{3})\}/g, (_, id) => byId[id]?.name ?? id);

export const RESULT_NAMES = {
  agresor: 'Gana el atacante',
  defensor: 'Gana el defensor',
  alto_el_fuego: 'Alto el fuego',
  estancada: 'Estancamiento',
  nuclear: 'Guerra nuclear: pierden todos',
  sin_alcance: 'El atacante no puede llegar',
};

export const ROLE_NAMES = { principal: 'principal', aliado: 'entra en la guerra', socio: 'apoya con material' };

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
  { key: 'amphib', label: 'Buques de desembarco' },
  { key: 'subsNuclear', label: 'Submarinos nucleares' },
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
