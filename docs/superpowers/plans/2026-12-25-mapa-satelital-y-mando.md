# Mapa satelital, aviones por tipo, puestos de mando y submarinos — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convertir el simulador en un juego de estrategia sobre imagen satelital, con aviones y buques por tipo, puestos de mando que se dañan, submarinos con misiones y un puesto de mando por estaciones.

**Architecture:** `tools/` genera `air.json`, `posts.json`, las clases de submarino y la imagen en `app/ground/`. El motor sigue puro; lo nuevo va en `airpower.js`, `strikes.js`, `undersea.js` y `briefing.js`. La escena (`app/js/anim/`, pura) decide qué se ve; `app/js/ui/` lo dibuja en tres lienzos: suelo (WebGL), fijo e iconos.

**Tech Stack:** el mismo (módulos ES sin compilación, d3 7.9.0, topojson-client 3.1.0, `node:test`, Playwright, Python 3 con Pillow para la imagen).

**Spec:** `docs/superpowers/specs/2026-12-25-mapa-satelital-y-mando-design.md`

## Global Constraints

- Ninguna cifra inventada: dato ausente = «sin dato» o «sin desglose»; toda regla está en `PARAMS` con su etiqueta en español.
- 1.000 guerras de RUS>POL en menos de 3 s.
- Sin librerías nuevas en el navegador. Interfaz en español. 390 px sin desplazamiento horizontal. Paleta oscura única. Respeta «reducir movimiento».
- Efectos en el mapa solo donde la semana dio bajas o daños.
- Publicación: ≤ 256 archivos y ≤ 64 MiB por envío; imágenes en WebP o JPEG.
- Las peticiones a otros sitios no llevan el nombre del proyecto ni datos del usuario.
- Ramas: solo `claude/sharp-knuth-q78wq0`.

## Review Focus

1. Navegador sin WebGL, o que lo pierde a mitad de partida → el mapa sigue viéndose y respondiendo.
2. País sin aviones, sin submarinos, sin cuarteles o sin forma en el mapa (Tuvalu, Vaticano) → sin `NaN`, sin fallo, sin iconos salidos de la nada.
3. Partida guardada de otra versión, a medias o ilegible → partida nueva y un aviso, nunca una pantalla rota.
4. Imagen que no llega (sin conexión) → se ve el nivel anterior o el mapa plano, y se puede jugar.
5. Teléfono: dos dedos, giro de pantalla, deslizar sobre el mapa → ni la página ni el mapa quedan atrapados.

---

### Task 1: Aviones por tipo y submarinos por clase
**Files:** `tools/airforces.py`, `tools/airtypes.py` (nuevo), `tools/build_data.py`, `tools/fetch.py`, `tools/test_tools.py`, `app/data/air.json`, `app/data/countries.json`
**Produces:** `air.json` = `{ ID: { src, kinds: {heavy|light|delta|stealth|bomber|wing|attack|radar|tanker|drone|heli: n}, models: [[modelo, tipo, n]] } }`; `countries[i].subsBallistic`, `.subsCruise` (dentro de `subsNuclear`).
- [ ] Pruebas: USA B-52 → `bomber`, B-2 → `wing`, F-35 → `stealth`, F-15 → `heavy`, A-10 → `attack`, E-3 → `radar`, KC-135 → `tanker`, MQ-9 → `drone`; CHN H-6 → `bomber`, J-20 → `stealth`; ningún avión civil de extinción como bombardero; la suma de tipos de combate = `aircraft` cuando el total sale de la misma página; 27 países; USA 14 balísticos y 4 de crucero.
- [ ] Implementar y generar. Commit.

### Task 2: Cuarteles y capitales
**Files:** `tools/posts.py` (nuevo), `tools/fetch.py`, `tools/test_tools.py`, `app/data/posts.json`, `app/data/sources.json`
**Produces:** `posts.json` = `{ ID: [{ branch: 'chief'|'air'|'sea'|'land', name, place, lat, lng, src }] }` (varios por rama: se usa el más cercano al frente); todo país tiene al menos un `chief`.
- [ ] Pruebas: 197 países con `chief`; coordenadas válidas; JPN `sea` en Yokosuka; CHN `sea` incluye Ningbo; cada cuartel con fuente.
- [ ] Implementar y generar. Commit.

### Task 3: Imagen satelital
**Files:** `tools/ground.py` (nuevo), `tools/test_tools.py`, `app/ground/*.webp`, `app/ground/index.json`
**Produces:** `index.json` = `{ side: 2048, levels: { "3": ["0-0"], "5": ["c-r"…], "6": [...], "7": [...] } }`; archivos `ground/<nivel>/c-r.webp` (malla Web Mercator; el nivel z tiene 2^(z-3) trozos por lado; falta un trozo donde no hay tierra).
- [ ] Pruebas: todo archivo del índice existe y mide 2048 px; menos de 200 archivos; el total < 34 MB; ninguno > 1 MB; todo punto de tierra de las 12 guerras de referencia cae en un trozo cercano.
- [ ] Implementar y generar. Commit.

### Task 4: Motor — aviación por tipo y ataques
**Files:** `app/js/engine/airpower.js`, `strikes.js` (nuevos), `forces.js`, `campaign.js`, `params.js`, `tests/airpower.test.js`, `tests/strikes.test.js`
**Produces:** `airProfile(country, air) → { fight, strike, radar, tankers }`; `strikePower(state, side) → puntos`; `allot(mission, keys) → {clave: parte}`; `state.sides[s].posts = {chief, air, sea, land}` y `.plants`, de 0 a 1; `commandEffect(sideState, branch) → 0..1`.
- [ ] Pruebas: solo bombarderos → `fight` 0 y `strike` alto; sin desglose → 1 y 1; el 70 % va a la misión; un puesto dañado baja su rama y no las otras, y se repara solo; el general las baja todas; nada pasa de 0 ni de 1.
- [ ] Implementar. Commit.

### Task 5: Motor — submarinos, flota, antiaérea, inteligencia y disuasión
**Files:** `app/js/engine/undersea.js` (nuevo), `campaign.js`, `ai.js`, `tally.js`, `montecarlo.js`, `params.js`, `tests/undersea.test.js`, `tests/campaign.test.js`
**Consumes:** `allot`, `commandEffect`.
**Produces:** órdenes `{ land, air, sea, posture, sanctions, strike: 'tropas'|'mando'|'fabricas'|'buques', fleet: 'combate'|'convoyes'|'bloqueo'|'costa', subs: 'buques'|'escolta'|'tierra'|'vigilar', aa: 'tropas'|'mando', intel: 'submarinos'|'objetivos'|'ordenes', doctrine: 'recurso'|'respuesta' }`; `member.subs = {pts, initial}`, `toll.subs`; `state.sides[s].seen` (parte de los submarinos de ese bando que el rival ve); `risks(state) → {attacker, defender}`; `state.last` (lo ocurrido en la semana, sin él en las mil guerras). `STATE_VERSION = 3`.
- [ ] Pruebas: los 14 submarinos de misiles balísticos no suman fuerza naval; cazar buques hunde más que vigilar; escoltar reduce lo hundido; los convoyes pierden soldados que quedan en las bajas; la disuasión con submarinos < con misiles en tierra < sin armas; «solo como respuesta» → riesgo propio 0; orden inválida → la de la computadora.
- [ ] Implementar. Recalibrar las 12 guerras y medir las mil guerras. Commit.

### Task 6: Motor — parte de la semana y resumen final
**Files:** `app/js/engine/briefing.js` (nuevo), `tests/briefing.test.js`
**Produces:** `briefing(before, after) → [{ branch, text }]` (3 a 5 líneas, lo más importante primero, con el porqué); `epilogue(war) → { headline, why, turning: [{week, text}], cost }`.
- [ ] Pruebas: cada cifra del parte coincide con la diferencia de bajas de esa semana; una semana sin combates lo dice; el resumen nombra el resultado y la causa reales; sin `NaN` ni `undefined` en 9 guerras completas.
- [ ] Implementar. Commit.

### Task 7: Escena — qué se ve
**Files:** `app/js/anim/scene.js`, `squadrons.js`, `strikes.js`, `posts.js` (nuevos), `afloat.js`, `tests/scene.test.js`
**Produces:** `buildScene(state, data, { orders, viewer })` con `air[].kind` y `.models`, `fleets[].kind` (`destroyer|frigate|amphib`), `subs[]` (`deep`), `posts[]`, `hits[]` (`{ at, from?, start, kind }`); `place(scene, t)` como hasta ahora.
- [ ] Pruebas: cada tipo que un país tiene sale al menos una vez entre sus iconos si el país combate con aviones; ningún tipo que no tenga; submarinos del rival ocultos mientras `seen` es 0; hay `hits` si y solo si hubo bajas o daños esa semana; buques en el agua.
- [ ] Implementar. Commit.

### Task 8: Cámara y contornos
**Files:** `app/js/ui/camera.js`, `outlines.js` (nuevos, puros), `tests/camera.test.js`
**Produces:** `createCamera()` → `{ project, invert, visible, zoomAt, turn, fit, copy, mix }`; `createOutlines(land) → { trace(context, id, camera), world(context, camera) }`.
- [ ] Pruebas: `invert(project(p)) = p` (1e-6); coincide con `d3.geoOrthographic`; acercar en un punto deja ese punto quieto; `fit` mete todos los puntos en el área libre.
- [ ] Implementar. Commit.

### Task 9: Suelo, siluetas y efectos
**Files:** `app/js/ui/ground.js`, `sprites.js`, `effects.js`, `tests/ground.test.js`
**Produces:** `tilesFor(camera, index) → [{level, c, r}]` (pura); `createGround(canvas, { index, onload, webgl }) → { draw(camera) }`; `drawAircraft|drawVessel|drawTank|drawPost`; `iconUrl(kind)`; `drawHit(context, hit, t)`.
- [ ] Pruebas: los trozos pedidos cubren la vista y nunca pasan de 24; sin WebGL la imagen también sale (prueba en navegador).
- [ ] Implementar. Commit.

### Task 10: Globo nuevo
**Files:** `app/js/ui/globe.js`, `gestures.js` (nuevo), `labels.js`, `tests/ui.spec.js`
**Produces:** `createGlobe(stage, tip, data) → { show, zoomBy, look, frame, redraw, inset }`.
- [ ] Pruebas en navegador: rueda y dos dedos acercan; un dedo hacia arriba baja la página; tocar un avión dice modelo y cifra; tocar un cuartel dice su nombre y estado.
- [ ] Implementar. Commit.

### Task 11: Puesto de mando y pantalla
**Files:** `app/index.html`, `app/styles.css`, `app/js/main.js`, `app/js/ui/command.js`, `stations.js`, `news.js`, `ending.js`, `store.js`, `sound.js` (nuevos), `cards.js`, `auto.js`, `about.js`, `format.js`, `tests/ui.spec.js`, `tests/store.test.js`
**Produces:** ocho estaciones; «Dar órdenes y avanzar»; parte de la semana; resumen final; guardado (`save(game)`, `load()`); sonido apagado al empezar.
- [ ] Pruebas en navegador: cada estación abre y sus órdenes llegan al motor; al recargar sigue la partida; guardado roto → partida nueva y aviso; sin desplazamiento horizontal a 390 y 1280; sin errores de consola.
- [ ] Implementar. Commit.

### Task 12: Cierre
- [ ] Documentos: decisiones tomadas y pendientes en el diseño.
- [ ] Toda la batería (motor, navegador, Python) y tiempos. Revisión completa del cambio. Subir la rama. Actualizar la página y mirarla en el visor.
