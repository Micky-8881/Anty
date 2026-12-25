# Simulador de guerra — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Página de juego/simulación de guerra entre dos países con datos reales, modo comandante, modo automático y diplomacia.

**Architecture:** Scripts Python en `tools/` generan `app/data/*.json` con la procedencia de cada cifra. Un motor JavaScript puro en `app/js/engine/` (sin DOM) calcula la guerra. `app/js/ui/` lo dibuja.

**Tech Stack:** HTML/CSS/módulos ES sin compilación; d3 7.9.0 y topojson-client 3.1.0 (cdnjs); Python 3 con requests/bs4/openpyxl; `node:test`; Playwright.

**Spec:** `docs/superpowers/specs/2026-12-25-simulador-guerra-design.md`

## Global Constraints

- Ninguna cifra inventada: campo ausente = `null` y en pantalla «sin dato».
- Global Firepower no se usa. SIPRI: solo el año 2025 y con cita.
- Sin compilación ni minificación. Interfaz en español.
- Semana = 1 turno; máximo 104 semanas; 1.000 corridas en automático.
- Tratado defensivo: el aliado entra en la semana 0. No se activa para el agresor ni contra otro miembro.
- Sin `alert/confirm/prompt`; funciona a 390 px de ancho.

## Review Focus

1. Mismo país en los dos bandos → se bloquea con un mensaje (Task 6).
2. País casi sin datos (p. ej. Tuvalu) → corre sin `NaN` y avisa (Tasks 1, 6).
3. Sin forma de llegar (Bolivia contra Japón) → resultado «no puede llegar», sin fallo (Tasks 4, 6).
4. Los dos en la misma alianza (Grecia–Turquía) → la alianza no se activa y se explica (Task 5).
5. Duelo muy desigual (EE. UU.–Tuvalu) → termina en pocas semanas, sin negativos (Task 6).

---

### Task 1: Datos
**Files:** `tools/fetch.py`, `tools/wikitable.py`, `tools/build_data.py`, `tools/test_tools.py`, `app/data/countries.json`, `app/data/sources.json`, `app/data/bases.json`, `app/data/world.json`
**Produces:** registro de país `{id,name,flag,region,lat,lng,areaKm2,landlocked,borders,pop,gdp,milex,active,reserve,paramilitary,tanks,aircraft,attackHelis,carriers,amphib,cruisers,destroyers,frigates,corvettes,subsNuclear,subsConv,nukes,src:{campo:idFuente}}`
- [ ] Pruebas: expansión de `rowspan/colspan`; lectura de cifras (`"200+ [12]"` → 200, `"N/A"` → None); JPN/USA/CHN dentro de rangos plausibles; SIPRI 2025 USA = 954387.
- [ ] Implementar y generar; revisar a mano las diferencias > 25 % entre listas vigentes y tabla general.
- [ ] Commit.

### Task 2: Azar y Lanchester
**Files:** `app/js/engine/rng.js`, `app/js/engine/lanchester.js`, `tests/lanchester.test.js`
**Produces:** `makeRng(seed)`, `lognormal(rng,sigma)` (media 1), `squareLaw(a0,b0,alpha,beta,t) → {a,b,tEnd}` (solución exacta, `dA/dt=-beta*B`).
- [ ] Pruebas: `alpha*a² − beta*b²` se conserva (tolerancia 1e-9 relativa); si B se agota, `a = sqrt(a0² − (beta/alpha)·b0²)`; fuerzas iguales pierden igual; misma semilla = misma secuencia.
- [ ] Implementar. Commit.

### Task 3: Fuerzas
**Files:** `app/js/engine/params.js`, `app/js/engine/forces.js`, `tests/forces.test.js`
**Produces:** `PARAMS` (todos los pesos y constantes, con etiqueta en español), `medianSpendPerSoldier(countries)`, `qualityFactor(country, median)` en [0.6, 1.6] (1 sin dato), `forcePool(country, median) → {ground, air, navy, quality, known}`.
- [ ] Pruebas: calidad acotada y 1 sin dato; `null` suma 0 sin `NaN`; más tanques nunca reduce fuerza terrestre.
- [ ] Implementar. Commit.

### Task 4: Geografía
**Files:** `app/js/engine/geography.js`, `tests/geography.test.js`
**Produces:** `distanceKm(a,b)`, `access(country, theater, data) → {land:boolean, sea:boolean, weeks:int, basedTroops:number, airNear:boolean}`.
- [ ] Pruebas: CHN→JPN sin tierra; FRA→DEU por tierra (`weeks` 0); BOL→JPN `land=false, sea=false`; USA→JPN tiene `basedTroops>0` y `airNear=true`.
- [ ] Implementar. Commit.

### Task 5: Diplomacia
**Files:** `app/data/treaties.json`, `app/js/engine/diplomacy.js`, `tests/diplomacy.test.js`
**Produces:** tratado `{id,name,year,level:'defense'|'ambiguous'|'partner',protects:[],guarantors:[],url,note}`; `coalitions({attacker,defender,choices}, treaties) → {attackers:[{id,role}], defenders:[{id,role,via}], notes:[]}` con `role: 'principal'|'aliado'|'socio'`.
- [ ] Pruebas: CHN ataca JPN → USA aliado; JPN ataca CHN → USA no entra; GRC ataca TUR → la OTAN no se activa y hay nota; CHN ataca TWN: `choices.ambiguous.USA` `'no'`/`'si'`; ningún país en los dos bandos.
- [ ] Verificar cada tratado contra su artículo y el estado a diciembre de 2026. Implementar. Commit.

### Task 6: Campaña
**Files:** `app/js/engine/campaign.js`, `app/js/engine/ai.js`, `tests/campaign.test.js`
**Consumes:** Tasks 2–5.
**Produces:** `createWar({attacker,defender,choices,seed}, data) → state`; `playWeek(state, orders) → state` (inmutable), `orders={attacker?,defender?}` con `{land,air,sea (0..1), posture:'ofensiva'|'equilibrada'|'defensiva'}`; `aiOrders(state, side)`; `proposeCeasefire(state, side) → {state, probability, accepted}`; `askPartner(state, side, id) → {state, probability, accepted}`; `state.over = null | {result:'agresor'|'defensor'|'estancada'|'nuclear'|'alto_el_fuego'|'sin_alcance', reason}`.
- [ ] Pruebas: mismo país lanza `Error('Elige dos países distintos')`; en 104 semanas siempre hay `over`; ningún valor negativo ni `NaN`; BOL ataca JPN → `sin_alcance`; USA ataca TUV termina en ≤ 8 semanas; CHN ataca JPN: fuerzas de USA presentes en la semana 0; comprometer más tropas no empeora el reparto de bajas del rival.
- [ ] Implementar. Commit.

### Task 7: Monte Carlo
**Files:** `app/js/engine/montecarlo.js`, `tests/montecarlo.test.js`
**Produces:** `wilson(k,n) → [lo,hi]`; `simulate(config, data, {runs,seed}) → {outcomes:{agresor,defensor,estancada,nuclear,alto_el_fuego,sin_alcance}, ci, weeks:{p10,p50,p90}, losses:{attacker,defender:{p10,p50,p90}}, factors, withoutAllies}`.
- [ ] Pruebas: probabilidades suman 1; misma semilla = mismo resultado; `wilson(500,1000)` ≈ [0.469, 0.531]; 1.000 corridas < 3 s en Node.
- [ ] Implementar. Commit.

### Task 8: Pantalla
**Files:** `app/index.html`, `app/styles.css`, `app/js/main.js`, `app/js/ui/{globe,cards,command,auto,format}.js`, `tests/ui.spec.js`
**Consumes:** `simulate`, `createWar`, `playWeek`, `aiOrders`, `proposeCeasefire`, `askPartner`.
- [ ] Prueba Playwright: a 390 px y 1280 px no hay errores de consola ni desplazamiento horizontal; Japón defensor + China agresor muestra a EE. UU. en el bando defensor; «Avanzar semana» cambia la semana; «Simular 1.000 veces» muestra porcentajes.
- [ ] Implementar (leer antes la guía `dataviz`). Capturas revisadas. Commit.

### Task 9: Publicar
- [ ] `node --test tests/` y `python3 -m unittest tools/test_tools.py` en verde.
- [ ] Publicar `app/` como página privada con `publish_files`; `git push -u origin claude/sharp-knuth-q78wq0`.
