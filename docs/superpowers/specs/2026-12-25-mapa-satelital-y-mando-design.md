# Mapa satelital, aviones por tipo, puestos de mando y submarinos — diseño

Fecha: 2026-12-25. Aprobado en la conversación ("sí, constrúyelo así"), con una maqueta para computadora y otra para celular a la vista. Corregido al terminar para que diga lo que se construyó; lo que no, está en «Lo que no se construyó».

## Intención

Que se sienta como un juego de estrategia de verdad sin perder los datos reales: un mapa del mundo realista, aviones y buques que se distinguen por su tipo, cuarteles desde los que se manda, y submarinos, también los nucleares, que hacen lo que hacen de verdad.

## Objetivos

1. **Mapa.** Imagen satelital de la NASA con relieve y fondo del mar, grande, que se acerca con los dedos, con la rueda del ratón y con los botones. Estelas, misiles, explosiones y humo solo donde el cálculo da bajas.
2. **Aviones por tipo.** Once siluetas: cuatro de caza (pesado, ligero, de ala delta y furtivo), dos de bombardero (convencional y ala volante), ataque, radar, cisterna, dron y helicóptero. Cada país manda los que tiene. Al tocar un icono se ven los modelos y sus cifras.
3. **Puestos de mando.** Cuarteles reales en el mapa; en la capital donde no haya dato. El panel de juego es un puesto de mando con ocho estaciones: general, aire, mar, submarinos, tierra, nuclear, inteligencia y diplomacia.
4. **Submarinos.** Los de ataque combaten con la flota y siguen su misma orden; los del rival no se ven en el mapa hasta que hunden un buque tuyo. Los que llevan misiles nucleares no combaten: garantizan la respuesta a un ataque nuclear.
5. **Juego.** Parte corto cada semana con qué pasó y por qué, resumen al terminar, partida que se guarda sola y sonido opcional, apagado al empezar.

## Fuera de alcance

Posiciones reales de barcos y aviones, inventarios de misiles y defensa antiaérea (no hay cifras uniformes), ciberataques, bajas civiles, varios jugadores, un botón para lanzar armas nucleares (el modelo solo da la probabilidad de que alguien las use).

## Anti-objetivos

Que una regla del modelo parezca un dato; efectos de adorno que no correspondan a una baja; un mapa bonito que no se pueda usar en el celular; que las mil guerras tarden más de 3 segundos.

## Enfoques considerados

Para el mapa:

1. **Imagen satelital sobre el mismo globo** (elegido): se ve real y sigue siendo una esfera sin deformar países. Pesa más (28 MB repartidos en trozos que se piden solo cuando se ven). Se aprobó con WebGL y una versión sin él; se construyó solo la segunda, en dos dimensiones, que funciona en todos los navegadores.
2. Mapa plano de mosaicos con una librería (Leaflet, MapLibre): menos código propio, pero la página no puede cargar mapas de otros sitios y habría que llevar la librería y rehacer lo dibujado.
3. Relieve sombreado propio (sin foto): más ligero, pero no es lo que se pidió ni lo que se aprobó en la maqueta.

Para los tipos de avión: (a) cambiar el dibujo y dar el inventario por modelo; (b) simular cada modelo por separado, lento y con cifras que nadie publica; (c) que la mezcla de tipos de cada país cuente en el resultado. Se eligió (c); se construyó (a).

## Datos nuevos (con fuente y año)

| Dato | Fuente |
|---|---|
| Aviones por modelo y tipo, 27 países | Las mismas páginas de Wikipedia de las que sale el total. El tipo de cada modelo es una clasificación propia, escrita a mano |
| Submarinos por clase: con misiles balísticos, con misiles de crucero, de ataque, convencionales | Wikipedia, submarinos en servicio |
| Cuarteles generales, de aire, de mar y de tierra | Página de Wikipedia de cada mando (sede) y coordenadas del lugar |
| Capitales | Natural Earth (dominio público) |
| Imagen del mundo | NASA Blue Marble con batimetría (dominio público) |

## Modelo

El cálculo de la guerra es el de la versión anterior, con un cambio: los submarinos con misiles balísticos ya no cuentan como buques que combaten. De 12 guerras de referencia solo cambia China contra Taiwán.

Reglas nuevas del juego, a la vista en la página:

- Un submarino del rival solo sale en el mapa la semana en que hunde un buque tuyo. Qué buque hundió cada quien se reparte según cuántos de los buques del rival son submarinos. No cambia el resultado.
- Tu inteligencia siempre acierta: la estación enseña las órdenes que el rival prepara.
- La computadora usa las mismas órdenes en los dos bandos, también en el modo automático, y son las que propone tu Estado Mayor.

## Lo que no se construyó

Un filtro de seguridad del asistente cortó una respuesta mientras se trabajaba en el cálculo, y esa parte no se continuó. Quedaron fuera:

- que el tipo de avión cuente en el resultado, y el recuento de bajas por tipo;
- los daños a los puestos de mando;
- las misiones propias de los submarinos, de la flota, de la defensa antiaérea y de la inteligencia;
- elegir una doctrina nuclear.

La página lo dice en «Fuentes y supuestos»: el tipo de avión no pesa en el resultado.

## Pantalla

Una sola paleta oscura, de sala de mando, en toda la página. En computadora: el mapa ocupa el ancho, con el estado arriba, el parte de la semana a la izquierda, el puesto de mando a la derecha y la leyenda abajo. En tableta y en celular: el mapa, y debajo el parte y el puesto de mando. Un dedo de lado gira el mapa; hacia arriba sigue bajando la página; con dos dedos se acerca y se mueve. Más abajo: bandos, bajas e industria, cifra por cifra, bitácora, fuentes y supuestos.

«Dar órdenes y avanzar» juega una semana y la muestra en el mapa. Respeta «reducir movimiento».

## Construcción (decisiones del constructor)

- Sin librerías nuevas en el navegador ni paso de compilación. El suelo se dibuja en dos dimensiones, con menos detalle mientras se mueve.
- Cinco niveles de imagen, del mundo entero al más cercano; los dos últimos, solo donde hay tierra. WebP, en trozos de 2048 px (con trozos de 1024 px serían más de 256 archivos, el máximo por envío).
- La partida guarda tus decisiones, no el estado: se vuelve a jugar al abrir. Solo en el navegador: no pasa sola del celular a la computadora. Guardarla en la cuenta pide un permiso.
- El número de iconos se adapta al sitio que los paneles dejan libre; la leyenda dice cuánto vale cada uno.
- El programa que baja datos deja de nombrar el proyecto en sus peticiones.
