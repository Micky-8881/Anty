// The two sides, their figures with sources, the diplomacy panel and warnings.
import { coalitions } from '../engine/diplomacy.js';
import { forcePool, medianSpendPerSoldier } from '../engine/forces.js';
import { METRICS, figure, num, escapeHtml, withNames, NO_DATA } from './format.js';

const fighting = (side) => side.members.filter((m) => m.role !== 'socio');
const nameChip = (country) => `<span class="chip"><span aria-hidden="true">${country.flag}</span> ${
  escapeHtml(country.name)}</span>`;

const HEADLINE = [
  { label: 'Soldados activos', keys: ['active'] },
  { label: 'Tanques', keys: ['tanks'] },
  { label: 'Aviones de combate', keys: ['aircraft'] },
  { label: 'Buques y submarinos', keys: ['carriers', 'destroyers', 'frigates', 'corvettes', 'cruisers',
    'amphib', 'subsNuclear', 'subsConv'] },
  { label: 'Ojivas nucleares', keys: ['nukes'] },
];

// Sum over several countries; `partial` when one of them has no figure.
function total(countries, keys) {
  let sum = null;
  let partial = false;
  for (const country of countries) {
    for (const key of keys) {
      if (country[key] === null || country[key] === undefined) partial = true;
      else sum = (sum ?? 0) + country[key];
    }
  }
  return { sum, partial: partial && sum !== null };
}

const shown = ({ sum, partial }, key) => (sum === null ? NO_DATA : `${partial ? '≥ ' : ''}${figure(key, sum)}`);

export function renderSide(element, war, side, { byId, you }) {
  const members = war.sides[side].members;
  const principal = byId[members[0].id];
  const coalition = fighting(war.sides[side]).map((m) => byId[m.id]);
  const rows = HEADLINE.map(({ label, keys }) => `<div><dt>${label}</dt><dd>${
    shown(total(coalition, keys), keys[0])}</dd></div>`).join('');

  const groups = new Map();
  for (const member of members.slice(1)) {
    const title = `${member.role === 'socio' ? 'Apoya con material' : 'Entra'} · ${member.via}`;
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(byId[member.id]);
  }
  const allies = [...groups].map(([title, list]) => `<li><small>${escapeHtml(title)}</small><div class="chips">${
    list.map(nameChip).join('')}</div></li>`).join('');

  element.innerHTML = `
    <h2>${side === 'attacker' ? 'Atacante' : 'Defensor'}${you ? ' <span class="you">tú</span>' : ''}</h2>
    <p class="principal"><span aria-hidden="true">${principal.flag}</span> ${escapeHtml(principal.name)}</p>
    <p class="coalition-note">${coalition.length > 1 ? `Cifras sumadas de ${coalition.length} países que combaten` : 'Cifras propias: sin aliados en combate'}</p>
    <dl class="headline">${rows}</dl>
    <ul class="allies">${allies}</ul>`;
}

/** Figure-by-figure comparison. scope: 'principal' | 'coalition'. */
export function renderCompare(element, war, { byId, sources, scope }) {
  const lists = ['attacker', 'defender'].map((side) => (scope === 'coalition'
    ? fighting(war.sides[side]) : war.sides[side].members.slice(0, 1)).map((m) => byId[m.id]));
  const [left, right] = lists;
  const old = (countries, key) => countries.some((c) => sources[c.src[key]]?.year <= 2020);

  const rows = METRICS.map(({ key, label }) => {
    const a = total(left, [key]);
    const d = total(right, [key]);
    const top = Math.max(a.sum ?? 0, d.sum ?? 0) || 1;
    const cell = (value, countries, side) => {
      const mark = old(countries, key) ? '<sup>†</sup>' : '';
      const bar = `<span class="bar" style="width:${Math.round((100 * (value.sum ?? 0)) / top)}%"></span>`;
      const button = `<button type="button" class="cell" data-side="${side}" data-key="${key}">${
        shown(value, key)}${mark}</button>`;
      return `<td class="${side}">${side === 'attacker' ? button + bar : bar + button}</td>`;
    };
    return `<tr>${cell(a, left, 'attacker')}<th scope="row">${label}</th>${cell(d, right, 'defender')}</tr>`;
  }).join('');

  const heading = (countries) => countries.length > 1
    ? `${escapeHtml(countries[0].name)} y ${countries.length - 1} más` : escapeHtml(countries[0].name);
  element.innerHTML = `
    <div class="section-head">
      <h2>Cifra por cifra</h2>
      <div class="segmented small" role="group" aria-label="Qué comparar">
        <button type="button" data-scope="principal" aria-pressed="${scope === 'principal'}">Los dos países</button>
        <button type="button" data-scope="coalition" aria-pressed="${scope === 'coalition'}">Con sus aliados</button>
      </div>
    </div>
    <table class="butterfly">
      <thead><tr><th class="attacker">${heading(left)}</th><th></th><th class="defender">${heading(right)}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="source-line" id="source-line" aria-live="polite">Toca una cifra para ver su fuente. † cifra de 2020 o anterior.</p>`;

  element.querySelectorAll('.cell').forEach((button) => button.addEventListener('click', () => {
    const countries = button.dataset.side === 'attacker' ? left : right;
    const { key } = button.dataset;
    const label = METRICS.find((m) => m.key === key).label;
    const bySource = new Map();
    for (const country of countries) {
      const id = country.src[key] ?? null;
      if (!bySource.has(id)) bySource.set(id, []);
      bySource.get(id).push(country.name);
    }
    const parts = [...bySource].map(([id, names]) => {
      const who = names.length > 3 ? `${names.length} países` : names.join(', ');
      if (!id) return `${who}: sin dato`;
      const source = sources[id];
      return `${who}: <a href="${source.url}" target="_blank" rel="noopener">${escapeHtml(source.name)}</a> (${source.year})`;
    });
    element.querySelector('#source-line').innerHTML = `${escapeHtml(label)}. ${parts.join('; ')}.`;
  }));
}

/**
 * Who could join, with the player's say: keep an ally out, or decide an
 * ambiguous one. setup = { attacker, defender, choices }.
 */
export function renderDiplomacy(element, setup, war, { byId, treaties }) {
  const { attacker, defender, choices } = setup;
  const open = coalitions({ attacker, defender }, treaties).ambiguous;
  const allYes = Object.fromEntries(open.map((a) => [a.id, 'si']));
  const lineup = coalitions({ attacker, defender, choices: { ambiguous: allYes } }, treaties);
  const out = new Set(choices.excluded);
  const isAmbiguous = new Set(open.map((a) => a.id));

  const allyRow = (entry, sideName) => {
    const country = byId[entry.id];
    return `<li><label><input type="checkbox" id="ally-${entry.id}" data-ally="${entry.id}" ${
      out.has(entry.id) ? '' : 'checked'}> ${nameChip(country)}</label><small>${sideName} · ${
      escapeHtml(entry.via)}</small></li>`;
  };
  const allies = [
    ...lineup.defenders.filter((e) => e.role === 'aliado' && !isAmbiguous.has(e.id))
      .map((e) => allyRow(e, 'con el defensor')),
    ...lineup.attackers.filter((e) => e.role === 'aliado').map((e) => allyRow(e, 'con el atacante')),
  ];

  const maybes = open.map((entry) => {
    const value = choices.ambiguous[entry.id] ?? 'azar';
    const option = (v, label) => `<option value="${v}" ${v === value ? 'selected' : ''}>${label}</option>`;
    return `<li><label for="amb-${entry.id}">${nameChip(byId[entry.id])}</label>
      <select id="amb-${entry.id}" data-ambiguous="${entry.id}">
        ${option('azar', 'Al azar')}${option('si', 'Entra')}${option('no', 'No entra')}
      </select>
      <small>${escapeHtml(entry.via)}${entry.note ? `. ${escapeHtml(entry.note)}` : ''}</small></li>`;
  });

  const notes = war.sides.attacker.members.concat(war.sides.defender.members)
    .map((m) => m.via).filter(Boolean);
  const treatyNotes = [...new Set(notes)]
    .map((via) => treaties.find((t) => t.name === via))
    .filter((t) => t?.note)
    .map((t) => `<li>${escapeHtml(t.name)}: ${escapeHtml(t.note)}</li>`);
  const why = lineup.notes.map((n) => `<li>${escapeHtml(withNames(n, byId))}</li>`);

  element.innerHTML = `
    <h2>Diplomacia</h2>
    ${allies.length || maybes.length ? '<p class="hint">Cambiar esto vuelve la guerra a la semana 0.</p>' : ''}
    ${allies.length ? `<h3>Entran por tratado</h3><ul class="toggles">${allies.join('')}</ul>` : ''}
    ${maybes.length ? `<h3>Podrían entrar</h3><ul class="toggles">${maybes.join('')}</ul>` : ''}
    ${!allies.length && !maybes.length ? '<p>Ningún tratado obliga a otro país a combatir en esta guerra.</p>' : ''}
    ${why.length || treatyNotes.length ? `<ul class="notes">${why.join('')}${treatyNotes.join('')}</ul>` : ''}`;
}

export function renderWarnings(element, war, { byId, countries, context }) {
  const median = medianSpendPerSoldier(countries);
  const messages = [];
  const attacker = fighting(war.sides.attacker).map((m) => m.id);
  const defender = fighting(war.sides.defender).map((m) => m.id);
  for (const id of [war.attacker, war.defender]) {
    if (forcePool(byId[id], median).known < 0.6) {
      messages.push(`Hay pocos datos militares de ${escapeHtml(byId[id].name)}: el resultado es poco fiable.`);
    }
  }
  for (const id of [...attacker, ...defender]) {
    if (context.warnings[id]) messages.push(`${escapeHtml(byId[id].name)}. ${escapeHtml(context.warnings[id])}`);
  }
  for (const { sides: [one, two], note, url } of context.ongoing) {
    const meet = (a, b) => a.includes(war.attacker) && b.includes(war.defender);
    if (meet(one, two) || meet(two, one)) {
      messages.push(`${escapeHtml(note)} <a href="${url}" target="_blank" rel="noopener">Más</a>`);
    }
  }
  element.innerHTML = [...new Set(messages)].map((m) => `<p>${m}</p>`).join('');
}

export function headlineLosses(losses) {
  return [['Soldados', losses.soldiers], ['Tanques', losses.tanks], ['Aviones', losses.aircraft],
    ['Buques', losses.ships]].map(([label, value]) => ({ label, value: num(value) }));
}
