# Tecnología militar en el modo Conquista — diseño

## Qué se pide

Mejorar la tecnología militar con cualquier país: mejores cazas, bombarderos, buques, misiles y demás armas; armas futuristas eficaces contra las bombas nucleares, y bombas nuevas sin radiación.

## Cómo se juega

1. En paz, la pestaña **Tecnología** del gobierno enseña siete ramas con tres niveles cada una: el primero existe hoy, el segundo está en desarrollo y el tercero es futurista.
2. Un programa se paga entero al empezar y tarda años. Uno por rama a la vez.
3. Las cinco primeras ramas hacen más fuerte a tu bando. El escudo decide qué pasa si alguien lanza un ataque nuclear. Las bombas sin radiación se lanzan desde la estación Aire durante la guerra.
4. Si te anexionas un país entero que ya domina un arma, la aprendes.

## Ramas, niveles y precios (millones de US$)

| Rama | Nivel 1, existe hoy | Nivel 2, en desarrollo | Efecto de cada nivel |
|---|---|---|---|
| Cazas | Caza furtivo, 7.800 (desarrollo del KF-21) | Sexta generación, 20.000 (contrato del F-47) | +25 % de fuerza aérea |
| Bombarderos | Estratégico, 2.700 (diez Tu-160M) | Furtivo nuevo, 25.100 (desarrollo del B-21) | +50 % de daño de los bombardeos |
| Buques y submarinos | Submarino nuclear, 13.800 (seis Suffren) | Acorazado nuevo, 23.400 (el primero de la clase Trump, según la CBO) | +25 % de fuerza naval |
| Tanques y drones | Dron de combate, 480 (nEUROn) | Tanque nuevo, 1.200 (dos años de presupuesto del M1E3) | +25 % de fuerza en tierra |
| Misiles | De crucero, 250 (capital de BrahMos) | Hipersónico, 10.300 (LRHW) | +10 % de las bajas que causa todo el bando |
| Escudo antinuclear | Antimisiles, 800 (Arrow 3) | Interceptores en el espacio, 175.000 (Golden Dome, cifra de la Casa Blanca) | Detiene el 10 %, el 60 % y el 95 % |
| Bombas sin radiación | Bomba gigante, 400 (GBU-57) | Nueva generación, 5.000 (**regla**: no hay total publicado) | Tres por guerra, con el 15 %, el 40 % y el 100 % de la potencia máxima |

- El nivel 3 no existe: cuesta el doble que el 2 (**regla**).
- El precio se multiplica por el nivel de precios del país, como las fábricas.
- Tarda 1, 2 y 3 años, multiplicados por (2 − nivel tecnológico del país). Es más rápido que en la realidad (**regla**).
- Lo que un país ya domina al empezar sale de `tech.json` e `industry.json`, más dos listas comprobadas: defensa contra misiles balísticos (Estados Unidos, Rusia, China, Israel y la India) y bombas convencionales gigantes (Estados Unidos y Rusia). Ese nivel no da ventaja extra: ya cuenta en su nivel tecnológico.

## El escudo y el final nuclear

- Quien lanza lo sigue decidiendo el modelo. No hay orden para usar armas nucleares.
- Sin escudo, o con uno que detiene menos de la mitad, la campaña termina como hoy.
- Con uno que detiene la mitad o más, la campaña sigue. La parte que pasa destruye esa parte de tu economía, tus fábricas y tus fuerzas y mata al 30 % de la gente a la que alcanza. La economía se rehace en diez años.
- El rival alcanzado se queda con el 20 % de sus fuerzas. Nadie gana tierra. Si lanzó tu país, el rechazo mundial sube a 100.

## La bomba sin radiación

A la potencia máxima quita el 25 % de las tropas enemigas del frente y 12 puntos de moral, causa 3.000 víctimas civiles y suma 10 de rechazo mundial. Necesita aviación propia en el teatro. Todo son reglas del juego.

## Decisiones

- **Multiplicadores por rama**, sin pesos por modelo de avión, tácticas ni doctrina, y sin explicar cómo funciona ningún arma.
- **Las partidas guardadas siguen valiendo**: una campaña sin `tech` empieza sin nada investigado y sus guerras salen igual.
- **Los demás países no investigan.** Es una simplificación y se dice.

Descartado: un árbol con decenas de proyectos (muchos botones con el mismo efecto) y repartir puntos de ciencia al año (otra moneda más que explicar; el dinero y el tiempo ya bastan).
