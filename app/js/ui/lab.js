// The research of a campaign: for each branch, its three levels, what it is
// worth now and what the next one costs. engine/arsenal.js has the rules.
import { BRANCHES, NAMES, POWER, STAGES, STOPS, mastered } from '../engine/arsenal.js';
import { project } from '../engine/realm.js';
import { R } from '../engine/params.js';
import { decimal, dollars, pct, span } from './format.js';

const ICONS = { fighters: 'stealth', bombers: 'wing', ships: 'destroyer', land: 'tank', missiles: 'missile', shield: 'shield', bombs: 'burst' };
const YEAR = 52;

// What a level is worth; `steps` are those above what the country mastered at the start.
const WORTH = {
  fighters: (level, steps) => `+${pct(R.techEdge * steps)} de fuerza aérea`,
  bombers: (level, steps) => `+${pct(R.techBombing * steps)} de daño de tus bombardeos`,
  ships: (level, steps) => `+${pct(R.techEdge * steps)} de fuerza naval`,
  land: (level, steps) => `+${pct(R.techEdge * steps)} de fuerza en tierra`,
  missiles: (level, steps) => `+${pct(R.techFire * steps)} de bajas que causa tu bando`,
  shield: (level) => `detiene el ${pct(STOPS[level])} de los misiles nucleares`,
  bombs: (level) => `${R.bombsPerWar} por guerra, y cada una elimina el ${pct(R.bombTroops * POWER[level])} de las tropas enemigas del teatro y ${
    decimal(R.bombMorale * POWER[level])} puntos de moral`,
};
const NOTES = {
  shield: `Si detiene el ${pct(R.shieldHolds)} o más, tu campaña sigue después de un ataque nuclear.`,
  bombs: 'Se lanzan en la guerra, desde la estación Aire.',
};

function card(realm, branch, data, icon) {
  const { name, levels } = BRANCHES[branch];
  const { level, next, price, weeks, ready } = project(realm, branch, data);
  const base = mastered(realm.you, data)[branch];
  const steps = levels.map((title, i) => `<li class="${i < level ? 'done' : ready !== null && i === level ? 'doing' : ''}">${title}<small>${STAGES[i]}</small></li>`).join('');
  const absolute = branch === 'shield' || branch === 'bombs';
  const now = !level ? 'Todavía nada.' : level > base || absolute ? `Ahora: ${WORTH[branch](level, level - base)}.`
    : 'Tu país ya lo domina: cuenta en su nivel tecnológico.';
  const short = price > realm.chest;
  const ask = ready !== null ? `<p class="doing">Investigando «${levels[level]}»: listo en ${span((ready - realm.week) / YEAR)}.</p>`
    : !next ? '<p class="doing">Has llegado al nivel máximo.</p>'
      : `<button type="button" id="research-${branch}" data-research="${branch}" ${short ? 'disabled' : ''}>Investigar «${levels[level]}»</button>
        <p class="hint">${dollars(price)} · ${span(weeks / YEAR)} · ${WORTH[branch](next, next - base)}.${short ? ` <strong>Te faltan ${dollars(price - realm.chest)}.</strong>` : ''}</p>`;
  return `<h3 class="branch"><img src="${icon(ICONS[branch])}" width="30" height="24" alt="">${name}</h3>
    <ol class="levels">${steps}</ol><p>${now}${NOTES[branch] ? ` ${NOTES[branch]}` : ''}</p>${ask}`;
}

/** The page of the government with the seven branches; icon(name) gives the address of a picture. */
export const labPage = (realm, data, icon) => `<h3>Investigación</h3>
  <dl class="rows"><div class="total"><dt>En caja</dt><dd>${dollars(realm.chest)}</dd></div></dl>
  <p class="hint">Cada programa se paga entero al empezar. Los precios salen de programas reales, ajustados a lo que cuestan las cosas en tu país. Lo «futurista» no existe: su precio y su efecto son reglas del juego. La tecnología multiplica las fuerzas que tienes: si son pocas, te rinde más comprar armas.</p>
  ${NAMES.map((branch) => card(realm, branch, data, icon)).join('')}`;
