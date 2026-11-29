# UF-2103 Renderer Facade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a real map-renderer facade backed by Leaflet and migrate representative map lifecycle, view, event, and visual-layer paths without changing campaign behavior.

**Architecture:** `MapRendererFacade` owns a renderer adapter and defines the app-facing contract. `LeafletRendererAdapter` is the current implementation and owns Leaflet map construction, camera operations, event subscriptions, semantic route/stop/vehicle layers, and a named legacy-native escape hatch for unmigrated editing and pane interactions. Renderer layer roles distinguish immutable OSM, heritage, transit, player infrastructure, future simulated buildings, and Atlas analytic/decorative overlays. The game remains on Leaflet; no MapLibre dependency is added.

**Tech Stack:** Browser ES modules, JavaScript, Leaflet already in the application, Node test runner, Playwright.

**Spec:** UF-2103 request supplied by the user; audit docs read from `feature/alpha-2.9.1-visual-fidelity-audit` worktree and left unchanged.

## Global Constraints

- Base on the actual local and remote `main` SHA `60a49cbb6b808b9f24916b86e4be565e82ac22bf`.
- Work only on `feature/alpha-2.10.0-renderer-facade` in its new worktree.
- Keep Leaflet active and preserve current gameplay appearance and interactions.
- Do not add MapLibre or another dependency in UF-2103.
- Renderer actions must not mutate simulation time, budget, lines, fleet, demand, population, campaign history, or save schema.
- Do not modify the visual-audit worktree, main, production, Raspberry Pi, VPS, Cloudflare, or tags.
- Preserve the five Atlas workspaces and selection context across view changes.

## Review Focus

- Adapter initialization or disposal failure leaves a live map or listeners behind; test failed init cleanup and repeated dispose.
- Reinitializing the game duplicates map/document event handlers; test one event per action after dispose and reinit.
- Regional fit-bounds uses the wrong extent or padding; test selected and all-satellite extent forwarding.
- Invalid or unknown layer roles leak into the map; test role validation and idempotent visibility/removal.
- Camera, theme, layer, and selection operations mutate a campaign snapshot; compare all relevant state before and after.

---

### Task 1: Define renderer facade and layer-role contract

**Files:**
- Create: `public/js/map-renderer.js`
- Test: `test/map-renderer.test.js`

**Interfaces:**
- `MapRendererFacade(adapter)` exposes `initialize(container, options)`, `dispose()`, `setView(center, zoom, options)`, `setZoom(zoom, options)`, `panTo(center, options)`, `flyTo(center, zoom, options)`, `getZoom()`, `fitBounds(bounds, options)`, `invalidateSize(options)`, `on(eventName, handler)`, `off(eventName, handler)`, `toContainerPoint(latlng)`, `toLatLng(containerPoint)`, `mouseEventToLatLng(event)`, `addLayer(role, layer)`, `setLayerVisible(role, visible)`, `removeLayer(role, layer)`, `setSelection(selection)`, and semantic `drawRoute`, `drawStop`, `drawVehicle`, `refreshGeometry`, `setInteractionEnabled` methods.
- `MAP_RENDER_LAYER_ROLES` names `osm-world`, `heritage`, `existing-transit`, `player-infrastructure`, `simulated-buildings`, `analytics`, and `atlas-decoration`; roles are metadata, not evidence of installed data.
- The facade validates adapter capabilities, reports errors through an injected callback, and exposes `legacyMap` only as a documented compatibility boundary.

- [x] Write contract tests for delegation, unknown methods, layer-role validation, error forwarding, and campaign-state immutability.
- [x] Run `node --test test/map-renderer.test.js`; verify the new contract tests fail before implementation.
- [x] Implement the facade and a test adapter with no browser globals.
- [x] Rerun the contract tests and confirm they pass.

### Task 2: Implement the Leaflet adapter and migrate map lifecycle/camera

**Files:**
- Create: `public/js/leaflet-renderer-adapter.js`
- Modify: `public/js/map.js`
- Modify: `public/js/main.js` only if the disposal/reinitialization path requires explicit renderer teardown.
- Test: `test/map-renderer.test.js`

**Interfaces:**
- `LeafletRendererAdapter(leaflet = globalThis.L, onError = () => {})` implements the facade adapter contract using existing Leaflet.
- `GameMap.renderer` is the facade; `GameMap.map` is retained temporarily as the named native compatibility handle.
- `centerCity`, `focusRegional`, `invalidate`, map click/zoom/drag event subscription, coordinate conversion, and `destroy` use facade methods.

- [x] Add adapter contract tests for set/fit view, coordinate transforms, event unsubscription, layer visibility, and cleanup.
- [x] Run targeted tests and establish expected red failures.
- [x] Implement the adapter and migrate lifecycle/camera/event integration while preserving Leaflet controls and current padding/maxZoom.
- [x] Rerun targeted tests; verify Regional selected/all bounds and no duplicate callbacks after reinitialize.

### Task 3: Migrate representative route, stop, vehicle, and selection operations

**Files:**
- Modify: `public/js/leaflet-renderer-adapter.js`
- Modify: `public/js/map.js`
- Test: `test/map-renderer.test.js`
- Test: `e2e/renderer-facade.spec.js`

**Interfaces:**
- Adapter semantic operations create route/stop/vehicle layers, update route geometry and vehicle position, track layer roles, and set the selected route without exposing simulation state.
- `GameMap` continues to own derived map presentation and simulation read-only snapshots; geometry and appearance remain identical to existing Leaflet behavior.
- Unmigrated Leaflet calls remain isolated and enumerated in the report.

- [x] Add tests for geometry refresh, route selection, role grouping, and no game-state mutation.
- [x] Add Playwright coverage for workspace navigation, line selection continuity, and Regional fit-bounds using the real game screen.
- [x] Run the targeted tests and confirm the new assertions fail first.
- [x] Migrate representative visual paths to semantic facade operations without changing line/stop/vehicle data.
- [x] Rerun Node and browser tests; verify desktop and mobile interactions and campaign snapshot equality.

### Task 4: Verify integration boundary and prepare candidate evidence

**Files:**
- Create: `URBANFLOW-2.10.0-RENDERER-FACADE-REPORT.md`
- Modify: `public/js/main.js` cache version only if needed for browser module refresh.
- Test: `e2e/renderer-facade.spec.js`

- [x] Run `npm ci`, `npm test`, `npm run test:browser`, `npm run audit:all`, `npm run audit:production`, and `git diff --check`.
- [ ] Run the separate live OSM check against the exact committed candidate; distinguish it from fixture-backed tests.
- [x] Capture application screenshots on desktop and mobile across the five workspaces and Regional. Workspace screenshots use fixture tiles; live OSM screenshots are captured separately.
- [x] Inspect direct Leaflet usage and list all remaining compatibility calls with their owning methods.
- [ ] Write report with exact tested commands, counts, baseline comparison, migrated calls, remaining Leaflet dependencies, CI state, SHA, MapLibre readiness gates, and risks.
- [ ] Commit the verified feature branch and push it if authenticated access permits; verify CI against the exact pushed SHA.

## Completion Contract

The candidate is complete only when the facade is used by the running game, Leaflet remains visually/behaviorally active, contract and browser regressions pass, campaign data is unchanged by renderer operations, all required audits/tests are recorded, and any GitHub CI claim names the exact candidate SHA. Full MapLibre switching and full Leaflet decoupling remain explicitly out of scope.
