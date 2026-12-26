// How the model works, every constant it uses and where the figures come from.
import { PARAMS } from '../engine/params.js';
import { exact, escapeHtml, pct, pct1 } from './format.js';

export function renderAbout(element, { sources, treaties, context, industry, air, posts }) {
  const constants = Object.values(PARAMS)
    .map((p) => `<tr><td>${escapeHtml(p.label)}</td><td>${exact(p.value)}</td></tr>`)
    .join('');
  const link = (url, name) => `<a href="${url}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`;
  const cite = (id, name) => link(sources[id].url, name);
  // Figures read only in what the press says, not in the page of whoever measured them.
  const press = new Set(Object.values(industry).flatMap(({ tanks, aircraft, shells }) => [tanks, aircraft, shells])
    .filter((figure) => figure?.press).map((figure) => figure.src));
  const sourceRows = Object.entries(sources)
    .map(([id, s]) => `<tr><td>${link(s.url, s.name)}${press.has(id) ? ' <small>según prensa</small>' : ''}</td><td>${s.year}</td><td>${escapeHtml(s.license ?? 'CC BY-SA 4.0')}</td></tr>`)
    .join('');
  const seated = Object.values(posts).filter((list) => list.some((post) => !post.capital)).length;
  const { front } = context.ongoing.find((war) => war.front);
  const treatyRows = treaties
    .map((t) => `<li>${link(t.url, t.name)} (${t.year})</li>`)
    .join('');

  element.innerHTML = `
    <h2>Fuentes y supuestos</h2>
    <p>Datos revisados al ${context.asOf.split('-').reverse().join('/')}. Cuando no hay cifra se muestra «sin dato»; no se inventa ninguna.</p>
    <details>
      <summary>Cómo se calcula la guerra</summary>
      <p>Cada bando suma puntos de fuerza de tierra, aire y mar a partir de sus soldados, tanques, aviones y buques, ajustados por cuánto gasta por soldado. El gasto se mide a poder de compra, porque con un dólar no se paga lo mismo en China que en Estados Unidos. Cada semana chocan en el aire, en el mar y en tierra con las ecuaciones de Lanchester: las bajas de uno dependen de cuántos tiene el otro y de su eficacia. En tierra se usa la ley cuadrática; en el aire y en el mar, ${link('https://en.wikipedia.org/wiki/Lanchester%27s_laws', 'el exponente 1,5')}, con el que también el más fuerte paga cara su victoria.</p>
      <p>Pesan la distancia, el transporte por mar, las bases cercanas, la ventaja del que defiende su país, la moral, la economía, la industria, la munición, las sanciones, el bloqueo a las islas y la suerte de cada corrida. También pesa el nivel tecnológico. No pesan el terreno, el tipo de cada avión, los drones, la defensa antiaérea detallada ni la opinión pública.</p>
      <p>Un aliado por tratado que está al otro lado de un océano y no tiene bases en la zona envía el ${pct(PARAMS.contingent.value)} de sus fuerzas: el Reino Unido envió unos ${link('https://en.wikipedia.org/wiki/Operation_Granby', '53.000 militares al Golfo en 1991')}, cerca del 17\u00a0% de los suyos. Los aliados del atacante que combaten le prestan sus bases aéreas y, si son vecinos del atacado, sus puertos.</p>
      <p>Una guerra sin invasión puede acabar de tres maneras: con un alto el fuego; con la renuncia de un atacante mucho más desmoralizado que el otro; o con una paz impuesta por quien domina el aire y el mar. Esto último es raro: de 1950 a 1999 el bando fuerte ganó ${link('https://assets.cambridge.org/97805215/48694/excerpt/9780521548694_excerpt.pdf', 'menos de la mitad de las guerras desiguales')}.</p>
      <p>Las probabilidades dicen con qué frecuencia pasa algo dentro de este modelo. No son una predicción sobre el mundo real.</p>
    </details>
    <details>
      <summary>Primer golpe, bajas y civiles</summary>
      <p>La semana en que los dos bandos se encuentran por primera vez, el atacante da el primer golpe: causa ${exact(PARAMS.strikeOwn.value)} veces las bajas normales y recibe ${exact(PARAMS.strikeSurprise.value)} veces las suyas. Pasa una sola vez.</p>
      <p>Las bajas son muertos y heridos. Por cada buque hundido se cuenta el ${pct(PARAMS.sailorsLost.value)} de la tripulación media de su clase, y por cada avión, un aviador. El modelo estima que muere el ${pct(PARAMS.killedLand.value)} de las bajas en tierra y el ${pct(PARAMS.killedCrew.value)} de las del mar y el aire.</p>
      <p>Los civiles del país atacado sufren por los combates en tierra y por los bombardeos; los del atacante, solo si la aviación rival llega hasta allí. Pesa cuánta gente vive en ciudades. Las constantes están ajustadas a lo que la ONU verificó en Ucrania en 2025 (${link('https://ukraine.un.org/en/308241-2025-deadliest-year-civilians-ukraine-2022-un-human-rights-monitors-find', 'unas 282 víctimas por semana')}), que es un mínimo; se estima que muere el ${pct(PARAMS.civilKilled.value)}. Los desplazados dependen del territorio ocupado. Si las víctimas civiles pasan de ${exact(PARAMS.outcryFrom.value)}, al país atacado le es más fácil conseguir sanciones y condenas.</p>
    </details>
    <details>
      <summary>Rusia y Ucrania: una guerra que ya empezó</summary>
      <p>Si Rusia ataca a Ucrania, la partida empieza con el frente de hoy: Rusia ocupa cerca del ${pct(front.occupied)} del país, con Crimea (${link(front.url, 'Russia Matters')}, 21/12/2026). El mapa pinta esa zona de forma aproximada: el frente real no se dibuja pueblo por pueblo. En el mar solo pelea cerca del ${pct(front.fleet)} de la flota rusa, la del mar Negro, porque ${link('https://carnegieendowment.org/europe/research/2026/07/managing-montreux-turkey-and-the-russia-ukraine-war-in-the-black-sea', 'Turquía cerró los estrechos en 2022')}; esa parte es una estimación propia.</p>
      <p>Cinco reglas propias hacen que el frente se mueva como en la realidad: trincheras, poco avance, poca guerra en el aire y el mar, reclutas que reponen las bajas rusas y una moral que aguanta más. Están ajustadas a estas cifras: Rusia ocupaba el ${link('https://en.wikipedia.org/wiki/Russian_occupation_of_Ukraine', '18\u00a0% en noviembre de 2022')}, y ${link('https://www.csis.org/analysis/russia-ukraine-war-10-charts', 'el centro de estudios CSIS')} estimaba en julio de 2026 unos 1,4 millones de bajas rusas y entre 525.000 y 625.000 ucranianas. Rusia y Ucrania dan otras cifras.</p>
      <p>Enviar material y combatir son cosas distintas. El material mejora hasta un ${pct(PARAMS.aidMax.value)} lo que rinde Ucrania, y el que ya recibe llega a ese tope: sumar más países no cambia el resultado. Si la OTAN combate, gana en fuerzas convencionales, pero el riesgo nuclear sube mucho.</p>
    </details>
    <details>
      <summary>Tecnología</summary>
      <p>El nivel de cada país va de 0 a 100 y tiene dos partes. La civil es el promedio de tres cifras publicadas, o de las que haya: lo que invierte en investigación (100 con el ${exact(PARAMS.techFull.value)}\u00a0% del PIB), sus patentes y sus exportaciones de alta tecnología. La militar cuenta cuántos de ${PARAMS.techArms.value} tipos de armamento fabrica el país, del tanque al caza furtivo, el submarino nuclear o el arma hipersónica. Vale el promedio de las dos, o la civil si es más alta. Contar tipos no mide cuántos tiene ni lo buenos que son.</p>
      <p>Ese nivel cambia hasta un ${pct(PARAMS.techEffect.value / 2)}, para arriba o para abajo, lo que rinden sus fuerzas. Si un país no publica lo que invierte en investigación, no cambia nada.</p>
      <p>Las armas que fabrica cada país son ejemplos comprobados en su artículo, no la lista completa.</p>
    </details>
    <details>
      <summary>Movilización y ocupación</summary>
      <p>Cada semana se llama a filas a una parte de la reserva y, en el país atacado, también a gente nueva. Las columnas del mapa son los soldados y los tanques que esa semana van al frente por tierra. Salen de un cuartel real, si hay dato, pero su camino es una línea recta y no una carretera.</p>
      <p>Vigilar lo ocupado pide ${PARAMS.garrisonPer1000.value} soldados por cada 1.000 habitantes. Es ${link('https://www.rand.org/pubs/reprints/RP479.html', 'la regla de Quinlivan')}, que otros estudios discuten. Esos soldados no pelean en el frente, y como mucho son el ${pct(PARAMS.garrisonMax.value)} de los que el atacante tiene allí. El modelo no calcula una resistencia armada.</p>
    </details>
    <details>
      <summary>Alianzas para defender y para atacar</summary>
      <p>Los tratados de defensa actúan solos, y solo a favor del país atacado: el artículo 5 de la ${link('https://www.nato.int/cps/en/natohq/110496.htm', 'OTAN')}, que se ha invocado una vez (en 2001), o el artículo 42.7 de la ${link('https://www.europarl.europa.eu/thinktank/en/document/EPRS_BRI(2015)572799', 'Unión Europea')}, que Francia invocó en 2015. Ningún tratado obliga a atacar.</p>
      <p>Por eso los demás los eliges tú. Antes de la guerra puedes sumar una alianza o un país a cualquier bando para que combata desde el principio o para que solo envíe material, y quitar a quien quieras. Durante la guerra puedes llamarlos y cada país decide por su cuenta: la probabilidad es una regla del juego. Quien ataca convence a pocos, y una resolución del Consejo de Seguridad ayuda mucho. En la vida real ha pasado así: en 1991, con una resolución, ${link('https://en.wikipedia.org/wiki/Coalition_of_the_Gulf_War', 'unos 42 países')} formaron la coalición contra Irak; en 2003, sin ella, ${link('https://en.wikipedia.org/wiki/Coalition_of_the_willing_(Iraq_War)', '4 de los 48')} que apoyaban la invasión enviaron tropas a invadir. La OTAN también ha atacado sin ser atacada: bombardeó Yugoslavia en ${link('https://www.nato.int/cps/en/natohq/topics_49602.htm', '1999')} sin permiso del Consejo.</p>
      <p>Un país que sumas por su nombre deja sus otros compromisos. Uno que entra con su alianza no pelea contra quien está obligado a defender, y si está en dos alianzas de bandos opuestos no entra. La computadora no llama a otros países.</p>
    </details>
    <details>
      <summary>Conquista: dinero, industria y países tomados</summary>
      <p>Empiezas con las cifras reales de tu país y un año de ingresos: el ${pct(PARAMS.chestShare.value)} de tu PIB. Es lo que Rusia sumó a su gasto militar en la guerra: del 3,6\u00a0% del PIB en 2021 al 7,5\u00a0% en 2025, según el ${cite('wb-milex', 'Banco Mundial')}. Tu presupuesto militar normal no pasa por la caja: mantiene lo que ya tienes.</p>
      <p>Producir 1 dólar más al año cuesta invertir ${PARAMS.icor.value}, como en la India y Vietnam de 2010 a 2019 (${cite('wb-investment', 'inversión')} entre ${cite('wb-growth', 'crecimiento')}). Una fábrica de armas cuesta lo mismo por cada dólar que produce y como mucho dobla su capacidad cada año. Estados Unidos fue más rápido: pasó de ${cite('usa-aircraft-ww2', '18.466 aviones en 1941 a 96.270 en 1944')}.</p>
      <p>Los precios son reales, cada uno de su año y sin sumar la inflación: ${cite('price-tank', 'un tanque K2')}, ${cite('price-aircraft', 'un caza F-35A')}, ${cite('price-frigate', 'una fragata FREMM')} y ${cite('price-amphib', 'un buque de la clase San Antonio')}. Importar cuesta ${exact(PARAMS.importFactor.value)} veces más, que es lo que pagó Polonia por sus K2 con formación y munición. Lo que haces en tus fábricas cuesta según los precios de tu país, como en el resto del juego.</p>
      <p>De la tierra conquistada entra al año el ${pct(PARAMS.tributeShare.value)} de su PIB. Al principio rinde al ${pct(PARAMS.landYield.value)} y llega a todo en ${PARAMS.integrationYears.value} años si está bien vigilada; si no, puede sublevarse. Un gobierno normal recauda de media el ${cite('wb-revenue', '29\u00a0% del PIB')}. De un país anexionado recibes además su gente, sus fábricas y el ${pct(PARAMS.capturedShare.value)} de los tanques y aviones que le queden.</p>
      <p>El rechazo mundial es una regla del juego. Sube con cada guerra y mucho más si te quedas con un país sin tratado, quita hasta el ${pct(PARAMS.alarmIncome.value)} de tus ingresos y hace que los vecinos, y desde ${PARAMS.fearPowers.value} también las grandes potencias, defiendan a tu próximo objetivo.</p>
      <p>Para simplificar, siempre atacas tú, nadie te declara la guerra y los demás países no crecen con los años.</p>
    </details>
    <details>
      <summary>Investigar tecnología militar en Conquista</summary>
      <p>Hay siete ramas con tres niveles: el primero existe hoy, el segundo está en desarrollo y el tercero es futurista, no existe. Se paga entero al empezar y tarda ${PARAMS.techYears.value} año por nivel en el país más avanzado y el doble en el menos avanzado: es más rápido que en la realidad. El precio es el de un programa real, ajustado a lo que cuestan las cosas en tu país.</p>
      <p>Cazas: ${cite('tech-fighters-1', 'KF-21 coreano')} y ${cite('tech-fighters-2', 'F-47')}. Bombarderos: ${cite('tech-bombers-1', 'diez Tu-160M')} y ${cite('tech-bombers-2', 'B-21')}. Buques: ${cite('tech-ships-1', 'seis submarinos Suffren')} y ${cite('tech-ships-2', 'el primer acorazado de la clase Trump')}. Tierra: ${cite('tech-land-1', 'dron nEUROn')} y ${cite('tech-land-2', 'dos años de presupuesto del tanque M1E3')}. Misiles: ${cite('tech-missiles-1', 'BrahMos')} y ${cite('tech-missiles-2', 'el hipersónico LRHW')}. Escudo: ${cite('tech-shield-1', 'Arrow 3')} y ${cite('tech-shield-2', 'la Cúpula Dorada')}, que según la CBO podría costar casi siete veces eso. Bombas: ${cite('tech-bombs-1', 'GBU-57')}.</p>
      <p>Son reglas del juego, sin ninguna cifra real detrás: el precio de la bomba de nueva generación, porque no hay un total publicado; el del nivel futurista, que es ${exact(PARAMS.techFuture.value)} veces el anterior, y lo que mejora cada nivel.</p>
      <p>Tu país empieza con lo que ya fabrica, y eso no le suma nada extra porque ya cuenta en su nivel tecnológico. La defensa contra misiles balísticos la tienen ${cite('missile-defence', 'Estados Unidos, Rusia, China, Israel y la India')}; las bombas convencionales gigantes, Estados Unidos y ${cite('giant-bombs', 'Rusia')}. Si te anexionas un país entero, aprendes lo que él domina. Los demás países no investigan.</p>
      <p>El escudo de hoy detiene en el juego el ${pct(PARAMS.shield1.value)} de un ataque nuclear, los interceptores en el espacio el ${pct(PARAMS.shield2.value)} y el escudo láser el ${pct(PARAMS.shield3.value)}. Con el ${pct(PARAMS.shieldHolds.value)} o más, la campaña sigue: lo que pasa destruye esa parte de tu economía, tus fábricas y tus fuerzas. En la realidad nadie puede parar un ataque nuclear grande.</p>
    </details>
    <details>
      <summary>Mesa de paz y territorio</summary>
      <p>Cuando alguien gana, pide territorio y el vencido firma o no. Tras un alto el fuego negocia quien ocupa tierra. Hay ${PARAMS.peaceRounds.value} rondas, y después de un «no» solo se puede pedir menos. Se puede pedir lo que se ocupa o, si se gana, hasta el ${pct(PARAMS.peaceBeyond.value)} del país vencido, que es lo que ${link('https://encyclopedia.ushmm.org/content/en/article/treaty-of-versailles', 'perdió Alemania en 1919')}. Las probabilidades de que firme son reglas del juego.</p>
      <p>Con un tratado, la frontera cambia; sin él, la tierra sigue ocupada y no se reconoce. En la vida real han pasado las dos cosas. Ecuador y Perú firmaron ${link('https://en.wikipedia.org/wiki/Rio_Protocol', 'el Protocolo de Río en 1942')}, aunque hubo más combates en 1981 y 1995. Israel devolvió el Sinaí a Egipto por ${link('https://www.un.org/unispal/document/auto-insert-202639', 'la paz de 1979')}, pero anexó el Golán en 1981 y ${link('https://en.wikipedia.org/wiki/United_Nations_Security_Council_Resolution_497', 'el Consejo de Seguridad lo declaró nulo')}; Estados Unidos lo reconoce desde 2019. Rusia anexó Crimea en 2014 y cuatro regiones de Ucrania en 2022, y ${link('https://news.un.org/story/2022/10/1129492', '143 países lo rechazaron en la ONU')}: no hay un tratado que lo acepte.</p>
      <p>Hoy ${link('https://theglobalobservatory.org/2013/11/where-have-all-the-peace-treaties-gone/', 'menos de la mitad de las guerras entre países')} termina con un tratado. Además, la Convención de Viena de 1969 (art. 52) ${link('https://legal.un.org/avl//pdf/ha/vclt/vclt-e.pdf', 'declara nulo un tratado')} que se consigue con un uso ilegal de la fuerza. El juego no juzga eso.</p>
      <p>El mapa reparte la tierra desde la frontera hacia dentro y la gente por igual en todo el país: no sigue provincias ni ciudades reales.</p>
    </details>
    <details>
      <summary>Alerta nuclear y teléfono rojo</summary>
      <p>La alerta tiene cinco niveles: calma, vigilancia, tensión, crisis y al borde. Sube cuando un país con armas nucleares pierde territorio (el máximo es con el ${pct(PARAMS.existentialControl.value)}) o moral (con ${PARAMS.existentialMorale.value}). La probabilidad de un ataque nuclear crece con el cuadrado de ese peligro: al borde llega cada semana al ${pct1(PARAMS.nuclearExistential.value)} si es el atacado o si los dos bandos las tienen, y al ${pct1(PARAMS.nuclearAttacker.value)} si es un atacante al que nadie puede responder. El miedo a la respuesta la deja en el ${pct(PARAMS.deterrence.value)}. Desde ahí, cada semana seguida al borde sin hablar suma un ${pct(PARAMS.brinkGrowth.value)}: es el punto de ruptura en el que un país acaba lanzando el primer ataque. Nadie conoce las probabilidades reales: estas son reglas del juego. Una guerra nuclear la pierden todos, salvo en Conquista con un escudo que no existe.</p>
      <p>Si una guerra termina así, el mapa enseña los misiles: primero los de quien lanza y luego la respuesta, por el camino más corto sobre el globo. Un misil intercontinental pasa ${link('https://en.wikipedia.org/wiki/Intercontinental_ballistic_missile', 'unos 25 minutos en el espacio y sube a unos 1.200\u00a0km')}. Cada ataque alcanza al país principal del otro bando y a los que combaten con él y tienen armas nucleares. Eso es una regla del juego: los puntos salen al azar dentro de cada país y las líneas no cuentan misiles. No hay objetivos reales.</p>
      <p>Ningún escudo real cambia eso en el modelo. Estados Unidos tiene ${link('https://en.wikipedia.org/wiki/Ground-Based_Midcourse_Defense', '44 interceptores')} contra misiles intercontinentales (40 en Alaska y 4 en California), que acertaron en 12 de 21 pruebas; Rusia tiene ${link('https://en.wikipedia.org/wiki/List_of_states_with_nuclear_weapons', 'unas 4.400 ojivas')} y dice que sus armas hipersónicas están hechas para ${link('https://missilethreat.csis.org/missile/avangard', 'superar esas defensas')}.</p>
      <p>El teléfono rojo une a Estados Unidos y Rusia ${link('https://armscontrol.org/factsheets/Hotlines', 'desde 1963')} y se usó por primera vez en una crisis en 1967. En realidad ${link('https://www.smithsonianmag.com/history/there-never-was-such-a-thing-as-a-red-phone-in-the-white-house-1129598/', 'nunca fue un teléfono')}: empezó con teletipos, siguió con fax y desde 2008 es ${link('https://en.wikipedia.org/wiki/Moscow%E2%80%93Washington_hotline', 'un enlace seguro entre computadoras')}. Que contesten y lo que calma son supuestos.</p>
    </details>
    <details>
      <summary>Industria y munición</summary>
      <p>Cada país fabrica mientras pelea. Si hay una cifra publicada de tanques, aviones u obuses al año, se usa esa. Si no la hay pero el país fabrica ese equipo, se supone que renueva su inventario cada ${PARAMS.renewalYears.value} años. Los buques son el promedio de los que entraron en servicio de 2021 a 2025 y, en guerra, un país con grandes astilleros civiles puede multiplicarlos hasta por ${PARAMS.shipSurgeMax.value}: China entregó en 2024 ${link(sources.yards.url, 'el 54,6\u00a0% de los buques mercantes del mundo, y Estados Unidos el 0,04\u00a0%')}. La munición sin cifra publicada se calcula con su manufactura frente a su gasto militar.</p>
      <p>La industria tarda ${PARAMS.surgeWeeks.value} semanas en movilizarse. La frenan el territorio perdido, los bombardeos, el bloqueo y las sanciones. Al bando que se queda sin obuses le cuesta más pelear en tierra. No se modela la reserva de misiles, que es secreta: en la realidad ${link('https://www.csis.org/analysis/empty-bins-wartime-environment-challenge-us-defense-industrial-base', 'puede agotarse en días')}.</p>
    </details>
    <details>
      <summary>Diplomacia</summary>
      <p>La probabilidad de cada petición es un supuesto: depende de los tratados que unen a los países, de quién atacó y de cómo va la guerra. En el Consejo de Seguridad vetan los cinco miembros permanentes si se acusa a uno de ellos o a un país que protegen. La computadora solo sanciona a su rival y, en una crisis nuclear, llama por el teléfono rojo; no usa las demás acciones.</p>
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
