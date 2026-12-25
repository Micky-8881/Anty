// How the model works, every constant it uses and where the figures come from.
import { PARAMS } from '../engine/params.js';
import { exact, escapeHtml } from './format.js';

export function renderAbout(element, { sources, treaties, context, industry }) {
  const constants = Object.values(PARAMS)
    .map((p) => `<tr><td>${escapeHtml(p.label)}</td><td>${exact(p.value)}</td></tr>`)
    .join('');
  const link = (url, name) => `<a href="${url}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`;
  // Figures read only in what the press says, not in the page of whoever measured them.
  const press = new Set(Object.values(industry).flatMap(({ tanks, aircraft, shells }) => [tanks, aircraft, shells])
    .filter((figure) => figure?.press).map((figure) => figure.src));
  const sourceRows = Object.entries(sources)
    .map(([id, s]) => `<tr><td>${link(s.url, s.name)}${press.has(id) ? ' <small>según prensa</small>' : ''}</td><td>${s.year}</td><td>${escapeHtml(s.license ?? 'CC BY-SA 4.0')}</td></tr>`)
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
      <p>Pesan la distancia, el transporte por mar, las bases cercanas, la ventaja del que defiende su país, la moral, la economía, la industria, la munición, las sanciones, el bloqueo a las islas y la suerte de cada corrida. No pesan el terreno, los drones, la defensa antiaérea detallada ni la opinión pública.</p>
      <p>Las probabilidades dicen con qué frecuencia pasa algo dentro de este modelo. No son una predicción sobre el mundo real.</p>
    </details>
    <details>
      <summary>Industria y munición</summary>
      <p>Cada país fabrica mientras pelea. Si hay una cifra publicada de tanques, aviones u obuses al año, se usa esa. Si no la hay pero el país fabrica ese equipo, se supone que renueva su inventario cada ${PARAMS.renewalYears.value} años. Los buques son el promedio de los que entraron en servicio de 2021 a 2025. La munición sin cifra publicada se calcula con su manufactura frente a su gasto militar.</p>
      <p>La industria tarda ${PARAMS.surgeWeeks.value} semanas en movilizarse. La frenan el territorio perdido, los bombardeos, el bloqueo y las sanciones. Al bando que se queda sin obuses le cuesta más pelear en tierra.</p>
    </details>
    <details>
      <summary>Diplomacia</summary>
      <p>La probabilidad de cada petición es un supuesto: depende de los tratados que unen a los países, de quién atacó y de cómo va la guerra. En el Consejo de Seguridad vetan los cinco miembros permanentes si se acusa a uno de ellos o a un país que protegen. La computadora solo sanciona a su rival; no usa las demás acciones.</p>
    </details>
    <details>
      <summary>Qué es real en el mapa</summary>
      <p>Las bases aéreas y los puertos existen. Las posiciones de aviones, buques y tropas no son reales, porque no se publican: el modelo las reparte según las fuerzas que llegan al frente y el alcance desde cada base. Las rutas de los barcos evitan la tierra, pero sirven para dibujar, no para navegar.</p>
      <p>Las fronteras son las de Natural Earth, que muestra quién controla de hecho cada territorio. Por eso Crimea, ocupada por Rusia desde 2014, aparece con el color de Rusia.</p>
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
