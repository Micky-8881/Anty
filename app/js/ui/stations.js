// What each station of the command post shows, as HTML: the figures of its
// branch and the orders it gives. The panel around them is post.js.
import { aiOrders } from '../engine/ai.js';
import { BRANCHES, POWER } from '../engine/arsenal.js';
import { killed, living } from '../engine/people.js';
import { blockaded, shellWeeks } from '../engine/industry.js';
import { LEVELS } from '../engine/escalation.js';
import { garrison } from '../engine/occupation.js';
import { occupiedNow } from '../engine/peace.js';
import { R } from '../engine/params.js';
import { SIDES, fighting, other } from '../engine/roster.js';
import { shield } from './briefing.js';
import { aircraftTypes, alert, arrivals, deployed, drafted, hold, hotline, submarines, warships } from './facts.js';
import { big, chance, decimal, escapeHtml, list, num, pct, pct1 } from './format.js';
import { UNITS } from './units.js';
import { missiles, strike } from './launch.js';

const MOST = 6; // allies named one by one
const POSTURES = [
  { id: 'ofensiva', name: 'Ofensiva', own: R.offenseOwn, exposed: R.offenseExposed, pace: R.offenseAdvance },
  { id: 'equilibrada', name: 'Equilibrada' },
  { id: 'defensiva', name: 'Defensiva', own: R.defenseOwn, exposed: R.defenseExposed, pace: R.defenseAdvance },
];
const CLASSES = [['carriers', 'Portaaviones'], ['large', 'Cruceros y destructores'], ['small', 'Fragatas y corbetas'],
  ['amphib', 'Buques de asalto anfibio'], ['submarines', 'Submarinos que combaten']];
const DIVES = [['conventional', 'convencionales'], ['attack', 'nucleares de ataque'], ['cruise', 'nucleares con misiles de crucero']];

const change = (x) => `${pct(Math.abs(x - 1))} ${x > 1 ? 'más' : 'menos'}`;
const count = (n, [one, many]) => `${num(n)} ${Math.round(n) === 1 ? one : many}`;
const rows = (pairs) => `<dl class="rows">${pairs.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
const hint = (text) => (text ? `<p class="hint">${text}</p>` : '');
const some = (now, all) => `${num(now)} de ${num(all)}`;

const meter = (label, value, share, side) => `<div class="meter">
  <div class="meter-label"><span>${label}</span><strong>${value}</strong></div>
  <div class="track" aria-hidden="true"><span class="${side}" style="width:${100 * share}%"></span></div></div>`;

const slider = (key, label, { orders, war }) => `<fieldset class="orders" ${war.over ? 'disabled' : ''}>
  <label class="order" for="order-${key}">${label} <output id="out-${key}">${pct(orders[key])}</output></label>
  <input type="range" id="order-${key}" data-domain="${key}" min="0" max="100" step="5" value="${Math.round(100 * orders[key])}"></fieldset>`;

const inWords = (orders) => `postura ${orders.posture}, ejército al ${pct(orders.land)}, aviación al ${pct(orders.air)} y flota al ${pct(orders.sea)}`;

// Who fights with each side and who helps it before the first week, and the way to change it.
function alliances(war, name, campaign) {
  const some = (members) => {
    const names = members.sort((x, y) => y.milex - x.milex).map((m) => name(m.id));
    return names.length ? list(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} países más`] : names) : 'nadie';
  };
  const said = SIDES.map((side) => {
    const helpers = war.sides[side].members.filter((m) => m.role === 'socio');
    return `<li>Combaten con ${name(war[side])}: <b>${some(fighting(war.sides[side]).slice(1))}</b>${
      helpers.length ? ` <br>Envían material: <b>${some(helpers)}</b>` : ''}</li>`;
  });
  return `<div class="alliances"><h3>Alianzas</h3><ul>${said.join('')}</ul>
    ${campaign ? '' : '<button type="button" id="alliances">Elegir quién apoya a cada bando</button>'}</div>`;
}

// Those who live in the two countries at war, less the dead.
function people(war, name) {
  return `<dl class="rows people">${SIDES.map((side) => {
    const [member] = war.sides[side].members;
    const lost = killed(member);
    return `<div><dt>Habitantes de ${name(member.id)}<small>${lost ? `${num(lost)} ${lost === 1 ? 'muerto' : 'muertos'} en esta guerra` : 'sin muertos todavía'}</small></dt><dd>${big(living(member))}</dd></div>`;
  }).join('')}</dl>`;
}

function general({ war, orders, side, rival, me, foe, name, kept, campaign }) {
  const advice = aiOrders(war, side);
  const same = ['land', 'air', 'sea', 'posture'].every((key) => advice[key] === orders[key]);
  const morale = (who, s) => meter(`Moral de ${who}`, Math.round(war.sides[s].morale), war.sides[s].morale / 100, s);
  const { peace } = war;
  const held = occupiedNow(war);
  const land = peace?.signed && peace.land > 0
    ? meter(`Territorio que cede ${name(war[other(peace.winner)])}`, pct1(peace.land), peace.land, peace.winner)
    : meter(`Territorio de ${name(war.defender)} ocupado`, pct1(held), held, 'attacker');
  return `${war.week || war.over ? '' : alliances(war, name, campaign)}<h3>Cómo ${war.over ? 'terminó' : 'va'} la guerra</h3>
    ${land}
    ${morale(me, side)}${morale(foe, rival)}
    ${people(war, name)}
    ${hint(`Pierde quien se queda sin moral o sin el ${pct(R.peopleLimit)} de su gente. El atacante también gana si ocupa el ${pct(R.objective)} del territorio.`)}
    <fieldset class="orders postures" ${war.over ? 'disabled' : ''}><legend>Postura de tus fuerzas</legend>
      ${POSTURES.map(({ id, name: called, own, exposed, pace }) => `<label class="option"><input type="radio" name="posture" id="posture-${id}" value="${id}" ${
    orders.posture === id ? 'checked' : ''}><strong>${called}</strong><small>${own ? `Golpea ${change(own)}, recibe ${change(exposed)} y avanza ${change(pace)}`
    : 'Sin ventaja ni riesgo'}</small></label>`).join('')}
    </fieldset>
    ${war.over ? '' : `<p class="advice">${same ? 'Tus órdenes son las que propone el Estado Mayor.'
    : `El Estado Mayor propone ${inWords(advice)}. <button type="button" id="advice">Seguir el consejo</button>`}</p>`}
    ${war.over ? '' : `<div class="actions"><button type="button" id="advance4">Avanzar 4 semanas</button>
      <button type="button" id="restart">${!campaign ? 'Otra partida' : war.week ? 'Retirarte de la guerra' : 'No atacar todavía'}</button></div>`}
    ${hint(kept ? 'La partida se guarda sola en este navegador.' : 'Este navegador no permite guardar la partida: se pierde al cerrar la página.')}`;
}

const aircraftList = (id, side, { byId, data, icon }) => `<ul class="types">${aircraftTypes(id, { byId, air: data.air }).map(({ kind, n, models, generic }) => `<li>
  <img src="${icon(kind, side)}" width="30" height="24" alt=""><span>${generic ? 'Aviones de combate' : UNITS[kind][n === 1 ? 0 : 1]}<small>${
  generic ? 'Sin desglose por tipo: el mapa dibuja un caza genérico' : escapeHtml(models)}</small></span><strong>${num(n)}</strong></li>`).join('')}</ul>`;

// What the sources disagree on about the number of a type.
const counted = (id, { data }) => {
  const note = data.air[id]?.note;
  return note ? `<p class="hint">${escapeHtml(note.text)} ${note.links.map(([name, url]) => (
    `<a href="${url}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`)).join(' · ')}</p>` : '';
};

// The bombs without radiation of a campaign, ordered for the coming week.
function bombs({ war, side, orders }) {
  const { bombs: level, bombsLeft } = war.sides[side].members[0];
  if (!level) return '';
  const power = POWER[level];
  return `<h4>Bombas sin radiación</h4>
    ${rows([[BRANCHES.bombs.levels[level - 1], `quedan ${bombsLeft} de ${R.bombsPerWar}`]])}
    ${bombsLeft && !war.over ? `<button type="button" id="bomb" class="bomb" aria-pressed="${orders.bomb === true}">${orders.bomb ? 'Orden dada: cancelar' : 'Lanzar una esta semana'}</button>` : ''}
    ${hint(`Elimina el ${pct(R.bombTroops * power)} de las tropas enemigas del teatro y ${decimal(R.bombMorale * power)} puntos de moral. Causa unas ${
    num(R.bombCivilians * power)} víctimas civiles y suma ${decimal(R.bombAlarm * power)} al rechazo mundial. Necesita aviones en combate.`)}`;
}

function air(b) {
  const { war, side, mine, byId, flag } = b;
  const [first, ...allies] = fighting(war.sides[side]).map(({ id }) => byId[id]);
  const flying = allies.filter((c) => c.aircraft > 0).sort((x, y) => y.aircraft - x.aircraft);
  const held = hold(war, side, 'air');
  return `<h3>Aviación</h3>
    ${slider('air', 'Aviación en combate', b)}
    ${missiles(b, 'air')}
    ${bombs(b)}
    ${rows([['En el teatro ahora', some(mine.aircraft, mine.allAircraft)], ['Aviones perdidos', num(mine.lost.aircraft)],
    ['Tu parte del aire', held === null ? 'sin combates' : pct(held)]])}
    ${hint(`Con más del ${pct(R.bombingThreshold)} del aire, los bombardeos bajan la moral del otro bando y frenan su industria.`)}
    <h4>${flag(first.id)}</h4>
    ${first.aircraft > 0 || first.attackHelis > 0 ? aircraftList(first.id, side, b) : hint('No tiene aviones de combate.')}
    ${counted(first.id, b)}
    ${flying.slice(0, MOST).map((c) => `<details class="ally" data-key="${c.id}"><summary>${flag(c.id)}<span>${count(c.aircraft, ['avión', 'aviones'])}</span></summary>${
    aircraftList(c.id, side, b)}</details>`).join('')}
    ${flying.length > MOST ? hint(`Y ${count(flying.length - MOST, ['país más', 'países más'])} con aviones.`) : ''}`;
}

function sea(b) {
  const { war, side, rival, mine, theirs, byId, name } = b;
  const [own, enemy] = [warships(war, side, byId), warships(war, rival, byId)];
  const held = hold(war, side, 'sea');
  const [a, d] = [name(war.attacker), name(war.defender)];
  const block = !war.island ? `${d} tiene salida por tierra: no se le puede bloquear por mar.`
    : blockaded(war) ? `${a} bloquea a ${d}: le quita moral cada semana y el ${pct(R.blockadeProd)} de su producción.`
      : `${d} depende del mar: si ${a} domina el ${pct(R.blockadeThreshold)}, lo bloquea y le quita moral y producción.`;
  return `<h3>Flota</h3>
    ${slider('sea', 'Flota y submarinos en combate', b)}
    ${missiles(b, 'sea')}
    ${rows([['En el teatro ahora', some(mine.ships, mine.allShips)], ['Tu parte del mar', held === null ? 'sin combates' : pct(held)]])}
    <table class="fleet"><thead><tr><th>Al empezar</th><th class="${side}">Tu bando</th><th class="${rival}">Rival</th></tr></thead><tbody>
      ${CLASSES.map(([key, label]) => `<tr><th scope="row">${label}</th><td>${num(own[key])}</td><td>${num(enemy[key])}</td></tr>`).join('')}
      <tr class="lost"><th scope="row">Perdidos</th><td>${num(mine.lost.ships)}</td><td>${num(theirs.lost.ships)}</td></tr></tbody></table>
    ${hint(block)}`;
}

function subs(b) {
  const { war, side, rival, byId, name, foe } = b;
  const own = submarines(war, side, byId);
  const lines = own.flatMap((c) => DIVES.filter(([key]) => c[key] > 0).map(([key, label]) => [`${name(c.id)}, ${label}`, num(c[key])]));
  const enemy = submarines(war, rival, byId);
  const [fight, hidden] = [(c) => c.conventional + c.attack + c.cruise, (c) => c.ballistic]
    .map((of) => enemy.reduce((sum, c) => sum + of(c), 0));
  const armed = own.filter((c) => c.ballistic > 0);
  const answer = armed.map((c) => [`Disuasión: ${count(c.ballistic, ['submarino', 'submarinos'])} de ${name(c.id)} con misiles nucleares, ocultos en el mar`, 'Activa']);
  return `<h3>Submarinos</h3>
    ${lines.length + answer.length ? rows([...lines, ...answer]) : hint('Tu bando no tiene submarinos.')}
    ${answer.length ? hint('Los de misiles nucleares no combaten: garantizan la respuesta a un ataque nuclear.') : ''}
    ${lines.length ? slider('sea', 'Flota y submarinos en combate', b) + hint('Navegan con la flota y siguen la misma orden que Mar.') : ''}
    <h4>${foe} y sus aliados</h4>
    ${fight + hidden ? rows([['Submarinos que combaten', num(fight)], ...(hidden ? [['Con misiles nucleares, ocultos', num(hidden)]] : [])])
      + hint('En el mapa no los ves hasta que atacan.') : hint('No tienen submarinos.')}`;
}

// The land occupied, who lives there and the soldiers it takes to watch them.
function occupation(war, name) {
  const held = occupiedNow(war);
  if (!(held > 0)) return '';
  const { people, needed, soldiers } = garrison(war);
  return `<h4>Ocupación</h4>
    ${meter(`Ocupado de ${name(war.defender)}`, `${pct1(held)} · ${big(people)} ${people >= 1e6 ? 'de ' : ''}habitantes`, held, 'attacker')}
    ${rows([['Vigilan lo ocupado', `${num(soldiers)} de ${num(needed)} necesarios`]])}
    ${hint(`Hacen falta ${R.garrisonPer1000} soldados por cada 1.000 habitantes. ${name(war.attacker)} dedica a eso como mucho el ${pct(R.garrisonMax)
    } de los que tiene allí, y esos no pelean en el frente.`)}`;
}

function land(b) {
  const { war, side, mine, name } = b;
  const { called, sent } = drafted(war, side);
  const { access, expeditionary, counts, toll } = war.sides[side].members[0];
  const { supply } = war.sides[side];
  const weeks = shellWeeks(war, side);
  const ashore = war.sides.attacker.members.some((m) => m.ground.theater > 0);
  const notes = [];
  if (side === 'attacker') {
    notes.push(expeditionary ? `Lejos de casa puedes enviar como mucho el ${pct(R.expeditionGround)} de tu ejército.`
      : `Como atacante puedes mover como mucho el ${pct(R.attackCommit)} de tu ejército: el resto cuida tus fronteras.`);
    if (!access.land && access.sea && !ashore) {
      notes.push(`Para desembarcar conviene dominar antes el aire y el mar: el Estado Mayor espera a tener el ${pct(R.invasionControl)} de los dos y barcos para llevar un ejército suficiente.`);
    }
  } else if (!ashore) notes.push(`Todavía no hay tropas enemigas en ${name(war.defender)}.`);
  if (supply < 0.995) notes.push(`Faltan obuses: tus tropas pelean al ${pct(supply)}.`);
  return `<h3>Ejército</h3>
    ${slider('land', 'Ejército en el frente', b)}
    ${missiles(b, 'land')}
    ${rows([['Soldados en el frente', num(mine.front)], ['En camino', num(mine.coming)], ['En casa y en reserva', num(mine.home)],
    ...(war.week ? [['Llamados a filas esta semana', num(called)], ['Enviados al frente esta semana', num(sent)]] : []),
    ['Tanques en el frente', num(mine.tanksFront)], ['Tanques en camino', num(mine.tanksComing)], ['Tanques en casa', num(mine.tanksHome)],
    ['Soldados perdidos', num(mine.lost.soldiers)], ['Tanques perdidos', num(mine.lost.tanks)],
    ...(counts.drones ? [['Drones y robots que compraste', num(counts.drones - toll.drones)], ['Drones y robots perdidos', num(toll.drones)]] : []),
    ['Reserva de obuses', weeks === null ? 'sin dato' : `${decimal(weeks)} semanas`]])}
    ${notes.map(hint).join('')}
    ${occupation(war, name)}`;
}

const capital = (word) => word[0].toUpperCase() + word.slice(1);
const ladder = (step) => `<ol class="ladder" aria-label="Alerta nuclear">${LEVELS.map((level, i) => (
  `<li class="rung${i}"${i === step ? ' aria-current="true"' : ''}>${capital(level)}</li>`)).join('')}</ol>`;

// The direct line between the United States and Russia, to draw the war back.
function telephone({ war, side, name }) {
  const line = hotline(war, side);
  const said = {
    talking: () => `<p>${name('USA')} y ${name('RUS')} están hablando: ${line.left === 1 ? 'queda 1 semana' : `quedan ${line.left} semanas`}. El riesgo nuclear entre los dos baja al ${
      pct(R.hotlineCalm)} y es más fácil un alto el fuego.</p>`,
    ringing: () => `<p class="ringing">${name(line.theirs)} está llamando.</p><button type="button" class="phone" id="hotline">Contestar</button>`,
    silent: () => `<p>${name(line.theirs)} no contestó. Puedes volver a llamar la semana que viene.</p>`,
    ready: () => `<button type="button" class="phone" id="hotline">${war[side] === line.mine ? `Llamar a ${name(line.theirs)}`
      : `Pedir a ${name(line.mine)} que llame a ${name(line.theirs)}`} (${pct(line.odds)})</button>
      ${hint(`Si contestan, el riesgo nuclear entre los dos baja al ${pct(R.hotlineCalm)} durante ${R.hotlineWeeks} semanas y es más fácil un alto el fuego.`)}`,
  };
  return `<h4>Teléfono rojo</h4>
    ${line ? said[line.status]() : hint(war.over ? 'La guerra terminó.' : 'Existe desde 1963 y solo une a Estados Unidos y Rusia: sirve si están en bandos contrarios.')}`;
}

function nuclear(b) {
  const { war, side, rival, byId, name, me, foe } = b;
  const { level, step, used, risk, soon } = alert(war);
  // Each week in a row at the edge brings the first launch closer.
  const edge = level === 'on' && !war.over ? [[me, side], [foe, rival]].filter(([, s]) => war.brink[s] > 0).map(([who, s]) => (
    `<p class="ringing">${who} lleva ${war.brink[s] === 1 ? '1 semana' : `${war.brink[s]} semanas seguidas`} al borde: el riesgo sube cada semana que pasa sin hablar.</p>`)).join('') : '';
  const guard = shield(war);
  const { shield: stops } = war.sides[side].members[0]; // the one of a campaign
  const holds = stops >= R.shieldHolds;
  const heads = (s) => fighting(war.sides[s]).filter((m) => m.nukes > 0).map((m) => [name(m.id), num(m.nukes)]);
  const hidden = (s) => submarines(war, s, byId).reduce((sum, c) => sum + c.ballistic, 0);
  const own = heads(side);
  const enemy = heads(rival);
  const block = (title, arms, s) => `<h4>${title}</h4>${arms.length ? rows([...arms.map(([who, n]) => [`Ojivas de ${who}`, n]),
    ['Submarinos con misiles nucleares', num(hidden(s))]]) : hint('Sin armas nucleares.')}`;
  const mine = war.conquest && side === 'attacker'; // in a campaign one only launches if one says so
  const why = level === 'off' ? 'En esta guerra las armas nucleares están desactivadas. Puedes permitirlas en las opciones de la partida.'
    : `En el modelo solo puede usarlas uno de los dos países en guerra. El peligro crece con la moral que pierde, hasta el máximo con ${
      R.existentialMorale}, y con el territorio que le ocupan al defensor, hasta el máximo con el ${pct(R.existentialControl)}. Desde ahí, cada semana seguida sin hablar suma un ${pct(R.brinkGrowth)} a ese riesgo: tarde o temprano, alguien lanza el primer ataque. Si el otro bando también las tiene, el riesgo baja al ${pct(R.deterrence)}.`;
  return `<h3>Armas nucleares</h3>
    ${used ? `<p class="ringing">${name(war.over.launch.by)} lanzó el primer ataque${war.over.launch.answer ? ` y ${name(war.over.launch.answer)} respondió` : ''}. ${war.over.launch.from ? 'Tú diste la orden.' : 'El riesgo se cumplió.'}</p>` : level === 'on' ? ladder(step) : ''}${edge}
    ${level === 'off' || used ? '' : rows([...(mine ? [] : [[`Riesgo de que ${me} las use esta semana`, chance(risk[side])]]), [`Riesgo de que ${foe} las use esta semana`, chance(risk[rival])],
    ['En 10 semanas así, de que las use alguno', chance(soon)]])}
    ${mine ? strike(b) : ''}
    ${level === 'off' ? '' : telephone(b)}
    ${hint(why)}
    ${stops && enemy.length && level !== 'off' && !war.over ? hint(`Tu escudo detendría el ${pct(stops)} de un ataque nuclear: ${holds ? 'tu campaña seguiría, con daños' : 'no basta y tu campaña terminaría'}.`) : ''}
    ${guard ? hint(`${guard.text.replace(/\{(\w+)\}/g, (_, id) => name(id))} <a href="${guard.url}" target="_blank" rel="noopener">Fuente</a>`) : ''}
    ${used && mine ? '' : `${block('Tu bando', own, side)}${block('El rival', enemy, rival)}`}
    ${level === 'off' || mine ? '' : hint(`No hay una orden para usarlas: ${holds ? 'lo decide el modelo' : 'si alguien las usa, pierden todos'}.`)}`;
}

function intel({ war, rival, theirs, foe, name }) {
  const plan = aiOrders(war, rival);
  const { troops, fleets } = arrivals(war, rival);
  const weeks = shellWeeks(war, rival);
  const when = (n) => (n === 1 ? 'en 1 semana' : `en ${n} semanas`);
  const coming = [...troops.map((t) => [`${count(t.soldiers, ['soldado', 'soldados'])} de ${name(t.id)}`, when(t.weeks)]),
    ...fleets.map((f) => [`La flota de ${name(f.id)}`, when(f.weeks)])];
  return `<h3>Inteligencia sobre ${foe}</h3>
    ${war.over ? '' : `<h4>Qué prepara para la semana que viene</h4>
    ${rows([['Postura', plan.posture], ['Ejército en el frente', pct(plan.land)], ['Aviación en combate', pct(plan.air)], ['Flota en combate', pct(plan.sea)]])}`}
    <h4>Qué tiene su bando</h4>
    ${rows([['Moral', Math.round(war.sides[rival].morale)], ['Soldados en el frente', num(theirs.front)],
    ['Soldados en casa y en reserva', num(theirs.home)],
    ...(war.week ? [['Llamados a filas esta semana', num(drafted(war, rival).called)]] : []),
    ['Tanques en el frente', some(theirs.tanksFront, theirs.tanks)],
    ['Aviones en el teatro', some(theirs.aircraft, theirs.allAircraft)], ['Buques en el teatro', some(theirs.ships, theirs.allShips)],
    ['Reserva de obuses', weeks === null ? 'sin dato' : `${decimal(weeks)} semanas`]])}
    <h4>Refuerzos en camino</h4>
    ${coming.length ? rows(coming.slice(0, MOST)) : hint('Ninguno.')}
    ${coming.length > MOST ? hint(`Y ${count(coming.length - MOST, ['envío más', 'envíos más'])}.`) : ''}
    ${hint('Tu inteligencia siempre acierta: es una regla del juego.')}`;
}

/** The stations in their order; the last one, diplomacy, has a panel of its own. */
export const STATIONS = [
  { id: 'general', name: 'General', icon: 'chief', branch: 'chief', show: general },
  { id: 'air', name: 'Aire', icon: 'heavy', branch: 'air', show: air },
  { id: 'sea', name: 'Mar', icon: 'destroyer', branch: 'sea', show: sea },
  { id: 'subs', name: 'Submarinos', icon: 'sub', branch: 'sea', show: subs },
  { id: 'land', name: 'Tierra', icon: 'tank', branch: 'land', show: land },
  { id: 'nuclear', name: 'Nuclear', icon: 'nuclear', branch: 'chief', show: nuclear },
  { id: 'intel', name: 'Inteligencia', icon: 'intel', branch: 'chief', show: intel },
  { id: 'diplomacy', name: 'Diplomacia', icon: 'diplomacy', branch: 'chief', show: null },
];

/**
 * What a station needs to know of a game { war, orders, side, kept (whether it
 * can be saved) }; icon(shape, side) gives the address of a picture.
 */
export function survey({ war, orders, side, kept, campaign }, { byId, data, icon }) {
  const rival = other(side);
  const name = (id) => escapeHtml(byId[id].name);
  return { war, orders, side, rival, kept, campaign, byId, data, icon, name, me: name(war[side]), foe: name(war[rival]),
    flag: (id) => `<b><span aria-hidden="true">${byId[id].flag}</span> ${name(id)}</b>`,
    mine: deployed(war, side), theirs: deployed(war, rival) };
}
