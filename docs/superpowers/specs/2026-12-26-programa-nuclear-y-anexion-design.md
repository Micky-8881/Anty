# Programa nuclear realista y anexión sin tratado (Conquista)

Fecha: 2026-12-26. Todo es del modo Conquista.

## Lo que pide el usuario y cómo queda

| Pedido | Regla |
|---|---|
| No todos los países tienen gente y dinero para la bomba | El programa pide el dinero del Proyecto Manhattan a los precios del país y 28.000 científicos por nivel (los 7.000 del programa de Irak, y como mucho el 25 % de los que hay). |
| Sanciones como a Irán | Al descubrirse: −20 % de ingresos, nadie vende armas y, sin bomba todavía, un 10 % al año de que bombardeen las instalaciones (18 meses de retraso). Duran hasta renunciar. |
| Un país vencido se anexa, sin que firme | Cualquier victoria del atacante permite anexionar el país entero. El tratado queda como otra opción, plegada, y que lo rechacen no quita la anexión. |

## Reglas

- Científicos: `science.json` (Banco Mundial, investigadores por millón). Sin cifra, se calcula por lo que el país gasta en investigación o por
  países igual de ricos, y la pantalla lo dice. Se pueden formar más (cuatro años, como mucho el 40 % de los que hay a la vez) y se suman
  los de los países conquistados.
- Los países que ya tenían armas nucleares no reciben estas sanciones.
- Anexionar sin tratado sube más el rechazo mundial y pide más soldados que un tratado. Tras un alto el fuego solo se conserva lo ocupado.
- Si gana la computadora una guerra de campaña simulada, anexiona en el acto.
- Una campaña guardada con otras reglas de guerra no se pierde: sigue desde antes de esa guerra.

## Archivos

`tools/science.py` → `app/data/science.json`; `engine/atom.js` (requisitos, descubrimiento, sanciones); cambios en `arsenal`, `realm`, `world`,
`peace`, `scout`, `ui/lab`, `ui/realm`, `ui/peace`, `ui/store`, `ui/about`, `ui/still`, `ui/globe`, `main`.
