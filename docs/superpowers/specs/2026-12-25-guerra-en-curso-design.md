# Guerra en curso, guerras más largas, punto de ruptura nuclear y apoyos

## Qué se pide

- Rusia–Ucrania debe parecerse a la guerra real: Ucrania no está ganando, y con más ayuda tampoco es probable que gane.
- Las guerras no deben acabar hacia la semana 20.
- Debe haber un punto en el que un país lance el primer ataque nuclear, con los escudos reales.
- El jugador elige qué países apoyan a cada bando.

## Guerra en curso

`context.json` → `ongoing[].front`: `attacker`, `defender`, `since`, `occupied` (parte del país), `apart` (la parte que el mapa no
dibuja en ese país: Crimea), `fleet` (la parte de la flota del atacante que está allí), `from` (puntos de la zona ocupada) y su fuente.
`createWar` empieza ahí, sin primer golpe. Sin `context` la guerra empieza de cero.

Cifras para ajustar las reglas (`dugInLosses`, `dugInAdvance`, `longWar*`):

| | Real | Modelo (mediana) |
|---|---|---|
| Bajas rusas por semana | ≈ 6.200 de media; ≈ 7.700 en el primer semestre de 2026 (CSIS) | ≈ 8.500 |
| Bajas ucranianas por semana | ≈ 2.500 de media; ≈ 1.000 en el primer semestre de 2026 (CSIS) | 1.700 a 4.200 |
| Territorio | 18 % en noviembre de 2022, 19 % en diciembre de 2026 | 19 % tras un año |

La tierra ocupada desde hace años vale para la computadora casi lo mismo sin tratado (`longWarGrip`), así que no la cambia por una firma.

## Duración y punto de ruptura

- Sin invasión, el alto el fuego se busca desde la semana 26 (antes, la 8).
- Entre dos potencias nucleares el atacante tiene el mismo riesgo máximo que el atacado.
- `state.brink` cuenta las semanas seguidas al borde sin hablar: cada una suma `brinkGrowth` al riesgo. El teléfono rojo lo pone a cero.
- `over.launch` dice quién lanzó primero y quién responde. No hay orden para usarlas, ni objetivos, ni doctrina de cada país.
- El escudo de Estados Unidos (44 interceptores, 12 aciertos en 21 pruebas) se cuenta, pero no cambia el resultado.

## Apoyos

`choices.helping` = `{ attacker, defender }`, como `joined`: países o alianzas que solo envían material. Por su nombre, un país deja lo que
tenía pactado; con su alianza, quien ya combate sigue combatiendo.

## El ataque nuclear en el mapa

Cuando una guerra acaba así, antes de la tarjeta final el globo enseña el ataque durante 15 segundos: primero quien lanza (`over.launch.by`),
luego quien responde (`over.launch.answer`). `anim/exchange.js` lo prepara y `ui/exchange.js` lo dibuja; no cambia el resultado.

- Cada ataque alcanza al país principal del otro bando y a los que combaten con él y tienen armas nucleares. La unidad es el país.
- Los puntos de salida y de llegada salen al azar dentro del país, y la pantalla lo dice. El mapa quita bases y cuarteles mientras tanto.
  No hay objetivos reales, ni cuántos misiles, ni qué arma: queda fuera a propósito.
- «Saltar» pasa a la tarjeta y «Ver el ataque» lo repite. Con movimiento reducido solo quedan dibujadas las trayectorias.
