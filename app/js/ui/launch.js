// The missiles and the nuclear attack that the player of a campaign orders from
// the stations, as HTML. engine/salvo.js and engine/escalation.js have the rules.
import { MISSILES, deadly } from '../engine/arsenal.js';
import { answerer, silos } from '../engine/escalation.js';
import { R } from '../engine/params.js';
import { PLACES, reach, stock, useful } from '../engine/salvo.js';
import { big, num, pct } from './format.js';

const TARGET = { land: 'las tropas y los tanques', sea: 'la flota', air: 'la aviación' };
const HURTS = { land: 'soldados y tanques', sea: 'buques', air: 'aviones' };
const NOT_YET = { land: 'Todavía no tienes tropas ni frontera desde donde lanzarlos por tierra.', sea: 'Todavía no tienes buques en el teatro.', air: 'Todavía no tienes aviones en el teatro.' };
const SHORT = { cruise: 'De crucero', hyper: 'Hipersónicos', swarm: 'Enjambres' };
const NAMES = { land: 'Tierra', sea: 'Mar', air: 'Aire' };

/** What is ordered from a place: { kind, n, most (how many can be asked for), open (the types there are) }, or null if there is nothing to launch or nowhere to do it from. */
export function salvo(war, side, orders, from) {
  const left = stock(war, side);
  const open = Object.keys(MISSILES).filter((kind) => left[kind] >= 1);
  // Before the first week nobody is there yet: the engine will tell.
  if (war.over || !open.length || (war.week && !reach(war, side)[from])) return null;
  const order = orders.salvo?.[from];
  const kind = open.includes(order?.kind) ? order.kind : open.at(-1);
  const elsewhere = Object.keys(PLACES).filter((place) => place !== from && orders.salvo?.[place]?.kind === kind)
    .reduce((sum, place) => sum + orders.salvo[place].n, 0);
  const most = Math.max(0, Math.min(Math.floor(left[kind]) - elsewhere, war.week ? useful(war, side, from, kind) : Infinity));
  return { kind, n: Math.min(order?.n ?? 0, most), most, open };
}

/** What a number of missiles does, in words. */
export function effect(war, side, from, { kind, n }) {
  if (war.week && !useful(war, side, from, kind)) return `El rival no tiene ${HURTS[from]} en el teatro: no hay contra qué lanzarlos.`;
  if (!n) return `Van contra ${TARGET[from]} del rival en el teatro.`;
  const all = war.week ? useful(war, side, from, kind) : 0;
  return all ? `Destruyen cerca del ${pct((R.salvoMost * Math.min(n, all)) / all)} de ${TARGET[from]} del rival en el teatro.`
    : `Destruyen ${HURTS[from]} del rival, como mucho el ${pct(R.salvoMost)} de los que haya en el teatro.`;
}

/** The order to launch missiles from a place, in the stations of a campaign. */
export function missiles({ war, side, orders, campaign, icon }, from) {
  if (!campaign || war.over) return '';
  const left = stock(war, side);
  const title = `<h4 class="branch"><img src="${icon('missile')}" width="30" height="24" alt="">Misiles desde ${PLACES[from].name}</h4>`;
  if (!Object.values(left).some((n) => n >= 1)) return `${title}<p class="hint">No te quedan misiles. Se compran en tu país, en «Ejército».</p>`;
  const now = salvo(war, side, orders, from);
  if (!now) return `${title}<p class="hint">${NOT_YET[from]}</p>`;
  const { kind, n, most, open } = now;
  return `${title}
    <fieldset class="orders kinds"><legend class="visually-hidden">Tipo de misil</legend>${open.map((one) => (
    `<label class="chip"><input type="radio" name="salvo-kind-${from}" id="salvo-${from}-${one}" data-salvo-kind="${from}" value="${one}" ${one === kind ? 'checked' : ''}>${SHORT[one]}: ${num(Math.floor(left[one]))}</label>`)).join('')}</fieldset>
    <label class="order" for="salvo-${from}">Lanzar esta semana <output id="out-salvo-${from}">${num(n)}</output></label>
    <input type="range" id="salvo-${from}" data-salvo="${from}" data-kind="${kind}" min="0" max="${most}" step="1" value="${n}" ${most ? '' : 'disabled'}>
    <p class="hint" id="salvo-${from}-note">${effect(war, side, from, { kind, n })}</p>`;
}

/** The nuclear attack that the player can order: from where, what it does and who would answer. */
export function strike({ war, side, orders, name, foe }) {
  if (war.over || !war.nuclear) return '';
  const [me] = war.sides[side].members;
  const ways = silos(war, side);
  const title = '<h4>Tu ataque nuclear</h4>';
  if (!ways.land) return `${title}<p class="hint">No tienes ojivas. Investiga la bomba atómica en «Tecnología», que pide dinero y científicos, y cómpralas en «Ejército».</p>`;
  const answer = answerer(war, side);
  const holds = me.shield >= R.shieldHolds;
  const enemy = war.sides[side === 'attacker' ? 'defender' : 'attacker'].members[0];
  const from = ways[orders.nuke] ? orders.nuke : null;
  const then = !answer ? `Nadie puede responder. La guerra acaba ahí sin que ganes tierra, tu campaña sigue y el rechazo mundial sube a 100.`
    : holds ? `${name(answer)} respondería. Tu escudo detiene el ${pct(me.shield)}: tu campaña sigue, con daños, y el rechazo mundial sube a 100.`
      : `${name(answer)} respondería y <strong>tu campaña terminaría</strong>${me.shield ? `: tu escudo solo detiene el ${pct(me.shield)}` : ''}.`;
  return `${title}
    <fieldset class="orders kinds"><legend class="visually-hidden">Desde dónde</legend>${Object.keys(PLACES).map((place) => (
    `<label class="chip"><input type="radio" name="nuke-from" id="nuke-${place}" value="${place}" ${ways[place] ? '' : 'disabled'} ${place === (from ?? 'land') ? 'checked' : ''}>${NAMES[place]}</label>`)).join('')}</fieldset>
    <button type="button" id="nuke" class="bomb nuke" aria-pressed="${from !== null}">${from ? 'Orden dada: cancelar' : `Lanzar un ataque nuclear contra ${foe}`}</button>
    <p class="hint">Mataría a unos ${big(Math.round(deadly(me) * enemy.pop))} ${deadly(me) * enemy.pop >= 1e6 ? 'de ' : ''}habitantes de ${foe}. ${then} Gasta hasta ${R.nuclearSpent} de tus ${num(me.nukes)} ojivas.</p>`;
}
