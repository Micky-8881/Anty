# Mapa satelital, aviones por tipo, puestos de mando y submarinos — diseño

Fecha: 2026-12-25. Aprobado en la conversación ("sí, constrúyelo así"), con una maqueta para computadora y otra para celular a la vista.

## Intención

Que se sienta como un juego de estrategia de verdad sin perder los datos reales: un mapa del mundo realista, aviones y buques que se distinguen por su tipo, cuarteles desde los que se manda y que se pueden dañar, y submarinos, también los nucleares, que hacen lo que hacen de verdad.

## Objetivos

1. **Mapa.** Imagen satelital de la NASA con relieve y fondo del mar, grande, que se acerca con los dedos, con la rueda del ratón y con los botones. Estelas, misiles, explosiones y humo solo donde el cálculo da bajas.
2. **Aviones por tipo.** Once siluetas: cuatro de caza (pesado, ligero, de ala delta y furtivo), dos de bombardero (convencional y ala volante), ataque, radar, cisterna, dron y helicóptero. Cada país manda los que tiene. Al tocar un icono se ven los modelos y sus cifras. El tipo cuenta en el resultado.
3. **Puestos de mando.** Cuarteles reales en el mapa; en la capital donde no haya dato. Si dañan uno, esa rama pelea peor hasta que se repara. El panel de juego es un puesto de mando con ocho estaciones: general, aire, mar, submarinos, tierra, nuclear, inteligencia y diplomacia.
4. **Submarinos.** Los de ataque cazan buques y convoyes, escoltan, vigilan o lanzan misiles a tierra; los del rival no se ven hasta que atacan o se detectan. Los que llevan misiles nucleares no combaten: garantizan la respuesta y frenan el uso de armas nucleares.
5. **Juego.** Parte corto cada semana con qué pasó y por qué, resumen al terminar, partida que se guarda sola y sonido opcional, apagado al empezar.

## Fuera de alcance

Posiciones reales de barcos y aviones, inventarios de misiles y defensa antiaérea (no hay cifras uniformes), ciberataques, bajas civiles, varios jugadores, un botón para lanzar armas nucleares (el modelo solo da la probabilidad de que alguien las use).

## Anti-objetivos

Que una regla del modelo parezca un dato; efectos de adorno que no correspondan a una baja; un mapa bonito que no se pueda usar en el celular; que las mil guerras tarden más de 3 segundos.

## Enfoques considerados

Para el mapa:

1. **Imagen satelital sobre el mismo globo, con WebGL y una versión sin él** (elegido): se ve real, gira y se acerca sin tirones, y sigue siendo una esfera sin deformar países. Pesa más (unos 20 MB repartidos en trozos que se piden solo cuando se ven).
2. Mapa plano de mosaicos con una librería (Leaflet, MapLibre): menos código propio, pero la página no puede cargar mapas de otros sitios y habría que llevar la librería y rehacer lo dibujado.
3. Relieve sombreado propio (sin foto): más ligero, pero no es lo que se pidió ni lo que se aprobó en la maqueta.

Para los tipos de avión: (a) solo cambiar el dibujo; (b) simular cada modelo por separado, lento y con cifras que nadie publica; (c) **dos capacidades por país, combate aéreo y ataque, que salen de su mezcla real de tipos** (elegido).

## Datos nuevos (con fuente y año)

| Dato | Fuente |
|---|---|
| Aviones por modelo y tipo, 27 países | Las mismas páginas de Wikipedia de las que sale el total. El tipo de cada modelo es una clasificación propia, escrita a mano |
| Submarinos por clase: con misiles balísticos, con misiles de crucero, de ataque, convencionales | Wikipedia, submarinos en servicio |
| Cuarteles generales, de aire, de mar y de tierra | Página de Wikipedia de cada mando (sede) y coordenadas del lugar |
| Capitales | Natural Earth (dominio público) |
| Imagen del mundo | NASA Blue Marble con batimetría (dominio público) |

## Modelo

Todo lo de esta sección son reglas; sus números están en `PARAMS` y a la vista en «Supuestos».

- **Aviación.** Cada tipo pesa distinto en combate aéreo y en ataque. Los aviones radar suben la eficacia aérea; las cisternas aumentan la parte de la aviación que llega a un teatro lejano. Sin desglose, todos cuentan como caza polivalente.
- **Ataques.** Lo que queda de la aviación golpea objetivos según el dominio del aire. La misión elegida (tropas, puestos de mando, fábricas o buques) recibe el 70 % y las otras tres se reparten el resto.
- **Puestos de mando.** Cada bando tiene cuatro (general, aire, mar, tierra) con un estado de 0 a 1. Un puesto dañado baja la eficacia de su rama; el general, la de todas. Se repara una parte cada semana. Solo se atacan los de los dos países en guerra.
- **Submarinos.** Fuerza aparte de la flota de superficie. Misiones: cazar buques y convoyes, escoltar, golpear en tierra (misiles contra puestos de mando) y vigilar. Los hunden la flota, los aviones y los submarinos que vigilan.
- **Disuasión.** Quien enfrenta a un país con submarinos de misiles nucleares tiene mucho menos riesgo de usar la bomba que quien enfrenta solo misiles en tierra. Doctrina a elegir si tu país tiene armas nucleares: último recurso (como hasta ahora) o solo como respuesta (no la usa primero, pero presiona menos al rival para un alto el fuego).
- **Flota:** buscar combate, proteger convoyes, bloquear o disparar a la costa. **Antiaérea:** cubrir a las tropas o a los puestos y fábricas. **Inteligencia:** buscar submarinos, localizar objetivos o leer las órdenes del rival.
- La computadora usa las mismas órdenes en los dos bandos, también en el modo automático.

Las probabilidades cambian respecto a la versión anterior; se revisan 12 guerras de referencia para que sigan siendo razonables.

## Pantalla

Una sola paleta oscura, de sala de mando, en toda la página. En computadora: el mapa ocupa el ancho, con el estado arriba, el parte de la semana a la izquierda, el puesto de mando a la derecha y la leyenda abajo. En celular: mapa, y debajo el puesto de mando y el parte. Un dedo de lado gira el mapa; hacia arriba sigue bajando la página; con dos dedos se acerca y se mueve. Más abajo: bandos, bajas e industria, cifra por cifra, bitácora, fuentes y supuestos.

«Dar órdenes y avanzar» juega una semana y la muestra en el mapa. Respeta «reducir movimiento».

## Construcción (decisiones del constructor)

- Sin librerías nuevas en el navegador ni paso de compilación. WebGL directo; si no hay, la misma imagen se dibuja sin él, más despacio.
- Cuatro niveles de imagen: el mundo entero, dos intermedios y uno cercano; los dos más cercanos, solo donde hay tierra. WebP, en trozos de 2048 px (con trozos de 1024 px serían más de 256 archivos, el máximo por envío).
- La partida guarda tus decisiones, no el estado: se vuelve a jugar al abrir. En tu cuenta si la página puede, y si no, en el navegador.
- El programa que baja datos deja de nombrar el proyecto en sus peticiones.
