# Guerra en el mapa, industria y diplomacia — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ver la guerra moverse en el mapa, con bajas por país, producción industrial, munición y un apartado de diplomacia.

**Architecture:** `tools/` genera `industry.json`, `airbases.json` y `sea.json` con la procedencia de cada cifra. El motor sigue puro (sin DOM); el movimiento se calcula en `app/js/anim/` (puro) y se dibuja en `app/js/ui/`.

**Tech Stack:** el mismo (módulos ES sin compilación, d3 7.9.0, topojson-client 3.1.0, `node:test`, Playwright, Python 3).

**Spec:** `docs/superpowers/specs/2026-12-25-guerra-en-el-mapa-design.md`

## Global Constraints

- Ninguna cifra inventada: dato ausente = `null` y «sin dato»; las reglas que lo sustituyen están en `PARAMS` y visibles en «Supuestos».
- Cifras tomadas solo del resumen de un buscador llevan `press: true` y se marcan «según prensa».
- Sin librerías nuevas en el navegador. Interfaz en español. Funciona a 390 px. Claro/oscuro. Respeta «reducir movimiento».
- La computadora (automático y 1.000 guerras) no usa las acciones diplomáticas nuevas.
- Ramas: solo `claude/sharp-knuth-q78wq0`.

## Review Focus

1. País sin industria, sin bases aéreas o sin puerto (Tuvalu, Bolivia) → sin `NaN`, sin fallo, «sin dato» y sin iconos que salgan de la nada.
2. Guerra terminada o en semana 0 → animación y pestañas coherentes; ▶ deshabilitado al terminar.
3. Recarga con partida guardada de la versión anterior (estado sin campos nuevos) → se crea una partida nueva, no se rompe.
4. Teléfono de 390 px → mapa, pestañas y tablas sin desplazamiento horizontal; deslizar sobre el mapa sigue bajando la página.
5. Cambiar de país/ataque mientras ▶ está corriendo → se detiene y no mezcla guerras.

---

### Task 1: Datos de industria y producción
**Files:** `tools/production.py` (tabla escrita a mano + lectura de flotas), `tools/fetch.py`, `tools/build_data.py`, `tools/test_tools.py`, `app/data/industry.json`, `app/data/sources.json`
**Produces:** `industry.json` = `{ ID: { mva, mvaSrc, steel, steelSrc, armsRevenue, armsCompanies, makesTanks, makesAircraft, tanks|aircraft|shells: {perYear, src, wartime, press, note} | null, ships: {carriers,amphib,cruisers,destroyers,frigates,corvettes,subsNuclear,subsConv} | null, shipsSrc } }` (solo países con algún dato).
- [ ] Pruebas: CHN mva ≈ 4,82 billones US$; RUS shells 3.400.000 con `wartime`; USA tanks 109; ships de USA/RUS/JPN > 0 por año y ninguna fuente sin URL; todo `perYear` ≥ 0.
- [ ] Implementar y generar. Commit.

### Task 2: Bases aéreas y rutas marítimas
**Files:** `tools/maps.py`, `tools/test_tools.py`, `app/data/airbases.json`, `app/data/sea.json`
**Produces:** `airbases.json` = `{ ID: [[nombre, lat, lng]] }`; `sea.json` = `{ nodes: [[lng,lat]], edges: [[a,b,km]], ports: { ID: [[nombre, lng, lat, node]] } }` (sin pasos árticos).
- [ ] Pruebas: grafo conexo para puertos de CHN/USA/JPN/RUS/GBR; PRK ≥ 20 bases; cada base con coordenadas válidas; `sea.json` < 450 KB.
- [ ] Implementar y generar. Commit.

### Task 3: Rutas en el motor
**Files:** `app/js/engine/sea.js`, `app/js/engine/geography.js`, `tests/sea.test.js`, `tests/geography.test.js`
**Produces:** `seaRoute(sea, fromIds, toId) → {km, path: [[lng,lat]]} | null`; `access()` devuelve además `route` y `km` (ruta por mar si hay `data.sea`; si no, círculo máximo).
- [ ] Pruebas: CHN→JPN 700–2.500 km sin tocar tierra; GBR→IND pasa por Suez (lng 32, lat 30 ± 3); sin puerto → `route: null` y se usa la distancia directa.
- [ ] Implementar. Commit.

### Task 4: Producción y munición en el motor
**Files:** `app/js/engine/industry.js`, `app/js/engine/campaign.js`, `app/js/engine/params.js`, `app/js/engine/montecarlo.js`, `tests/industry.test.js`, `tests/campaign.test.js`
**Produces:** `productionRate(member, industry) → {tanks, aircraft, ships, shells}` (por año, ya con la regla), `surge(kind, week, h, wartime)`, `damage(state, side, member)`; miembro con `built: {tanks, aircraft, ships}`, `added: {ground, air, navy}`, `recruits`; bando con `shells`, `shellsStart`, `supply`; `losses(state, side, id?)`.
- [ ] Pruebas: sin industria no se fabrica; con industria `air.initial + added.air` crece; territorio ocupado reduce producción; sin munición `supply` = 0,6 exacto; las pérdidas nunca superan inicial + fabricado.
- [ ] Implementar. Recalibrar contra `baseline.json` (12 guerras) y anotar los cambios. Commit.

### Task 5: Historia por país y convoyes
**Files:** `app/js/engine/campaign.js`, `tests/campaign.test.js`
**Produces:** `history[i].members = {ID: {soldiers,tanks,aircraft,ships}}` (se omite si `state.lite`); `transit[i].left`.
- [ ] Pruebas: la suma por país iguala el total del bando; acumulados no decrecientes; `left < arrives`.
- [ ] Implementar. Commit.

### Task 6: Acciones diplomáticas
**Files:** `app/js/engine/statecraft.js`, `app/js/engine/campaign.js`, `tests/statecraft.test.js`
**Produces:** `options(state, side, data) → [{kind, target, probability, used}]`; `act(state, side, {kind, target}, data) → {state, accepted, probability}` con `kind` ∈ `ayuda|mediacion|sanciones|consejo|asamblea`.
- [ ] Pruebas: una vez por semana; misma semilla → misma respuesta; CHN veta cuando Japón acusa a China; quien acepta mandar material pasa a `socio`; la mediación sube la probabilidad de alto el fuego.
- [ ] Implementar. Commit.

### Task 7: Escena animada (puro)
**Files:** `app/js/anim/scene.js`, `tests/scene.test.js`
**Produces:** `buildScene(war, data) → {bases, air, fleets, convoys, unit: {aircraft, ships, soldiers}}` y `place(scene, t) → [{kind, side, lng, lat, heading, label}]`.
- [ ] Pruebas: unidad redonda y ≤ 40 iconos por tipo y bando; convoy avanza de origen a destino de forma monótona; aviones salen de una base del país o de un portaaviones; semana 0 sin fuerzas = sin iconos.
- [ ] Implementar. Commit.

### Task 8: Mapa animado en pantalla
**Files:** `app/js/ui/globe.js`, `app/js/ui/sprites.js`, `app/js/main.js`, `app/index.html`, `app/styles.css`, `tests/ui.spec.js`
**Produces:** ▶/⏸, leyenda «cada icono = …», toque en un icono muestra la cifra, capa fija en caché.
- [ ] Pruebas de navegador: ▶ avanza semanas y ⏸ detiene; leyenda visible; sin errores a 390 y 1280; con `reducedMotion` no hay bucle.
- [ ] Implementar. Commit.

### Task 9: Pestañas «Bajas e industria» y «Diplomacia»
**Files:** `app/js/ui/report.js`, `app/js/ui/statecraft.js`, `app/js/ui/charts.js`, `app/js/main.js`, `app/index.html`, `app/styles.css`, `tests/ui.spec.js`
- [ ] Pruebas de navegador: tabla de bajas por país tras 4 semanas; botón diplomático muestra probabilidad y se desactiva al usarlo; sin desplazamiento horizontal.
- [ ] Implementar (leer antes `dataviz`). Commit.

### Task 10: Verificar, revisar, subir
- [ ] `node --test tests/*.test.js`, `node --test tests/ui.spec.js`, `python3 -m unittest tools.test_tools`; capturas 390 y 1280; repaso propio del diff contra el diseño; `git push`; actualizar la página.
