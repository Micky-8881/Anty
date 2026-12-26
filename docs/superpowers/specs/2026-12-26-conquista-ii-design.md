# Conquista II: armas nucleares, misiles, buques y cazas por tipo, industria que se ve, habitantes y planeta

Fecha: 2026-12-26. Todo es del modo Conquista; los otros modos no cambian, salvo que en todos se ven los habitantes
que quedan y nadie puede perder más gente de la que tiene.

## Lo que pide el usuario y cómo queda

| Pedido | Regla |
|---|---|
| Más tecnología | De 7 a 11 ramas, en tres grupos: Armas, Nuclear y Civil. Cada rama tiene sus niveles (los cazas, cuatro). |
| Desarrollar armas nucleares | Rama nueva para cualquier país: bomba atómica, de hidrógeno y de fusión limpia (no existe). La primera sube el rechazo mundial. Después se compran ojivas. |
| Misiles propios de varios tipos | Crucero, hipersónico y enjambre. Se compran, se guardan y se lanzan por semanas desde tierra (contra su ejército), desde el mar (contra su flota) o desde el aire (contra su aviación). |
| Elegir el tipo de buque | Portaaviones, destructores, fragatas, asalto anfibio, submarinos convencionales y nucleares (piden investigar la rama de buques). |
| Asalto anfibio | Los buques anfibios dicen cuántos soldados desembarcan por semana. |
| Cazas de 6.ª, 7.ª y más | Se investigan y se compran por generación; cada uno vale por varios de los de hoy. |
| Industria civil que se ve | Un paisaje de fábricas en Economía y fábricas en el mapa: más cuanto más se invierte, con menos humo cuanto más limpia es la industria. |
| Menos contaminación | CO2 real de cada país (Banco Mundial, 2024). Cada inversión pone fábricas nuevas en lugar de viejas y la rama «Energía limpia» quita otra parte. |
| Habitantes | Los muertos se restan de la población y de ahí salen el dinero, los reclutas y la gente que queda. Se recuperan al ritmo al que crece el mundo. Un país que pierde demasiada gente ya no puede pelear. |
| Seguir desarrollando la industria | Rama «Industria militar»: armas más baratas y fábricas que hacen más. |

## Reglas

- Cada constante nueva está en `params.js` con su etiqueta; las que no tienen cifra publicada dicen «regla del juego».
- **Misiles.** Lo que destruye una salva vale su precio por un factor del tipo; como mucho una parte de lo que hay enfrente cada semana. No hay tipos de blanco ni nada más fino. La computadora los usa por ti en las guerras rápidas que calculan la probabilidad de ganar.
- **Ataque nuclear propio.** Lo decide solo el jugador: en una campaña su país nunca lanza por su cuenta. Gasta diez ojivas y termina la guerra sin que cambie la tierra. Si alguien del otro bando tiene armas nucleares, responde, y la campaña solo sigue si el escudo para la mitad o más. Si nadie responde, sigue, con el rechazo al máximo.
- **Gente.** `realm.gone[id]` son los muertos que faltan. Sustituye a `dead`, que se convierte al abrir una campaña guardada. Quien pierde el 25 % de su gente en una guerra (`peopleLimit`) deja de pelear, en todos los modos.
- **Planeta.** Emisiones = las del país y lo que tiene, por la gente que queda. Las fábricas nuevas reemplazan a las viejas y emiten el 30 % (`newDirt`); la energía limpia quita su parte, y los demás países copian una cuarta parte de esa mejora (`cleanSpread`).
- `REALM_VERSION` y `STATE_VERSION` no cambian: lo que falta en una campaña guardada empieza en cero.

## Archivos

`tools/climate.py` → `app/data/climate.json`; `engine/salvo.js` (misiles), `engine/people.js` (habitantes), `engine/planet.js`
(emisiones); `anim/park.js` (cuántas fábricas hay y dónde), `ui/skyline.js` (su dibujo), `ui/arms.js` (lo que se compra),
`ui/launch.js` (misiles y ataque nuclear en el puesto de mando); cambios en `arsenal`, `realm`, `world`, `forces`, `campaign`,
`escalation`, `civilians`, `ui/realm`, `ui/lab`, `ui/stations`, `anim/hits`, `anim/exchange`, `anim/empire`.
