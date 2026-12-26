// Loads the data, keeps the game and draws the screen.
import { createWar, playWeek } from './engine/campaign.js';
import { aiOrders } from './engine/ai.js';
import { play } from './engine/replay.js';
import { act as rule, begun, createRealm, settle, wait, warConfig, withdraw } from './engine/realm.js';
import { rank, worldOf } from './engine/world.js';
import { survives } from './engine/escalation.js';
import { PLACES } from './engine/salvo.js';
import { blocOf, membersOf } from './engine/blocs.js';
import { createLand } from './anim/land.js';
import { buildScene } from './anim/scene.js';
import { exchange } from './anim/exchange.js';
import { marks } from './anim/aim.js';
import { padsOf } from './anim/hits.js';
import { sites } from './anim/park.js';
import { holdings } from './anim/empire.js';
import { frontier } from './anim/frontier.js';
import { createGlobe } from './ui/globe.js';
import { createPlayer } from './ui/player.js';
import { createSound } from './ui/sound.js';
import { iconUrl } from './ui/sprites.js';
import { renderSide, renderCompare, renderDiplomacy, renderWarnings } from './ui/cards.js';
import { renderNews, renderPresent, renderLegend, renderEnding } from './ui/dashboard.js';
import { createDuel } from './ui/duel.js';
import { createExchange } from './ui/exchange.js';
import { createRing } from './ui/ring.js';
import { createPeace } from './ui/peace.js';
import { createTechnology } from './ui/technology.js';
import { createPost } from './ui/post.js';
import { createStatecraft } from './ui/statecraft.js';
import { createAuto } from './ui/auto.js';
import { candidates, createRealmPanel, renderAnnals, renderRealmBar } from './ui/realm.js';
import { createReport } from './ui/report.js';
import { createEvolution } from './ui/evolution.js';
import { renderAbout } from './ui/about.js';
import { hotline } from './ui/facts.js';
import { checkedSetup, configOf, freshChoices, newSetup, sideOf } from './ui/setup.js';
import { createStore, pack, unpack } from './ui/store.js';
import { escapeHtml, withIndustry, withNames } from './ui/format.js';

const FILES = ['countries', 'bases', 'points', 'treaties', 'context', 'sources', 'world',
  'industry', 'sea', 'airbases', 'air', 'posts', 'tech', 'climate', 'science'];
const BYTES = 1_735_000; // of all of them, more or less: to show how much has arrived
const PHONE = 700; // px of a map that takes fewer icons
const $ = (selector) => document.querySelector(selector);

async function load() {
  let received = 0;
  const read = async ([name, path]) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`No se pudo leer ${path}`);
    if (!response.body) return [name, await response.json()];
    const [reader, decoder] = [response.body.getReader(), new TextDecoder()];
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      received += value.length;
      $('#loaded').value = Math.min(1, received / BYTES);
    }
    return [name, JSON.parse(text + decoder.decode())];
  };
  return Object.fromEntries(await Promise.all(
    [...FILES.map((name) => [name, `data/${name}.json`]), ['ground', 'ground/index.json']].map(read)));
}

// Some browsers refuse even to be asked for their storage.
function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

async function main() {
  const data = await load();
  data.land = createLand(data, globalThis.topojson);
  const real = withIndustry(data.countries, data.industry);
  // The figures the war is played with: the real ones or, in a campaign, those of
  // the world that it has made. The panels hold on to these two objects.
  const world = { ...data };
  const byId = { ...real };
  const sorted = [...data.countries].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  for (const select of [$('#me'), $('#rival')]) {
    select.append(...sorted.map((c) => new Option(`${c.flag} ${c.name}`, c.id)));
  }

  let setup = newSetup();
  let war = null; // the one you command
  let moves = []; // what you have decided in it
  let orders = null; // yours for the coming week
  let other = null; // automatic mode plays a war of its own, the computer on both sides
  let others = 0;
  let kept = true; // whether the browser lets the game be saved
  let scene = null;
  let heard = 1; // moment of the week up to which its hits have sounded
  let closed = false; // the player put away the card of the ending
  let told = null; // the war that card is about
  let lineup = ''; // who is on each side in the cards on the screen
  let proposed = 0; // land on the peace table
  let taking = false; // it is taken without asking for a signature
  let launched = { war: null, plan: null }; // the nuclear attack that ends the war on the map
  let realm = null; // the campaign, kept aside while another mode is played
  let fighting = false; // one of its wars is under way
  let empire = []; // what it holds, on the map
  const store = createStore(storage());

  const conquering = () => setup.mode === 'conquest';
  const governing = () => conquering() && !fighting;
  const mySide = () => (conquering() ? 'attacker' : sideOf(setup));
  const config = () => (conquering() ? warConfig(realm, setup.rival, data) : configOf(setup));
  const oneCountry = () => setup.me === setup.rival;
  const commanding = () => setup.mode !== 'auto';
  function reshape() {
    Object.assign(world, { lands: undefined, held: undefined, arsenal: undefined }, data, conquering() && worldOf(data, realm));
    Object.assign(byId, conquering() ? withIndustry(world.countries, world.industry) : real);
    empire = conquering() ? holdings(realm, world) : [];
    lineup = '';
  }
  // The war on the map: yours, or the one automatic mode plays.
  function shown() {
    if (commanding()) return war;
    other ??= createWar({ ...config(), seed: setup.seed + others }, world);
    return other;
  }
  const game = () => pack({ setup, moves, orders, war, realm, fighting });
  const save = () => { kept = store.save(game()); };
  // Every decision goes through here, so that the war can be played again from them.
  function decide(move) {
    war = play(war, mySide(), move, world).state;
    moves = [...moves, move];
    save();
  }
  function week() {
    const move = { do: 'week', orders: { ...orders } };
    for (const once of ['bomb', 'nuke']) delete orders[once]; // they are ordered for one week
    // So are the missiles, but the type and the place that were chosen stay.
    if (orders.salvo) orders.salvo = Object.fromEntries(Object.entries(orders.salvo).map(([from, order]) => [from, { ...order, n: 0 }]));
    decide(move);
  }

  const globe = createGlobe({ ground: $('#ground'), still: $('#still'), icons: $('#globe'), tip: $('#map-tip') }, { ...world, byId });
  const duel = createDuel($('#state'), $('#strike'), { byId });
  const sound = createSound($('#sound'));
  const player = createPlayer($('#play'), {
    week() {
      heard = 0;
      if (commanding()) {
        week();
      } else if (other.over) {
        others += 1;
        other = null;
      } else {
        other = playWeek(other);
      }
      closed = false;
      $('#notice').hidden = true;
      render();
      duel.announce();
      return !shown().over && !shown().hotline.ringing; // it waits for the player to answer
    },
    frame(t) {
      globe.frame(t);
      duel.frame(t);
      hear(t);
    },
    rest() {
      globe.rest();
      duel.rest();
      hear(1);
      attack.play(launched.plan);
      renderEnd();
    },
  });
  // The hits of the week up to its moment t; those of a kind that come together sound as one.
  function hear(t) {
    if (t < heard) heard = 0; // the week starts again
    const now = scene.hits.filter(({ start }) => start > heard && start <= t);
    for (const kind of new Set(now.map((hit) => hit.kind))) sound.hit(kind);
    heard = t;
  }

  const post = createPost($('#post'), {
    byId,
    data: world,
    restart,
    ordered() {
      save();
      pin();
    },
    aim: choose,
    call: () => call(),
    talk: () => peace.focus(),
    advance(weeks) {
      reveal();
      if (weeks === 1) {
        player.once();
        return;
      }
      player.stop();
      for (let i = 0; i < weeks && !war.over && !(i && war.hotline.ringing); i++) week();
      closed = false;
      $('#notice').hidden = true;
      player.show(render); // the last of those weeks
      duel.announce();
    },
    diplomacy({ statecraft: talking }) {
      if (talking) statecraft.render({ war, side: mySide(), orders });
      renderDiplomacy($('#allies'), config(), shown(), { byId, treaties: world.treaties, fixed: conquering() });
    },
  });
  // The player touches on the map where the missiles launched from a place fall.
  function choose(from) {
    player.stop();
    renderMap();
    const list = marks(war, scene, world, mySide());
    const back = window.scrollY;
    $('#aiming-text').textContent = `Toca una marca roja: ahí caen los misiles que lances desde ${PLACES[from].name}. Puedes mover y acercar el mapa.`;
    $('#aiming').hidden = false;
    globe.aim(list, ({ mark: { what, who, name }, at }) => {
      chosen();
      post.aimed(from, { what, who, name, at });
      window.scrollTo({ top: back });
    });
    globe.look(list.filter(({ who }) => who === war[mySide() === 'attacker' ? 'defender' : 'attacker']).map(({ at }) => at));
    reveal();
    $('#aim-cancel').focus({ preventScroll: true });
  }
  function chosen() {
    $('#aiming').hidden = true;
    globe.aim(null);
  }
  const pin = () => globe.pin(commanding() && !governing() && !war.over
    ? Object.values(orders.salvo ?? {}).map(({ at }) => at).filter((at) => at?.length === 2 && at.every(Number.isFinite)) : []);
  // A diplomatic move of the player.
  function act(move) {
    player.stop();
    duel.hush();
    decide(move);
    render();
    return war;
  }
  const call = () => act({ do: 'telefono', target: hotline(war, mySide()).theirs });
  const statecraft = createStatecraft($('#statecraft'), { byId, data: world, ordered: save, act });
  const peace = createPeace($('#peace'), {
    byId,
    act(move) {
      act(move);
      if (war.peace.closed) $('#ending').focus({ preventScroll: true });
      else peace.focus();
    },
    preview(land, free) {
      [proposed, taking] = [land, free];
      const deal = border();
      globe.propose(deal);
      explain(deal);
    },
  });
  const attack = createExchange($('#exchange'), { byId, globe, sound, room: () => measure(),
    done() {
      renderEnd();
      if (document.activeElement === document.body) $('#ending').focus({ preventScroll: true });
    } });
  const ring = createRing($('#ring'), { byId, answer: call, sound });
  const auto = createAuto($('#auto'), { byId, data });
  const report = createReport($('#toll'), $('#factories'), { byId, data: world });
  const technology = createTechnology($('#technology'), { byId, data: world });
  const government = createRealmPanel($('#government'), { data, act: govern, attack: march, aim, afresh,
    pass: (weeks) => govern({ weeks }) });
  const evolution = createEvolution($('#weeks'));
  renderAbout($('#about'), data);

  // Below the panels, the page goes back up to the scoreboard and the map to see the week.
  function reveal() {
    const box = $('.map').getBoundingClientRect();
    const seen = Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0);
    if (seen > 0.6 * box.height && $('#state').getBoundingClientRect().bottom > 0) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('.theater').scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  }

  // ------------------------------------------------------------- campaign

  // A decision in peace time, or `weeks` that go by.
  function govern(move) {
    realm = move.weeks ? wait(realm, move.weeks, data) : rule(realm, move, data);
    newWar({ recentre: false });
  }
  function aim(id) {
    setup.rival = id;
    newWar();
  }
  function march() {
    fighting = true;
    orders = aiOrders(war, mySide());
    save();
    syncForm();
    measure();
    render({ recentre: true });
    reveal();
    $('#advance').focus({ preventScroll: true });
  }
  // The next target is the one there was, while it can be, or the nearest.
  function retarget() {
    const free = world.countries.find((c) => c.id === setup.rival);
    if (setup.rival === setup.me || free.annexed) setup.rival = candidates(realm, world)[0]?.id ?? setup.rival;
  }
  // Back from a war, or out of it halfway: what it leaves, or nothing if it did not start.
  function home() {
    if (war.over || war.week) realm = settle(realm, war.over ? war : withdraw(war), data);
    fighting = false;
    reshape();
    retarget();
    newWar();
    government.open('empire');
  }
  // One more campaign with the country chosen, or the one that was put aside.
  function campaign({ fresh = false } = {}) {
    if (fresh || !realm || (!begun(realm) && realm.you !== setup.me)) {
      setup.seed += fresh ? 1 : 0;
      realm = createRealm({ you: setup.me, seed: setup.seed, nuclear: setup.nuclear }, data);
    }
    setup.me = realm.you;
    fighting = false;
    reshape();
    retarget();
  }
  function afresh() {
    campaign({ fresh: true });
    newWar();
    government.open('money');
  }

  function restart() {
    if (conquering()) {
      home();
      return;
    }
    if (!commanding()) {
      player.once();
      return;
    }
    setup.seed += 1;
    newWar();
  }

  // With the same country on both sides there is no war: the game is put away.
  function newWar({ recentre = true } = {}) {
    player.stop();
    duel.hush();
    other = null;
    closed = false;
    $('#notice').hidden = true;
    $('#setup-error').hidden = !oneCountry();
    for (const id of ['#board', '#warnings']) $(id).hidden = oneCountry();
    if (oneCountry()) return;
    reshape();
    war = createWar(config(), world);
    moves = [];
    orders = aiOrders(war, mySide());
    save();
    syncForm();
    settleBoard();
    measure();
    const draw = () => render({ recentre });
    if (war.over || governing()) draw(); // it cannot even start, or it is only being thought about
    else player.show(draw);
  }

  // The land that changes hands in the war on the map, or that would with what is on the table.
  function border() {
    const seen = shown();
    if (!seen.peace) return null;
    const { closed, signed, land } = seen.peace;
    const found = frontier(seen, world, closed ? land : proposed);
    return found && { ...found, stage: !closed ? (taking ? 'taken' : 'talks') : signed ? 'signed' : 'held' };
  }

  // The part of the map that the panels leave free.
  function measure() {
    const map = $('.map').getBoundingClientRect();
    if (!map.width) return false;
    const [state, bar, news, panel, zoom] = ['#state', '#bar', $('#peace').hidden ? '#news' : '#peace', governing() ? '#government' : '#post', '.zoom'].map((id) => $(id).getBoundingClientRect());
    const over = (box) => box.width > 0 && box.top < map.bottom - 1 && box.bottom > map.top + 1;
    const top = [state, $('#exchange').getBoundingClientRect()].filter(over).map((box) => box.bottom - map.top);
    const before = JSON.stringify(globe.free());
    globe.inset({ top: Math.max(0, ...top), bottom: map.bottom - bar.top,
      left: over(news) ? news.right - map.left : 0, right: over(panel) ? map.right - panel.left : 0 },
    [{ x0: zoom.left - map.left, y0: zoom.top - map.top, x1: zoom.right - map.left, y1: zoom.bottom - map.top }]);
    return JSON.stringify(globe.free()) !== before;
  }

  // Peace and war have different panels.
  function settleBoard() {
    const calm = governing();
    $('#board').classList.toggle('calm', calm);
    for (const id of ['#post', '#play', '#toll', '#weeks', '#chronicle']) $(id).hidden = calm;
    $('#government').hidden = !calm;
  }

  function render({ recentre = false } = {}) {
    if (oneCountry()) return;
    chosen();
    const seen = shown();
    settleBoard();
    renderLineup(seen);
    if (governing()) {
      renderRealmBar($('#state'), { realm, world }, data);
      renderAnnals($('#news'), realm, byId);
      government.render({ realm, world, target: setup.rival, war, kept, first: rank(data, realm.you) });
      report.render(seen);
      technology.render(seen);
      renderMap({ recentre });
      return;
    }
    duel.render(seen, mySide());
    renderNews($('#news'), seen, byId);
    post.render({ war, orders, side: mySide(), mode: commanding() ? 'command' : 'auto', kept, campaign: conquering() });
    if (!conquering()) auto.reset(configOf(setup), war);
    report.render(seen);
    technology.render(seen);
    evolution.render(seen);
    renderMap({ recentre });
    $('#log').innerHTML = [...seen.log].reverse().map((event) => `<li><span class="when">Semana ${
      event.week}</span> ${escapeHtml(withNames(event.text, byId))}</li>`).join('');
  }

  // Who fights and with what: it only changes when somebody joins.
  function renderLineup(seen) {
    const members = ['attacker', 'defender'].flatMap((side) => seen.sides[side].members.map((m) => [m.id, m.role]));
    const now = JSON.stringify([members, mySide(), setup.scope]);
    if (now === lineup) return;
    lineup = now;
    renderWarnings($('#warnings'), seen, { byId, countries: world.countries, context: world.context });
    for (const side of ['attacker', 'defender']) {
      renderSide($(`#side-${side}`), seen, side, { byId, you: side === mySide() });
    }
    renderCompare($('#compare'), seen, { byId, real, sources: data.sources, scope: setup.scope });
  }

  function explain(deal) {
    renderLegend($('#legend'), scene, { icon: iconUrl, deal, lands: empire.length > 0, factories: governing(), usa: Object.values(shown().sides)
      .some((side) => side.members.some((m) => m.id === 'USA' && m.role !== 'socio')) });
  }

  function renderMap({ recentre = false } = {}) {
    const seen = shown();
    const mine = commanding();
    scene = buildScene(seen, world, mine ? { [mySide()]: orders } : {},
      { viewer: mine ? mySide() : null, small: $('.map').clientWidth < PHONE, free: globe.free() });
    if (launched.war !== seen) {
      const { by, from } = seen.over?.launch ?? {};
      const side = by === seen.attacker ? 'attacker' : 'defender';
      launched = { war: seen, plan: exchange(seen, world, ['sea', 'air'].includes(from) ? padsOf(scene, side, from) : []) };
    }
    attack.keep(launched.plan);
    globe.show({
      attackerId: seen.attacker,
      defenderId: seen.defender,
      control: seen.control,
      attackers: seen.sides.attacker.members.map(({ id, role }) => ({ id, role })),
      defenders: seen.sides.defender.members.map(({ id, role }) => ({ id, role })),
      scene,
      deal: border(),
      lands: empire,
      factories: governing() ? sites(realm, data) : [],
      exchange: launched.plan,
    }, { recentre });
    pin();
    renderPresent($('#present'), scene, iconUrl);
    explain(border());
    player.offer({
      // A war nobody can reach ends before it starts: there is nothing to play.
      playable: !seen.over || (!mine && seen.week > 0),
      label: seen.over && !mine ? 'Ver otra guerra' : 'Reproducir',
    });
    renderEnd();
  }

  // The card of the ending, the peace table that goes before it and a call of the
  // other side wait until the map is at rest.
  function renderEnd() {
    if (governing()) {
      ring.render(null, war);
      peace.render(null, mySide());
      $('#map').classList.remove('lost');
      $('#news').hidden = false;
      $('#ending').hidden = true;
      return;
    }
    const seen = shown();
    ring.render(commanding() && !player.busy() ? hotline(war, mySide()) : null, war);
    const still = !player.busy() && !attack.busy();
    $('#map').classList.toggle('lost', seen.over?.result === 'nuclear' && !survives(seen.over) && still && !closed);
    const talks = commanding() && !player.busy() && Boolean(seen.peace && !seen.peace.closed);
    peace.render(talks ? seen : null, mySide());
    $('#news').hidden = talks;
    const card = $('#ending');
    const visible = Boolean(seen.over) && !talks && !closed && still;
    if (visible && told !== seen) {
      told = seen;
      renderEnding(card, seen, byId, { again: conquering() ? 'Volver a tu país' : commanding() ? 'Otra partida' : 'Ver otra guerra' });
    }
    card.hidden = !visible;
  }

  function syncForm() {
    $('#me').value = setup.me;
    $('#rival').value = setup.rival;
    $(`#who-${setup.who}`).checked = true;
    $(`#mode-${setup.mode}`).checked = true;
    $('#nuclear').checked = conquering() ? realm.nuclear : setup.nuclear;
    // In a campaign one always attacks, and its country and rules do not change halfway.
    $('#who').hidden = conquering();
    $('#friends').hidden = conquering();
    $('#rival-label').textContent = conquering() ? 'Objetivo' : 'Rival';
    $('#me').disabled = conquering() && (fighting || begun(realm));
    for (const id of ['#rival', '#modes', '#nuclear']) $(id).disabled = conquering() && fighting;
    for (const option of $('#rival').options) option.disabled = conquering() && (option.value === realm.you || Boolean(byId[option.value].annexed));
  }

  $('#setup').addEventListener('submit', (event) => event.preventDefault());
  $('#setup').addEventListener('change', ({ target }) => {
    if (target.id === 'me' || target.id === 'rival') {
      setup[target.id] = target.value;
      setup.choices = freshChoices();
      setup.seed = 1;
      if (conquering() && target.id === 'me') campaign();
    } else if (target.name === 'who') {
      setup.who = target.value;
      setup.choices = freshChoices();
    } else if (target.id === 'nuclear') {
      if (conquering()) realm = { ...realm, nuclear: target.checked };
      else setup.nuclear = target.checked;
    } else if (target.name === 'mode' && [target.value, setup.mode].includes('conquest')) {
      setup.mode = target.value;
      if (conquering()) campaign();
      newWar();
      if (conquering()) government.open('money');
      return;
    } else if (target.name === 'mode') {
      setup.mode = target.value;
      if (oneCountry()) return;
      player.stop();
      duel.hush();
      closed = false;
      save();
      render({ recentre: true });
      return;
    }
    newWar();
  });
  $('#options').addEventListener('click', () => {
    const open = $('#options').getAttribute('aria-expanded') !== 'true';
    $('#options').setAttribute('aria-expanded', open);
    $('#more').classList.toggle('open', open);
  });
  $('#friends').addEventListener('click', () => {
    if (oneCountry()) return;
    if (setup.mode === 'command') $('#tab-diplomacy').click();
    $('#allies').scrollIntoView({ block: 'nearest' });
    $('#add-attacker').focus({ preventScroll: true });
  });
  $('#allies').addEventListener('change', ({ target }) => {
    if (target.dataset.ally) {
      const out = new Set(setup.choices.excluded);
      if (target.checked) out.delete(target.dataset.ally);
      else out.add(target.dataset.ally);
      setup.choices.excluded = [...out];
    } else if (target.dataset.ambiguous) {
      setup.choices.ambiguous[target.dataset.ambiguous] = target.value;
    } else return; // who is picked joins with its button
    newWar();
    document.getElementById(target.id)?.focus({ preventScroll: true });
  });
  $('#allies').addEventListener('click', ({ target }) => {
    const { add: side, as, drop } = target.dataset;
    if (!side && !drop) return;
    const chosen = drop ?? $(`#add-${side}`).value;
    if (!chosen) {
      $(`#add-${side}`).focus();
      return;
    }
    const { joined, helping, excluded } = setup.choices;
    // It leaves where it was; and who was kept out comes back with it.
    const where = side ?? ([joined, helping].some(({ attacker }) => attacker.includes(drop)) ? 'attacker' : 'defender');
    const without = ({ attacker, defender }) => Object.fromEntries(Object.entries({ attacker, defender })
      .map(([one, list]) => [one, list.filter((id) => id !== chosen)]));
    const back = blocOf(chosen) ? membersOf(chosen, data.treaties) : [chosen];
    setup.choices = { ...setup.choices, excluded: excluded.filter((id) => !back.includes(id)),
      joined: without(joined), helping: without(helping) };
    if (side) setup.choices[as][side].push(chosen);
    newWar();
    $(`#add-${where}`).focus({ preventScroll: true });
  });
  $('#compare').addEventListener('click', (event) => {
    const scope = event.target.closest('[data-scope]')?.dataset.scope;
    if (!scope) return;
    setup.scope = scope;
    save();
    renderLineup(shown());
  });
  $('#ending').addEventListener('click', ({ target }) => {
    const chosen = target.dataset.end;
    if (!chosen) return;
    if (chosen === 'again') restart();
    if (chosen === 'losses') $('#toll').scrollIntoView();
    if (chosen === 'attack' && attack.play(launched.plan)) {
      renderEnd();
      reveal();
    } else if (chosen === 'map' || chosen === 'attack') {
      closed = true;
      renderEnd();
      reveal();
      if (launched.plan) globe.look(launched.plan.places);
    }
    if (chosen !== 'losses' && commanding()) $('#advance').focus({ preventScroll: true });
  });
  function legend(open) {
    $('#legend').hidden = !open;
    $('#legend-toggle').setAttribute('aria-expanded', open);
  }
  $('#legend-toggle').addEventListener('click', () => legend($('#legend').hidden));
  $('#aim-cancel').addEventListener('click', () => {
    chosen();
    $('#advance').focus({ preventScroll: true });
  });
  $('.map').addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('#aiming').hidden) {
      $('#aim-cancel').click();
      return;
    }
    if (event.key !== 'Escape' || $('#legend').hidden) return;
    legend(false);
    $('#legend-toggle').focus();
  });
  $('#zoom-in').addEventListener('click', () => globe.zoomBy(1.4));
  $('#zoom-out').addEventListener('click', () => globe.zoomBy(1 / 1.4));
  $('#view-front').addEventListener('click', () => globe.look('front'));
  $('#view-all').addEventListener('click', () => globe.look('all'));
  new ResizeObserver(() => {
    if (war && !oneCountry() && measure()) renderMap();
  }).observe($('.theater'));

  // The game goes on where it was: what the page held when it was updated or,
  // if not, what this browser saved.
  function begin(held) {
    const saved = held?.setup ? held : store.load();
    const found = saved && unpack(saved, data);
    if (found) {
      ({ setup, war, moves, orders } = found);
      realm = found.realm ?? null;
      fighting = found.fighting ?? false;
    } else {
      setup = (saved && checkedSetup(saved.setup, data.countries)) ?? newSetup();
      if (conquering()) campaign();
    }
    $('#loading').hidden = true;
    reshape();
    syncForm();
    if (found) {
      $('#board').hidden = false;
      kept = store.save(game());
      settleBoard();
      measure();
      render({ recentre: true });
    } else {
      newWar();
    }
    if (saved && !found) {
      $('#notice').textContent = 'Tu partida guardada era de otra versión del juego. Empieza una guerra nueva con los mismos países.';
      $('#notice').hidden = false;
    }
    document.documentElement.dataset.ready = '1';
  }
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => (war ? game() : {}));
  if (hot?.ready) hot.ready(begin);
  else begin(hot?.data);
}

main().catch((error) => {
  $('#loading').textContent = `No se pudo cargar el simulador: ${error.message}. Recarga la página.`;
  throw error;
});
