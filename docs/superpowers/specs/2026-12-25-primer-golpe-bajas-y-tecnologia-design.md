# Primer golpe, bajas, civiles, tecnología y flotas de 2026 — diseño

Fecha: 2026-12-25. Pedido en la conversación; se construye sin otra ronda de aprobación.

## Intención

Que la guerra se vea y se sienta como tal: quién golpea primero, cuánta gente cae en cada bando, qué le pasa a la población, y con las flotas que cada país tiene hoy.

## Lo pedido

1. Bajas de soldados a la vista, y las del que recibe el primer golpe.
2. Toda la tecnología que produce cada país.
3. Más realismo: explosiones que se vean.
4. El que ataca da el primer golpe y tiene esa ventaja.
5. La población civil afectada.
6. Números reales de las flotas de aviones y buques.
7. Una interfaz más vistosa.

## Fuera de alcance

Órdenes contra la población, un botón nuclear, que las bajas civiles den ventaja a nadie, efectos por modelo de arma, y lo que quedó fuera en el diseño anterior (tipo de avión en el resultado, daños a puestos de mando, misiones propias de cada arma).

## Anti-objetivos

Una regla que parezca un dato; una explosión que no corresponda a una baja; inventar cifras donde no las hay; mil guerras en más de 3 segundos.

## Datos

| Dato | Fuente |
|---|---|
| Buques en servicio de 17 marinas, diciembre de 2026 | Lista de cada marina en Wikipedia, contada y comparada con el total que da la propia lista |
| Gasto en investigación, exportaciones de alta tecnología, patentes, población urbana | Banco Mundial; Taiwán, por Wikipedia (OCDE y CIA) |
| Qué fabrica cada país: buque, submarino, misil, defensa aérea, dron y lanzador espacial | Un ejemplo de cada uno con su artículo |
| Aviones furtivos de China: 561 (500 J-20 y 61 J-35) | Wikipedia, 2026. Las cifras publicadas van de «más de 300» a 561; no hay fuente para 415 |

## Modelo

Todo es regla del juego y sale en «Supuestos».

- **Primer golpe.** La primera semana en que hay combate el atacante rinde ×1,5 y el defensor ×0,6. Una sola vez.
- **Bajas militares.** A las de tierra se suman las de tripulaciones (la mitad de la dotación media de cada buque perdido) y las de aviadores (una por avión). Son muertos y heridos: se estima que muere el 25 % en tierra y el 60 % en mar y aire.
- **Civiles.** Afectados (muertos y heridos) en el país invadido y en el del atacante si está al alcance de la aviación rival. Dependen de la aviación enemiga presente, del combate en tierra y de la población urbana. Las dos constantes se ajustaron a la cuenta de la ONU para Ucrania en 2025 (14.656 en un año, un mínimo verificado), y muere el 25 %, como allí. Desplazados: 1,2 veces la parte de la población cuyo territorio llegó a estar ocupado, 50 % como máximo; en Ucrania da un tercio, como se registró en 2022.
- **Consecuencia.** Pasados 10.000 civiles afectados es más fácil que otros países sancionen al rival y que la Asamblea General lo condene. No cambia la moral ni el combate.
- **Tecnología.** Índice de 0 a 1 con lo que haya de investigación (obligatoria), patentes y exportaciones; multiplica la calidad entre 0,9 y 1,1. Sin dato, 1.

## Pantalla

- **Marcador.** Un bando en cada extremo con su bandera y sus cuatro cuentas (militares, civiles, aviones, buques), que suben mientras pasa la semana; en el centro, la semana, quién tiene el aire y el mar, lo ocupado y la alerta nuclear. Va sobre el mapa en computadora y encima de él en tableta y teléfono.
- **Primer golpe.** Un letrero de cuatro segundos con lo que perdió el defensor, misiles que llegan antes que la respuesta y el mapa que tiembla. Con «reducir movimiento», sin animación.
- **Explosiones.** Fuego, onda, restos y humo en tierra, mar y aire, cada una con su cifra («−35 aviones»). Hay una explosión solo donde el cálculo dio una baja.
- **Bajas.** Tabla por país, por ramas (tierra, mar, aire) con muertos estimados, población ocupada y desplazada, y curvas por semana.
- **Tecnología.** Comparación de dos países, a elegir entre los que combaten: nivel, investigación, patentes, exportaciones, cazas de quinta generación y qué fabrica cada uno, con enlaces.
- **Final.** Quién gana, qué cambió la guerra y cuánto costó, con muertos estimados y desplazados.

Las cifras del Banco Mundial imposibles (Venezuela, 2016) o anteriores a 2010 se dejan fuera.

## Enfoques considerados

Civiles: (a) una cifra fija por semana, simple pero igual para todas las guerras; (b) por aviación, combate y ciudades, elegido; (c) por ciudad, que nadie puede calibrar y se acerca a planear blancos: descartado.

Explosiones: (a) WebGL, que no va en todos los navegadores; (b) dibujar cada partícula en cada cuadro, lento en el celular; (c) cuadros dibujados una vez y reutilizados, elegido.
