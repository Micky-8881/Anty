// The missiles and the nuclear attack that the player of a campaign orders from
// the stations, as HTML. engine/salvo.js and engine/escalation.js have the rules.
import { MISSILES, deadly } from '../engine/arsenal.js';
import { answerer, silos } from '../engine/escalation.js';
import { R } from '../engine/params.js';
import { AIMS, PLACES, aimOf, reach, stock, under, useful, works } from '../engine/salvo.js';
import { named } from '../anim/aim.js';
import { other } from '../engine/roster.js';
import { big, escapeHtml, num, pct } from './format.js';

const TARGET = { ground: 'las tropas y los tanques', navy: 'la flota', air: 'la aviación', works: 'las fábricas de armas' };
const HURTS = { ground: 'soldados y tanques', navy: 'buques', air: 'aviones', works: 'fábricas de armas' };
const CHIPS = { ground: 'Sus tropas', navy: 'Sus buques', air: 'Sus aviones', works: 'Sus fábricas de armas' };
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
  const most = Math.max(0, Math.min(Math.floor(left[kind]) - elsewhere, war.week ? useful(war, side, aimOf(from, order), kind) : Infinity));
  return { kind, n: Math.min(order?.n ?? 0, most), most, open };
}

/** What an order to launch missiles from a place does, in words; `name` gives that of a country. */
export function effect(war, side, from, order, name) {
  const { kind, n } = order;
  const aim = aimOf(from, order);
  const { what } = aim;
  const hit = under(war, side, aim);
  const whose = what === 'works' || hit[0]?.id === aim.who ? `de ${name(hit[0].id)}` : 'del rival';
  const where = what === 'works' ? '' : ' en el teatro';
  const all = war.week || what === 'works' ? useful(war, side, aim, kind) : null;
  if (all === 0) return `No hay ${HURTS[what]} ${whose}${where}: no hay contra qué lanzarlos.`;
  if (!n) return `Van contra ${TARGET[what]} ${whose}${where}. Mueve la barra para elegir cuántos lanzas.`;
  if (all === null) return `Destruyen ${HURTS[what]} ${whose}, como mucho el ${pct(R.salvoMost)} de los que haya${where}.`;
  const share = (R.salvoMost * Math.min(n, all)) / all;
  return `Destruyen cerca del ${pct(share)} de ${TARGET[what]} ${whose}${where}.${what === 'works'
    ? ` Fabricará menos el resto de la guerra. Mueren unos ${num(R.salvoCivil * share * works(hit[0]))} civiles y el rechazo mundial sube ${num(R.salvoAlarm)}.` : ''}`;
}

// What they go against, and the place of the map where they fall.
function aims({ war, side, orders, name }, from, kind) {
  const { what } = aimOf(from, orders.salvo?.[from]);
  const { who, at, name: place } = orders.salvo?.[from] ?? {};
  const none = (one) => one !== what && (war.week > 0 || one === 'works') && !useful(war, side, { what: one, who: one === what ? who : null }, kind);
  return `<fieldset class="orders kinds"><legend>Contra qué</legend>${Object.keys(AIMS).map((one) => (
    `<label class="chip"><input type="radio" name="salvo-what-${from}" id="salvo-${from}-at-${one}" data-salvo-what="${from}" value="${one}" ${one === what ? 'checked' : ''} ${
      none(one) ? 'disabled' : ''}>${CHIPS[one]}</label>`)).join('')}</fieldset>
    ${at ? `<p class="hint">Caen en el lugar que marcaste: ${escapeHtml(named({ what, name: place }, name(under(war, side, { what, who })[0]?.id ?? war[other(side)])))}.</p>` : ''}
    <p class="aim"><button type="button" id="aim-${from}" data-aim="${from}">${at ? 'Elegir otro lugar' : 'Elegir el lugar en el mapa'}</button>${
    at ? `<button type="button" id="loose-${from}" data-loose="${from}">Quitar el lugar</button>` : ''}</p>`;
}

/** The order to launch missiles from a place, in the stations of a campaign. */
export function missiles(b, from) {
  const { war, side, orders, campaign, icon, name } = b;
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
    ${aims(b, from, kind)}
    <label class="order" for="salvo-${from}">Lanzar esta semana <output id="out-salvo-${from}">${num(n)}</output></label>
    <input type="range" id="salvo-${from}" data-salvo="${from}" data-kind="${kind}" min="0" max="${most}" step="1" value="${n}" ${most ? '' : 'disabled'}>
    <p class="hint" id="salvo-${from}-note">${effect(war, side, from, { ...orders.salvo?.[from], kind, n }, name)}</p>`;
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
