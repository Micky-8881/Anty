# Equilibrio de Estados Unidos: industria, aliados y desgaste — diseño

## Qué se pide

- Estados Unidos no puede ser invencible.
- Su industria no repone lo que pierde, mientras que China hace cazas y buques mucho más deprisa.
- No deben hacer falta unos cien países para que deje de ganar.

## Por qué era invencible

1. La ley cuadrática en el aire y en el mar: con algo de ventaja, el fuerte casi no perdía nada (7 aviones contra 2.190).
2. Sus aliados por tratado mandaban todas sus fuerzas al otro lado del océano.
3. Un país que combatía lejos no podía usar las bases ni los puertos de sus propios aliados.
4. El gasto y el desgaste se medían en dólares de mercado, que encogen a China y a Rusia.
5. Ningún buque se fabricaba más deprisa en guerra, tuviera los astilleros que tuviera el país.
6. Quien atacaba sin poder invadir no perdía nunca: solo había alto el fuego.

## Reglas nuevas (todas en `PARAMS`)

| Regla | Constantes | Apoyo |
|---|---|---|
| En el aire y el mar, exponente 1,5 en vez de 2 | `airSeaLaw` | Wikipedia, «Lanchester's laws»: 1,5 es lo usado para la guerra moderna |
| Aliado por tratado, lejos y sin bases: envía el 20 % | `contingent` | Reino Unido en el Golfo, 1991: 53.462 de unos 308.000 (17 %) |
| Los aliados del atacante prestan bases aéreas y puertos | — | Como ya podía hacer el defensor |
| Gasto y economía a poder de compra | `pricesUnknown` | Banco Mundial, PIB a precios de mercado entre PIB a poder de compra |
| Los astilleros civiles aceleran los buques de guerra, hasta 3 veces | `shipSurgeMax`, `yardsFull` | UNCTAD 2024: China 54,6 %, Estados Unidos 0,04 % de lo entregado. El máximo de 3 es un supuesto |
| Un atacante que no invade y se desmoraliza, renuncia | `losingMorale`, `losingGap` | Supuesto |
| Quien domina aire y mar puede imponer la paz sin invadir | `imposedShare`, `imposedOdds` | Arreguín-Toft: de 1950 a 1999 el fuerte ganó el 48,8 % de las guerras desiguales |
| La computadora no gasta su flota sin opciones, ni desembarca sin barcos para un ejército | `hopeless`, `landingForce` | Supuesto |

Una paz ganada sin pisar el otro país no mueve fronteras. `longWarGround` devuelve las bajas de Rusia y Ucrania a las que estima el CSIS.

## Lo que se probó y se quitó

Una reserva de misiles que se agota: casi no cambiaba los resultados y dejaba sin misiles antes a China que a Estados Unidos, al revés de
lo que dicen los estudios. La página dice que no se modela.

## Resultados (300 guerras por caso; las de China contra Estados Unidos y sus aliados, sin armas nucleares)

| Guerra | Antes | Ahora |
|---|---|---|
| Estados Unidos ataca a China | China gana el 12 % | China gana el 80 %; Estados Unidos pierde 1.698 aviones y 115 buques y fabrica 127 y 4 |
| China ataca sola | Estados Unidos pierde 7 aviones y 3 buques | Pierde 21 y 11; China sigue perdiendo casi siempre (89 %) |
| Con los 10 países más fuertes que no son aliados de Estados Unidos | Pierde 89 y 20; nadie le gana | Pierde 1.729 y 119; gana solo el 32 % |
| Con los 30 más fuertes | Pierde 93 y 24; nadie le gana | Pierde 1.985 y 130; gana el 5 % y le imponen la paz en el 19 % |
| China ataca a Taiwán y Estados Unidos entra | China gana el 0 % | China gana el 0 %; Estados Unidos pierde 801 y 39 (antes 631 y 27) |
| Estados Unidos ataca a Irán | Irán se rinde el 99 % | Alto el fuego 48 %, paz impuesta 42 % |

Ocupar Estados Unidos sigue siendo casi imposible en el modelo: nadie tiene barcos para llevar un ejército a través del océano.

## Reponer lo perdido

`replacement(state, side, member)` divide lo perdido, menos lo fabricado en la guerra, entre el ritmo de esa semana. Se ve en Industria y en la
tarjeta final. Cuenta unidades: no distingue un portaaviones de una corbeta.

## Velocidad

Mil guerras deben tardar menos de tres segundos: los accesos de cada país se calculan una vez por alineación, lo que ven los dos bandos una
vez por semana, y las guerras simuladas no guardan historia.
