// Commander mode: the war's state and your orders, one week at a time.
import { playWeek, proposeCeasefire, askPartner, losses } from '../engine/campaign.js';
import { aiOrders } from '../engine/ai.js';
import { lineChart, historyTable } from './charts.js';
import { RESULT_NAMES, pct, escapeHtml, withNames } from './format.js';
import { headlineLosses } from './cards.js';

const DOMAINS = [
  { key: 'land', label: 'Ejército en el frente' },
  { key: 'air', label: 'Aviación en combate' },
  { key: 'sea', label: 'Flota en combate' },
];
const POSTURES = [['ofensiva', 'Ofensiva'], ['equilibrada', 'Equilibrada'], ['defensiva', 'Defensiva']];

export const startingOrders = (war, side) => ({ ...aiOrders(war, side), sanctions: true });

// `share` is null until there has been a week of fighting.
function meter(label, share, left, right) {
  if (share === null) {
    return `<div class="meter"><div class="meter-label"><span>${label}</span><span>sin combates todavía</span></div>
      <div class="track"></div></div>`;
  }
  return `<div class="meter">
    <div class="meter-label"><span>${label}</span><span>${left} ${pct(share)} · ${right} ${pct(1 - share)}</span></div>
    <div class="track" role="img" aria-label="${label}: ${left} ${pct(share)}, ${right} ${pct(1 - share)}">
      <span class="attacker" style="width:${100 * share}%"></span><span class="defender" style="width:${100 * (1 - share)}%"></span>
    </div></div>`;
}

/**
 * game = { war, orders, side } and apply(changes) re-renders everything.
 * The panel keeps its own DOM so sliders do not lose focus while dragged.
 */
export function createCommand(root, { byId, apply, restart }) {
  root.innerHTML = `
    <div class="status">
      <p id="week" class="week"></p>
      <div id="result-banner" class="banner" role="status" hidden></div>
      <div id="meters"></div>
    </div>
    <fieldset class="orders" id="orders">
      <legend id="orders-title"></legend>
      ${DOMAINS.map((d) => `<label for="order-${d.key}">${d.label} <output id="out-${d.key}"></output></label>
        <input type="range" id="order-${d.key}" data-domain="${d.key}" min="0" max="100" step="5">`).join('')}
      <div class="segmented" role="radiogroup" aria-label="Postura">
        ${POSTURES.map(([value, label]) => `<label><input type="radio" name="posture" id="posture-${value}" value="${value}"> ${label}</label>`).join('')}
      </div>
      <label class="toggle"><input type="checkbox" id="sanctions"> <span id="sanctions-text"></span></label>
      <p class="hint" id="orders-hint"></p>
    </fieldset>
    <div class="actions">
      <button type="button" id="advance" class="primary">Avanzar 1 semana</button>
      <button type="button" id="advance4">Avanzar 4 semanas</button>
      <button type="button" id="ceasefire"></button>
      <button type="button" id="restart">Otra partida</button>
    </div>
    <div id="partners" class="partners"></div>
    <div class="losses" id="losses"></div>
    <div class="charts">
      <div id="chart-morale" class="chart"></div>
      <div id="chart-control" class="chart"></div>
    </div>
    <details class="table-view"><summary>Ver la guerra en una tabla</summary><div id="history-table"></div></details>`;

  const $ = (selector) => root.querySelector(selector);
  let game = null;

  const advance = (weeks) => {
    let { war } = game;
    for (let i = 0; i < weeks && !war.over; i++) war = playWeek(war, { [game.side]: game.orders });
    apply({ war });
  };
  $('#advance').addEventListener('click', () => advance(1));
  $('#advance4').addEventListener('click', () => advance(4));
  $('#restart').addEventListener('click', restart);
  $('#ceasefire').addEventListener('click', () => apply({ war: proposeCeasefire(game.war, game.side).state }));
  $('#partners').addEventListener('click', (event) => {
    const id = event.target.closest('[data-partner]')?.dataset.partner;
    if (id) apply({ war: askPartner(game.war, game.side, id).state });
  });
  $('#orders').addEventListener('input', (event) => {
    const { target } = event;
    if (target.dataset.domain) {
      game.orders[target.dataset.domain] = Number(target.value) / 100;
      $(`#out-${target.dataset.domain}`).textContent = `${target.value} %`;
    }
    if (target.name === 'posture') game.orders.posture = target.value;
    if (target.id === 'sanctions') game.orders.sanctions = target.checked;
  });

  return {
    render(next) {
      game = next;
      const { war, orders, side } = game;
      const over = war.over;
      $('#week').textContent = `Semana ${war.week}`;

      const banner = $('#result-banner');
      banner.hidden = !over;
      if (over) {
        const winner = over.result === 'agresor' ? 'attacker' : over.result === 'defensor' ? 'defender' : 'none';
        banner.className = `banner ${winner} ${over.result}`;
        banner.innerHTML = `<strong>${RESULT_NAMES[over.result]}</strong><span>${escapeHtml(withNames(over.reason, byId))}</span>`;
      }

      $('#meters').innerHTML = [
        `<div class="meter"><div class="meter-label"><span>Territorio del defensor ocupado</span><span>${pct(war.control)}</span></div>
          <div class="track" role="img" aria-label="Ocupado ${pct(war.control)}"><span class="attacker" style="width:${100 * war.control}%"></span></div></div>`,
        meter('Dominio del aire', war.week ? war.airShare : null, 'atacante', 'defensor'),
        meter('Dominio del mar', war.week ? war.seaShare : null, 'atacante', 'defensor'),
        `<div class="morale">${['attacker', 'defender'].map((s) => `<div><span>Moral ${s === 'attacker' ? 'del atacante' : 'del defensor'}</span>
          <strong>${Math.round(war.sides[s].morale)}</strong>
          <div class="track"><span class="${s}" style="width:${war.sides[s].morale}%"></span></div></div>`).join('')}</div>`,
      ].join('');

      $('#orders-title').textContent = `Tus órdenes: ${byId[war[side]].name}, ${side === 'attacker' ? 'atacante' : 'defensor'}`;
      for (const { key } of DOMAINS) {
        const input = $(`#order-${key}`);
        input.value = Math.round(100 * orders[key]);
        $(`#out-${key}`).textContent = `${input.value} %`;
      }
      $(`#posture-${orders.posture}`).checked = true;
      // Once imposed they stay, so the box is locked.
      const imposed = war.sides[side].sanctions;
      $('#sanctions').checked = imposed || orders.sanctions;
      $('#sanctions').disabled = imposed;
      $('#sanctions-text').textContent = imposed ? 'Sanciones al rival en vigor' : 'Sancionar al rival';
      const principal = war.sides[side].members[0];
      $('#orders-hint').textContent = side === 'attacker' && !principal.access.land && principal.access.sea
        ? 'Para desembarcar conviene dominar primero el aire y el mar.'
        : '';

      const ceasefire = proposeCeasefire(war, side);
      $('#ceasefire').textContent = `Proponer alto el fuego (${pct(ceasefire.probability)} de que acepten)`;
      for (const id of ['#advance', '#advance4', '#ceasefire']) $(id).disabled = Boolean(over);
      if (!over && war.asked[`alto-${side}`] === war.week) $('#ceasefire').disabled = true;
      $('#orders').disabled = Boolean(over);

      const partners = war.sides[side].members.filter((m) => m.role === 'socio');
      $('#partners').innerHTML = partners.length ? `<h3>Pedir a un socio que entre</h3>${partners.map((m) => {
        const asked = war.asked[m.id] !== undefined;
        const odds = askPartner(war, side, m.id).probability;
        return `<button type="button" data-partner="${m.id}" ${asked || over ? 'disabled' : ''}>${
          escapeHtml(byId[m.id].name)} ${asked ? '(ya contestó)' : `(${pct(odds)})`}</button>`;
      }).join('')}` : '';

      const columns = ['attacker', 'defender'].map((s) => headlineLosses(losses(war, s)));
      $('#losses').innerHTML = `<h3>Bajas hasta ahora</h3><table>
        <tr><th></th><th class="attacker">${escapeHtml(byId[war.attacker].name)} y sus aliados</th><th class="defender">${escapeHtml(byId[war.defender].name)} y sus aliados</th></tr>
        ${columns[0].map((row, i) => `<tr><th scope="row">${row.label}</th><td>${row.value}</td><td>${columns[1][i].value}</td></tr>`).join('')}
      </table>`;

      const morale = [
        { label: 'Atacante', color: '--attacker', value: (r) => r.moraleAttacker },
        { label: 'Defensor', color: '--defender', value: (r) => r.moraleDefender },
      ];
      const ground = [{ label: 'Ocupado', color: '--attacker', value: (r) => 100 * r.control }];
      if (war.history.length) {
        lineChart($('#chart-morale'), war.history, morale, { title: 'Moral por semana', unit: '' });
        lineChart($('#chart-control'), war.history, ground, { title: 'Territorio ocupado (%)', unit: ' %' });
        $('#history-table').innerHTML = historyTable(war.history,
          [...morale.map((s) => ({ ...s, label: `Moral ${s.label.toLowerCase()}` })), { ...ground[0], label: 'Ocupado %' }], '');
      }
    },
  };
}
