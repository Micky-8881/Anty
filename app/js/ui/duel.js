// The scoreboard over the map: who fights whom, what the war has cost each side
// so far, who holds the air and the sea, and the banner of the first strike.
import { LEVELS } from '../engine/escalation.js';
import { alert, hold, scores } from './facts.js';
import { escapeHtml, num, pct } from './format.js';
import { fighting } from '../engine/roster.js';
import { standing } from './settlement.js';

const SIDES = ['attacker', 'defender'];
const COUNTERS = [['troops', 'militares'], ['civilians', 'civiles'], ['aircraft', 'aviones'], ['ships', 'buques']];
const UNARMED = { off: 'no permitida', none: 'sin armas' };
const LONG = 11; // letters of a name that needs a smaller size
const BANNER_MS = 4200; // that the banner of the first strike stays

export function createDuel(root, banner, { byId }) {
  let war = null;
  let [from, to] = [null, null]; // the counters when the week starts and when it ends
  let nodes = null;
  let clock = 0;

  const flag = (id) => `<span class="flag" aria-hidden="true">${byId[id].flag}</span>`;

  function side(which, mine) {
    const country = byId[war[which]];
    return `<section class="duel-side ${which}" aria-label="${which === 'attacker' ? 'Atacante' : 'Defensor'}: ${escapeHtml(country.name)}">
      ${flag(country.id)}
      <div class="duel-name"><strong${country.name.length > LONG ? ' class="long"' : ''}>${escapeHtml(country.name)}</strong><small>${which === 'attacker' ? 'Ataca' : 'Se defiende'}${mine ? ' · tú' : ''}${allies(which)}</small></div>
      <dl class="counters">${COUNTERS.map(([kind, label]) => `<div class="${kind}"><dt>${label}</dt><dd data-side="${which}" data-kind="${kind}">0</dd></div>`).join('')}</dl></section>`;
  }

  // How many countries fight next to it.
  function allies(which) {
    const n = fighting(war.sides[which]).length - 1;
    return n ? ` · ${n}\u00a0${n > 1 ? 'aliados' : 'aliado'}` : '';
  }

  // The air or the sea, pulled from both ends by the two sides; the figure is that of the player.
  function domain(key, label, mine) {
    const own = hold(war, mine, key);
    if (own === null) return `<div class="hold"><span>${label}</span><small>en calma</small></div>`;
    const attacker = mine === 'attacker' ? own : 1 - own;
    return `<div class="hold" id="hold-${key}" role="img" aria-label="${label}: atacante ${pct(attacker)}, defensor ${pct(1 - attacker)}">
      <span>${label} <b>${pct(own)}</b></span>
      <div class="track"><span class="attacker" style="width:${100 * attacker}%"></span><span class="defender" style="width:${100 * (1 - attacker)}%"></span></div></div>`;
  }

  function write(part) {
    for (const node of nodes) {
      const { side: which, kind } = node.dataset;
      const [a, b] = [from[which][kind], to[which][kind]];
      const text = num(a + (b - a) * part);
      if (node.textContent !== text) node.textContent = text;
    }
  }

  return {
    /** The state of the war, for the player of `mine`. */
    render(next, mine) {
      war = next;
      const { level, step, used } = alert(war);
      const nuclear = used ? ['rung4', 'Guerra nuclear'] : [level === 'on' ? `rung${step}` : '', `Nuclear: ${UNARMED[level] ?? LEVELS[step]}`];
      root.innerHTML = `${side('attacker', mine === 'attacker')}
        <div class="duel-middle"><strong id="week">Semana ${war.week}</strong>
          <div class="holds">${domain('air', 'Aire', mine)}${domain('sea', 'Mar', mine)}</div>
          <small>${standing(war)} · <span class="alert ${nuclear[0]}">${nuclear[1]}</span></small></div>
        ${side('defender', mine === 'defender')}`;
      nodes = [...root.querySelectorAll('[data-kind]')];
      to = scores(war);
      from = scores(war, Math.max(0, war.week - 1));
      write(1);
    },
    /** The counters at moment `t` (0 to 1) of the week. */
    frame(t) {
      if (nodes) write(t * t * (3 - 2 * t));
    },
    rest() {
      if (nodes) write(1);
    },
    /** The banner of the first strike, if it is this week. */
    announce() {
      clearTimeout(clock);
      const now = Boolean(war.week) && war.struck === war.week;
      banner.hidden = !now;
      if (!now) return;
      const lost = COUNTERS.filter(([kind]) => to.defender[kind] > 0)
        .map(([kind, label]) => `<li><b>−${num(to.defender[kind])}</b> ${label}</li>`).join('');
      banner.innerHTML = `<p>${flag(war.attacker)} ${escapeHtml(byId[war.attacker].name)} ataca primero</p>
        <strong>Primer golpe</strong>
        ${lost ? `<ul>${lost}</ul>` : ''}`;
      clock = setTimeout(() => { banner.hidden = true; }, BANNER_MS);
    },
    hush() {
      clearTimeout(clock);
      banner.hidden = true;
    },
  };
}
