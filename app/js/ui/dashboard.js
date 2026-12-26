// What the map carries on top: how the war stands, the report of the week, what
// its icons mean and how it ended.
import { SIDES, military } from '../engine/roster.js';
import { dead, population } from '../engine/tally.js';
import { briefing, epilogue } from './briefing.js';
import { LOSSES, big, escapeHtml, num, withNames } from './format.js';
import { rebuildHtml } from './report.js';
import { settlement } from './settlement.js';
import { TELLING, UNITS } from './units.js';

// The word that opens each line of the report.
const LEADS = { strike: 'Primer golpe', bomb: 'Bomba', missile: 'Misiles', civil: 'Civiles', start: 'Inicio', allies: 'Alianzas', support: 'Apoyo', nuclear: 'Nuclear',
  hotline: 'Teléfono rojo', land: 'Tierra', muster: 'Movilización', blockade: 'Bloqueo',
  diplomacy: 'Diplomacia', air: 'Aire', sea: 'Mar', morale: 'Moral', arrival: 'Refuerzos', quiet: 'Frente' };

/** What happened in the week, or how the war starts. */
export function renderNews(root, war, byId) {
  root.innerHTML = `<h2>${war.week ? `Parte de la semana ${war.week}` : 'Cómo empieza'}</h2>
    ${briefing(war).map(({ branch, text }) => `<p class="line-${branch}"><b>${LEADS[branch]}.</b> ${escapeHtml(withNames(text, byId))}</p>`).join('')}`;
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
  [['stealth', 'sixth', 'seventh', 'eighth', 'heavy', 'light', 'delta', 'attack', 'bomber', 'wing'], 'aircraft', 'Cada caza, avión de ataque o bombardero', ['avión de combate', 'aviones de combate']],
  [['destroyer', 'frigate', 'amphib', 'sub'], 'ships', 'Cada buque o submarino', ['buque', 'buques']],
  [['cargo', 'tank', 'truck'], 'soldiers', 'Cada icono de tropas', ['soldado', 'soldados']],
];

/** What the icons and the colours of the map mean; `usa` when the bases of the United States are on it, `deal` the land that changes hands, `lands` when a campaign holds some. */
export function renderLegend(root, scene, { icon, usa, deal = null, lands = false, factories = false }) {
  const shapes = present(scene);
  const worth = WORTH.filter(([some]) => some.some((shape) => shapes.includes(shape)))
    .map(([, unit, what, [one, many]]) => `<li>${what} = ${num(scene.unit[unit])} ${scene.unit[unit] === 1 ? one : many}</li>`);
  root.innerHTML = `<h2>Leyenda</h2>
    <ul class="shapes">${shapes.map((shape) => `<li><img src="${icon(shape)}" width="30" height="24" alt="">${UNITS[shape][1]}</li>`).join('')}</ul>
    <ul class="worth" id="map-units">${worth.join('')}</ul>
    <ul class="colours">
      <li><i class="attacker"></i>Bando atacante</li><li><i class="defender"></i>Bando defensor</li>
      <li><i class="support"></i>Borde a trazos: solo envía material</li>
      ${scene.occupied.share[1] >= 0.005 && deal?.stage !== 'signed' ? `<li><i class="held"></i>Zona ocupada${deal?.stage === 'held' ? ', sin tratado' : ''}</li>` : ''}
      ${lands ? '<li><i class="ceded"></i>Tierra conquistada</li>' : ''}
      ${deal && deal.stage !== 'held' ? `<li><i class="ceded ${deal.side}"></i>Tierra que ${deal.stage === 'signed' ? 'cambia' : 'cambiaría'} de país</li>` : ''}
      ${scene.roads.length ? '<li><i class="road"></i>Columna hacia el frente</li>' : ''}
      ${scene.subs.some((sub) => sub.contact === undefined) ? '<li><i class="sonar"></i>Submarino que solo ve su bando</li>' : ''}
      <li><img src="${icon('post-chief')}" width="30" height="24" alt="">Puesto de mando</li>
      <li><img src="${icon('runway')}" width="30" height="24" alt="">Base aérea en uso</li>
      ${factories ? `<li><img src="${icon('factory')}" width="30" height="24" alt="">Fábricas: las viejas echan humo</li>` : ''}
      ${usa ? '<li id="legend-usa"><i class="base"></i>Bases de EE. UU.</li>' : ''}
      <li><i class="fire"></i>Bajas de la semana</li>
    </ul>`;
}

/** How a war that is over ended, and what it cost; `again` is what its first button says. */
export function renderEnding(root, war, byId, { again }) {
  const { headline, why, turning, cost, study, shield, reached } = epilogue(war);
  const peace = settlement(war, byId);
  const wait = war.over.result === 'nuclear' ? '' : rebuildHtml(war, byId, { few: true });
  const say = (text) => escapeHtml(withNames(text, byId));
  const name = (side) => `<span aria-hidden="true">${byId[war[side]].flag}</span> ${escapeHtml(byId[war[side]].name)}`;
  const bled = SIDES.some((side) => LOSSES.some(([key]) => cost[side][key] >= 0.5));
  const winner = { agresor: ['attacker'], defensor: ['defender'] }[war.over.result] ?? SIDES;
  const line = (label, figures, small = '') => `<tr${small}><th scope="row">${label}</th>${figures.map((text) => `<td>${text}</td>`).join('')}</tr>`;
  const killed = SIDES.map((side) => dead(cost[side]));
  const estimate = (kind) => line('de ellos, muertos', killed.map((n) => `≈\u00a0${num(n[kind])}`), ' class="part"');
  const { displaced } = population(war);
  const table = () => `<table class="toll"><thead><tr><th>Bajas</th><th class="attacker">Con ${name('attacker')}</th><th class="defender">Con ${name('defender')}</th></tr></thead>
      <tbody>${LOSSES.map(([key, label]) => line(label, SIDES.map((side) => num(key === 'troops' ? military(cost[side]) : cost[side][key])))
        + (key === 'troops' || key === 'civilians' ? estimate(key) : '')).join('')}
      ${displaced >= 1 ? line('Desplazados', ['—', big(displaced)]) : ''}</tbody></table>`;
  root.innerHTML = `<header class="verdict ${winner.length > 1 ? 'even' : winner[0]}">
      <span class="flags" aria-hidden="true">${winner.map((side) => byId[war[side]].flag).join(' ')}</span>
      <div><small>${war.week ? `Fin de la guerra · semana ${war.week}` : 'No hay guerra'}</small><h2>${say(headline)}</h2></div></header>
    <p>${say(why)}</p>
    ${peace ? `<div class="settled ${peace.kind}"><h3>${peace.title}</h3><p>${say(peace.text)}</p></div>` : ''}
    ${reached ? `<p class="study">${say(reached)}</p>` : ''}
    ${shield ? `<p class="study">${say(shield.text)} <a href="${shield.url}" target="_blank" rel="noopener">Fuente</a></p>` : ''}
    ${study ? `<p class="study">${escapeHtml(study.text)} <a href="${study.url}" target="_blank" rel="noopener">Ver el estudio</a></p>` : ''}
    ${turning.length ? `<h3>Lo que cambió la guerra</h3><ol class="turning">${turning.map(({ week, text }) => (
    `<li><span>${week ? `Semana ${week}` : 'Al empezar'}</span>${say(text)}</li>`)).join('')}</ol>` : ''}
    ${bled ? table() : ''}
    ${wait ? `<h3>Cuánto tardaría en reponer lo perdido</h3>${wait}` : ''}
    <div class="actions"><button type="button" class="go" data-end="again">${again}</button>
      ${bled ? '<button type="button" data-end="losses">Ver las bajas</button>' : ''}
      ${reached ? '<button type="button" data-end="attack">Ver el ataque</button>' : ''}
      <button type="button" data-end="map">${peace?.kind === 'signed' ? 'Ver la frontera nueva' : 'Ver el mapa'}</button></div>`;
}
