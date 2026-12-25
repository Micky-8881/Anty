# Modo Conquista: ganar países, dinero e industria — diseño

## Qué se pide

Ir conquistando países, hacerse más fuerte con ellos e invertir en industria militar y civil para tener más dinero.

## Cómo se juega

1. Eliges tu país y el modo **Conquista**. Empiezas con tus cifras reales y un año de ingresos en la caja.
2. En paz gobiernas: inviertes en industria civil, amplías fábricas de armas, compras tanques, cazas y buques, reclutas soldados y dejas pasar el tiempo.
3. Eliges un objetivo. Ves la probabilidad de ganar, qué ganarías y quién se pondría de su lado.
4. La guerra es la de siempre: la mandas semana a semana.
5. Al ganar vas a la mesa de paz. Puedes firmar una frontera nueva o, si el rival se ha rendido, anexionarte el país entero sin tratado.
6. Lo conquistado suma su población, su economía, sus fábricas y su frontera. Y vuelta a empezar.

## Decisiones

- **El motor de la guerra no cambia.** Un módulo aparte (`engine/realm.js`) guarda el imperio como datos sueltos y `engine/world.js` calcula con ellos un mundo nuevo: la misma tabla de países con tus cifras y las de los demás cambiadas. La guerra se juega con esa tabla.
- **Siempre atacas tú.** Nadie te declara la guerra; el mundo responde con sanciones, coaliciones y sublevaciones.
- **El resto del mundo no crece.** Sus cifras son las de hoy, menos lo que pierda contra ti.
- **Nada de doctrinas ni detalles de armas**: unidades, dinero y tiempo.

Descartado: un modo por turnos nuevo con su propio combate (dos juegos que mantener y resultados distintos para la misma guerra), y sumar los conquistados como aliados del bando (no dan dinero ni fábricas y no se integran).

## Reglas (todas en `PARAMS`)

| Regla | Valor | Apoyo |
|---|---|---|
| Lo que entra en la caja | 4 % del PIB propio al año | Lo que Rusia sumó a su gasto militar entre 2021 (3,6 % del PIB) y 2025 (7,5 %), Banco Mundial |
| Tierra conquistada | 10 % de su PIB al año, con un rendimiento del 30 % al principio y del 100 % al integrarse en 10 años | Regla. Un gobierno recauda de media el 29 % del PIB (Banco Mundial, 2024) |
| Industria civil | 5 dólares invertidos dan 1 dólar más de PIB al año; el 75 % va a la caja | ICOR de la India (5,1) y Vietnam (4,9) en 2010–2019, calculado con datos del Banco Mundial |
| Fábricas de armas | Cuestan 5 veces lo que producen en un año; como mucho se duplican cada año | El mismo ICOR. La aviación de Estados Unidos pasó de 18.466 aviones en 1941 a 96.270 en 1944 |
| Tanque | 8,5 M US$ | K2 surcoreano, Wikipedia |
| Caza | 92 M US$ | F-35A, lotes 18 y 19, Wikipedia |
| Fragata | 662 M US$ | FREMM italiana, 598 M € de 2016, Wikipedia |
| Buque de desembarco | 1.600 M US$ | Clase San Antonio, Wikipedia |
| Importar cuesta 2,2 veces más y llegan 60 tanques al año | Polonia pagó 3.370 M US$ por 180 K2 con formación y munición, entregados de 2022 a 2025 | Wikipedia |
| Vigilar | 20 soldados por 1.000 habitantes; la cuarta parte con tratado; baja a cero al integrarse | Regla de Quinlivan, ya usada en la ocupación |
| Sublevación | Más probable cuanto menos soldados vigilan | Regla |
| Rechazo mundial | Sube 8 puntos con cada guerra, hasta 10 más por tierra con tratado y hasta 25 más por tierra sin él; baja 5 al año. Quita ingresos e importaciones y empuja a otros países a defender al siguiente | Regla |

## Lo que se guarda

La partida guardada lleva el imperio (`realm`) además de la guerra en curso, que se vuelve a jugar sobre el mundo calculado con él.
