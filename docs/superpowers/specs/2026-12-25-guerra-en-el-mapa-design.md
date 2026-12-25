# Guerra en el mapa, industria y diplomacia — diseño

Fecha: 2026-12-25. Aprobado en la conversación ("sí, constrúyelo así"), más el pedido posterior de tomar en cuenta la capacidad industrial de cada país.

## Intención

Ver la guerra moverse como en un juego de estrategia: de dónde salen los aviones, cómo navegan las flotas y los convoyes, qué bases se usan, cuánto pierde cada país, cuánto puede producir mientras pelea y qué se puede hacer con la diplomacia.

## Objetivos

1. **Mapa animado.** Cada semana los aviones despegan de bases aéreas y portaaviones hacia el frente; flotas y convoyes navegan por rutas marítimas que no cruzan tierra (Suez, Panamá); los ejércitos vecinos avanzan por tierra. Cada icono vale una cantidad fija y redonda; al tocarlo se ve la cifra exacta. Botón ▶ / ⏸ que hace correr la guerra, en modo comandante (con tus órdenes) y en modo automático (una guerra completa con la computadora en los dos bandos).
2. **Bajas por país.** Soldados, tanques, aviones y barcos perdidos por cada país, gráfico semanal y etiquetas en el mapa.
3. **Industria.** Cada país fabrica durante la guerra tanques, aviones, buques y municiones. La producción y las reservas de munición afectan el combate. Cada cifra de partida tiene fuente y año.
4. **Apartado de diplomacia.** Quién está con quién y por qué tratado; pedir ayuda (tropas o material), pedir mediación, proponer alto el fuego, sancionar y pedir sanciones a terceros, acudir a la ONU (Consejo de Seguridad con veto y Asamblea General). Cada acción muestra su probabilidad antes de hacerla.

## Fuera de alcance

Posiciones reales de barcos y aviones (no son públicas), reparto real de aviones por base, bajas civiles, misiles y defensa antiaérea como armas separadas, drones.

## Anti-objetivos

Presentar como dato algo que es un supuesto del modelo; animación que dificulte leer el mapa o que gaste batería sin necesidad; que en el celular no se pueda usar.

## Enfoques considerados

1. **Animación sobre el mismo globo en canvas, alimentada solo por el estado del motor** (elegido): lo que se ve es lo que el modelo calcula (aviones en el teatro, convoyes en tránsito, flotas presentes, pérdidas de la semana). Una capa fija guardada en memoria y una capa de movimiento encima.
2. Mapa plano nuevo con una librería de juegos: más vistoso pero rehace el mapa, agrega peso y dependencias, y no mejora la exactitud.
3. Animación decorativa sin relación con el cálculo: fácil, pero sería mentira sobre lo que pasa en la guerra.

Para producción: (a) solo cifras publicadas y nada para el resto — deja sin producción a países que sí fabrican; (b) todo estimado con una fórmula a partir de la manufactura — da absurdos (la proporción entre países publicados varía 50 veces); (c) **cifra publicada cuando existe y, si no, una regla declarada en «Supuestos»** (elegido).

## Datos nuevos (todos con fuente y año)

| Dato | Fuente |
|---|---|
| Manufactura, valor agregado (US$) | Banco Mundial, `NV.IND.MANF.CD` |
| Acero crudo (millones de t) | worldsteel, vía Wikipedia |
| Ventas de armas de sus empresas | SIPRI Top 100 (2025) |
| Buques que entran en servicio al año | Listas de flotas de Wikipedia: altas 2021–2025 ÷ 5 |
| Aviones, tanques y obuses de artillería al año | Cifras publicadas (Wikipedia, presupuestos, inteligencia estonia y ucraniana, prensa especializada), cada una con su enlace |
| Bases aéreas | Listas de Wikipedia (China, EE. UU., India, Pakistán, Rusia, Corea del Norte) y aeropuertos de nombre militar de `airportsdata` (MIT) |
| Rutas marítimas y puertos | Red de `searoute` (Apache-2.0), hecha para dibujar, no para navegar |

Cifras que la fuente no permitió verificar abriendo la página (solo el resumen de un buscador) se marcan «según prensa» en el panel de fuentes.

## Modelo de producción y munición

Para cada país que combate o apoya:

- **Aviones y tanques al año:** cifra publicada; si no hay y el país fabrica ese equipo (lista con fuente), inventario ÷ 30 (se renueva cada 30 años); si no fabrica, 0.
- **Buques al año:** promedio de altas 2021–2025 por tipo; sin lista, «sin dato» y 0.
- **Obuses al año:** cifra publicada; si no, cubre una parte de su propio gasto igual a `min(1, manufactura / (10 × gasto militar))`; sin dato de manufactura, 0,5.
- **Movilización industrial:** en la semana *w* la producción se multiplica por `1 + (máx − 1) · h · min(1, w/52)`, con `h = min(1, manufactura / (10 × gasto militar))` y máximos 3 (munición), 2 (tanques), 1,5 (aviones) y 1 (buques, que tardan años).
- **Daños a la industria:** el defensor produce en proporción al territorio no ocupado; las sanciones, el bloqueo y el dominio aéreo enemigo reducen la producción.
- **Munición:** cada bando tiene una reserva común (12 semanas de su ejército completo al inicio). Cada semana gasta 0,1 obuses por punto de tierra en combate (más en ofensiva, menos en defensiva). Los socios envían parte de su producción. Si falta munición, la eficacia en tierra baja hasta el 60 %.

## Diplomacia

- «Quién está con quién»: cada país de cada bando, su tratado con enlace, y por qué un tratado no se activó.
- Acciones, una vez por semana cada una como máximo, con probabilidad visible calculada a partir del estado (todas las constantes en «Supuestos»): pedir a un socio que combata; pedir material a un neutral; pedir mediación; pedir a un país que sancione al rival; proponer alto el fuego; sancionar; llevar el caso al Consejo de Seguridad (lo frena el veto de un miembro permanente implicado o aliado del acusado); pedir condena a la Asamblea General (no obliga).
- La computadora (modo automático y las mil guerras) sigue usando solo lo que ya usaba, para que las probabilidades no cambien por acciones que el jugador no hizo.

## Pantalla

Debajo del mapa: ▶/⏸, semana y leyenda de cuánto vale cada icono. En la columna de juego: pestañas **Guerra** (órdenes o simulación), **Bajas e industria** y **Diplomacia**. En el celular: mapa primero, luego las pestañas. Respeta «reducir movimiento» (iconos quietos en su posición, sin animación) y claro/oscuro.

## Construcción (decisiones del constructor)

- Sin paso de compilación ni dependencias nuevas en el navegador: la red marítima y las bases van como JSON propios.
- Motor puro con pruebas primero; el movimiento de la animación se calcula en un módulo puro (rutas, posiciones) que también se prueba en `node:test`.
- `tools/` genera los JSON nuevos; las cifras publicadas quedan en una tabla escrita a mano en `tools/production.py` con su enlace y año.

## Decisiones tomadas al construir

Entre paréntesis, lo que cuesta cada una si está equivocada.

**Datos**

- La producción naval de China es un mínimo, y la página lo dice al tocar la cifra: la fuente da por activos 20 buques sin fecha de entrada y no tiene lista de los submarinos convencionales (la industria naval china sale por debajo de la real).
- Solo cuentan los buques construidos en casa y ya entregados: no suman las dos fragatas que India recibió de Rusia ni las fechas «estimadas» (si una lista no dice dónde se construyó un buque, se da por propio).
- Bases aéreas elegidas a mano en unos 80 países, porque la lista general mezcla bases cerradas (puede faltar una base o sobrar una cerrada en países pequeños).
- Las bases de Estados Unidos en el extranjero salen de su propia lista (los iconos podrían no coincidir con las fuerzas que llegan).
- Los aeródromos ocupados no se le dan al país que los perdió: Crimea y este de Ucrania, Abjasia, Somalilandia y norte de Chipre (se verían bases que ese país no controla).
- Un puerto cuenta si está a menos de 80 km de la costa de su país y a menos de 400 km de la red marítima; si ninguno cumple, el más cercano a la costa. Se quedan fuera los puertos fluviales de Rosario, Nom Pen y Hanói, y Bandar Anzali, en el Caspio (no se usan para desembarcar).
- El modelo o artículo que prueba que un país fabrica un equipo va junto a la marca «lo fabrica» (solo afecta al formato interno).

**Modelo**

- El viaje por mar tarda según el largo de la ruta, no según la distancia entre los centros de los países (los resultados cambian un poco frente a la versión anterior).
- Las bajas se anotan cuando ocurren, como parte de lo que queda; la producción posterior no las reduce (sin efecto visto en las pruebas).
- Mediadores: lista fija de 13 países. Veto en el Consejo de Seguridad: si el acusado es miembro permanente, si uno combate a su lado o si uno lo protege por tratado (algún caso límite puede diferir de la realidad).
- Un acuerdo de apoyo sin defensa mutua solo sube la probabilidad del país que lo da (algunas probabilidades salen hasta 35 puntos por debajo de lo que alguien esperaría).

**Pantalla**

- El mapa abre encuadrado en el frente, con los botones Frente y Todo; 2,4 segundos por semana; como mucho 24 iconos de aviones, 20 de buques y 20 de tropas por bando (son números que se cambian en un solo sitio).
- El territorio ocupado se dibuja desde el punto de entrada y es exacto en superficie; las posiciones son del modelo y así lo dice «Fuentes y supuestos» (quien no lea la nota puede creer que son reales).
- La flota solo zarpa si su orden es mayor que 0 (los iconos podrían no coincidir con lo que llega).
- En modo automático ▶ sigue activo al terminar, como «Ver otra guerra» (un toque más para quien esperaba que se apagara).
- La diplomacia es una pestaña del panel de juego (un toque más para ver quién está aliado).
- Las estimaciones de la industria llevan ≈ y dos cifras significativas (menos precisión en pantalla; el motor la conserva).
- Las tablas muestran seis países por bando y un botón para ver el resto (un toque más).
- Las bajas por país se redondean de modo que sumen el total de su bando (una cifra puede diferir en menos de 1 de su valor exacto).

**Código**

- La forma de las rutas sobre tierra se revisó con un script aparte y no con una prueba, porque la costa simplificada tapa algunos puertos (una ruta podría cruzar una península en el dibujo).
- Las formas de la tierra viven en `anim/land.js`, y la escena se reparte en rutas, flota y teatro (solo nombres de archivo).

## Pendiente (menor)

- El nombre de un país puede quedar debajo de los botones del mapa.
- En pantalla táctil, las gráficas por semana vuelven a la última semana al levantar el dedo; la tabla tiene todos los valores.
- Las gráficas pequeñas comparten escala: un país con pocas bajas se ve plano.
- Las gráficas no se redibujan al cambiar el tamaño de la ventana hasta la siguiente semana.
