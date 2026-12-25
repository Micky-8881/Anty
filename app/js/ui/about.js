// How the model works, every constant it uses and where the figures come from.
import { PARAMS } from '../engine/params.js';
import { exact, escapeHtml, pct } from './format.js';

export function renderAbout(element, { sources, treaties, context, industry, air, posts }) {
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
  const seated = Object.values(posts).filter((list) => list.some((post) => !post.capital)).length;
  const treatyRows = treaties
    .map((t) => `<li>${link(t.url, t.name)} (${t.year})</li>`)
    .join('');

  element.innerHTML = `
    <h2>Fuentes y supuestos</h2>
    <p>Datos revisados al ${context.asOf.split('-').reverse().join('/')}. Cuando no hay cifra se muestra «sin dato»; no se inventa ninguna.</p>
    <details>
      <summary>Cómo se calcula la guerra</summary>
      <p>Cada bando suma puntos de fuerza de tierra, aire y mar a partir de sus soldados, tanques, aviones y buques, ajustados por cuánto gasta por soldado. Cada semana chocan en el aire, en el mar y en tierra con las ecuaciones de Lanchester (ley cuadrática): las bajas de uno dependen de cuántos tiene el otro y de su eficacia.</p>
      <p>Pesan la distancia, el transporte por mar, las bases cercanas, la ventaja del que defiende su país, la moral, la economía, la industria, la munición, las sanciones, el bloqueo a las islas y la suerte de cada corrida. También pesa el nivel tecnológico. No pesan el terreno, el tipo de cada avión, los drones, la defensa antiaérea detallada ni la opinión pública.</p>
      <p>Las probabilidades dicen con qué frecuencia pasa algo dentro de este modelo. No son una predicción sobre el mundo real.</p>
    </details>
    <details>
      <summary>Primer golpe, bajas y civiles</summary>
      <p>La semana en que los dos bandos se encuentran por primera vez, el atacante da el primer golpe: causa ${exact(PARAMS.strikeOwn.value)} veces las bajas normales y recibe ${exact(PARAMS.strikeSurprise.value)} veces las suyas. Pasa una sola vez.</p>
      <p>Las bajas son muertos y heridos. Por cada buque hundido se cuenta el ${pct(PARAMS.sailorsLost.value)} de la tripulación media de su clase, y por cada avión, un aviador. El modelo estima que muere el ${pct(PARAMS.killedLand.value)} de las bajas en tierra y el ${pct(PARAMS.killedCrew.value)} de las del mar y el aire.</p>
      <p>Los civiles del país atacado sufren por los combates en tierra y por los bombardeos; los del atacante, solo si la aviación rival llega hasta allí. Pesa cuánta gente vive en ciudades. Las constantes están ajustadas a lo que la ONU verificó en Ucrania en 2025 (${link('https://ukraine.un.org/en/308241-2025-deadliest-year-civilians-ukraine-2022-un-human-rights-monitors-find', 'unas 282 víctimas por semana')}), que es un mínimo; se estima que muere el ${pct(PARAMS.civilKilled.value)}. Los desplazados dependen del territorio ocupado. Si las víctimas civiles pasan de ${exact(PARAMS.outcryFrom.value)}, al país atacado le es más fácil conseguir sanciones y condenas.</p>
    </details>
    <details>
      <summary>Tecnología</summary>
      <p>El nivel de cada país, de 0 a 100, es el promedio de tres cifras publicadas, o de las que haya: lo que invierte en investigación (100 con el ${exact(PARAMS.techFull.value)}\u00a0% del PIB), sus patentes y sus exportaciones de alta tecnología. Cambia hasta un ${pct(PARAMS.techEffect.value / 2)}, para arriba o para abajo, lo que rinden sus fuerzas. Si un país no publica lo que invierte en investigación, no cambia nada.</p>
      <p>Las armas que fabrica cada país son ejemplos comprobados en su artículo, no la lista completa.</p>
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
      <summary>Puesto de mando y submarinos</summary>
      <p>Cada estación muestra las cifras de su rama en esta guerra. Puedes ver las órdenes que prepara el rival: que tu inteligencia siempre acierte es una regla del juego.</p>
      <p>Los submarinos de ataque combaten con la flota y siguen su misma orden. Los que llevan misiles nucleares no combaten ni cuentan en la flota: garantizan la respuesta a un ataque nuclear. En el mapa, un submarino del rival solo se ve la semana en que hunde un buque tuyo.</p>
      <p>La partida se guarda en este navegador: guarda tus decisiones y vuelve a jugarlas al abrir la página. No pasa a otro teléfono o computadora, y si cambian las reglas o las cifras empieza una guerra nueva.</p>
    </details>
    <details>
      <summary>Qué es real en el mapa</summary>
      <p>La imagen es Blue Marble, de la NASA, con el relieve y el fondo del mar; los colores de la tierra están algo aclarados para que se lea mejor. Las bases aéreas y los puertos existen.</p>
      <p>Los cuarteles de ${seated} países son reales: ${link(sources.posts.url, 'sede de cada mando')}. En los demás no hay dato y el puesto de mando se dibuja en la capital.</p>
      <p>De ${Object.keys(air).length} países se conoce el inventario por modelo, y el mapa dibuja los tipos de avión que tienen de verdad; de los demás dibuja un caza genérico. Agrupar los modelos en once tipos es una clasificación propia.</p>
      <p>Las posiciones de aviones, buques y tropas no son reales, porque no se publican: el modelo las reparte según las fuerzas que llegan al frente y el alcance desde cada base. Las explosiones marcan bajas que calcula el modelo. Las rutas de los barcos evitan la tierra, pero sirven para dibujar, no para navegar.</p>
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
