// The peace table: over the map, once a war you command ends. Who won chooses
// how much land to ask for; who lost, whether to sign or to offer less. In a
// campaign what was won in the war is taken without asking, and a treaty is only
// another way. The map shows the border that it would leave.
import { demand, odds, offerOdds } from '../engine/peace.js';
import { R } from '../engine/params.js';
import { other } from '../engine/roster.js';
import { choices, extent, precedent } from './settlement.js';
import { big, escapeHtml, num, pct, pct1, withNames } from './format.js';

/** act(move) makes a move of engine/peace.js; preview(land, free) draws the border that `land` would leave, taken without a signature if it is `free`. */
export function createPeace(root, { byId, act, preview }) {
  root.innerHTML = `
    <h2 id="peace-title">Mesa de paz</h2>
    <p class="round" id="peace-round"></p>
    <p id="peace-state" role="status"></p>
    <button type="button" class="go" id="peace-annex" hidden></button>
    <p class="hint" id="peace-annex-note" hidden></p>
    <button type="button" id="peace-more" aria-controls="peace-treaty" hidden></button>
    <div class="terms" id="peace-treaty">
    <label class="order" for="peace-land"><span id="peace-ask"></span><output id="peace-share" for="peace-land"></output></label>
    <input type="range" id="peace-land" min="0" step="1">
    <dl class="rows" id="peace-terms"></dl>
    <button type="button" class="go" id="peace-go"></button>
    <button type="button" id="peace-leave"></button>
    <p class="hint" id="peace-case"></p>
    </div>`;
  const $ = (selector) => root.querySelector(selector);
  const slider = $('#peace-land');
  let war = null;
  let side = null;
  let amounts = [];
  let talking = true; // the treaty is on the screen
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
    preview(share, false);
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
  $('#peace-annex').addEventListener('click', () => act({ do: war.peace.annex ? 'anexar' : 'levantarse' }));
  $('#peace-more').addEventListener('click', () => {
    talking = !talking;
    show();
    if (talking) slider.focus();
  });

  // In a campaign, what can be taken without a signature: the whole country if the war is won, or what is occupied.
  const taken = () => (!war.conquest || side !== war.peace.winner ? 0 : war.peace.annex ? 1 : war.peace.held);
  function show() {
    const more = taken() > 0 && war.peace.round <= R.peaceRounds && war.peace.limit !== 0;
    $('#peace-treaty').hidden = !talking;
    $('#peace-more').hidden = !more;
    $('#peace-more').setAttribute('aria-expanded', talking);
    $('#peace-more').textContent = talking ? 'Dejar el tratado' : 'O pedir solo una parte con un tratado';
    if (talking) terms();
    else preview(taken(), true);
  }

  function draw() {
    const { peace } = war;
    const asks = side === peace.winner;
    amounts = choices(war);
    if (!amounts.length) amounts = [0]; // it has been refused even a peace without land
    $('#peace-go').hidden = asks && peace.limit === 0;
    slider.max = amounts.length - 1;
    // It starts where the computer would, or at what it asks for.
    const start = asks ? demand(war) : peace.ask;
    slider.value = amounts.reduce((best, x, i) => (Math.abs(x - start) < Math.abs(amounts[best] - start) ? i : best), 0);
    const { taker, giver } = terms();
    const free = taken();
    // A treaty that is being talked about stays on the screen until there is nothing more to say.
    talking = !free || (peace.round > 1 && peace.round <= R.peaceRounds && peace.limit !== 0);
    $('#peace-title').textContent = free && peace.annex ? `${giver.name} es tuyo` : free ? 'Alto el fuego' : 'Mesa de paz';
    $('#peace-round').textContent = peace.round > R.peaceRounds ? 'Ya no hay más que negociar' : free && peace.round === 1 ? '' : `Ronda ${peace.round} de ${R.peaceRounds}`;
    const heard = peace.round > 1 ? war.log.slice(said).map(({ text }) => withNames(text, byId)).join(' ') : '';
    const why = peace.victory ? `Gana ${taker.name}.` : 'Nadie ha ganado.';
    const holds = peace.held > 0 ? ` ${asks ? 'Ocupas' : `${taker.name} ocupa`} el ${pct1(peace.held)} de ${giver.name}.` : '';
    $('#peace-state').textContent = heard ? `${heard}${!asks ? '' : peace.round > R.peaceRounds ? ' No importa: no necesitas su firma.' : ' Ahora solo puedes pedir menos.'}`
      : asks ? `${why}${holds}` : `${why}${holds} Pide quedarse con el ${pct1(peace.ask)}.`;
    for (const id of ['#peace-annex', '#peace-annex-note']) $(id).hidden = !free;
    if (free) {
      const { people } = extent(giver, free);
      $('#peace-annex').textContent = peace.annex ? `Anexionar todo ${giver.name}` : `Quedarte con el ${pct1(free)} que ocupas`;
      $('#peace-annex-note').textContent = `No hace falta que firme nadie. ${people >= 1 ? `Viven allí ${big(Math.round(people))}: v` : 'V'}igilarlo pide ${
        num((people * R.garrisonPer1000) / 1000)} soldados. El rechazo mundial sube ${num(R.alarmAnnex * free)}; con un tratado subiría ${num(R.alarmTreaty * free)} por la misma tierra.`;
    }
    $('#peace-ask').textContent = asks ? `Cuánto pides de ${giver.name}` : 'Cuánto cedes';
    const stays = `${asks ? 'Quedarte con' : `${taker.name} se queda con`} el ${pct1(peace.held)}, sin tratado`;
    $('#peace-leave').textContent = asks ? (peace.held > 0 ? stays : 'Dejarlo sin tratado')
      : peace.held > 0 ? `No firmar: ${stays}` : 'No firmar';
    show();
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
      (talking ? slider : $('#peace-annex')).focus({ preventScroll: true });
    },
  };
}
