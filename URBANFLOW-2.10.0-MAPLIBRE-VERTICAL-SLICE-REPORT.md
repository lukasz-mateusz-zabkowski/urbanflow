# UrbanFlow Atlas 2.10.0 — MapLibre Atlas City Vertical Slice

## Status

**Technical slice: PASS. Visual direction acceptance: pending owner review.** This delivers a real, local vector-map renderer behind a developer-only toggle. Leaflet remains the default renderer and fallback. It is not a claim that the complete illustrated reference style is finished.

## Git and scope

- Base commit: `85a983ea906d00d9a6f31fe81738f2ac5fd60d2d`
- Branch: `feature/alpha-2.10.0-maplibre-city`
- Implementation commit: `2fc436455568143760205f7226c1a2f70d443c1e`.
- Tested implementation SHA: `192b357cb778c9a909fda0bda524046f582bcb26`.
- This report update is documentation-only; the final branch SHA is the follow-up commit containing the completed verification record.
- Main was not changed. No tag, release, production deployment, Raspberry Pi operation, or Docker operation was performed.
- The owner-provided reference images under `docs/visual-references/` were left untouched and are not included in the implementation commit.

## Implementation

- Added a browser bundle for MapLibre GL JS and PMTiles, including the worker, stylesheet, and license notices. `npm run build:maplibre` regenerates the bundle from pinned npm dependencies.
- Added an Atlas City style using the local Shortbread vector layers for land, water, roads, rail, building footprints, place labels, public transport, sites, and selected historic POIs.
- Added live transit overlays from the current `GameMap` observations. Route geometry is passed through without changing campaign state; lines marked `routingUnavailable` are excluded. Updates are throttled to avoid publishing a full GeoJSON snapshot every animation frame.
- The toggle is available only with `?atlasRenderer=dev`. It is disabled for planning and regional perspectives. Switching back restores the Leaflet layer and camera. Initialization failures leave Leaflet available.
- Added a Playwright check for local PMTiles range loading, rendered OSM and transit features, campaign-state immutability, mobile viewport behavior, and WebGL context-loss fallback.

## OSM data and licensing

- Source: BBBike Cracow OSM extract, converted locally to PMTiles using tilemaker Shortbread schema 1.0.
- Browser asset: `public/data/atlas-city/krakow-shortbread.pmtiles`, 18,880,481 bytes.
- OSM replication timestamp: `2026-11-28T00:00:00Z`; archive generated `2026-11-29T09:01:22Z`.
- Coverage: `[19.756, 49.963, 20.156, 50.136]` in longitude/latitude order.
- SHA-256: `8f399704a7a9b2e85d76f84b85d3b888a9095086a5d1831f38aae76e1462aa8e`.
- The archive's embedded MD5 (`776567485e93b26ffe56043bb49f9327`) matches the source archive metadata recorded during conversion. The source PBF is not included.
- Attribution and ODbL notes are in `public/data/atlas-city/LICENSE-OSM.md` and `manifest.json`; the source attribution is also shown on the map.
- Building polygons are OSM geometry, but the Shortbread extract has no surveyed building heights. Extrusion height is illustrative. Historic OSM tags are demonstrative only and are not a heritage register or legal protection boundary.

## Visual verification

Real application captures from the local PMTiles renderer:

- [Atlas Vector desktop, 1366×768](artifacts/alpha-2.10.0-maplibre-city/atlas-vector-desktop-1366x768.png)
- [Atlas Vector with live transit overlay, desktop 1366×768](artifacts/alpha-2.10.0-maplibre-city/atlas-vector-transit-overlay-desktop-1366x768.png)
- [Atlas Vector mobile, 360×800](artifacts/alpha-2.10.0-maplibre-city/atlas-vector-mobile-360x800.png)
- [Leaflet restored after fallback, desktop 1366×768](artifacts/alpha-2.10.0-maplibre-city/leaflet-desktop-after-fallback-1366x768.png)

The screen captures show the real OSM vector geography and working overlays, rather than mocked tile responses. The current rendering is a clean, stylized vector map. It does not yet reproduce the approved hand-illustrated city reference. Real OSM footprints, trees/land cover, water, and road geometry provide the geographic basis; richer authored landmarks, illustration assets, and owner visual approval remain future work.

## Test results

- `npm ci`: completed; 101 packages installed, 0 reported vulnerabilities. npm displayed an esbuild postinstall allow-scripts notice; installation succeeded.
- `npm run build:maplibre`: PASS.
- `npm test`: **336 passed, 0 failed**.
- `npm run test:browser`: **63 passed, 0 failed** after the Node 18 test fix. Includes 3 new MapLibre browser scenarios; local PMTiles returned HTTP 206 range responses and rendered OSM/transit features.
- `npm run audit:all`: PASS, 0 vulnerabilities.
- `npm run audit:production`: PASS, 0 vulnerabilities.
- `git diff --check`: PASS.
- Local candidate: `http://127.0.0.1:3116/`, bound only to `127.0.0.1`; `/health` returned version `2.10.0-alpha` and implementation SHA `2fc436455568143760205f7226c1a2f70d443c1e`. The index, CSS, main module, Leaflet, MapLibre module, and vector-data manifest all returned HTTP 200.
- GitHub Actions for tested implementation SHA `192b357cb778c9a909fda0bda524046f582bcb26`: [run 46307222753](https://github.com/lukasz-mateusz-zabkowski/urbanflow/actions/runs/46307222753), **6/6 SUCCESS** (`test (18)`, `test (20)`, `test (22)`, `browser-test`, `security-audit`, `container-health`).

## Diagnosed issues and resolutions

- A browser-test-wide `Math.random` stub prevented MapLibre's worker setup from completing. MapLibre E2E now uses the real worker randomness and verifies deterministic campaign state through saved-state comparison instead.
- A historic-marker filter treated empty string properties as present and produced visual clutter. The style now admits only explicit historic categories (`castle`, `monument`, `ruins`, `archaeological_site`).
- The initial GeoJSON conversion of PMTiles tiles added unnecessary work for each tile. The adapter now uses MapLibre's native vector source with the PMTiles protocol and HTTP byte-range reads.
- The tile budget was previously too restrictive for dense map regions. The native vector-source path avoids that client-side decoded-tile budget.
- The first pushed workflow failed only in the new Node test because Node 18 has no browser `File` global (`ReferenceError: File is not defined`). The test now reads the PMTiles header through the package's `Source` interface using `ArrayBuffer` range data; it still validates the actual archive header and passes on Node 18, 20, 22, and locally on Node 24.

## Known limitations and risks

- Developer-preview only; Leaflet remains the shipping default and the five existing workspaces retain their established behavior.
- The extract is bounded and dated. It is not a complete routing or traffic-regulation graph.
- The map style has not received the owner's final visual acceptance against all eight approved references.
- The renderer does not add simulated buildings or alter source OSM data. There is no authoritative heritage protection layer in this slice.
- Desktop and emulated mobile browser tests passed; no physical-phone test was performed.
- No production container/Compose test was requested or performed.

## Recommendation

**GO for technical review of the 2.10.0 renderer vertical slice.** Keep overall visual acceptance **pending** until the owner reviews the actual captures against the approved references. Do not treat this report or green automated tests as approval of the finished Atlas City art direction.
