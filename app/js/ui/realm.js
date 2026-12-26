// The government of a campaign: what comes in and goes out, the factories, the
// army, the research, the next target and what has been conquered. It takes the place of the
// command post while there is peace.
import { act, ARMS, begun, budget, capacity, delay, fears, limits, mindPrice, missing, plantPrice, price, prize, warConfig, watch } from '../engine/realm.js';
import { R } from '../engine/params.js';
import { scout } from '../engine/scout.js';
import { BRANCHES, DRONES, FIELDS, FLEET } from '../engine/arsenal.js';
import { emissions } from '../engine/planet.js';
import { scientists } from '../engine/atom.js';
import { arsenalOf, caught, indexed, isWhole, rank, shieldOf, soldiers, soldierCost, yieldOf } from '../engine/world.js';
import { createTabs } from './tabs.js';
import { iconUrl } from './sprites.js';
import { big, decimal, dollars, escapeHtml, list, num, pct, pct1, span, withNames } from './format.js';
import { labPage } from './lab.js';
import { ARMORY, GROUPS, owned } from './arms.js';
import { counted, skyline } from './skyline.js';
import { park } from '../anim/park.js';

const TABS = [
  { id: 'money', name: 'Economía', icon: 'factory' },
  { id: 'army', name: 'Ejército', icon: 'tank' },
  { id: 'lab', name: 'Tecnología', icon: 'atom' },
  { id: 'targets', name: 'Conquistar', icon: 'post-chief' },
  { id: 'empire', name: 'Imperio', icon: 'carrier' },
];
const YEAR = 52;
const RUNS = 40; // quick wars for each target
const NEAR = 10; // targets on the list
const MADE = { tanks: 'Tanques', aircraft: 'Cazas', ships: 'Buques', missiles: 'Misiles', drones: 'Drones', space: 'Satélites' };
const FULL_BAR = 100;
const EARTH = 6371; // km from its centre to the ground

/** The date of a campaign: «Año 3, mes 5». */
export const date = (week) => `Año ${1 + Math.floor(week / YEAR)}, mes ${1 + Math.floor(((week % YEAR) * 12) / YEAR)}`;

const row = (name, value, small = '') => `<div><dt>${name}${small ? `<small>${small}</small>` : ''}</dt><dd>${value}</dd></div>`;
const hint = (text) => `<p class="hint">${text}</p>`;
const flagged = ({ flag, name }) => `<span aria-hidden="true">${flag}</span> ${escapeHtml(name)}`;
const meter = (label, value, part, tone = 'defender') => `<div class="meter"><div class="meter-label"><span>${label}</span><strong>${value}</strong></div>
  <div class="track" role="img" aria-label="${label}: ${value}"><span class="${tone}" style="width:${FULL_BAR * Math.min(1, Math.max(0, part))}%"></span></div></div>`;

/** The countries that can be the next target, the nearest first: neighbours of the empire and then by distance. */
export function candidates(realm, world) {
  const { byId } = indexed(world);
  const own = [realm.you, ...Object.keys(realm.lands).filter((id) => isWhole(realm.lands[id]))];
  const free = ({ id, annexed }) => id !== realm.you && !annexed;
  const near = new Set(own.flatMap((id) => byId[id].borders).filter((id) => byId[id] && free(byId[id])));
  const home = byId[realm.you];
  const far = (c) => {
    const [a, b] = [home, c].map(({ lat, lng }) => [(lat * Math.PI) / 180, (lng * Math.PI) / 180]);
    return Math.acos(Math.min(1, Math.sin(a[0]) * Math.sin(b[0]) + Math.cos(a[0]) * Math.cos(b[0]) * Math.cos(a[1] - b[1])));
  };
  return world.countries.filter(free).map((c) => ({ id: c.id, near: near.has(c.id), far: far(c) }))
    .sort((a, b) => b.near - a.near || a.far - b.far);
}

/**
 * act(move) makes a decision of engine/realm.js, pass(weeks) lets time go by,
 * aim(id) picks the target, attack() starts the war, afresh() begins another campaign.
 */
export function createRealmPanel(root, { data, act: decide, pass, aim, attack, afresh }) {
  root.innerHTML = `
    <header class="post-head">
      <h2 id="realm-title">Gobierno</h2>
      <p class="who" id="realm-who"></p>
      <div class="stations" id="realm-tabs" role="tablist" aria-label="Áreas del gobierno">${TABS.map(({ id, name }, i) => `
        <button type="button" role="tab" id="realm-${id}" data-tab="${id}" aria-controls="realm-body" aria-selected="${!i}" ${i ? 'tabindex="-1"' : ''}>
          <img width="30" height="24" alt=""><span>${name}</span></button>`).join('')}</div>
    </header>
    <div class="post-body" id="realm-body" role="tabpanel" tabindex="0"></div>
    <footer class="post-foot"><button type="button" class="go" id="pass-quarter">Avanzar 3 meses</button><button type="button" id="pass-year">Avanzar 1 año</button></footer>`;
  const $ = (selector) => root.querySelector(selector);
  let game = null; // { realm, world, target, kept }
  let open = 'money';
  let sure = ''; // what has been asked once: whether to leave the campaign or to give up the bomb
  let said = ''; // what the last decision did
  let known = new Map(); // target → what its quick wars say
  let about = ''; // the state of the realm those wars are about
  let ticket = 0;
  let field = FIELDS[0]; // of research
  const picked = Object.fromEntries(Object.entries(GROUPS).map(([group, { first }]) => [group, first])); // the type to buy in each group

  // ---------------------------------------------------------------- pieces

  // A slider to choose how much and a button to do it. `most` is what can be asked for.
  const lever = ({ id, label, most, button, none }) => (most > 0 ? `<div class="lever" data-lever="${id}">
      <label class="order" for="lever-${id}"><span>${label}</span><output id="lever-${id}-out" for="lever-${id}"></output></label>
      <div class="lever-do"><input type="range" id="lever-${id}" min="0" max="${Math.min(FULL_BAR, Math.ceil(most))}" value="0" step="1">
        <button type="button" id="lever-${id}-go" data-go="${id}" disabled>${button}</button></div>
      <small id="lever-${id}-note" role="status"></small></div>`
    : `<div class="lever"><p class="order"><span>${label}</span></p><small>${none}</small></div>`);

  // What each lever asks for with its slider at `part` (0 to 1): { move, says, note }.
  const levers = {
    civil({ realm }, part) {
      const money = part * realm.chest;
      const gain = money / R.icor;
      return { move: { do: 'civil', money }, says: dollars(money),
        note: `En 1 año produce ${dollars(gain)} más al año y ${dollars(R.civilTake * gain)} van a tu caja.` };
    },
    recruit({ realm }, part) {
      const n = Math.round(part * limits(realm, data).recruit);
      const year = n * soldierCost(indexed(data).byId[realm.you], data);
      return { move: { do: 'recruit', n }, says: num(n),
        note: `Cuesta ${dollars((year * R.recruitWeeks) / YEAR)} formarlos y luego ${dollars(year)} al año. Listos en ${R.recruitWeeks} semanas.` };
    },
    dismiss({ realm }, part) {
      const n = Math.round(part * limits(realm, data).dismiss);
      return { move: { do: 'dismiss', n }, says: num(n), note: `Ahorras ${dollars(n * soldierCost(indexed(data).byId[realm.you], data))} al año.` };
    },
    train({ realm }, part) {
      const n = Math.round(part * limits(realm, data).train);
      return { move: { do: 'train', n }, says: num(n), note: `Cuesta ${dollars(n * mindPrice(realm, data))}. Listos en ${R.mindYears} años.` };
    },
  };
  for (const kind of Object.keys(MADE)) {
    levers[`plant-${kind}`] = ({ realm }, part) => {
      const n = Math.round(part * limits(realm, data).plant[kind]);
      return { move: { do: 'plant', kind, n }, says: `+${num(n)} al año`, note: `Cuesta ${dollars(n * plantPrice(realm, kind, data))}. Lista en 1 año.` };
    };
  }
  for (const kind of Object.keys(ARMORY)) {
    levers[`buy-${kind}`] = ({ realm }, part) => {
      const n = Math.round(part * limits(realm, data).buy[kind]);
      const time = delay(realm, kind, n, data);
      const lift = kind === 'amphib' ? ` Entre todos desembarcan ${num(n * R.liftPerAmphib)} soldados más por semana.` : '';
      return { move: { do: 'buy', kind, n }, says: num(n),
        note: `Cuesta ${dollars(n * price(realm, kind, data))}. ${time !== null ? `Listo en ${span(time)}.` : 'Con las sanciones nadie te los vende.'}${lift}` };
    };
  }
  const asked = (id) => {
    const slider = $(`#lever-${id}`);
    return levers[id](game, Number(slider.value) / Number(slider.max));
  };
  function show(id) {
    const { move, says, note } = asked(id);
    const some = (move.n ?? move.money) > 0;
    $(`#lever-${id}-out`).textContent = says;
    $(`#lever-${id}`).setAttribute('aria-valuetext', says);
    $(`#lever-${id}-note`).textContent = some ? note : '';
    $(`#lever-${id}-go`).disabled = !some;
  }

  // What is being built or is on its way.
  function pending(kinds, { orders = false, title = 'h4' } = {}) {
    const { realm } = game;
    const NAMES = { civil: (n) => `Industria civil: +${dollars(n)} de producción al año`, soldiers: (n) => `${num(n)} soldados en formación`, minds: (n) => `${num(n)} científicos en formación`,
      tanks: (n) => `Fábrica: +${num(n)} tanques al año`, aircraft: (n) => `Fábrica: +${num(n)} cazas al año`, ships: (n) => `Astillero: +${num(n)} buques al año`,
      missiles: (n) => `Fábrica: +${num(n)} misiles al año`, drones: (n) => `Fábrica: +${num(n)} drones al año`, space: (n) => `Industria espacial: +${num(n)} satélites al año` };
    const works = realm.works.filter(({ kind }) => kinds.includes(kind)).sort((a, b) => a.ready - b.ready)
      .map(({ kind, gain, ready }) => row(NAMES[kind](gain), span((ready - realm.week) / YEAR)));
    const coming = orders ? Object.keys(ARMORY).filter((kind) => realm.orders[kind] > 0)
      .map((kind) => row(`Pedido: ${ARMORY[kind].name}`, num(Math.ceil(realm.orders[kind])), `listo en ${span(delay(realm, kind, 0, data) ?? Infinity)}`)) : [];
    return works.length + coming.length ? `<${title}>En camino</${title}><dl class="rows">${[...works, ...coming].join('')}</dl>` : '';
  }

  // What keeps a kind of arms from being bought, and where to put it right.
  function locked(kind) {
    const need = missing(game.realm, kind, data);
    if (!need) return '';
    if (need === 'mar') return hint('Tu país no tiene salida al mar: conquista antes un país con costa.');
    const { field: where, levels } = BRANCHES[need[0]];
    return `<p class="locked">Antes tienes que investigar «${levels[need[1] - 1]}».</p>
      <button type="button" id="learn-${kind}" data-learn="${where}">Ir a Tecnología</button>`;
  }
  const buying = (kind) => {
    const { realm } = game;
    return locked(kind) || lever({ id: `buy-${kind}`, label: `Comprar ${ARMORY[kind].name[0].toLowerCase()}${ARMORY[kind].name.slice(1)}`, most: limits(realm, data).buy[kind], button: 'Comprar',
      none: `Uno cuesta ${dollars(price(realm, kind, data))}: no alcanza.` });
  };
  // The types of a group as cards to choose from, and how to buy the one that is chosen.
  function shop(group) {
    const { realm, world } = game;
    const { title, kinds, about } = GROUPS[group];
    const me = indexed(world).byId[realm.you];
    const kind = picked[group];
    return `<h3>${title}</h3>
      <div class="arms" role="radiogroup" aria-label="${title}">${kinds.map((one) => {
    const closed = Boolean(missing(realm, one, data));
    return `<label class="arm${closed ? ' closed' : ''}"><input type="radio" name="arms-${group}" id="pick-${one}" value="${one}" data-group="${group}" ${one === kind ? 'checked' : ''}>
        <img src="${iconUrl(ARMORY[one].icon)}" width="30" height="24" alt=""><strong>${ARMORY[one].name}</strong>
        <small>${closed ? 'por investigar' : `tienes ${num(owned(one, realm, me))}`}</small></label>`;
  }).join('')}</div>
      <p>${ARMORY[kind].worth} Uno cuesta ${dollars(price(realm, kind, data))}.</p>
      ${buying(kind)}${about ? hint(about) : ''}`;
  }

  // The people of the country and what the wars have taken from it.
  function people({ realm, world }) {
    const me = indexed(world).byId[realm.you];
    const { total, year, known: published } = scientists(realm, data);
    const gone = Object.entries(realm.gone).filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]);
    return `<h3>Habitantes</h3>
      <dl class="rows">${row('Viven en tu país', big(me.pop), realm.wars.length ? 'con lo conquistado' : '')}
        ${row('Científicos', num(Math.floor(total)), published ? `Banco Mundial, ${year}` : 'cálculo del juego, sin dato publicado')}
        ${gone.slice(0, 6).map(([id, n]) => row(`Muertos que le faltan a ${flagged(byIdReal(id))}`, big(Math.round(n)), `el ${pct1(n / byIdReal(id).pop)} de su gente`)).join('')}</dl>
      ${hint(`Cada muerto se resta de la población del país: con menos gente hay menos dinero y menos soldados. Vuelve a crecer un ${pct1(R.popGrowth)} al año. En una guerra, un país que pierde al ${pct(R.peopleLimit)} de su gente no puede seguir.`)}`;
  }

  // The CO2 of the country and of the whole planet.
  function planet({ realm }) {
    const { known: figure, own, before, world: now, start, cut } = emissions(realm, data);
    if (!start) return '';
    const tons = (x) => `${x < 100 ? decimal(x) : num(x)} Mt`;
    const change = (x, was) => (Math.abs(x - was) < 0.0005 * was ? 'como al empezar' : `${x < was ? '−' : '+'}${pct1(Math.abs(x - was) / was)}`);
    return `<h3>El planeta</h3>
      ${figure ? meter('CO₂ de tu país y lo conquistado', `${tons(own)} al año · ${change(own, before)}`, own / before, 'smog') : hint('No hay dato del CO₂ de tu país.')}
      ${meter('CO₂ de todo el mundo', `${tons(now)} al año · ${change(now, start)}`, now / start, 'smog')}
      ${hint(`Mt: millones de toneladas (${data.climate.year}, Banco Mundial). Tus fábricas nuevas contaminan el ${pct(R.newDirt)} de lo que las viejas. ${cut ? `Tu energía limpia quita el ${pct(cut)}` : 'La energía limpia, en Tecnología, quita aún más'}, y los demás países copian una parte.`)}`;
  }

  // ------------------------------------------------------------------ tabs

  const pages = {
    money({ realm }) {
      const { own, lands, civil, upkeep, sanctions, nuclear, total } = budget(realm, data);
      const most = limits(realm, data);
      const made = capacity(realm, data);
      const minus = (x) => (x > 0 ? `−${dollars(x)}` : '0 US$');
      const view = park(realm, data);
      const figure = emissions(realm, data);
      return `<h3>Tu dinero</h3>
        <dl class="rows"><div class="total"><dt>En caja</dt><dd id="chest">${dollars(realm.chest)}</dd></div>
          ${row('Tu país', dollars(own))}${lands > 0 ? row('Tierra conquistada', dollars(lands)) : ''}${civil > 0 ? row('Industria civil', dollars(civil)) : ''}
          ${upkeep > 0 ? row('Soldados nuevos', minus(upkeep)) : ''}${sanctions > 0 ? row('Sanciones', minus(sanctions), nuclear > 0 ? 'por el rechazo mundial' : '') : ''}
          ${nuclear > 0 ? row('Sanciones', minus(nuclear), 'por tus armas nucleares') : ''}
          <div class="total"><dt>Cada año</dt><dd id="income">${total < 0 ? minus(-total) : dollars(total)}</dd></div></dl>
        ${realm.ruin > 0 ? `<p class="error">El ataque nuclear destruyó parte de tu economía: aún falta por rehacer el ${pct(realm.ruin)}, unos ${span(realm.ruin * R.rebuildYears)}.</p>` : ''}
        ${total < 0 ? '<p class="error">Gastas más de lo que entra: si la caja se vacía, se irán soldados.</p>' : ''}
        <h3>Tu industria</h3>
        ${skyline(view)}
        <p class="counted">${counted(view)}</p>
        ${figure.known ? meter('Contaminación frente a hoy', pct(figure.own / figure.before), figure.own / figure.before, 'smog') : ''}
        <h3>Industria civil</h3>
        ${lever({ id: 'civil', label: 'Invertir', most: realm.chest >= 1 ? FULL_BAR : 0, button: 'Invertir', none: 'No hay dinero en la caja.' })}
        ${hint(`Lo que inviertes vuelve en unos ${decimal(R.icor / R.civilTake)} años y después sigue dando dinero. Las fábricas nuevas sustituyen a las viejas, que contaminan más. El dibujo es orientativo.`)}
        <h3>Industria militar</h3>
        ${Object.entries(MADE).filter(([kind]) => kind !== 'space' || arsenalOf(realm, data).shield >= FLEET.interceptors.level).map(([kind, name]) => lever({ id: `plant-${kind}`, most: most.plant[kind], button: 'Ampliar',
    label: `${name}: haces ${made[kind].own >= 1 || !made[kind].own ? num(made[kind].own) : decimal(made[kind].own)} al año`,
    none: realm.chest < plantPrice(realm, kind, data) ? `Hacer uno más al año cuesta ${dollars(plantPrice(realm, kind, data))}.` : 'Este año ya no puede crecer más.' })).join('')}
        ${hint('Con fábrica propia las armas salen más baratas y llegan antes, y en la guerra repones lo que pierdes.')}
        ${pending(['civil', ...Object.keys(MADE)])}`;
    },

    army({ realm, world }) {
      const me = indexed(world).byId[realm.you];
      const most = limits(realm, data);
      const { posted } = watch(realm, data);
      const ships = ['carriers', 'amphib', 'cruisers', 'destroyers', 'frigates', 'corvettes', 'subsNuclear', 'subsConv'].reduce((sum, type) => sum + (me[type] ?? 0), 0);
      const drones = DRONES.reduce((sum, type) => sum + (me[type] ?? 0), 0);
      const orbiting = Object.keys(FLEET).reduce((sum, type) => sum + Math.floor(realm.extra[type]), 0);
      return `<h3>Tus fuerzas</h3>
        <dl class="rows">${row('Soldados para la guerra', num(me.active))}${posted >= 1 ? row('Vigilan lo conquistado', num(posted)) : ''}
          ${row('Reservistas', num(me.reserve))}${row('Tanques', num(me.tanks))}${row('Aviones de combate', num(me.aircraft))}${row('Buques y submarinos', num(ships))}
          ${row('Desembarcan por semana', `${num(R.liftPerAmphib * (me.amphib ?? 0))} soldados`, `con ${num(me.amphib ?? 0)} ${me.amphib === 1 ? 'buque anfibio' : 'buques anfibios'}`)}
          ${drones ? row('Drones y robots', num(drones)) : ''}${me.nukes > 0 ? row('Ojivas nucleares', num(me.nukes)) : ''}
          ${orbiting ? row('Naves y satélites de defensa', num(orbiting), 'en órbita') : ''}</dl>
        <h3>Soldados</h3>
        ${lever({ id: 'recruit', label: 'Reclutar', most: most.recruit, button: 'Reclutar', none: realm.chest < 1 ? 'No hay dinero en la caja.' : 'Ya hay tanta gente en formación o en filas como el país puede dar.' })}
        ${most.dismiss > 0 ? lever({ id: 'dismiss', label: 'Licenciar a los nuevos', most: most.dismiss, button: 'Licenciar', none: '' }) : ''}
        ${pending(['soldiers'], { orders: true, title: 'h3' })}
        ${caught(realm) ? '<p class="error">Nadie te vende armas: tus armas nucleares están sancionadas. Solo llega lo que hacen tus fábricas.</p>' : ''}
        ${Object.keys(GROUPS).map(shop).join('')}
        <h3>Armas nucleares</h3>
        <p>${ARMORY.warheads.worth}</p>
        ${buying('warheads')}
        ${hint(`Los precios de los tanques, los cazas de hoy, los buques, los misiles, los drones de combate, los satélites y las ojivas salen de compras o presupuestos reales; los de lo que aún no existe son reglas del juego. Importar cuesta ${decimal(R.importFactor)} veces más que fabricar; nadie vende misiles, ojivas ni satélites.`)}`;
    },

    lab: ({ realm }) => labPage(realm, data, iconUrl, field, `${lever({ id: 'train', label: 'Formar científicos', most: limits(realm, data).train, button: 'Formar',
      none: realm.works.some(({ kind }) => kind === 'minds') ? 'Ya se forman tantos como puede enseñar tu país.' : `Formar a uno cuesta ${dollars(mindPrice(realm, data))}: no alcanza, o no hay quien enseñe.` })}${pending(['minds'])}`),

    targets({ realm, world, target }) {
      const { byId } = indexed(world);
      const country = byId[target];
      const { now, later, people, km2, soldiers: need } = prize(realm, target, data);
      const joined = fears(realm, target, data).map((id) => byId[id].name);
      const found = known.get(target);
      const treaty = game.war.sides.defender.members.slice(1);
      const allies = treaty.filter(({ role, id }) => role !== 'socio' && !fears(realm, target, data).includes(id)).map(({ id }) => byId[id].name);
      const some = (names) => (names.length > 6 ? `${list([...names.slice(0, 5), `${names.length - 5} más`])}` : list(names));
      const after = R.alarmWar + R.alarmAnnex * (1 - (realm.lands[target]?.share ?? 0));
      const near = candidates(realm, world);
      const shown = near.filter(({ id }) => id !== target).slice(0, NEAR);
      return `<h3>${flagged(country)}</h3>
        <div id="chance">${chance(found)}</div>
        <dl class="rows">
          ${row('Dinero al año', dollars(now), 'recién anexionado')}${row('Dinero al año', dollars(later), `tras ${R.integrationYears} años bien vigilado`)}
          ${row('Territorio', `${num(km2)} km²`)}${row('Habitantes', big(Math.round(people)), realm.gone[target] >= 1 ? `murieron ${big(Math.round(realm.gone[target]))}` : '')}
          ${row('Soldados para vigilarlo', num(need), `tienes ${num(soldiers(realm, data))}`)}
          ${row('Rechazo mundial', `+${num(after)}`, 'si te lo quedas entero')}</dl>
        ${allies.length ? `<p>Lo defienden por tratado: ${escapeHtml(some(allies))}.</p>` : ''}
        ${joined.length ? `<p>Entran por miedo a ti: ${escapeHtml(some(joined))}.</p>` : ''}
        <button type="button" class="go" id="attack" ${game.war.over ? 'disabled' : ''}>Atacar a ${escapeHtml(country.name)}</button>
        ${game.war.over ? '<p class="error">Tu ejército no puede llegar hasta allí.</p>' : ''}
        <h3>Otros objetivos cerca</h3>
        <ul class="aims">${shown.map(({ id, near: border, far }) => `<li><button type="button" data-aim="${id}">
          <span>${flagged(byId[id])}<small>${border ? 'vecino' : `a ${num(Math.round((far * EARTH) / 100) * 100)} km`} · ${dollars(prize(realm, id, data).later)} al año</small></span>
          <strong data-odds="${id}">${short(known.get(id))}</strong></button></li>`).join('')}</ul>
        ${hint('Puedes elegir cualquier país del mundo en el menú de arriba.')}`;
    },

    empire({ realm, world, first, kept }) {
      const { byId } = indexed(world);
      const { need, posted, cover } = watch(realm, data);
      const places = rank(world, realm.you);
      const lands = Object.entries(realm.lands).sort(([a, x], [b, y]) => y.share * byIdReal(b).gdp - x.share * byIdReal(a).gdp);
      const war = ({ against, week, result, launch, land, signed }) => row(flagged(byId[against]), launch || result === 'nuclear' ? 'ataque nuclear' : land >= 1 ? 'anexionado'
        : land > 0 ? `${pct1(land)} ${signed ? 'por tratado' : 'sin tratado'}` : land < 0 ? `pierdes el ${pct1(-land)}` : 'sin cambios', date(week));
      return `<h3>Tu lugar en el mundo</h3>
        <dl class="rows">${row('Economía', `n.º ${places.gdp}`, `empezaste n.º ${first.gdp}`)}${row('Fuerza militar', `n.º ${places.force}`, `empezaste n.º ${first.force}`)}</dl>
        ${meter('Rechazo mundial', `${num(realm.alarm)} de 100`, realm.alarm / 100, 'attacker')}
        ${hint(`Sube con cada guerra y más si te quedas con un país sin tratado; baja ${num(R.alarmFade)} al año. Te quita ingresos, frena las armas importadas y hace que otros defiendan a tu próximo objetivo.`)}
        ${people(game)}
        ${planet(game)}
        <h3>Lo conquistado</h3>
        ${lands.length ? `${need >= 1 ? meter('Vigilancia', `${num(posted)} de ${num(need)} soldados`, cover) : ''}
          ${cover < 0.995 ? '<p class="error">Faltan soldados: la tierra tarda en integrarse y puede sublevarse.</p>' : ''}
          <dl class="rows">${lands.map(([id, land]) => row(`${flagged(byId[id])}${isWhole(land) ? '' : ` · ${pct(land.share)}`}`, `rinde al ${pct(yieldOf(land))}`,
    land.loose > 0.005 ? 'sin tratado' : 'por tratado')).join('')}</dl>` : '<p class="muted">Todavía nada. Elige un objetivo en «Conquistar».</p>'}
        ${realm.lost > 0 ? `<p>Has perdido el ${pct1(realm.lost)} de tu propio país.</p>` : ''}
        ${realm.wars.length ? `<h3>Tus guerras</h3><dl class="rows">${[...realm.wars].reverse().map(war).join('')}</dl>` : ''}
        <div class="actions"><button type="button" id="afresh">Empezar otra campaña</button></div>
        ${hint(kept ? 'La campaña se guarda sola en este navegador. Si empiezas otra, puedes elegir otro país.' : 'Este navegador no permite guardar la campaña: se pierde al cerrar la página.')}`;
    },
  };
  const byIdReal = (id) => indexed(data).byId[id];

  // ---------------------------------------------------------------- chances

  const short = (found) => (!found ? '…' : !found.way ? 'sin camino' : pct(found.win));
  function chance(found) {
    if (!found) return meter('Probabilidad de ganar', 'calculando…', 0);
    if (!found.reachable) return '';
    if (!found.way) return '<p class="error">Tu ejército no tiene camino por tierra ni por mar: solo podrías bombardear. Conquista antes un país que tenga frontera con él.</p>';
    return `${meter('Probabilidad de ganar', pct(found.win), found.win)}
      ${found.stuck > 0.5 ? `<p class="error">En ${pct(found.stuck)} de las guerras no llegas a desembarcar: está lejos de tu aviación o te faltan buques de asalto anfibio.</p>` : ''}
      ${hint(`En ${found.runs} guerras rápidas: unas ${num(found.weeks)} semanas y ${num(found.soldiers)} bajas de tu bando. Si ganas, te lo anexionas entero sin que tenga que firmar${
    found.nuclear > 0 ? `. Acaba en guerra nuclear en ${pct(found.nuclear)}${shieldOf(game.realm, data) >= R.shieldHolds ? ', que tu escudo aguanta' : ''}` : ''}.`)}`;
  }

  // Quick wars against the target and then the others on the list, a few at a time.
  async function look() {
    const mine = ++ticket;
    const { realm, world, target } = game;
    const { byId } = indexed(world);
    const order = [target, ...candidates(realm, world).map(({ id }) => id).filter((id) => id !== target).slice(0, NEAR)];
    for (const id of order.filter((other) => !known.has(other) && byId[other])) {
      const steps = scout(warConfig(realm, id, data), world, { runs: RUNS });
      let step = steps.next();
      let clock = performance.now();
      while (!step.done) {
        if (performance.now() - clock > 12) {
          await new Promise((done) => setTimeout(done));
          if (mine !== ticket) return;
          clock = performance.now();
        }
        step = steps.next();
      }
      known.set(id, step.value);
      if (open !== 'targets') continue;
      if (id === target) $('#chance').innerHTML = chance(step.value);
      const cell = $(`[data-odds="${id}"]`);
      if (cell) cell.textContent = short(step.value);
    }
  }

  // ------------------------------------------------------------------ draw

  function draw() {
    const { realm } = game;
    const body = $('#realm-body');
    const focus = body.contains(document.activeElement) ? document.activeElement.id : null;
    const { scrollTop } = body;
    sure = '';
    const now = JSON.stringify([realm.week, realm.wars.length, realm.extra, realm.alarm, realm.tech, realm.gone]);
    if (now !== about) {
      about = now;
      known = new Map();
      ticket++;
    }
    $('#realm-who').textContent = said || `${indexed(data).byId[realm.you].name} · ${date(realm.week)}`;
    for (const { id, icon } of TABS) $(`#realm-${id} img`).src = iconUrl(icon, id === open ? 'dark' : 'plain');
    body.setAttribute('aria-labelledby', `realm-${open}`);
    body.innerHTML = (realm.over ? over() : pages[open](game)).split(/(?=<h3)/).map((part) => `<section>${part}</section>`).join('');
    for (const lever of body.querySelectorAll('[data-lever]')) show(lever.dataset.lever);
    for (const id of ['pass-quarter', 'pass-year']) $(`#${id}`).disabled = Boolean(realm.over);
    body.scrollTop = scrollTop;
    if (focus) (document.getElementById(focus) ?? body).focus({ preventScroll: true });
    if (open === 'targets' && !realm.over) look();
  }
  const over = () => `<h3>La campaña ha terminado</h3><p>Tu última guerra acabó en un ataque nuclear. Duró ${span(game.realm.week / YEAR)} y conquistaste ${
    num(Object.keys(game.realm.lands).length)} ${Object.keys(game.realm.lands).length === 1 ? 'país' : 'países'}, enteros o en parte.</p>
    <div class="actions"><button type="button" class="go" id="afresh">Empezar otra campaña</button></div>`;

  createTabs($('#realm-tabs'), TABS.length, ({ dataset }) => {
    open = dataset.tab;
    said = '';
    draw();
    $('#realm-body').scrollTop = 0;
  });
  root.addEventListener('input', ({ target }) => {
    const lever = target.closest('[data-lever]');
    if (lever) show(lever.dataset.lever);
  });
  root.addEventListener('change', ({ target }) => {
    if (!target.dataset.group) return;
    picked[target.dataset.group] = target.value;
    draw();
  });
  root.addEventListener('click', ({ target }) => {
    const button = target.closest('button');
    if (!button) return;
    if (button.dataset.go) {
      const { move } = asked(button.dataset.go);
      if (act(game.realm, move, data) !== game.realm) decide(move);
      return;
    }
    if (button.dataset.research) {
      decide({ do: 'research', branch: button.dataset.research });
      return;
    }
    if (button.dataset.field) {
      field = button.dataset.field;
      draw();
      return;
    }
    if (button.dataset.learn) {
      field = button.dataset.learn;
      $('#realm-lab').click();
      return;
    }
    if (button.dataset.aim) {
      aim(button.dataset.aim);
      $('#realm-body').scrollTop = 0;
      return;
    }
    switch (button.id) {
      case 'pass-quarter': pass(YEAR / 4); break;
      case 'pass-year': pass(YEAR); break;
      case 'attack': attack(); break;
      case 'afresh':
        // A campaign is not left with a single touch.
        if (sure === 'afresh' || game.realm.over || !begun(game.realm)) afresh();
        else {
          sure = 'afresh';
          button.textContent = 'Toca otra vez para dejar esta campaña';
        }
        break;
      case 'disarm':
        // Nor is a programme that has been paid for.
        if (sure === 'disarm') decide({ do: 'disarm' });
        else {
          sure = 'disarm';
          button.textContent = 'Toca otra vez para renunciar: pierdes lo gastado';
        }
        break;
      default:
    }
  });

  return {
    /** next = { realm, world, target, war (against it, before it starts), first (rank() at the start), kept }. */
    render(next) {
      game = next;
      draw();
    },
    /** Opens one of the tabs. */
    open(id) {
      $(`#realm-${id}`).click();
    },
  };
}

/** The scoreboard in peace time: the country, its money and its place in the world. */
export function renderRealmBar(root, { realm, world }, data) {
  const { byId } = indexed(world);
  const me = byId[realm.you];
  const { total } = budget(realm, data);
  const places = rank(world, realm.you);
  const held = Object.values(realm.lands);
  const cell = (label, value, id = '') => `<div><dt>${label}</dt><dd${id ? ` id="${id}"` : ''}>${value}</dd></div>`;
  // «98.144 mill.», with the word small.
  const small = (_, word) => ` <small>${{ millones: 'mill.', millón: 'mill.' }[word] ?? word}</small>`;
  const short = (millions) => `${millions < 0 ? '−' : ''}${dollars(Math.abs(millions)).replace(/ (de )?US\$/, '').replace(/ (\S+)$/, small)}`;
  root.innerHTML = `<div class="realm-name"><span class="flag" aria-hidden="true">${me.flag}</span>
      <div class="duel-name"><strong${me.name.length > 11 ? ' class="long"' : ''}>${escapeHtml(me.name)}</strong><small id="realm-date">${date(realm.week)}</small></div></div>
    <dl class="counters">
      ${cell('En caja (US$)', short(realm.chest), 'bar-chest')}${cell('Entra al año (US$)', short(total))}
      ${cell('Habitantes', big(me.pop).replace(/ (\S+)$/, small), 'bar-people')}${cell('Países', num(held.length), 'bar-lands')}${cell('Economía', `n.º ${places.gdp}`)}${cell('Fuerza', `n.º ${places.force}`)}${cell('Rechazo', num(realm.alarm))}
    </dl>`;
}

/** What has happened in the campaign, the last first, in the place of the report of the week. */
export function renderAnnals(root, realm, byId) {
  const lines = realm.log.slice(-8).reverse();
  root.innerHTML = `<h2>Tu campaña</h2>${lines.length
    ? lines.map(({ week, text }) => `<p><b>${date(week)}.</b> ${escapeHtml(withNames(text, byId))}</p>`).join('')
    : `<p><b>Economía.</b> Invierte en industria civil para que cada año entre más dinero.</p>
      <p><b>Ejército.</b> Recluta y elige qué cazas, buques, misiles y ojivas comprar.</p>
      <p><b>Tecnología.</b> Investiga cazas de 6.ª a 8.ª generación, armas nucleares, un escudo, fábricas y energía limpia.</p>
      <p><b>Conquistar.</b> Elige un objetivo, mira tu probabilidad de ganar y ataca. Lo que ganes suma su gente, su dinero y sus fábricas.</p>`}`;
}
