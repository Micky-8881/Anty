// The command post: one station for each branch, with its figures and its
// orders, and the button that plays the week. In automatic mode the panel
// holds the thousand wars instead.
import { aiOrders } from '../engine/ai.js';
import { createTabs } from './tabs.js';
import { STATIONS, survey } from './stations.js';
import { effect, salvo } from './launch.js';
import { iconUrl } from './sprites.js';
import { escapeHtml, num, pct } from './format.js';

const ACROSS = 4; // stations in a row

/**
 * data = { posts, air, … }. The rest is what the panel can ask for: advance(weeks),
 * restart(), ordered() after an order changes, call() for the red telephone, talk()
 * to go to the peace table, diplomacy(), which draws the two elements of that station, and aim(from), to choose
 * on the map where the missiles launched from there fall.
 */
export function createPost(root, { byId, data, advance, restart, ordered, call, talk, diplomacy, aim }) {
  root.innerHTML = `
    <header class="post-head">
      <h2 id="post-title"></h2>
      <p class="who" id="post-who"></p>
      <div class="stations" id="stations" role="tablist" aria-label="Estaciones del puesto de mando">${STATIONS.map(({ id, name }, i) => `
        <button type="button" role="tab" id="tab-${id}" data-station="${id}" aria-controls="station" aria-selected="${!i}" ${i ? 'tabindex="-1"' : ''}>
          <img width="30" height="24" alt=""><span>${name}</span></button>`).join('')}</div>
    </header>
    <div class="post-body" id="station">
      <div id="sheet"></div>
      <div id="statecraft"></div>
      <div id="auto"></div>
      <div id="allies" class="allies"></div>
    </div>
    <footer class="post-foot"><button type="button" class="go" id="advance"></button></footer>`;
  const $ = (selector) => root.querySelector(selector);
  let game = null;
  let [open] = STATIONS;
  let sure = false; // asked already whether to leave the war under way
  let armed = false; // asked already whether to launch a nuclear attack
  let sliding = false; // an order is being set: its station is not drawn again meanwhile
  const settling = () => Boolean(game.war.peace && !game.war.peace.closed);

  // The headquarters of the branch of a station or, if there is no data, the first one.
  function seat({ branch }) {
    const posts = data.posts?.[game.war[game.side]] ?? [];
    return posts.find((post) => post.branch === branch) ?? posts[0];
  }

  // Draws the station that is open. What had the focus, what was unfolded and
  // how far it was scrolled stay as they were.
  function sheet() {
    if (sliding) return;
    const focus = $('#sheet').contains(document.activeElement) ? document.activeElement : null;
    const unfolded = [...$('#sheet').querySelectorAll('details[open]')].map((d) => d.dataset.key);
    const { scrollTop } = $('#station');
    sure = false;
    armed = false;
    $('#sheet').innerHTML = open.show ? open.show(survey(game, { byId, data, icon: iconUrl })) : '';
    for (const key of unfolded) $(`#sheet details[data-key="${key}"]`)?.setAttribute('open', '');
    $('#station').scrollTop = scrollTop;
    if (focus) (document.getElementById(focus.id) ?? $('#station')).focus({ preventScroll: true });
  }

  function draw() {
    const { war, side, mode } = game;
    const playing = mode === 'command';
    const talks = open.id === 'diplomacy';
    root.dataset.mode = mode;
    $('#post-title').textContent = playing ? 'Puesto de mando' : 'Modo automático';
    const { name, place } = seat(open) ?? {};
    $('#post-who').textContent = playing
      ? `${byId[war[side]].name}, ${side === 'attacker' ? 'atacante' : 'defensor'}${name ? ` · ${name}, ${place}` : ''}`
      : 'La computadora juega los dos bandos.';
    $('#stations').hidden = !playing;
    $('#sheet').hidden = !playing || talks;
    $('#statecraft').hidden = !playing || !talks;
    $('#auto').hidden = playing;
    $('#allies').hidden = playing && !talks;
    // Who is with whom comes first until the war starts.
    const [first, last] = !playing || war.week ? ['#statecraft', '#allies'] : ['#allies', '#statecraft'];
    if ($(first).compareDocumentPosition($(last)) & Node.DOCUMENT_POSITION_PRECEDING) $(first).after($(last));
    $(first).classList.remove('later');
    $(last).classList.add('later');
    $('.post-foot').hidden = !playing;
    $('#advance').textContent = settling() ? (war.peace.annex ? 'Ir a la anexión' : 'Ir a la mesa de paz') : war.over ? (game.campaign ? 'Volver a tu país' : 'Otra partida') : 'Dar órdenes y avanzar';
    const body = $('#station');
    if (playing) {
      body.setAttribute('role', 'tabpanel');
      body.setAttribute('aria-labelledby', `tab-${open.id}`);
      body.tabIndex = 0;
      for (const { id, icon } of STATIONS) $(`#tab-${id} img`).src = iconUrl(icon, id === open.id ? 'dark' : 'plain');
      if (!talks) sheet();
    } else {
      for (const attribute of ['role', 'aria-labelledby', 'tabindex']) body.removeAttribute(attribute);
    }
    if (!playing || talks) diplomacy({ statecraft: playing });
  }

  createTabs($('#stations'), ACROSS, ({ dataset }) => {
    open = STATIONS.find(({ id }) => id === dataset.station);
    draw();
    $('#station').scrollTop = 0;
  });

  root.addEventListener('pointerdown', ({ target }) => { sliding = Boolean(target.dataset.domain || target.dataset.salvo); });
  for (const end of ['pointerup', 'pointercancel']) {
    window.addEventListener(end, () => sliding && setTimeout(() => {
      sliding = false; // once the order has changed
      sheet();
    }));
  }
  root.addEventListener('input', ({ target }) => {
    const { domain, salvo: from, kind } = target.dataset;
    if (from) {
      fire(from, kind, Number(target.value));
      const n = game.orders.salvo?.[from]?.n ?? 0;
      $(`#out-salvo-${from}`).textContent = num(n);
      $(`#salvo-${from}-note`).textContent = effect(game.war, game.side, from, game.orders.salvo[from], (id) => byId[id].name);
    }
    if (!domain) return;
    game.orders[domain] = Number(target.value) / 100;
    $(`#out-${domain}`).textContent = pct(game.orders[domain]);
  });
  // The missiles that are launched from a place in the coming week; with 0, only their type is kept.
  function fire(from, kind, n) {
    game.orders.salvo = { ...game.orders.salvo, [from]: { ...game.orders.salvo?.[from], kind, n } };
  }
  // They go against something else: as many as before, if there are enough of it.
  function turn(from, { what, who, at, name }) {
    const { kind, n } = salvo(game.war, game.side, game.orders, from);
    game.orders.salvo = { ...game.orders.salvo, [from]: { kind, n, what, who, at, name } };
    fire(from, kind, Math.min(n, salvo(game.war, game.side, game.orders, from).most));
    sheet();
    ordered();
  }
  root.addEventListener('change', ({ target }) => {
    const { orders } = game;
    if (target.dataset.salvoKind) {
      // As many of the new type, if there are.
      const from = target.dataset.salvoKind;
      const before = orders.salvo?.[from]?.n ?? 0;
      fire(from, target.value, 1);
      fire(from, target.value, Math.min(before, salvo(game.war, game.side, orders, from).most));
      sheet();
    } else if (target.dataset.salvoWhat) {
      turn(target.dataset.salvoWhat, { what: target.value });
      return;
    } else if (target.name === 'nuke-from') {
      if (!orders.nuke) return; // it is read when the order is given
      orders.nuke = target.value;
    } else if (target.dataset.salvo) sheet();
    else if (target.name === 'posture') {
      game.orders.posture = target.value;
      sheet();
    } else if (!target.dataset.domain) return;
    ordered();
  });
  root.addEventListener('click', ({ target }) => {
    const { war, side, orders } = game;
    const button = target.closest('button');
    if (button?.dataset.aim) aim(button.dataset.aim);
    if (button?.dataset.loose) turn(button.dataset.loose, { what: orders.salvo[button.dataset.loose].what });
    switch (button?.id) {
      case 'advance':
        if (settling()) talk();
        else if (war.over) restart();
        else advance(1);
        break;
      case 'advance4':
        advance(4);
        break;
      case 'alliances':
        $('#tab-diplomacy').click();
        $(`#add-${side}`).focus({ preventScroll: true });
        break;
      case 'hotline':
        call();
        break;
      case 'bomb':
        orders.bomb = !orders.bomb;
        sheet();
        ordered();
        break;
      case 'nuke':
        // Nobody launches one with a single touch.
        if (orders.nuke) delete orders.nuke;
        else if (armed) orders.nuke = $('input[name="nuke-from"]:checked').value;
        else {
          armed = true;
          $('#nuke').textContent = 'Toca otra vez para dar la orden';
          return;
        }
        sheet();
        ordered();
        break;
      case 'advice':
        Object.assign(orders, aiOrders(war, side));
        sheet();
        ordered();
        break;
      case 'restart':
        // A war under way is not left with a single touch.
        if (sure || !war.week) restart();
        else {
          sure = true;
          target.textContent = 'Toca otra vez para dejar esta guerra';
        }
        break;
      default:
    }
  });

  return {
    /** next = { war, orders, side, mode, kept (whether the game can be saved), campaign (whether the war is of one) }. */
    render(next) {
      game = next;
      draw();
    },
    /** The missiles launched from a place fall where the player has touched: { what, who, at, name }. */
    aimed(from, place) {
      turn(from, place);
      root.querySelector(`#salvo-${from}`)?.focus({ preventScroll: true });
    },
  };
}
