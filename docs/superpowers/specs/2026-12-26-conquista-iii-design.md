# Conquista III: misiles donde tú quieras, más ramas y una flota en el espacio

## Qué se pidió

1. No todos los países pueden hacer armas nucleares: faltan gente y dinero, y hay sanciones, como en Irán.
2. Un país vencido en la guerra se anexa sin que tenga que firmar.
3. Lanzar los misiles donde el jugador quiera, y más avances civiles y militares: tanques, drones y más.
4. Mejorar por niveles el escudo antinuclear, con una flota defensiva en el espacio.

Los puntos 1 y 2 están en `engine/atom.js`, `engine/realm.js` y la mesa de paz.

## Misiles donde el jugador quiera

- Cada salva (tierra, mar, aire) lleva contra qué va: tropas, buques, aviones o fábricas de armas. Sin elegir, lo de siempre.
- «Elegir el lugar en el mapa» marca en rojo las bases, los puertos, los cuarteles, el frente y las fábricas del rival.
  El lugar decide el tipo de objetivo y el país que lo sufre; no cambia cuánto se destruye.
- Las bases y los puertos son datos reales; las fábricas las coloca el juego dentro del país.
- Perder fábricas baja lo que ese país repone el resto de la guerra. Causa muertos civiles y sube el rechazo mundial.
- Un ataque nuclear no deja elegir el lugar: los puntos salen al azar.
- El lugar y el tipo elegidos se quedan para la semana siguiente; la cantidad vuelve a cero.

Código: `engine/salvo.js` (reglas), `anim/aim.js` (marcas), `ui/globe.js` y `main.js` (elegir), `ui/launch.js` (la estación).

## Ramas nuevas

Hay 16. Cambian o entran: Tanques (4 niveles), Drones y robots (4), Escudo (5), Inteligencia artificial, Educación,
Transporte y Espacio (3 cada una). Los niveles de tanques y drones abren tipos que se compran; las civiles aceleran la
investigación, la formación de científicos y la integración de lo conquistado, y abaratan la flota espacial.

Los precios de lo que existe salen de programas reales (`tools/production.py`), con el cambio medio de su año. Los de lo
futurista y todos los efectos son reglas del juego y están en `engine/params.js`.

## Escudo y flota

- El escudo detiene el 10, 60, 80, 90 o 97 % según su nivel.
- La flota para una parte de lo que se escapa: `0,9 × s / (s + 2.500)`, con `s` los satélites; una nave vale por 150.
- Un ataque nuclear gasta la mitad de los satélites. Lo que pasa el escudo no alcanza a los que están en órbita.
- Se dibuja en Tecnología → Nuclear y sobre el país durante el ataque.

## Partidas guardadas

Se conservan. Las que tenían el dron en la rama de tierra lo pasan a la suya, y el escudo de tres niveles pasa a cinco:
quien tenía el láser completo tiene el escudo total.
