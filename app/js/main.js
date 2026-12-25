// Loads the data, keeps the setup and draws the screen.
import { createWar, playWeek, STATE_VERSION } from './engine/campaign.js';
import { createLand } from './anim/land.js';
import { buildScene } from './anim/scene.js';
import { createGlobe } from './ui/globe.js';
import { createPlayer } from './ui/player.js';
import { iconUrl } from './ui/sprites.js';
import { renderSide, renderCompare, renderDiplomacy, renderWarnings } from './ui/cards.js';
import { createCommand, startingOrders } from './ui/command.js';
import { createAuto } from './ui/auto.js';
import { createTabs } from './ui/tabs.js';
import { createReport } from './ui/report.js';
import { createStatecraft } from './ui/statecraft.js';
import { renderAbout } from './ui/about.js';
import { RESULT_NAMES, escapeHtml, num, withIndustry, withNames } from './ui/format.js';

const FILES = ['countries', 'bases', 'points', 'treaties', 'context', 'sources', 'world',
  'industry', 'sea', 'airbases', 'air', 'posts'];
// What the icons of the map stand for: silhouette, unit of the scene, one, many.
const ICONS = [['light', 'aircraft', 'avión', 'aviones'], ['destroyer', 'ships', 'buque', 'buques'],
  ['tank', 'soldiers', 'soldado en el frente', 'soldados en el frente'],
  ['cargo', 'soldiers', 'soldado en camino por mar', 'soldados en camino por mar'],
  ['truck', 'soldiers', 'soldado en camino por tierra', 'soldados en camino por tierra']];
const $ = (selector) => document.querySelector(selector);

async function load() {
  const files = [...FILES.map((name) => [name, `data/${name}.json`]), ['ground', 'ground/index.json']];
  const entries = await Promise.all(files.map(async ([name, path]) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`No se pudo leer ${path}`);
    return [name, await response.json()];
  }));
  return Object.fromEntries(entries);
}

const freshChoices = () => ({ ambiguous: {}, excluded: [] });
const setup = { me: 'JPN', rival: 'CHN', who: 'rival', mode: 'command', nuclear: true, seed: 1,
  choices: freshChoices(), scope: 'principal' };
let war = null;
let orders = null;
let replay = null; // automatic mode plays its own war, the computer on both sides
let replays = 0;

function config() {
  const [attacker, defender] = setup.who === 'me' ? [setup.me, setup.rival] : [setup.rival, setup.me];
  return { attacker, defender, seed: setup.seed, choices: { ...setup.choices, nuclear: setup.nuclear } };
}
const mySide = () => (setup.who === 'me' ? 'attacker' : 'defender');

async function main() {
  const data = await load();
  data.land = createLand(data, globalThis.topojson);
  const byId = withIndustry(data.countries, data.industry);
  const sorted = [...data.countries].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  for (const select of [$('#me'), $('#rival')]) {
    select.append(...sorted.map((c) => new Option(`${c.flag} ${c.name}`, c.id)));
  }

  const globe = createGlobe({ ground: $('#ground'), still: $('#still'), icons: $('#globe'), tip: $('#map-tip') }, data);
  const player = createPlayer($('#play'), {
    week() {
      if (setup.mode === 'command') {
        war = playWeek(war, { [mySide()]: orders });
      } else if (replay.over) {
        replays += 1;
        replay = createWar({ ...config(), seed: setup.seed + replays }, data);
      } else {
        replay = playWeek(replay);
      }
      render();
      return !shown().over;
    },
    frame: (t) => globe.frame(t),
  });
  // Something you did in the war, on any of the tabs.
  const apply = (changes) => {
    player.stop();
    war = changes.war;
    render();
  };
  const command = createCommand($('#command'), {
    byId,
    apply,
    restart() {
      setup.seed += 1;
      if (newWar()) render();
    },
  });
  const auto = createAuto($('#auto'), { byId, data });
  const report = createReport($('#panel-report'), { byId, data });
  const statecraft = createStatecraft($('#statecraft'), { byId, data, apply });
  createTabs($('#tabs'), renderTab);
  renderAbout($('#about'), data);

  const oneCountry = () => setup.me === setup.rival;
  // The war on the map: yours, or the one automatic mode plays.
  const shown = () => {
    if (setup.mode === 'command') return war;
    replay ??= createWar({ ...config(), seed: setup.seed + replays }, data);
    return replay;
  };

  // With the same country on both sides there is no war: the game is put away.
  function newWar() {
    player.stop();
    replay = null;
    const error = $('#setup-error');
    error.textContent = 'Elige dos países distintos para que haya guerra.';
    error.hidden = !oneCountry();
    $('#board').hidden = oneCountry();
    $('#warnings').hidden = oneCountry();
    if (oneCountry()) return false;
    war = createWar(config(), data);
    orders = startingOrders(war, mySide());
    return true;
  }

  function render({ recentre = false } = {}) {
    if (oneCountry()) return;
    $('#command').hidden = setup.mode !== 'command';
    $('#auto').hidden = setup.mode !== 'auto';
    renderWarnings($('#warnings'), war, { byId, countries: data.countries, context: data.context });
    for (const side of ['attacker', 'defender']) {
      renderSide($(`#side-${side}`), war, side, { byId, you: side === mySide() });
    }
    renderCompare($('#compare'), war, { byId, sources: data.sources, scope: setup.scope });
    auto.reset(config(), war);
    renderTab();
    renderMap({ recentre });
    $('#log').innerHTML = [...shown().log].reverse().map((event) => `<li><span class="when">Semana ${
      event.week}</span> ${escapeHtml(withNames(event.text, byId))}</li>`).join('');
  }

  // Only the tab on the screen; the others are drawn when they are opened.
  function renderTab() {
    if (oneCountry()) return;
    if (!$('#panel-war').hidden) command.render({ war, orders, side: mySide() });
    if (!$('#panel-report').hidden) report.render(shown());
    if (!$('#panel-diplomacy').hidden) {
      statecraft.render({ war, side: mySide(), orders, mode: setup.mode });
      renderDiplomacy($('#allies'), config(), shown(), { byId, treaties: data.treaties });
    }
  }

  function renderMap({ recentre }) {
    const seen = shown();
    const mine = setup.mode === 'command';
    const scene = buildScene(seen, data, mine ? { [mySide()]: orders } : {},
      { viewer: mine ? mySide() : null, small: $('#globe').clientWidth < 700 });
    globe.show({
      attackerId: seen.attacker,
      defenderId: seen.defender,
      control: seen.control,
      attackers: seen.sides.attacker.members.map(({ id, role }) => ({ id, role })),
      defenders: seen.sides.defender.members.map(({ id, role }) => ({ id, role })),
      scene,
    }, { recentre });

    $('#legend-usa').hidden = !Object.values(seen.sides)
      .some((side) => side.members.some((m) => m.id === 'USA' && m.role !== 'socio'));

    const { over } = seen;
    const auto = setup.mode === 'auto';
    $('#play-week').textContent = `Semana ${seen.week}${over ? ` · ${RESULT_NAMES[over.result]}` : ''}`;
    player.offer({
      // A war nobody can reach ends before it starts: there is nothing to play.
      playable: !over || (auto && seen.week > 0),
      label: over && auto ? 'Ver otra guerra' : 'Reproducir',
    });
    const present = { light: scene.air, destroyer: scene.fleets, tank: scene.troops,
      cargo: scene.convoys.filter((c) => !c.land), truck: scene.convoys.filter((c) => c.land) };
    $('#map-units').innerHTML = ICONS.filter(([kind]) => present[kind].length).map(([kind, unit, one, many]) => {
      const n = scene.unit[unit];
      return `<li><img src="${iconUrl(kind)}" width="30" height="24" alt="">= ${num(n)} ${n === 1 ? one : many}</li>`;
    }).join('');
  }

  function syncForm() {
    $('#me').value = setup.me;
    $('#rival').value = setup.rival;
    $(`#who-${setup.who}`).checked = true;
    $(`#mode-${setup.mode}`).checked = true;
    $('#nuclear').checked = setup.nuclear;
  }

  $('#setup').addEventListener('submit', (event) => event.preventDefault());
  $('#setup').addEventListener('change', (event) => {
    const { target } = event;
    if (target.id === 'me' || target.id === 'rival') {
      setup[target.id] = target.value;
      setup.choices = freshChoices();
      setup.seed = 1;
    } else if (target.name === 'who') {
      setup.who = target.value;
      setup.choices = freshChoices();
    } else if (target.id === 'nuclear') {
      setup.nuclear = target.checked;
    } else if (target.name === 'mode') {
      setup.mode = target.value;
      player.stop();
      render();
      return;
    }
    if (newWar()) render({ recentre: true });
  });
  $('#allies').addEventListener('change', (event) => {
    const { target } = event;
    if (target.dataset.ally) {
      const out = new Set(setup.choices.excluded);
      if (target.checked) out.delete(target.dataset.ally);
      else out.add(target.dataset.ally);
      setup.choices.excluded = [...out];
    } else if (target.dataset.ambiguous) {
      setup.choices.ambiguous[target.dataset.ambiguous] = target.value;
    }
    if (newWar()) render();
  });
  $('#compare').addEventListener('click', (event) => {
    const scope = event.target.closest('[data-scope]')?.dataset.scope;
    if (!scope) return;
    setup.scope = scope;
    renderCompare($('#compare'), war, { byId, sources: data.sources, scope });
  });
  $('#zoom-in').addEventListener('click', () => globe.zoomBy(1.4));
  $('#zoom-out').addEventListener('click', () => globe.zoomBy(1 / 1.4));
  $('#view-front').addEventListener('click', () => globe.look('front'));
  $('#view-all').addEventListener('click', () => globe.look('all'));
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  scheme.addEventListener('change', () => globe.redraw());
  new MutationObserver(() => globe.redraw())
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // A new version of the page keeps the game being played.
  const start = (saved) => {
    if (saved?.war?.version === STATE_VERSION) {
      Object.assign(setup, saved.setup);
      ({ war, orders } = saved);
      replay = saved.replay ?? null;
    } else {
      newWar();
    }
    syncForm();
    $('#loading').hidden = true;
    $('#board').hidden = oneCountry();
    render({ recentre: true });
    document.documentElement.dataset.ready = '1';
  };
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ setup, war, orders, replay }));
  if (hot?.ready) hot.ready(start);
  else start(hot?.data ?? {});
}

main().catch((error) => {
  $('#loading').textContent = `No se pudo cargar el simulador: ${error.message}. Recarga la página.`;
  throw error;
});
