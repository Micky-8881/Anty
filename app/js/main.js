// Loads the data, keeps the setup and draws the screen.
import { createWar } from './engine/campaign.js';
import { createGlobe } from './ui/globe.js';
import { renderSide, renderCompare, renderDiplomacy, renderWarnings } from './ui/cards.js';
import { createCommand, startingOrders } from './ui/command.js';
import { createAuto } from './ui/auto.js';
import { renderAbout } from './ui/about.js';
import { escapeHtml, withNames } from './ui/format.js';

const FILES = ['countries', 'bases', 'points', 'treaties', 'context', 'sources', 'world'];
const $ = (selector) => document.querySelector(selector);

async function load() {
  const entries = await Promise.all(FILES.map(async (name) => {
    const response = await fetch(`data/${name}.json`);
    if (!response.ok) throw new Error(`No se pudo leer data/${name}.json`);
    return [name, await response.json()];
  }));
  return Object.fromEntries(entries);
}

const freshChoices = () => ({ ambiguous: {}, excluded: [] });
const setup = { me: 'JPN', rival: 'CHN', who: 'rival', mode: 'command', nuclear: true, seed: 1,
  choices: freshChoices(), scope: 'principal' };
let war = null;
let orders = null;

function config() {
  const [attacker, defender] = setup.who === 'me' ? [setup.me, setup.rival] : [setup.rival, setup.me];
  return { attacker, defender, seed: setup.seed, choices: { ...setup.choices, nuclear: setup.nuclear } };
}
const mySide = () => (setup.who === 'me' ? 'attacker' : 'defender');

async function main() {
  const data = await load();
  const byId = Object.fromEntries(data.countries.map((c) => [c.id, c]));
  const sorted = [...data.countries].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  for (const select of [$('#me'), $('#rival')]) {
    select.append(...sorted.map((c) => new Option(`${c.flag} ${c.name}`, c.id)));
  }

  const globe = createGlobe($('#globe'), $('#map-tip'), data);
  const command = createCommand($('#command'), {
    byId,
    apply(changes) {
      war = changes.war;
      render();
    },
    restart() {
      setup.seed += 1;
      if (newWar()) render();
    },
  });
  const auto = createAuto($('#auto'), { byId, data });
  renderAbout($('#about'), data);

  const oneCountry = () => setup.me === setup.rival;

  // With the same country on both sides there is no war: the game is put away.
  function newWar() {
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
    renderDiplomacy($('#allies'), config(), war, { byId, treaties: data.treaties });
    renderCompare($('#compare'), war, { byId, sources: data.sources, scope: setup.scope });
    command.render({ war, orders, side: mySide() });
    auto.reset(config(), war);
    globe.show({
      attackerId: war.attacker,
      defenderId: war.defender,
      control: war.control,
      attackers: war.sides.attacker.members.map(({ id, role }) => ({ id, role })),
      defenders: war.sides.defender.members.map(({ id, role }) => ({ id, role })),
    }, { recentre });
    $('#log').innerHTML = [...war.log].reverse().map((event) => `<li><span class="when">Semana ${
      event.week}</span> ${escapeHtml(withNames(event.text, byId))}</li>`).join('');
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
  $('#recentre').addEventListener('click', () => globe.recentre());
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  scheme.addEventListener('change', () => globe.redraw());
  new MutationObserver(() => globe.redraw())
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // A new version of the page keeps the game being played.
  const start = (saved) => {
    if (saved?.war) {
      Object.assign(setup, saved.setup);
      war = saved.war;
      orders = saved.orders;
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
  hot?.snapshot?.(() => ({ setup, war, orders }));
  if (hot?.ready) hot.ready(start);
  else start(hot?.data ?? {});
}

main().catch((error) => {
  $('#loading').textContent = `No se pudo cargar el simulador: ${error.message}. Recarga la página.`;
  throw error;
});
