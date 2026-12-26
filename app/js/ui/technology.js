// How advanced each country is and what it makes with it: the figures it
// publishes, what they change in the war and its weapons, by name.
import { R } from '../engine/params.js';
import { KINDS, techFactor, techLevels } from '../engine/technology.js';
import { fighting } from '../engine/roster.js';
import { NO_DATA, big, decimal, escapeHtml, num, pct } from './format.js';

const MAKES = [['aircraft', 'Aviones de combate'], ['tanks', 'Tanques'], ['ship', 'Buques'], ['submarine', 'Submarinos'],
  ['missile', 'Misiles'], ['defence', 'Defensa aérea'], ['drone', 'Drones'], ['space', 'Cohetes al espacio'],
  ['stealth', 'Cazas de quinta generación'], ['bomber', 'Bombarderos estratégicos'], ['nuclearSub', 'Submarinos nucleares'],
  ['hypersonic', 'Misiles hipersónicos'], ['satnav', 'Navegación por satélite']];
const MODERN = ['stealth', 'sixth', 'seventh', 'eighth'];
const SIDES = ['attacker', 'defender'];
const link = (url, name) => `<a href="${url}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`;

const FIGURES = [
  { key: 'rd', label: 'Investigación y desarrollo, del PIB', say: (x) => `${decimal(x)}\u00a0%` },
  { key: 'patents', label: 'Patentes pedidas al año', say: num },
  { key: 'hitech', label: 'Exportaciones de alta tecnología (US$ al año)', say: big },
];

/** The panel for a country of each side: [attacker's, defender's] as ISO3. */
export function technologyHtml(ids, { byId, data }) {
  const rows = ids.map((id) => data.tech?.[id] ?? {});
  const line = (label, cells) => `<tr><td class="attacker">${cells[0]}</td><th scope="row">${label}</th><td class="defender">${cells[1]}</td></tr>`;
  const levels = rows.map((row, i) => techLevels(row, data.industry[ids[i]]?.makes));
  const index = rows.map((row, i) => {
    const { index: level } = levels[i];
    if (level === null) return NO_DATA;
    return `<strong class="level">${Math.round(100 * level)}</strong><span class="bar" style="width:${Math.round(100 * level)}%"></span>`
      + `<small>${effect(techFactor(row, data.industry[ids[i]]?.makes))}</small>`;
  });
  const civil = levels.map((level) => (level.civil === null ? NO_DATA : `<strong>${Math.round(100 * level.civil)}</strong>`));
  const arms = levels.map((level) => `<strong>${Math.round(level.arms * KINDS.length)} de ${KINDS.length}</strong>`);
  const figures = FIGURES.map(({ key, label, say }) => line(label, rows.map((row) => (
    row[key] ? `<strong>${say(row[key][0])}</strong><small>${row[key][1]}</small>` : NO_DATA))));
  const stealth = ids.map((id) => {
    const { [id]: air } = data.air;
    return air ? `<strong>${num(MODERN.reduce((sum, kind) => sum + (air.kinds[kind] ?? 0), 0))}</strong>` : byId[id].aircraft === 0 ? '<strong>0</strong>' : NO_DATA;
  });
  // What the war industry already knows of its tanks and aircraft goes first.
  const made = ids.map((id) => ({ ...data.industry[id]?.makes, ...data.tech?.[id]?.makes }));
  const known = MAKES.filter(([kind]) => made.some((list) => list[kind]));
  const makes = known.map(([kind, label]) => line(label, made.map(({ [kind]: found }) => (found ? link(found.url, found.model) : '—'))));
  const used = new Set(rows.flatMap((row) => FIGURES.map(({ key }) => row[key]?.[2])).filter(Boolean));
  const notes = ids.map((id) => data.air[id]?.note).filter((note) => note?.kind === 'stealth');

  return `<table class="butterfly tech"><thead><tr><th class="attacker">${flagged(byId[ids[0]])}</th><th></th><th class="defender">${flagged(byId[ids[1]])}</th></tr></thead>
      <tbody>${line('Nivel tecnológico, de 0 a 100', index)}${line('Armamento propio, por tipos', arms)}${line('Ciencia e industria civil, de 0 a 100', civil)}${figures.join('')}${line('Cazas de quinta generación o más en servicio', stealth)}</tbody>
      ${known.length ? `<tbody class="makes"><tr><th colspan="3" scope="colgroup">Lo que fabrica</th></tr>${makes.join('')}</tbody>` : ''}</table>
    ${known.length ? '' : '<p class="hint">No consta que ninguno de los dos fabrique armamento pesado propio.</p>'}
    ${notes.map(({ text, links }) => `<p class="hint">${escapeHtml(text)} ${links.map(([name, url]) => link(url, name)).join(' · ')}</p>`).join('')}
    <p class="source-line">Una raya: no consta en las fuentes. ${[...used].map((src) => link(data.sources[src].url, data.sources[src].name)).join('; ')}.</p>`;
}

const flagged = (country) => `<span aria-hidden="true">${country.flag}</span> ${escapeHtml(country.name)}`;
const effect = (factor) => {
  const change = Math.round(1000 * (factor - 1)) / 10;
  return change ? `${change > 0 ? '+' : '−'}${decimal(Math.abs(change))}\u00a0% de eficacia` : 'sin efecto';
};

/** The panel with a list of countries for each side, those of its coalition that fight. */
export function createTechnology(root, { byId, data }) {
  root.innerHTML = `<h2>Tecnología</h2>
    <p class="hint">Lo que cada país invierte, patenta y fabrica. El nivel cambia hasta un ${pct(R.techEffect / 2)} lo que rinden sus fuerzas: es una regla del modelo.</p>
    <div class="tech-pick">${SIDES.map((side) => `<label class="${side}"><span>${side === 'attacker' ? 'Del atacante' : 'Del defensor'}</span>
      <select id="tech-${side}"></select></label>`).join('')}</div>
    <div id="tech-table"></div>`;
  const pick = SIDES.map((side) => root.querySelector(`#tech-${side}`));
  let war = null;
  const show = () => {
    root.querySelector('#tech-table').innerHTML = technologyHtml(pick.map((select) => select.value), { byId, data });
  };
  root.addEventListener('change', show);
  return {
    render(next) {
      const members = SIDES.map((side) => fighting(next.sides[side]).map((m) => m.id));
      const same = war && SIDES.every((side) => war[side] === next[side]);
      for (const [i, select] of pick.entries()) {
        const chosen = same && members[i].includes(select.value) ? select.value : members[i][0];
        const list = members[i].join();
        if (select.dataset.list !== list) {
          select.replaceChildren(...members[i].map((id) => new Option(`${byId[id].flag} ${byId[id].name}`, id)));
          select.dataset.list = list;
        }
        select.value = chosen;
        select.closest('label').hidden = members[i].length < 2;
      }
      war = next;
      show();
    },
  };
}
