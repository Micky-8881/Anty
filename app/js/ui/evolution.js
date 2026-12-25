// The war week by week: morale and territory, as lines and as a table.
import { lineChart, historyTable } from './charts.js';

const MORALE = [
  { label: 'Atacante', color: '--attacker', value: (row) => row.moraleAttacker },
  { label: 'Defensor', color: '--defender', value: (row) => row.moraleDefender },
];
const GROUND = [{ label: 'Ocupado', color: '--attacker', value: (row) => 100 * row.control }];

export function createEvolution(root) {
  root.innerHTML = `<h2>La guerra por semana</h2>
    <p class="muted" id="unplayed">Avanza una semana para ver cómo cambian la moral y el territorio.</p>
    <div id="evolution"><div class="charts"><div id="chart-morale" class="chart"></div><div id="chart-control" class="chart"></div></div>
      <details class="table-view"><summary>Ver la guerra en una tabla</summary><div id="history-table"></div></details></div>`;
  const $ = (selector) => root.querySelector(selector);
  return {
    render({ history }) {
      const played = history.length > 1;
      $('#unplayed').hidden = played;
      $('#evolution').hidden = !played;
      if (!played) return;
      lineChart($('#chart-morale'), history, MORALE, { title: 'Moral por semana', unit: '' });
      lineChart($('#chart-control'), history, GROUND, { title: 'Territorio ocupado (%)', unit: ' %' });
      $('#history-table').innerHTML = historyTable(history,
        [...MORALE.map((s) => ({ ...s, label: `Moral del ${s.label.toLowerCase()}` })), { ...GROUND[0], label: 'Ocupado (%)' }], '');
    },
  };
}
