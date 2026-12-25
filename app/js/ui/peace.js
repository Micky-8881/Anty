// The peace table: over the map, once a war you command ends. Who won chooses
// how much land to ask for; who lost, whether to sign or to offer less. The map
// shows the border that it would leave.
import { demand, odds, offerOdds } from '../engine/peace.js';
import { R } from '../engine/params.js';
import { other } from '../engine/roster.js';
import { choices, extent, precedent } from './settlement.js';
import { big, escapeHtml, num, pct, pct1, withNames } from './format.js';

/** act(move) makes a move of engine/peace.js; preview(land) draws the border that `land` would leave. */
export function createPeace(root, { byId, act, preview }) {
  root.innerHTML = `
    <h2>Mesa de paz</h2>
    <p class="round" id="peace-round"></p>
    <p id="peace-state" role="status"></p>
    <label class="order" for="peace-land"><span id="peace-ask"></span><output id="peace-share" for="peace-land"></output></label>
    <input type="range" id="peace-land" min="0" step="1">
    <dl class="rows" id="peace-terms"></dl>
    <button type="button" class="go" id="peace-go"></button>
    <button type="button" id="peace-leave"></button>
    <button type="button" id="peace-annex" hidden></button>
    <p class="hint" id="peace-annex-note" hidden></p>
    <p class="hint" id="peace-case"></p>`;
  const $ = (selector) => root.querySelector(selector);
  const slider = $('#peace-land');
  let war = null;
  let side = null;
  let amounts = [];
  let said = 0; // lines of the log that were there before the last move

  const land = () => amounts[slider.value];
  const country = (which) => byId[war[which]];

  // The terms of what the slider says.
  function terms() {
    const { peace } = war;
    const asks = side === peace.winner;
    const [taker, giver] = [country(peace.winner), country(other(peace.winner))];
    const share = land();
    const { km2, people } = extent(giver, share);
    const agreed = !asks && share === peace.ask;
    const chance = asks ? odds(war, share) : offerOdds(war, share);
    const back = Math.max(0, peace.held - share);
    $('#peace-share').textContent = pct1(share);
    slider.setAttribute('aria-valuetext', `${pct1(share)} de ${giver.name}`);
    const row = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
    $('#peace-terms').innerHTML = [
      row('Territorio', `${num(km2)} km²`),
      row('Viven allí', `≈\u00a0${big(Math.round(people))}`),
      ...(peace.held > 0 ? [row(asks ? 'Devuelves' : 'Te devuelven', pct1(back))] : []),
      ...(agreed ? [] : [row(asks ? 'Probabilidad de que firme' : 'Probabilidad de que acepte', pct(chance))]),
    ].join('');
    $('#peace-go').textContent = asks
      ? share > 0 ? `Pedir el ${pct1(share)}` : 'Firmar la paz sin pedir tierra'
      : agreed ? `Firmar y ceder el ${pct1(share)}` : share > 0 ? `Ofrecer el ${pct1(share)}` : 'Ofrecer la paz sin ceder tierra';
    const { text, url, source } = precedent(war, share);
    $('#peace-case').innerHTML = `${escapeHtml(text)} <a href="${url}" target="_blank" rel="noopener">${escapeHtml(source)}</a>`;
    preview(share);
    return { taker, giver };
  }

  slider.addEventListener('input', terms);
  $('#peace-go').addEventListener('click', () => {
    const share = land();
    said = war.log.length;
    act(side === war.peace.winner ? { do: 'paz', land: share }
      : share === war.peace.ask ? { do: 'firmar' } : { do: 'ofrecer', land: share });
  });
  $('#peace-leave').addEventListener('click', () => act({ do: 'levantarse' }));
  $('#peace-annex').addEventListener('click', () => act({ do: 'anexar' }));

  function draw() {
    const { peace } = war;
    const asks = side === peace.winner;
    amounts = choices(war);
    slider.max = amounts.length - 1;
    // It starts where the computer would, or at what it asks for.
    const start = asks ? demand(war) : peace.ask;
    slider.value = amounts.reduce((best, x, i) => (Math.abs(x - start) < Math.abs(amounts[best] - start) ? i : best), 0);
    const { taker, giver } = terms();
    $('#peace-round').textContent = `Ronda ${peace.round} de ${R.peaceRounds}`;
    const heard = peace.round > 1 ? war.log.slice(said).map(({ text }) => withNames(text, byId)).join(' ') : '';
    const why = peace.victory ? `Gana ${taker.name}.` : 'Nadie ha ganado.';
    const holds = peace.held > 0 ? ` ${asks ? 'Ocupas' : `${taker.name} ocupa`} el ${pct1(peace.held)} de ${giver.name}.` : '';
    $('#peace-state').textContent = heard ? `${heard}${asks ? ' Ahora solo puedes pedir menos.' : ''}`
      : asks ? `${why}${holds}` : `${why}${holds} Pide quedarse con el ${pct1(peace.ask)}.`;
    // Only in a campaign, and if the whole country has given up.
    for (const id of ['#peace-annex', '#peace-annex-note']) $(id).hidden = !(asks && peace.annex);
    if (asks && peace.annex) {
      $('#peace-annex').textContent = `Anexionar todo ${giver.name}`;
      $('#peace-annex-note').textContent = `Sin tratado: vigilarlo pide ${num((giver.pop * R.garrisonPer1000) / 1000)} soldados y el rechazo mundial sube mucho más.`;
    }
    $('#peace-ask').textContent = asks ? `Cuánto pides de ${giver.name}` : 'Cuánto cedes';
    const stays = `${asks ? 'Quedarte con' : `${taker.name} se queda con`} el ${pct1(peace.held)}, sin tratado`;
    $('#peace-leave').textContent = asks ? (peace.held > 0 ? stays : 'Dejarlo sin tratado')
      : peace.held > 0 ? `No firmar: ${stays}` : 'No firmar';
  }

  return {
    /** The table of `next`, played from `mine`, or nothing if it is not open; true when it has just opened. */
    render(next, mine) {
      const open = Boolean(next?.peace && !next.peace.closed);
      const opened = open && root.hidden;
      root.hidden = !open;
      if (open && (next !== war || opened)) {
        [war, side] = [next, mine];
        if (war.peace.round === 1) said = war.log.length;
        draw();
      }
      return opened;
    },
    /** Takes the player to it. */
    focus() {
      root.scrollIntoView({ block: 'nearest' });
      slider.focus({ preventScroll: true });
    },
  };
}
