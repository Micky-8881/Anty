// How the model works, every constant it uses and where the figures come from.
import { PARAMS } from '../engine/params.js';
import { decimal, escapeHtml } from './format.js';

export function renderAbout(element, { sources, treaties, context }) {
  const constants = Object.values(PARAMS)
    .map((p) => `<tr><td>${escapeHtml(p.label)}</td><td>${decimal(p.value).replace(/^0$/, String(p.value))}</td></tr>`)
    .join('');
  const link = (url, name) => `<a href="${url}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`;
  const sourceRows = Object.values(sources)
    .map((s) => `<tr><td>${link(s.url, s.name)}</td><td>${s.year}</td><td>${escapeHtml(s.license ?? 'CC BY-SA 4.0')}</td></tr>`)
    .join('');
  const treatyRows = treaties
    .map((t) => `<li>${link(t.url, t.name)} (${t.year})</li>`)
    .join('');

  element.innerHTML = `
    <h2>Fuentes y supuestos</h2>
    <p>Datos revisados al ${context.asOf.split('-').reverse().join('/')}. Cuando no hay cifra se muestra «sin dato»; no se inventa ninguna.</p>
    <details>
      <summary>Cómo se calcula la guerra</summary>
      <p>Cada bando suma puntos de fuerza de tierra, aire y mar a partir de sus soldados, tanques, aviones y buques, ajustados por cuánto gasta por soldado. Cada semana chocan en el aire, en el mar y en tierra con las ecuaciones de Lanchester (ley cuadrática): las bajas de uno dependen de cuántos tiene el otro y de su eficacia.</p>
      <p>Pesan la distancia, el transporte por mar, las bases cercanas, la ventaja del que defiende su país, la moral, la economía, las sanciones, el bloqueo a las islas y la suerte de cada corrida. No pesan el terreno, los drones, la defensa antiaérea detallada ni la opinión pública.</p>
      <p>Las probabilidades dicen con qué frecuencia pasa algo dentro de este modelo. No son una predicción sobre el mundo real.</p>
    </details>
    <details>
      <summary>Todas las constantes del modelo (${Object.keys(PARAMS).length})</summary>
      <div class="scroll"><table><tr><th>Supuesto</th><th>Valor</th></tr>${constants}</table></div>
    </details>
    <details>
      <summary>De dónde salen las cifras</summary>
      <div class="scroll"><table><tr><th>Fuente</th><th>Año</th><th>Condición</th></tr>${sourceRows}</table></div>
    </details>
    <details>
      <summary>Tratados usados (${treaties.length})</summary>
      <ul>${treatyRows}</ul>
    </details>`;
}
