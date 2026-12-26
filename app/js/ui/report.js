// What the war costs each country and what its factories can put back.
import { depth, replacement, shellWeeks, surge, weeklyOutput } from '../engine/industry.js';
import { PARAMS } from '../engine/params.js';
import { casualties, dead, population, weekly } from '../engine/tally.js';
import { smallMultiples } from './charts.js';
import { LOSSES, num, decimal, big, pct, pct1, exact, span, escapeHtml, NO_DATA } from './format.js';

// How the losses of each kind are told in a chart.
const TOLD = { troops: 'Bajas militares', civilians: 'Civiles muertos o heridos', tanks: 'Tanques perdidos', aircraft: 'Aviones perdidos',
  ships: 'Buques perdidos' };
const MAKES = [['tanks', 'Tanques'], ['aircraft', 'Aviones'], ['ships', 'Buques'], ['shells', 'Obuses (miles)']];
const SHIP_NAMES = { carriers: 'portaaviones', amphib: 'de asalto anfibio', cruisers: 'cruceros', destroyers: 'destructores',
  frigates: 'fragatas', corvettes: 'corbetas', subsNuclear: 'submarinos nucleares', subsConv: 'submarinos convencionales',
  subsBallistic: 'submarinos con misiles nucleares' };
const MOST_CHARTS = 6;
const FEW = 6; // countries of a side shown before asking for all of them
const SIDES = ['attacker', 'defender'];
const YEAR = 52;

const some = (row) => LOSSES.some(([key]) => row[key] > 0);
const amount = (x) => (x >= 100 || Number.isInteger(x) ? num(x) : x < 0.05 ? '0' : decimal(x));
// An estimate, without more figures than it deserves.
const rough = (x) => `≈\u00a0${amount(Number(x.toPrecision(2)))}`;

const sumOf = (rows, kind) => rows.reduce((sum, row) => sum + row[kind], 0);
const named = (country) => `<span aria-hidden="true">${country.flag}</span> ${escapeHtml(country.name)}`;

/** Where the troops of each side fell, and how many of them are thought dead. */
export function branchesHtml(war, byId) {
  const tally = casualties(war);
  const rows = SIDES.map((side) => {
    const [soldiers, sailors, airmen] = ['soldiers', 'sailors', 'airmen'].map((kind) => sumOf(tally[side], kind));
    const allies = tally[side].length > 1 ? ' y aliados' : '';
    return `<tbody class="${side}"><tr><th scope="row">${named(byId[war[side]])}${allies}</th>${
      [soldiers, sailors, airmen].map((n) => `<td>${num(n)}</td>`).join('')}<td>≈\u00a0${num(dead({ soldiers, sailors, airmen }).troops)}</td></tr></tbody>`;
  }).join('');
  return `<table class="by-country"><thead><tr><th>Militares</th><th>Tierra</th><th>Mar</th><th>Aire</th><th>Muertos</th></tr></thead>${rows}</table>`;
}

/** What the war does to the people of the country attacked. */
export function peopleHtml(war, byId) {
  const { pop, occupied, displaced } = population(war);
  const own = casualties(war).defender.find((row) => row.id === war.defender);
  const part = (n) => (pop > 0 ? n / pop : 0);
  const share = (n) => (part(n) > 0 && part(n) < 0.095 ? pct1(part(n)) : pct(part(n)));
  const meter = (label, n, note = '') => `<div class="meter"><div class="meter-label"><span>${label}</span><strong>${share(n)}${
    n >= 1 ? ` · ${big(n)}` : ''}</strong></div>
    <div class="track" role="img" aria-label="${label}: ${share(n)} de la población"><span class="people" style="width:${100 * part(n)}%"></span></div>${note}</div>`;
  return `<p>${named(byId[war.defender])}, ${big(pop)} ${pop >= 1e6 ? 'de ' : ''}habitantes.</p>
    ${meter('Bajo ocupación', occupied)}${meter('Desplazados', displaced)}
    <dl class="rows"><div><dt>Civiles muertos o heridos</dt><dd>${num(own.civilians)}</dd></div>
      <div><dt>De ellos, muertos (estimación)</dt><dd>≈\u00a0${num(dead(own).civilians)}</dd></div></dl>
    <p class="hint">Estimaciones del modelo, ajustadas a lo que la ONU registró en Ucrania en 2025.</p>`;
}

// A part of the world, with the decimals of a small one: 0,04 %.
const share = (percent) => `${exact(percent)}\u00a0%`;
const REBUILT = MAKES.filter(([key]) => key !== 'shells');

// How long a country needs to have again what it lost of a kind.
function rebuilt({ lost, built, years }) {
  if (lost < 0.5) return '<td>—</td>';
  const time = years === null ? NO_DATA : years === Infinity ? 'no los fabrica' : years === 0 ? 'ya los repuso' : span(years);
  return `<td><strong>${time}</strong><small>perdió ${num(lost)}</small><small>hizo ${amount(built)}</small></td>`;
}

/**
 * How long each country needs to have again what it has lost, or '' if there is
 * nothing to replace yet. With `few`, only the two countries the war is about.
 */
export function rebuildHtml(war, byId, { few = false } = {}) {
  const bodies = SIDES.map((side) => {
    const [first, ...allies] = war.sides[side].members.filter((m) => m.role !== 'socio');
    const rows = [first, ...few ? [] : allies.sort((a, b) => b.toll.aircraft - a.toll.aircraft || b.toll.ships - a.toll.ships)]
      .map((member) => ({ id: member.id, parts: REBUILT.map(([key]) => replacement(war, side, member)[key]) }))
      .filter(({ parts }) => parts.some(({ lost }) => lost >= 0.5))
      .slice(0, FEW);
    return rows.length ? `<tbody class="${side}">${rows.map(({ id, parts }) => (
      `<tr><th scope="row">${named(byId[id])}</th>${parts.map(rebuilt).join('')}</tr>`)).join('')}</tbody>` : '';
  }).join('');
  if (!bodies) return '';
  return `<div class="scroll"><table class="by-country rebuild"><thead><tr><th>País</th>${
    REBUILT.map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead>${bodies}</table></div>
    <p class="hint">Tiempo para volver a tener lo perdido al ritmo de fabricación ${war.over ? 'del final de la guerra' : 'de esta semana'}. Cuenta unidades: no distingue un portaaviones de una corbeta.</p>`;
}

/** One element for the losses and one for the industry; data = { industry, sources, countries }. */
export function createReport(toll, factories, { byId, data }) {
  toll.innerHTML = `
    <h2>Bajas por país</h2>
    <p class="hint">Militares y civiles muertos o heridos, y material perdido.</p>
    <div id="casualties"></div>
    <div id="branches"></div>
    <h3>Población civil</h3>
    <div id="people"></div>
    <div id="weekly" hidden>
      <div class="section-head"><h3>Bajas por semana</h3>
        <div class="segmented small" role="group" aria-label="Qué contar">${LOSSES.map(([key, label]) => (
    `<button type="button" data-kind="${key}">${label}</button>`)).join('')}</div></div>
      <div id="weekly-charts" class="chart"></div>
      <details class="table-view"><summary>Ver las semanas en una tabla</summary><div id="weekly-table"></div></details>
    </div>`;
  factories.innerHTML = `
    <h2>Industria</h2>
    <p class="hint">Lo que cada país fabrica al año y, debajo, lo que ya sumó en esta guerra. Toca una cifra para ver de dónde sale. ≈\u00a0regla del modelo, no un dato.</p>
    <div id="industry"></div>
    <p class="source-line" id="industry-source" aria-live="polite"></p>
    <div id="rebuild"></div>
    <h3>Reserva de obuses</h3>
    <div id="shells"></div>`;
  const $ = (selector) => toll.querySelector(selector) ?? factories.querySelector(selector);
  const flagged = (id) => `<span aria-hidden="true">${byId[id].flag}</span> ${escapeHtml(byId[id].name)}`;
  const link = (source) => `<a href="${source.url}" target="_blank" rel="noopener">${escapeHtml(source.name)}</a>`;
  let war = null;
  let kind = 'troops';
  // Tables that show every country of a side: 'casualties attacker', …
  const whole = new Set();

  $('#weekly').addEventListener('click', (event) => {
    const chosen = event.target.closest('[data-kind]')?.dataset.kind;
    if (!chosen) return;
    kind = chosen;
    renderWeekly(casualties(war));
  });
  for (const root of [toll, factories]) {
    root.addEventListener('click', (event) => {
      const { more, country, kind: made } = event.target.closest('button')?.dataset ?? {};
      if (more) {
        if (!whole.delete(more)) whole.add(more);
        renderCasualties(casualties(war));
        renderIndustry();
        $(`[data-more="${more}"]`).focus();
      } else if (country) explain(country, made);
    });
  }

  // The rows of a side that fit at first, and the button that shows or hides the rest.
  function fold(table, side, rows, shown) {
    const key = `${table} ${side}`;
    const open = whole.has(key);
    return [open ? rows : shown, rows.length === shown.length ? '' : `<tr><td colspan="${1 + (table === 'industry' ? MAKES : LOSSES).length}">
      <button type="button" data-more="${key}">${open ? 'Ver menos' : `Ver los ${rows.length} países de este bando`}</button></td></tr>`];
  }

  function renderCasualties(tally) {
    if (!SIDES.some((side) => tally[side].some(some))) {
      $('#branches').innerHTML = '';
      $('#casualties').innerHTML = `<p class="muted">${war.over ? 'La guerra terminó sin bajas.'
        : 'Todavía no hay bajas. Pulsa ▶ en el mapa o avanza una semana.'}</p>`;
      return;
    }
    const cells = (row) => LOSSES.map(([key]) => `<td class="${key}">${num(row[key])}</td>`).join('');
    const body = SIDES.map((side) => {
      const rows = tally[side];
      const [seen, more] = fold('casualties', side, rows, rows.filter((row, i) => i === 0 || some(row)).slice(0, FEW));
      const total = Object.fromEntries(LOSSES.map(([key]) => [key, sumOf(rows, key)]));
      return `<tbody class="${side}">
        ${rows.length > 1 ? `<tr class="total"><th scope="row">Bando ${side === 'attacker' ? 'atacante' : 'defensor'}</th>${cells(total)}</tr>` : ''}
        ${seen.map((row) => `<tr><th scope="row">${flagged(row.id)}</th>${cells(row)}</tr>`).join('')}${more}
      </tbody>`;
    }).join('');
    $('#casualties').innerHTML = `<div class="scroll"><table class="by-country"><thead><tr><th>País</th>${
      LOSSES.map(([key, label]) => `<th class="${key}">${label}</th>`).join('')}</tr></thead>${body}</table></div>`;
    $('#branches').innerHTML = branchesHtml(war, byId);
  }

  function renderWeekly(tally) {
    const rows = SIDES.flatMap((side) => tally[side].map((row) => ({ ...row, side })));
    const lost = rows.filter(some);
    $('#weekly').hidden = !lost.length || war.history.length < 2;
    if ($('#weekly').hidden) return;
    for (const button of toll.querySelectorAll('#weekly [data-kind]')) {
      button.setAttribute('aria-pressed', button.dataset.kind === kind);
    }
    const hit = rows.filter((row) => row[kind] > 0).sort((a, b) => b[kind] - a[kind]);
    const [, label] = LOSSES.find(([key]) => key === kind);
    if (!hit.length) {
      $('#weekly-charts').innerHTML = `<p class="muted">${label}: ninguna baja todavía.</p>`;
      $('#weekly-table').innerHTML = '';
      return;
    }
    const drawn = hit.slice(0, MOST_CHARTS)
      .map(({ id, side }) => ({ name: byId[id].name, color: `--${side}`, values: weekly(war.history, id, kind) }));
    smallMultiples($('#weekly-charts'), drawn, { format: amount, what: TOLD[kind] });
    if (hit.length > drawn.length) {
      const rest = document.createElement('p');
      rest.className = 'hint';
      rest.textContent = `Los ${drawn.length} países con más bajas de ${hit.length}.`;
      $('#weekly-charts').append(rest);
    }
    $('#weekly-table').innerHTML = `<div class="scroll"><table><tr><th>Semana</th>${
      drawn.map(({ name }) => `<th>${escapeHtml(name)}</th>`).join('')}</tr>${
      drawn[0].values.map(({ week }, i) => `<tr><td>${week}</td>${
        drawn.map(({ values }) => `<td>${amount(values[i].value)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  }

  function cell(member, key) {
    const { basis } = member.rates[key];
    const perYear = member.rates[key].perYear / (key === 'shells' ? 1000 : 1);
    const figure = basis === 'unknown' ? NO_DATA : basis === 'none' || !(perYear > 0) ? '—'
      : ['renewal', 'share'].includes(basis) ? rough(perYear) : amount(perYear);
    const built = key === 'shells' ? 0 : member.built[key];
    return `<td><button type="button" class="cell" data-country="${member.id}" data-kind="${key}">${figure}</button>${
      built >= 0.05 ? `<small>+${amount(built)}</small>` : ''}</td>`;
  }

  function renderIndustry() {
    const body = SIDES.map((side) => {
      const [first, ...allies] = war.sides[side].members;
      const weight = (m) => data.industry[m.id]?.mva ?? 0;
      const rows = [first, ...allies.sort((a, b) => weight(b) - weight(a))];
      const [seen, more] = fold('industry', side, rows, rows.slice(0, FEW));
      return `<tbody class="${side}">${seen.map((member) => `<tr><th scope="row">${flagged(member.id)}${
        member.role === 'socio' ? '<small>solo apoya</small>' : ''}</th>${
        MAKES.map(([key]) => cell(member, key)).join('')}</tr>`).join('')}${more}</tbody>`;
    }).join('');
    $('#industry').innerHTML = `<div class="scroll"><table class="by-country"><thead><tr><th>Al año</th>${
      MAKES.map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead>${body}</table></div>`;
  }

  // Where a figure of the industry table comes from, or the rule that stands in for it.
  function explain(id, key) {
    const side = SIDES.find((s) => war.sides[s].members.some((m) => m.id === id));
    const member = war.sides[side].members.find((m) => m.id === id);
    const rate = member.rates[key];
    const row = data.industry[id] ?? {};
    const what = { tanks: 'tanques', aircraft: 'aviones de combate', ships: 'buques', shells: 'obuses' }[key];
    const parts = [`<strong>${escapeHtml(byId[id].name)}, ${what}.</strong>`];
    const v = (constant) => PARAMS[constant].value;
    const grown = key === 'ships' ? row.shipsGrown : row[key]?.grown;
    if (grown > 0) parts.push(`${amount(rate.perYear)} al año, y ${amount(grown)} de ellos por lo que has construido o conquistado en esta campaña.`);
    if (rate.basis === 'published' && grown > 0) {
      const found = row[key];
      if (found.src) parts.push(`La cifra de partida: ${link(data.sources[found.src])} (${found.year}).`);
    } else if (rate.basis === 'fleet' && grown > 0) {
      if (row.shipsSrc) parts.push(`La cifra de partida: ${link(data.sources[row.shipsSrc])}.`);
    } else if (rate.basis === 'published') {
      const found = row[key];
      parts.push(`${num(found.perYear)} al año (${found.year}${found.press ? ', según prensa' : ''}): ${link(data.sources[found.src])}.`);
      if (found.note) parts.push(`${escapeHtml(found.note)}.`);
    } else if (rate.basis === 'fleet') {
      const types = Object.entries(row.ships).map(([type, n]) => `${decimal(n)} ${SHIP_NAMES[type]}`).join(', ');
      parts.push(`Promedio de los que entraron en servicio cada año de 2021 a 2025 (${types}): ${link(data.sources[row.shipsSrc])}.`);
      if (row.shipsNote) parts.push(`${escapeHtml(row.shipsNote)}.`);
      const most = surge('ships', v('surgeWeeks'), member.yards, false);
      parts.push(row.yards
        ? `Sus astilleros entregaron el ${share(row.yards)} de los buques mercantes del mundo en 2024 (${link(data.sources[row.yardsSrc])}): el modelo supone que en guerra pueden pasarse a los de guerra y multiplicar este ritmo hasta por ${decimal(most)}.`
        : 'No hay dato de sus astilleros civiles, así que en guerra el modelo no acelera este ritmo.');
    } else if (rate.basis === 'unknown') {
      parts.push('Sin dato: el modelo no le suma ninguno.');
    } else if (rate.basis === 'renewal') {
      const { model, url } = row.makes[key];
      parts.push(`Fabrica ${link({ url, name: model })}, pero no hay cifra publicada. El modelo supone que renueva su inventario cada ${v('renewalYears')} años.`);
    } else if (rate.basis === 'share') {
      parts.push(depth(byId[id], row) === null
        ? `Sin cifra publicada ni dato de manufactura. El modelo supone que cubre el ${pct(rate.share)} de lo que dispara su ejército.`
        : `Sin cifra publicada. Por su manufactura (${big(row.mva)} de US$ en ${row.mvaYear}) frente a su gasto militar, el modelo supone que cubre el ${pct(rate.share)} de lo que dispara su ejército.`);
    } else {
      parts.push('No consta que fabrique: el modelo no le suma nada.');
    }
    if (rate.perYear > 0 && war.week > 0) {
      const now = (weeklyOutput(war, side, member)[key] * YEAR) / rate.perYear;
      parts.push(`${war.over ? 'Al terminar la guerra trabajaba' : 'Esta semana trabaja'} al ${pct(now)} de ese ritmo.`);
    }
    if (key !== 'shells' && member.role === 'socio') parts.push('No los suma a la guerra: solo envía material.');
    $('#industry-source').innerHTML = parts.join(' ');
  }

  function renderShells() {
    const start = PARAMS.shellStockWeeks.value;
    const left = { attacker: shellWeeks(war, 'attacker'), defender: shellWeeks(war, 'defender') };
    const most = Math.max(start, left.attacker, left.defender);
    $('#shells').innerHTML = SIDES.map((side) => {
      const weeks = left[side];
      const name = escapeHtml(byId[war[side]].name);
      if (weeks === null) return `<div class="meter"><div class="meter-label"><span>${name}</span><span>${NO_DATA}</span></div></div>`;
      const text = `${decimal(weeks)} semanas con todo su ejército en combate`;
      const { supply } = war.sides[side];
      return `<div class="meter"><div class="meter-label"><span>${name}</span><span>${text}</span></div>
        <div class="track" role="img" aria-label="${name}: ${text}"><span class="${side}" style="width:${(100 * weeks) / most}%"></span></div>
        ${supply < 0.995 ? `<p class="hint">Le faltan obuses: en tierra pelea al ${pct(supply)} de su eficacia.</p>` : ''}</div>`;
    }).join('') + `<p class="hint">Todos empiezan con ${start} semanas de reserva: es un supuesto, las reservas reales son secretas.</p>`;
  }

  return {
    render(next) {
      if (war && (war.attacker !== next.attacker || war.defender !== next.defender)) {
        whole.clear();
      }
      war = next;
      const tally = casualties(war);
      renderCasualties(tally);
      $('#people').innerHTML = peopleHtml(war, byId);
      renderWeekly(tally);
      renderIndustry();
      const wait = rebuildHtml(war, byId);
      $('#rebuild').innerHTML = wait && `<h3>Cuánto tarda en reponer lo perdido</h3>${wait}`;
      renderShells();
      $('#industry-source').textContent = '';
    },
  };
}
