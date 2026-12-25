// Small line charts over the weeks of a war, with a hover readout and a table.
const { d3 } = globalThis;

/**
 * host: element; rows: state.history;
 * series: [{ key, label, color (CSS variable name), value(row) → 0..100 }]
 */
export function lineChart(host, rows, series, { title, unit }) {
  const width = Math.max(260, host.clientWidth);
  const height = 150;
  const margin = { top: 8, right: 10, bottom: 22, left: 34 };
  const weeks = Math.max(4, rows.at(-1).week);
  const x = d3.scaleLinear().domain([0, weeks]).range([margin.left, width - margin.right]);
  const y = d3.scaleLinear().domain([0, 100]).range([height - margin.bottom, margin.top]);

  host.replaceChildren();
  const heading = document.createElement('h4');
  heading.textContent = title;
  host.append(heading);

  if (series.length > 1) {
    const legend = document.createElement('p');
    legend.className = 'legend';
    for (const s of series) {
      const item = document.createElement('span');
      item.innerHTML = `<i style="background: var(${s.color})"></i>`;
      item.append(s.label);
      legend.append(item);
    }
    host.append(legend);
  }

  const svg = d3.select(host).append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`).attr('width', '100%').attr('height', height)
    .attr('role', 'img').attr('aria-label', `${title}, semana 0 a ${rows.at(-1).week}`);

  for (const tick of [0, 50, 100]) {
    svg.append('line').attr('class', 'grid').attr('x1', margin.left).attr('x2', width - margin.right)
      .attr('y1', y(tick)).attr('y2', y(tick));
    svg.append('text').attr('class', 'axis').attr('x', margin.left - 6).attr('y', y(tick) + 4)
      .attr('text-anchor', 'end').text(tick);
  }
  for (const tick of x.ticks(Math.min(6, weeks)).filter(Number.isInteger)) {
    svg.append('text').attr('class', 'axis').attr('x', x(tick)).attr('y', height - 6)
      .attr('text-anchor', 'middle').text(`s${tick}`);
  }

  for (const s of series) {
    const line = d3.line().x((row) => x(row.week)).y((row) => y(s.value(row)));
    svg.append('path').datum(rows).attr('class', 'series').attr('d', line)
      .style('stroke', `var(${s.color})`);
    svg.append('circle').attr('class', 'endpoint').attr('r', 4)
      .attr('cx', x(rows.at(-1).week)).attr('cy', y(s.value(rows.at(-1))))
      .style('fill', `var(${s.color})`);
  }

  const cross = svg.append('line').attr('class', 'cross').attr('y1', margin.top)
    .attr('y2', height - margin.bottom).style('display', 'none');
  const readout = document.createElement('p');
  readout.className = 'readout';
  host.append(readout);
  const describe = (row) => `Semana ${row.week}: `
    + series.map((s) => `${s.label} ${Math.round(s.value(row))}${unit}`).join(' · ');
  readout.textContent = describe(rows.at(-1));

  svg.on('pointermove pointerdown', (event) => {
    const week = x.invert(d3.pointer(event)[0]);
    const row = rows.reduce((best, r) => (Math.abs(r.week - week) < Math.abs(best.week - week) ? r : best));
    cross.style('display', null).attr('x1', x(row.week)).attr('x2', x(row.week));
    readout.textContent = describe(row);
  });
  svg.on('pointerleave', () => {
    cross.style('display', 'none');
    readout.textContent = describe(rows.at(-1));
  });
}

export function historyTable(rows, series, unit) {
  const head = `<tr><th>Semana</th>${series.map((s) => `<th>${s.label}</th>`).join('')}</tr>`;
  const body = rows.map((row) => `<tr><td>${row.week}</td>${series
    .map((s) => `<td>${Math.round(s.value(row))}${unit}</td>`).join('')}</tr>`).join('');
  return `<div class="scroll"><table>${head}${body}</table></div>`;
}
