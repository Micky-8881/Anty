# Simulador de guerra — diseño

Fecha: 2026-12-25. Aprobado en la conversación ("las dos versiones" + diplomacia).

## Intención

Un juego de «¿qué pasaría si…?»: eliges dos países, ves sus capacidades reales con fuente y año, y se simula la guerra con despliegues, alianzas y diplomacia. Uso personal, no comercial. Es un modelo, no una predicción.

## Objetivos

- Todos los países seleccionables; aviso visible cuando los datos son pocos.
- Cada cifra con su fuente y año. Donde no hay dato se muestra «sin dato»; nunca se inventa.
- **Modo comandante:** por turnos de una semana; tú decides cuánto mandas (tierra, aire, mar), la postura y la diplomacia.
- **Modo automático:** la guerra corre sola y se repite 1.000 veces: probabilidad de cada desenlace con margen, duración, bajas (rango) y qué la decidió.
- **Diplomacia:** importa quién ataca. Un tratado de defensa mutua mete al aliado en la semana 0 (ejemplo pedido: China ataca a Japón → EE. UU. entra inmediatamente).
- Funciona en celular y PC, como página privada.

## Fuera de alcance

Multijugador, control unidad por unidad, datos en vivo, detalle de objetivos o efectos de armas nucleares.

## Anti-objetivos

Cifras inventadas presentadas como reales; resultados de caja negra; que solo funcione en PC.

## Enfoques considerados

1. **Ecuaciones de Lanchester por dominio (aire, mar, tierra) + Monte Carlo** — elegido. Explicable, comprobable matemáticamente y alcanza con los datos públicos.
2. Wargame de casillas unidad por unidad — no hay datos públicos para alimentarlo y es mucho más grande.
3. Comparar un índice de poder — trivial de hacer, pero no simula nada.

## Datos

| Dato | Fuente | Año | Licencia / condición |
|---|---|---|---|
| Gasto militar | SIPRI Military Expenditure Database | 2025 | Uso no comercial, < 10 % de la base, con cita |
| Ojivas nucleares | SIPRI Yearbook 2026 | ene 2026 | Igual |
| Personal activo, reserva, paramilitar | Wikipedia (cita IISS y otras) | según referencia | CC BY-SA 4.0 |
| Tanques, aviones, buques, submarinos | Wikipedia (listas vigentes; tabla general como respaldo, marcada como antigua) | según lista | CC BY-SA 4.0 |
| Bases de EE. UU. en el exterior | Wikipedia (datos del Departamento de Defensa) | según tabla | CC BY-SA 4.0 |
| Población, PIB | Banco Mundial | último disponible | CC BY 4.0 |
| Fronteras, coordenadas, área, nombres | paquete `world-countries` | — | ODbL |
| Mapa | paquete `world-atlas` (Natural Earth) | — | dominio público |
| Tratados | Texto de cada tratado vía Wikipedia | — | CC BY-SA 4.0 |

Global Firepower queda **excluido**: su sitio dice que el contenido no se puede reutilizar.

## Modelo de combate

- **Puntos de fuerza** por dominio = cantidades comprometidas × peso por tipo × factor de calidad. El factor de calidad sale del gasto militar por soldado activo (respecto a la mediana mundial), acotado. Todos los pesos y constantes se muestran en un panel «Supuestos».
- **Lanchester, ley cuadrática**, con su solución exacta por semana: `dA/dt = −βB`, `dB/dt = −αA`, invariante `αA² − βB²`.
- Orden semanal: diplomacia → aire → mar → tierra → desgaste, moral, economía.
- Superioridad aérea y control del mar modifican el combate terrestre y el transporte.
- **Geografía:** frontera terrestre o cruce por mar; distancia = semanas de traslado; fuerzas ya basadas en el teatro están desde la semana 0; el defensor tiene ventaja; desembarco anfibio penaliza.
- **Incertidumbre:** cada corrida sortea la eficacia de cada bando (lognormal) y ruido semanal, con semilla reproducible. El margen mostrado es el del muestreo, no la exactitud del modelo.
- **Fin:** colapso de un bando (moral), objetivo territorial, alto el fuego, estancamiento (104 semanas) o escalada nuclear (pierden todos). Las probabilidades de escalada son parámetros del juego, no estimaciones reales.

## Diplomacia

- Niveles: **defensa mutua** (entra en la semana 0), **compromiso ambiguo** (p. ej. Taiwán: el jugador elige sí / no / al azar), **socio** (apoyo de material, sin tropas; puede pedirse que entre).
- Los tratados defensivos solo se activan para quien es atacado; no se activan contra otro miembro del mismo tratado. Se respeta el alcance geográfico cuando el texto lo fija.
- Acciones del jugador: pedir ayuda, proponer alto el fuego (se muestra la probabilidad de aceptación), sanciones. La ONU no actúa si hay veto de un miembro permanente implicado.
- La lista de tratados se revisa a diciembre de 2026 y cada entrada lleva su fuente.

## Pantalla

Configuración (tu país, rival, quién ataca, modo) → mapa/globo centrado en el teatro con bandos en azul y rojo → fichas lado a lado → controles de turno o resultados → bitácora de eventos («Semana 0: EE. UU. entra por el Tratado de 1960») → fuentes y supuestos.

## Construcción (decisiones del constructor)

- HTML, CSS y módulos JavaScript sin paso de compilación; `d3` y `topojson-client` desde cdnjs.
- Motor puro (sin DOM) con pruebas en `node:test`, escritas antes del código.
- Datos generados con scripts en `tools/`, guardados en `app/data/` con la procedencia de cada campo.
