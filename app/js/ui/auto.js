// Automatic mode: a thousand wars and what they say.
import { simulateSteps } from '../engine/montecarlo.js';
import { inWars } from './settlement.js';
import { LOSSES, RESULT_NAMES, pct, pct1, num, escapeHtml, withNames } from './format.js';

const RUNS = 1000;
const SIDE_OF = { agresor: 'attacker', defensor: 'defender' };

const nextFrame = () => new Promise((done) => requestAnimationFrame(() => done()));

function outcomeBars(result, compare) {
  const keys = Object.keys(RESULT_NAMES)
    .filter((k) => result.outcomes[k] > 0 || compare?.outcomes[k] > 0)
    .sort((a, b) => result.outcomes[b] - result.outcomes[a]);
  return `<ul class="outcomes">${keys.map((key) => {
    const p = result.outcomes[key];
    const [lo, hi] = result.ci[key];
    const margin = (hi - lo) / 2;
    const alone = compare ? `<span class="alone">sin aliados: ${pct(compare.outcomes[key])}</span>` : '';
    return `<li data-outcome="${key}" class="${SIDE_OF[key] ?? key}">
      <div class="outcome-label"><span>${RESULT_NAMES[key]}</span><strong>${pct1(p)}</strong><small>± ${pct1(margin)}</small>${alone}</div>
      <div class="track"><span style="width:${100 * p}%"></span><i style="left:${100 * lo}%;width:${100 * (hi - lo)}%"></i></div>
    </li>`;
  }).join('')}</ul>`;
}

function factorSentences(factors, byId, war) {
  const who = (side) => escapeHtml(byId[war[side]].name);
  const lines = [];
  const domain = (value, side, what) => {
    if (value >= 0.2) lines.push(`El bando de ${who(side)} dominó ${what} en ${pct(value)} de las guerras.`);
  };
  domain(factors.airAttacker, 'attacker', 'el aire');
  domain(factors.airDefender, 'defender', 'el aire');
  domain(factors.seaAttacker, 'attacker', 'el mar');
  domain(factors.seaDefender, 'defender', 'el mar');
  lines.push(factors.landed > 0
    ? `El atacante llegó a tener tropas en el territorio en ${pct(factors.landed)} de las guerras; ocupó al final ${pct(factors.control.p50)} (mediana).`
    : 'El atacante nunca llegó a poner tropas en el territorio.');
  for (const ending of factors.endings) {
    lines.push(`${pct(ending.share)}: ${escapeHtml(withNames(ending.reason, byId))}`);
  }
  return lines.map((line) => `<li>${line}</li>`).join('');
}

function report(result, byId, war) {
  const [best] = Object.entries(result.outcomes).sort((a, b) => b[1] - a[1]);
  const range = (s) => `${num(s.p50)} <small>(${num(s.p10)} – ${num(s.p90)})</small>`;
  const alone = result.withoutAllies;
  return `
    <p class="headline-result">Lo más probable: <strong>${RESULT_NAMES[best[0]]}</strong> (${pct(best[1])})</p>
    <p class="muted">${num(result.runs)} guerras simuladas. El margen ± mide el azar del muestreo, no la exactitud del modelo.</p>
    ${outcomeBars(result, alone)}
    <p>Duración: la mitad de las guerras terminó en ${num(result.weeks.p50)} semanas o menos; el 80 % duró entre ${num(result.weeks.p10)} y ${num(result.weeks.p90)}.</p>
    <h3>Bajas (mediana y rango del 80 %)</h3>
    <p class="hint">Muertos y heridos, y material perdido.</p>
    <div class="scroll"><table class="losses-table">
      <tr><th></th><th class="attacker">${escapeHtml(byId[war.attacker].name)} y aliados</th><th class="defender">${escapeHtml(byId[war.defender].name)} y aliados</th></tr>
      ${LOSSES.map(([key, label]) => `<tr><th scope="row">${label}</th><td>${range(result.losses.attacker[key])}</td><td>${range(result.losses.defender[key])}</td></tr>`).join('')}
    </table></div>
    <h3>Cómo queda la frontera</h3>
    <ul class="factors">${inWars(result.factors.peace, war).map((line) => `<li>${escapeHtml(withNames(line, byId))}</li>`).join('')}</ul>
    <h3>Qué la decidió</h3>
    <ul class="factors">${factorSentences(result.factors, byId, war)}</ul>`;
}

export function createAuto(root, { byId, data }) {
  root.innerHTML = `
    <p>Repite la guerra mil veces con distinta suerte. Los dos bandos se sancionan entre sí y, si hay peligro nuclear, Estados Unidos y Rusia usan el teléfono rojo. Al terminar, las computadoras negocian la paz. No hay más diplomacia.</p>
    <div class="actions"><button type="button" id="run" class="go">Simular 1.000 veces</button>
      <progress id="progress" max="1" value="0" hidden></progress></div>
    <div id="results" aria-live="polite"></div>`;
  const $ = (selector) => root.querySelector(selector);
  let ticket = 0;
  let current = null;

  async function run() {
    const mine = ++ticket;
    const { config, war } = current;
    const button = $('#run');
    const progress = $('#progress');
    button.disabled = true;
    progress.hidden = false;
    progress.value = 0;
    $('#results').innerHTML = '';
    const steps = simulateSteps(config, data, { runs: RUNS, seed: config.seed });
    let step = steps.next();
    while (!step.done) {
      progress.value = step.value;
      await nextFrame();
      if (mine !== ticket) return; // the setup changed meanwhile
      step = steps.next();
    }
    button.disabled = false;
    progress.hidden = true;
    $('#results').innerHTML = report(step.value, byId, war);
  }
  $('#run').addEventListener('click', run);

  return {
    /** Forget the results when the war being set up changes. */
    reset(config, war) {
      const same = current && JSON.stringify(current.config) === JSON.stringify(config);
      current = { config, war };
      if (same) return;
      ticket++;
      $('#results').innerHTML = '';
      $('#run').disabled = false;
      $('#progress').hidden = true;
    },
  };
}
