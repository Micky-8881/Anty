// The diplomatic moves of the player: each one shows its odds before it is made.
import { proposeCeasefire, askPartner } from '../engine/campaign.js';
import { options } from '../engine/statecraft.js';
import { blocOf } from '../engine/blocs.js';
import { escapeHtml, num, pct, withNames } from './format.js';

// kind → title, what it does and the word on its button. {rival} is the enemy.
const MOVES = [
  { kind: 'alto', title: 'Proponer un alto el fuego', effect: 'Si aceptan, la guerra termina.', verb: 'Proponer' },
  { kind: 'combatir', title: 'Pedir a un socio que combata', effect: 'Entra en la guerra con sus fuerzas. Contesta una sola vez.',
    verb: 'Pedir' },
  { kind: 'alianza', title: 'Llamar a una alianza a combatir', verb: 'Llamar',
    effect: 'Cada miembro decide por su cuenta y contesta una sola vez. La lista dice cuántos entrarían.' },
  { kind: 'coalicion', title: 'Pedir a un país que combata a tu lado', verb: 'Pedir',
    effect: 'Entra en la guerra con sus fuerzas. Contesta una sola vez, salvo que el Consejo de Seguridad condene después a {rival}.' },
  { kind: 'telefono', title: 'Usar el teléfono rojo', verb: 'Llamar',
    effect: 'Si contestan, Estados Unidos y Rusia hablan: baja el riesgo nuclear y es más fácil un alto el fuego.' },
  { kind: 'ayuda', title: 'Pedir material a un país neutral', effect: 'Envía armas y parte de sus obuses cada semana.',
    verb: 'Pedir' },
  { kind: 'mediacion', title: 'Pedir una mediación', effect: 'Con un mediador es más fácil acordar un alto el fuego.',
    verb: 'Pedir' },
  { kind: 'sanciones', title: 'Pedir sanciones contra {rival}', effect: 'Desgastan su moral y frenan su industria.',
    verb: 'Pedir' },
  { kind: 'consejo', title: 'Ir al Consejo de Seguridad', verb: 'Pedir resolución',
    effect: 'Una resolución baja la moral de {rival} y facilita las sanciones y el alto el fuego.' },
  { kind: 'asamblea', title: 'Ir a la Asamblea General', verb: 'Pedir condena',
    effect: 'No obliga a nadie, pero baja algo la moral de {rival} y facilita las sanciones.' },
];

// How many would come, on average: "≈ 3", "< 1".
const about = (n) => (n < 1 ? '< 1' : `≈ ${num(n)}`);

/**
 * act(move) makes a move of engine/replay.js, puts the new state on the screen
 * and returns it; ordered() follows a change of the orders. data = { countries, treaties, … }.
 */
export function createStatecraft(root, { byId, data, act, ordered }) {
  root.innerHTML = `
    <h3>Diplomacia</h3>
    <ul class="standing" id="standing"></ul>
    <p class="answer" id="answer" role="status"></p>
    <ul class="moves" id="moves">${MOVES.map(({ kind }) => `<li data-move="${kind}">
        <div class="move-text"><strong></strong><small></small></div>
        <div class="move-do"><select id="target-${kind}"></select><button type="button"></button></div></li>`).join('')}
      <li><label class="toggle"><input type="checkbox" id="sanctions"> <span id="sanctions-text"></span></label></li>
    </ul>`;
  const $ = (selector) => root.querySelector(selector);
  const name = (id) => escapeHtml(byId[id].name);
  const chosen = {}; // kind → the country picked for it
  let game = null;
  let offers = {};

  // What can be tried now: kind → [{ target, probability, used, veto }], the most useful first.
  function list() {
    const { war, side } = game;
    const found = Object.fromEntries(MOVES.map(({ kind }) => [kind, []]));
    if (war.over) return found;
    const { probability } = proposeCeasefire(war, side);
    found.alto.push({ target: null, probability, used: war.asked[`alto-${side}`] === war.week });
    for (const { id, role } of war.sides[side].members) {
      if (role !== 'socio') continue;
      found.combatir.push({ target: id, probability: askPartner(war, side, id).probability,
        used: war.asked[id] !== undefined });
    }
    for (const option of options(war, side, data)) found[option.kind].push(option);
    // What a yes is worth, by the size of who gives it.
    const worth = { combatir: 'milex', coalicion: 'milex', ayuda: 'milex', sanciones: 'gdp' };
    for (const [kind, key] of Object.entries(worth)) {
      const value = (offer) => offer.probability * (byId[offer.target][key] ?? 0);
      found[kind].sort((a, b) => a.used - b.used || value(b) - value(a));
    }
    found.alianza.sort((a, b) => a.used - b.used || b.expected - a.expected);
    found.mediacion.sort((a, b) => b.probability - a.probability || name(a.target).localeCompare(name(b.target), 'es'));
    return found;
  }

  const current = (kind) => offers[kind].find((offer) => offer.target === chosen[kind]) ?? offers[kind][0];

  function label(kind) {
    const button = $(`[data-move="${kind}"] button`);
    const offer = current(kind);
    const { verb } = MOVES.find((move) => move.kind === kind);
    button.disabled = !offer || offer.used;
    if (!offer) button.textContent = verb;
    else if (kind === 'telefono' && game.war.hotline.left) button.textContent = 'Hablando';
    else if (kind === 'telefono' && offer.probability === 1) button.textContent = 'Contestar';
    else if (['combatir', 'coalicion', 'alianza'].includes(kind) && offer.used) button.textContent = 'Ya contestó';
    else if (offer.used) button.textContent = 'Hecho';
    else if (kind === 'alianza') button.textContent = verb;
    else button.textContent = offer.veto ? `${verb} (0 %)` : `${verb} (${pct(offer.probability)})`;
  }

  function make(kind) {
    const { target } = current(kind);
    const war = act(target ? { do: kind, target } : { do: kind });
    $('#answer').textContent = withNames(war.log.at(-1).text, byId); // what they answered
  }

  $('#moves').addEventListener('change', (event) => {
    const kind = event.target.closest('[data-move]')?.dataset.move;
    if (kind) {
      chosen[kind] = event.target.value;
      label(kind);
    } else if (event.target.id === 'sanctions') {
      game.orders.sanctions = event.target.checked;
      ordered();
    }
  });
  $('#moves').addEventListener('click', (event) => {
    if (event.target.closest('button')) make(event.target.closest('[data-move]').dataset.move);
  });

  function standing() {
    const { war, side } = game;
    const rival = war[side === 'attacker' ? 'defender' : 'attacker'];
    const lines = [];
    if (war.hotline.left) lines.push(`${name('USA')} y ${name('RUS')} hablan por el teléfono rojo.`);
    if (war.mediator) lines.push(`${name(war.mediator)} media entre las partes.`);
    if (war.resolution) lines.push(`El Consejo de Seguridad condenó a ${name(war.resolution)}.`);
    for (const id of war.condemned) lines.push(`La Asamblea General condenó a ${name(id)}.`);
    for (const [one, enemy] of [['attacker', 'defender'], ['defender', 'attacker']]) {
      const who = [...(war.sides[enemy].sanctions ? [`el bando de ${name(war[enemy])}`] : []),
        ...war.sides[one].boycott.map(({ id }) => name(id))];
      if (who.length) lines.push(`Sancionan a ${name(war[one])}: ${who.join(', ')}.`);
    }
    if (war.over) lines.push('La guerra terminó: ya no hay nada que negociar.');
    else if (!lines.length) lines.push(`Nadie media todavía, nadie sanciona a ${name(rival)} y la ONU no ha votado.`);
    return lines.map((line) => `<li>${line}</li>`).join('');
  }

  return {
    /** next = { war, side, orders }. */
    render(next) {
      game = next;
      $('#answer').textContent = '';
      const { war, side, orders } = game;
      const rival = war[side === 'attacker' ? 'defender' : 'attacker'];
      const say = (text) => text.replace('{rival}', name(rival));
      offers = list();
      $('#standing').innerHTML = standing();
      for (const { kind, title, effect } of MOVES) {
        const row = $(`[data-move="${kind}"]`);
        const offer = current(kind);
        row.hidden = !offers[kind].length;
        if (row.hidden) continue;
        row.querySelector('strong').innerHTML = say(title);
        row.querySelector('small').innerHTML = offer.veto ? `Lo vetaría ${name(offer.veto)}, miembro permanente.` : say(effect);
        const select = row.querySelector('select');
        select.hidden = !['combatir', 'alianza', 'coalicion', 'ayuda', 'mediacion', 'sanciones'].includes(kind);
        select.setAttribute('aria-label', `${say(title)}: a quién`);
        if (!select.hidden) {
          select.replaceChildren(...offers[kind].map(({ target, probability, members, expected, used }) => new Option(kind === 'alianza'
            ? `${blocOf(target).name} · ${used ? 'ya contestó' : `${about(expected)} de ${members}`}`
            : `${byId[target].flag} ${byId[target].name} · ${used && kind === 'coalicion' ? 'ya contestó' : pct(probability)}`, target)));
          select.value = offer.target;
        }
        label(kind);
      }
      // Once imposed they stay, so the box is locked.
      const imposed = war.sides[side].sanctions;
      $('#sanctions').checked = imposed || orders.sanctions;
      $('#sanctions').disabled = imposed;
      $('#sanctions').closest('li').hidden = Boolean(war.over);
      $('#sanctions-text').textContent = imposed ? `Tu bando ya sanciona a ${byId[rival].name}`
        : `Sancionar a ${byId[rival].name} al avanzar la semana`;
    },
  };
}
