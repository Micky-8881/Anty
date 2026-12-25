// What the map carries on top: how the war stands, the report of the week, what
// its icons mean and how it ended.
import { SIDES } from '../engine/roster.js';
import { briefing, epilogue } from './briefing.js';
import { alert, hold } from './facts.js';
import { escapeHtml, num, pct, pct1, withNames } from './format.js';
import { TELLING, UNITS } from './units.js';

const LEVELS = { off: 'No permitida', none: 'Sin armas', low: 'Baja', high: 'Alta' };
// The word that opens each line of the report.
const LEADS = { start: 'Inicio', allies: 'Alianzas', support: 'Apoyo', nuclear: 'Nuclear', land: 'Tierra', blockade: 'Bloqueo',
  diplomacy: 'Diplomacia', air: 'Aire', sea: 'Mar', morale: 'Moral', arrival: 'Refuerzos', quiet: 'Frente' };
const LOSSES = [['soldiers', 'Soldados'], ['tanks', 'Tanques'], ['aircraft', 'Aviones'], ['ships', 'Buques']];

/** The bar at the top: week, territory, air and sea of the side of the player, nuclear alert. */
export function renderState(root, war, side) {
  const domain = (key, label) => {
    const own = hold(war, side, key);
    if (own === null) return `<div class="hold"><span>${label}</span><small>en calma</small></div>`;
    const attacker = side === 'attacker' ? own : 1 - own;
    return `<div class="hold" id="hold-${key}" role="img" aria-label="${label}: atacante ${pct(attacker)}, defensor ${pct(1 - attacker)}">
      <span>${label} <b>${pct(own)}</b></span>
      <div class="track"><span class="attacker" style="width:${100 * attacker}%"></span><span class="defender" style="width:${100 * (1 - attacker)}%"></span></div></div>`;
  };
  const { level } = alert(war);
  root.innerHTML = `<div class="when"><strong id="week">Semana ${war.week}</strong><small>Ocupado ${pct1(war.control)}</small></div>
    ${domain('air', 'Aire')}${domain('sea', 'Mar')}
    <div class="alert ${level}"><span>Alerta nuclear</span><strong>${LEVELS[level]}</strong></div>`;
}

/** What happened in the week, or how the war starts. */
export function renderNews(root, war, byId) {
  root.innerHTML = `<h2>${war.week ? `Parte de la semana ${war.week}` : 'Cómo empieza'}</h2>
    ${briefing(war).map(({ branch, text }) => `<p><b>${LEADS[branch]}.</b> ${escapeHtml(withNames(text, byId))}</p>`).join('')}`;
}

/** The silhouettes that a scene has on the map, in the order of UNITS. */
export function present(scene) {
  const there = new Set(['air', 'patrols', 'fleets', 'subs', 'convoys', 'troops'].flatMap((list) => scene[list]).map((icon) => icon.shape));
  if (scene.carriers.length) there.add('carrier');
  return Object.keys(UNITS).filter((shape) => there.has(shape));
}

/** Those silhouettes for the bar under the map, with their short names. */
export function renderPresent(root, scene, icon) {
  const rank = (shape) => (TELLING.includes(shape) ? TELLING.indexOf(shape) : TELLING.length);
  root.innerHTML = present(scene).sort((a, b) => rank(a) - rank(b))
    .map((shape) => `<li><img src="${icon(shape)}" width="30" height="24" alt="">${UNITS[shape][2]}</li>`).join('');
}

// What one icon stands for: silhouettes, unit of the scene, how it is said.
const WORTH = [
  [['stealth', 'heavy', 'light', 'delta', 'attack', 'bomber', 'wing'], 'aircraft', 'Cada caza, avión de ataque o bombardero', ['avión de combate', 'aviones de combate']],
  [['destroyer', 'frigate', 'amphib', 'sub'], 'ships', 'Cada buque o submarino', ['buque', 'buques']],
  [['cargo', 'tank', 'truck'], 'soldiers', 'Cada icono de tropas', ['soldado', 'soldados']],
];

/** What the icons and the colours of the map mean; `usa` when the bases of the United States are on it. */
export function renderLegend(root, scene, { icon, usa }) {
  const shapes = present(scene);
  const worth = WORTH.filter(([some]) => some.some((shape) => shapes.includes(shape)))
    .map(([, unit, what, [one, many]]) => `<li>${what} = ${num(scene.unit[unit])} ${scene.unit[unit] === 1 ? one : many}</li>`);
  root.innerHTML = `<h2>Leyenda</h2>
    <ul class="shapes">${shapes.map((shape) => `<li><img src="${icon(shape)}" width="30" height="24" alt="">${UNITS[shape][1]}</li>`).join('')}</ul>
    <ul class="worth" id="map-units">${worth.join('')}</ul>
    <ul class="colours">
      <li><i class="attacker"></i>Bando atacante</li><li><i class="defender"></i>Bando defensor</li>
      <li><i class="support"></i>Borde a trazos: solo envía material</li>
      <li><img src="${icon('post-chief')}" width="30" height="24" alt="">Puesto de mando</li>
      <li><img src="${icon('runway')}" width="30" height="24" alt="">Base aérea en uso</li>
      ${usa ? '<li id="legend-usa"><i class="base"></i>Bases de EE. UU.</li>' : ''}
      <li><i class="fire"></i>Bajas de la semana</li>
    </ul>`;
}

/** How a war that is over ended, and what it cost; `again` is what its first button says. */
export function renderEnding(root, war, byId, { again }) {
  const { headline, why, turning, cost } = epilogue(war);
  const say = (text) => escapeHtml(withNames(text, byId));
  const name = (side) => escapeHtml(byId[war[side]].name);
  const bled = SIDES.some((side) => LOSSES.some(([key]) => cost[side][key] >= 0.5));
  root.innerHTML = `<h2>${say(headline)}</h2>
    <p>${say(why)}</p>
    ${turning.length ? `<h3>Lo que cambió la guerra</h3><ol class="turning">${turning.map(({ week, text }) => (
    `<li><span>${week ? `Semana ${week}` : 'Al empezar'}</span>${say(text)}</li>`)).join('')}</ol>` : ''}
    ${bled ? `<table class="toll"><thead><tr><th>Bajas</th><th class="attacker">Con ${name('attacker')}</th><th class="defender">Con ${name('defender')}</th></tr></thead>
      <tbody>${LOSSES.map(([key, label]) => `<tr><th scope="row">${label}</th><td>${num(cost.attacker[key])}</td><td>${num(cost.defender[key])}</td></tr>`).join('')}</tbody></table>` : ''}
    <div class="actions"><button type="button" class="go" data-end="again">${again}</button>
      ${bled ? '<button type="button" data-end="losses">Ver las bajas</button>' : ''}
      <button type="button" data-end="map">Ver el mapa</button></div>`;
}
