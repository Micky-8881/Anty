// The two sides, their figures with sources, the diplomacy panel and warnings.
import { BLOCS, blocOf, membersOf, treatyOf } from '../engine/blocs.js';
import { CALLED, coalitions } from '../engine/diplomacy.js';
import { forcePool, medianSpendPerSoldier } from '../engine/forces.js';
import { METRICS, figure, escapeHtml, list, pct, withNames, NO_DATA } from './format.js';

const HELP = 'Envían material';
const MANY = 8; // allies of one treaty that are shown without unfolding them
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
    <ul class="joined">${allies}</ul>`;
}

/** Figure-by-figure comparison. scope: 'principal' | 'coalition'; `real`, the countries as the data has them, if a campaign has changed `byId`. */
export function renderCompare(element, war, { byId, real = byId, sources, scope }) {
  const lists = ['attacker', 'defender'].map((side) => (scope === 'coalition'
    ? fighting(war.sides[side]) : war.sides[side].members.slice(0, 1)).map((m) => byId[m.id]));
  const [left, right] = lists;
  const yearOf = (country, key) => country.years[key] ?? sources[country.src[key]]?.year;
  const old = (countries, key) => countries.some((c) => yearOf(c, key) <= 2020);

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
    const changed = countries.filter((c) => c[key] !== real[c.id][key]);
    const bySource = new Map(); // countries whose figure has the same source and year
    for (const country of countries) {
      const source = sources[country.src[key]];
      const year = yearOf(country, key);
      const group = `${country.src[key]} ${year}`;
      if (!bySource.has(group)) bySource.set(group, { source, year, names: [] });
      bySource.get(group).names.push(country.name);
    }
    const parts = [...bySource.values()].map(({ source, year, names }) => {
      const who = names.length > 3 ? `${names.length} países` : names.join(', ');
      if (!source) return `${who}: sin dato`;
      return `${who}: <a href="${source.url}" target="_blank" rel="noopener">${escapeHtml(source.name)}</a> (${year})`;
    });
    const now = changed.length ? ` Tu campaña ha cambiado esta cifra; la real es: ${changed.map((c) => `${escapeHtml(c.name)}, ${figure(key, real[c.id][key])}`).join('; ')}.` : '';
    element.querySelector('#source-line').innerHTML = `${escapeHtml(label)}.${now} ${parts.join('; ')}.`;
  }));
}

/**
 * Who is with whom and by which treaty, with the player's say: keep a country out,
 * decide an ambiguous one, or bring alliances and countries to either side, to
 * fight or to send material alone.
 * setup = { attacker, defender, choices }. In a campaign the lines are `fixed`:
 * each country decides, and the player can only ask once the war is on.
 */
export function renderDiplomacy(element, setup, war, { byId, treaties, fixed = false }) {
  const { attacker, defender, choices } = setup;
  const { joined } = choices;
  const helping = choices.helping ?? { attacker: [], defender: [] };
  const unfolded = new Set([...element.querySelectorAll('details[open]')].map((d) => d.dataset.key));
  const open = coalitions({ attacker, defender, choices: { joined, helping } }, treaties).ambiguous;
  const allYes = Object.fromEntries(open.map((a) => [a.id, 'si']));
  const lineup = coalitions({ attacker, defender, choices: { ambiguous: allYes, joined, helping } }, treaties);
  const out = new Set(choices.excluded);
  const isAmbiguous = new Set(open.map((a) => a.id));
  const bound = Object.fromEntries(['attacker', 'defender'].map((side) => (
    [side, lineup[`${side}s`].filter((e) => e.role !== 'principal' && !isAmbiguous.has(e.id))])));

  const because = (via) => {
    const bloc = BLOCS.find((b) => b.name === via);
    if (bloc) return `<a href="${treatyOf(bloc.id, treaties).url}" target="_blank" rel="noopener">${bloc.name}</a>`;
    const treaty = treaties.find((t) => t.name === via);
    if (!treaty) return escapeHtml(via);
    return `<a href="${treaty.url}" target="_blank" rel="noopener">${escapeHtml(treaty.name)}</a> (${treaty.year})`;
  };
  const toggle = ({ id }) => (fixed ? nameChip(byId[id]) : `<label class="chip"><input type="checkbox" id="ally-${id}" data-ally="${id}" ${
    out.has(id) ? '' : 'checked'}> <span aria-hidden="true">${byId[id].flag}</span> ${escapeHtml(byId[id].name)}</label>`);

  // What can still be brought to a side: whole alliances and countries, also those
  // that are there by treaty, to change how they take part.
  const adding = (side) => {
    const with_ = new Set([attacker, defender, ...joined[side], ...helping[side]]);
    const blocs = BLOCS.filter(({ id }) => !with_.has(id)).map(({ id, name }) => {
      const n = membersOf(id, treaties).filter((m) => m !== setup[side]).length;
      return `<option value="${id}">${name} (${n} países)</option>`;
    });
    const others = Object.values(byId).filter(({ id }) => !with_.has(id)).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    return `<div class="add"><label for="add-${side}">Sumar a este bando</label>
      <div><select id="add-${side}"><option value="">Alianza o país…</option>
        <optgroup label="Alianzas">${blocs.join('')}</optgroup>
        <optgroup label="Países">${others.map(({ id, flag, name }) => `<option value="${id}">${flag} ${escapeHtml(name)}</option>`).join('')}</optgroup></select>
        </div><div><button type="button" data-add="${side}" data-as="joined">Que combata</button>
        <button type="button" data-add="${side}" data-as="helping">Que envíe material</button></div></div>`;
  };
  const drop = (id, name) => `<button type="button" class="drop" data-drop="${id}" aria-label="Quitar ${escapeHtml(name)}">Quitar</button>`;

  // One block for each side: its allies in groups that share a treaty.
  const bloc = (side) => {
    const rest = war.sides[side].members.slice(1)
      .filter((m) => !isAmbiguous.has(m.id) && !bound[side].some((e) => e.id === m.id));
    const groups = new Map();
    const add = (title, entry, html) => {
      const key = `${title}|${entry.via}`;
      if (!groups.has(key)) groups.set(key, { key: `${side}|${key}`, title, via: entry.via, items: [] });
      groups.get(key).items.push(html);
    };
    for (const entry of bound[side]) {
      const helps = entry.role === 'socio';
      if (entry.via === CALLED && fixed) add('Entran por miedo al atacante', entry, nameChip(byId[entry.id]));
      else if (entry.via === CALLED) {
        add(helps ? HELP : 'Los sumaste tú', entry, `<span class="chip called"><span aria-hidden="true">${byId[entry.id].flag}</span> ${
          escapeHtml(byId[entry.id].name)} ${drop(entry.id, byId[entry.id].name)}</span>`);
      } else add(helps ? HELP : 'Entran en la guerra', entry, toggle(entry));
    }
    for (const m of rest) add(m.role === 'socio' ? HELP : 'Aceptaron combatir', m, nameChip(byId[m.id]));
    const principal = byId[war[side]];
    // An alliance that the player brought and of which nobody can come is still there to take out.
    for (const [title, list] of [['Los sumaste tú', joined[side]], [HELP, helping[side]]]) {
      for (const id of list.filter(blocOf)) {
        const { name } = blocOf(id);
        if (![...groups.values()].some(({ via }) => via === name)) groups.set(id, { key: `${side}|${id}`, title, via: name, items: [] });
      }
    }
    const pact = ({ key, title, via, items }) => {
      const bloc = BLOCS.find((b) => b.name === via && (title === HELP ? helping : joined)[side].includes(b.id));
      const chips = `<div class="chips">${items.join('')}</div>`;
      return `<div class="pact"><p>${bloc && title !== HELP ? 'Los sumaste tú' : title}${via === CALLED ? '' : `: ${because(via)}`}${bloc ? ` ${drop(bloc.id, bloc.name)}` : ''}</p>
        ${items.length > MANY ? `<details data-key="${key}" ${unfolded.has(key) ? 'open' : ''}><summary>${items.length} países</summary>${chips}</details>`
    : items.length ? chips : '<p class="muted">Sus miembros ya están en la guerra o en dos bandos.</p>'}</div>`;
    };
    // Who fights, then who else could, and last those that only help.
    const [helpers, fighters] = [true, false].map((only) => [...groups.values()].filter(({ title }) => (title === HELP) === only).map(pact).join(''));
    return `<section class="bloc ${side}"><h4>Con ${escapeHtml(principal.name)}</h4>
      ${fighters || '<p class="muted">Pelea sin aliados.</p>'}
      ${side === 'attacker' && joined.attacker.length ? `<p class="hint">Ningún tratado obliga a atacar: cada país decide. De los 48 que apoyaron la invasión de Irak en 2003, <a href="https://en.wikipedia.org/wiki/Coalition_of_the_willing_(Iraq_War)" target="_blank" rel="noopener">4 enviaron tropas a invadir</a>.</p>` : ''}
      ${fixed ? '' : adding(side)}${helpers}</section>`;
  };

  const inWar = new Set([...war.sides.attacker.members, ...war.sides.defender.members].map((m) => m.id));
  const maybes = open.map((entry) => {
    const value = choices.ambiguous[entry.id] ?? 'azar';
    const option = (v, label) => `<option value="${v}" ${v === value ? 'selected' : ''}>${label}</option>`;
    return `<li>${fixed ? nameChip(byId[entry.id]) : `<label for="amb-${entry.id}">${nameChip(byId[entry.id])}</label>
      <select id="amb-${entry.id}" data-ambiguous="${entry.id}">
        ${option('azar', 'Al azar')}${option('si', 'Entra')}${option('no', 'No entra')}
      </select>`}
      <small>En esta guerra ${inWar.has(entry.id) ? 'entra' : 'no entra'}. ${because(entry.via)}${
      entry.note ? `. ${escapeHtml(entry.note)}` : ''}</small></li>`;
  });

  const notes = [...new Set(war.sides.attacker.members.concat(war.sides.defender.members).map((m) => m.via))]
    .map((via) => treaties.find((t) => t.name === via))
    .filter((t) => t?.note)
    .map((t) => `<li>${escapeHtml(t.name)}: ${escapeHtml(t.note)}</li>`);
  const why = lineup.notes.map((n) => `<li>${escapeHtml(withNames(n, byId))}</li>`);

  element.innerHTML = `
    <h3>Quién está con quién</h3>
    <p class="hint">${fixed ? 'En una campaña cada país decide por su cuenta. Con la guerra en marcha puedes pedir ayuda a otros.' : war.week ? 'Quitar o sumar un país aquí vuelve la guerra a la semana 0.' : 'Elige qué países apoyan a cada bando: unos combaten y otros solo envían material. Los que ya tienen un tratado están puestos; puedes quitarlos.'}</p>
    ${bloc('attacker')}${bloc('defender')}
    ${maybes.length ? `<h4>Podrían entrar</h4><ul class="toggles">${maybes.join('')}</ul>` : ''}
    ${why.length ? `<h4>Por qué no entran otros</h4><ul class="notes">${why.join('')}</ul>` : ''}
    ${notes.length ? `<h4>Sobre estos tratados</h4><ul class="notes">${notes.join('')}</ul>` : ''}`;
}

export function renderWarnings(element, war, { byId, countries, context }) {
  const median = medianSpendPerSoldier(countries);
  const names = (ids) => escapeHtml(list(ids.map((id) => byId[id].name)));
  const messages = [];
  const vague = [war.attacker, war.defender].filter((id) => forcePool(byId[id], median).known < 0.6);
  if (vague.length) messages.push(`Hay pocos datos militares de ${names(vague)}: el resultado es poco fiable.`);
  const warned = Object.values(war.sides).flatMap(fighting).map((m) => m.id).filter((id) => context.warnings[id]);
  for (const text of new Set(warned.map((id) => context.warnings[id]))) {
    messages.push(`${names(warned.filter((id) => context.warnings[id] === text))}. ${escapeHtml(text)}`);
  }
  for (const { sides: [one, two], note, url, front } of context.ongoing) {
    const meet = (a, b) => a.includes(war.attacker) && b.includes(war.defender);
    if (meet(one, two) || meet(two, one)) {
      const today = war.front && front ? ` La partida empieza con el frente de hoy: ${names([war.attacker])} ocupa cerca del ${
        pct(front.occupied)} de ${names([war.defender])}. <a href="${front.url}" target="_blank" rel="noopener">Fuente</a>` : '';
      messages.push(`${escapeHtml(note)} <a href="${url}" target="_blank" rel="noopener">Más</a>${today}`);
    }
  }
  element.innerHTML = messages.map((m) => `<p>${m}</p>`).join('');
}
