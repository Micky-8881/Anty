// What was agreed at the peace table, or is being talked about there, in words
// and figures. Pure. Countries go as {ISO3}; people, as if they lived evenly
// spread over their country.
import { occupiedNow, outcome } from '../engine/peace.js';
import { SIDES, other } from '../engine/roster.js';
import { big, num, pct, pct1 } from './format.js';

const STEPS = [[0.25, 0.01], [0.02, 0.005], [0, 0.001]]; // from so much land, the size of a step

/** The parts of the country that the player can ask for, or offer: from none to the most. */
export function choices({ peace }) {
  const top = peace.ask ?? Math.min(peace.most, peace.limit ?? 1);
  const step = STEPS.find(([from]) => top >= from)[1];
  const all = [];
  for (let i = 0; i * step < top - 1e-9; i++) all.push(Math.round(i * step * 1000) / 1000);
  // What was refused cannot be asked for again; the rest, up to the last bit.
  return peace.ask === null && peace.limit !== null && peace.limit <= peace.most ? all : [...all, top];
}

/** What so much land is: { km2, people }. */
export const extent = ({ areaKm2, pop }, land) => ({ km2: land * areaKm2, people: land * pop });
const people = (n) => (n >= 1e6 ? `unos ${big(Math.round(n))} de personas` : `unas ${num(n)} personas`);

/** How the map is left once the talks are over: { kind: 'signed' | 'held' | 'same', title, text }, or null. */
export function settlement(war, byId) {
  const result = outcome(war);
  if (!result) return null;
  const { winner, loser, land, signed, watch } = result;
  const [taker, giver] = [`{${war[winner]}}`, `{${war[loser]}}`];
  const size = extent(byId[war[loser]], land);
  const where = `${num(size.km2)} km² donde viven ${people(size.people)}`;
  if (land > 0 && signed) {
    return { kind: 'signed', title: 'Cambia la frontera',
      text: `${giver} firma la paz y cede a ${taker} el ${pct1(land).replace('\u00a0', ' ')} de su territorio: ${where}.${
        war.peace.held > land ? ` ${taker} devuelve el resto de lo que ocupaba.` : ''}` };
  }
  if (land >= 1) {
    return { kind: 'held', title: 'Anexión',
      text: `${taker} se anexiona todo ${giver}: ${where}. La ONU no reconoce las anexiones por la fuerza, y vigilarlo pide ${num(watch)} soldados.` };
  }
  if (land > 0) {
    return { kind: 'held', title: 'Ocupación sin tratado',
      text: `${taker} se queda con el ${pct1(land).replace('\u00a0', ' ')} de ${giver}: ${where}. La ONU no reconoce como propia la tierra tomada por la fuerza, y vigilarla pide ${num(watch)} soldados.` };
  }
  return { kind: 'same', title: signed ? 'Paz sin cambios' : 'Sin tratado',
    text: signed ? `Las dos partes firman la paz${war.peace.held > 0 ? ` y ${taker} devuelve todo lo que ocupaba` : ''}. La frontera queda como antes.`
      : 'No se firma la paz, pero la frontera queda como antes.' };
}

/** The line of the scoreboard on the land. */
export function standing(war) {
  const { peace } = war;
  if (peace?.closed && !peace.signed && peace.land >= 1) return 'Anexionado';
  if (!peace?.closed || !peace.signed) return `Ocupado ${pct1(occupiedNow(war))}`;
  return peace.land > 0 ? `Cedido ${pct1(peace.land)}` : 'Paz firmada';
}

/** Who ends up with land of the other country in many wars, from the `peace` that simulate() counts. */
export function inWars(peace, war) {
  const lines = SIDES.filter((side) => peace[side].ceded + peace[side].held > 0).map((side) => {
    const { ceded, held, land } = peace[side];
    const typical = `(el ${pct1(land)} del país, mediana)`;
    return `{${war[side]}} se queda con territorio de {${war[other(side)]}} en ${pct(ceded + held)} de las guerras${
      ceded && held ? `: por tratado en ${pct(ceded)} ${typical} y sin tratado en ${pct(held)}` : ceded ? `, siempre por tratado ${typical}` : ', siempre sin tratado'}.`;
  });
  return lines.length ? lines : ['Ningún país se queda con territorio del otro.'];
}

const CASES = {
  part: { text: 'Pasó en 1942: Perú ocupó El Oro, lo devolvió y firmó con Ecuador una frontera que le dejó la mayor parte de la Amazonía en disputa.',
    url: 'https://en.wikipedia.org/wiki/Rio_Protocol', source: 'Protocolo de Río' },
  back: { text: 'Pasó con Israel y Egipto: Israel devolvió el Sinaí a cambio de la paz de 1979 y terminó de retirarse en 1982.',
    url: 'https://www.un.org/unispal/document/auto-insert-202639', source: 'Tratado de paz' },
  unheld: { text: 'Pasó en 1919: Alemania cedió el 13 % de su territorio en Europa con la Paz de Versalles.',
    url: 'https://encyclopedia.ushmm.org/content/en/article/treaty-of-versailles', source: 'Tratado de Versalles' },
  truce: { text: 'Pasó en Corea en 1953: hubo armisticio, nunca un tratado de paz, y la línea del frente hace de frontera.',
    url: 'https://en.wikipedia.org/wiki/Korean_Armistice_Agreement', source: 'Armisticio de Corea' },
  annexed: { text: 'Pasó en 1990: Irak se anexionó Kuwait y el Consejo de Seguridad declaró ilegal la anexión, por unanimidad. Una coalición lo echó en 1991.',
    url: 'https://en.wikipedia.org/wiki/United_Nations_Security_Council_Resolution_662', source: 'Resolución 662' },
  held: { text: 'Pasa con el Golán, que Israel anexó en 1981, y con las regiones de Ucrania que Rusia anexó en 2014 y 2022: la ONU no lo reconoce.',
    url: 'https://news.un.org/story/2022/10/1129492', source: 'Votación de la ONU' },
};

/** The real case that `land` looks like: { text, url, source }. */
export function precedent({ peace }, land) {
  if (peace.closed && !peace.signed && peace.land >= 1) return CASES.annexed;
  if (peace.closed && !peace.signed) return peace.land > 0 ? CASES.held : CASES.truce;
  if (!(land > 0)) return CASES.back;
  if (!peace.victory) return CASES.truce;
  return land > peace.held ? CASES.unheld : CASES.part;
}
