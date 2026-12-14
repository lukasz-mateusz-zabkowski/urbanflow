import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PMTiles } from 'pmtiles';
import { GameMap } from '../public/js/map.js';
import {
  MapLibreAtlasCityAdapter,
  ATLAS_LANDMARKS,
  selectVisibleAtlasLabels,
  atlasBuildingIllustrativeHeight,
  atlasBuildingPaletteIndex,
  buildAtlasCityStyle,
  buildTransitFeatureCollection,
  routeDragMoved
} from '../public/js/maplibre-atlas-adapter.js';

test('versioned local Krakow PMTiles payload matches its manifest checksum and licensing metadata', async () => {
  const packageInfo = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const lockInfo = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8'));
  assert.equal(packageInfo.version, '2.10.6-alpha');
  assert.equal(lockInfo.packages[''].version, packageInfo.version);
  const manifest = JSON.parse(await readFile(new URL('../public/data/atlas-city/manifest.json', import.meta.url), 'utf8'));
  const tileArchive = await readFile(new URL('../public/data/atlas-city/krakow-shortbread.pmtiles', import.meta.url));
  const sha256 = createHash('sha256').update(tileArchive).digest('hex');
  assert.equal(tileArchive.subarray(0, 7).toString('ascii'), 'PMTiles');
  assert.equal(tileArchive.byteLength, manifest.pmtilesBytes);
  assert.equal(sha256, manifest.pmtilesSha256);
  assert.equal(manifest.format, 'PMTiles v3, Shortbread vector tile schema 1.0');
  assert.ok(manifest.attribution.includes('OpenStreetMap contributors'));
  assert.ok(manifest.license.includes('ODbL'));
});

test('switching workspace and Regional perspective keeps the active vector renderer and routes camera changes to it', () => {
  const calls = [];
  const adapter = { setWorkspace: workspace => calls.push(['workspace', workspace]), fitLatLngBounds: (points, options) => calls.push(['bounds', points, options]), updateTransit() {} };
  const gameMap = Object.create(GameMap.prototype);
  Object.assign(gameMap, {
    mapLibrePreviewActive: true, mapLibreAdapter: adapter, atlasWorkspace: 'transport', perspective: 'city',
    wrapper: { dataset: {}, classList: { toggle() {} } },
    element: { clientWidth: 1000 },
    city: { center: [50.06, 19.94], zoom: 12, points: [{ id: 'satellite-a', type: 'satellite', lat: 50.05, lng: 19.94 }] },
    currentPoints: null, currentGameState: null,
    renderer: { fitBounds() { assert.fail('Leaflet camera must not be used while vector renderer is active'); } }
  });
  gameMap.setAtlasWorkspace('planning');
  gameMap.setPerspective('regional');
  assert.equal(gameMap.mapLibrePreviewActive, true, 'Planning and Regional must not silently return to Leaflet');
  assert.deepEqual(calls, [
    ['workspace', 'planning'],
    ['bounds', [[50.06, 19.94], [50.05, 19.94]], { padding: [64, 64], maxZoom: 9 }]
  ]);
});

test('MapLibre converts application latitude-longitude bounds to vector map longitude-latitude bounds', () => {
  const calls = [];
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  adapter.map = { fitBounds: (...args) => calls.push(args) };
  adapter.fitLatLngBounds([[50.05, 19.94], [50.06, 19.96]], { padding: [64, 64], maxZoom: 9 });
  assert.deepEqual(calls, [[[[19.94, 50.05], [19.96, 50.06]], { padding: [64, 64], maxZoom: 9 }]]);
});

test('vector analytics use current observed queues and keep demand estimates explicitly marked', () => {
  const gameMap = Object.create(GameMap.prototype);
  Object.assign(gameMap, {
    analyticsMode: 'queues',
    city: { points: [{ id: 'district-1', lat: 50, lng: 20 }] },
    currentPoints: [{ id: 'district-1', lat: 50, lng: 20 }],
    currentGameState: { elapsedMinutes: 0, calendar: {}, lines: [], passengers: { 'district-1': { waiting: 7 } } }
  });
  const queues = gameMap.mapLibreAnalyticsSnapshot();
  assert.equal(queues.features.length, 1);
  assert.deepEqual(queues.features[0].geometry.coordinates, [20, 50]);
  assert.equal(queues.features[0].properties.value, 7);
  assert.equal(queues.features[0].properties.observed, true);

  gameMap.analyticsMode = 'demand';
  gameMap.currentGameState.diagnostics = { generatedByPoint: { 'district-1': 2 } };
  gameMap.currentGameState.cityEvolution = {};
  gameMap.currentGameState.cityEvents = [];
  const demand = gameMap.mapLibreAnalyticsSnapshot();
  assert.equal(demand.features[0].properties.observed, false, 'latent-demand overlays are model estimates, not observed queues');
});

test('vector development, investment, and load overlays reference real campaign areas and route geometry', () => {
  const point = { id: 'district-1', lat: 50, lng: 20, type: 'district' };
  const line = { id: 'line-1', stops: ['a', 'b'], stats: { load: 0.8, balancePerHour: 12 } };
  const gameMap = Object.create(GameMap.prototype);
  Object.assign(gameMap, {
    city: { points: [point] }, currentPoints: [point], analyticsMode: 'cityEvolution',
    currentGameState: { elapsedMinutes: 0, calendar: {}, lines: [line], cityEvolution: { districts: { 'district-1': {
      residentialAttractiveness: 70, economicAttractiveness: 40, residents: 300, jobs: 80
    } } }, investments: { projects: [{ districtId: 'district-1', status: 'in-progress', type: 'housing', approvedAt: 0, completesAt: 100 }] } },
    lines: new Map([['line-1', { display: { roads: [[[50, 20], [50.01, 20.01]]] } }]])
  });
  const development = gameMap.mapLibreAnalyticsSnapshot().features[0];
  assert.equal(development.properties.targetId, 'district-1');
  assert.equal(development.properties.residents, 300);
  gameMap.analyticsMode = 'investments';
  assert.equal(gameMap.mapLibreAnalyticsSnapshot().features[0].properties.targetType, 'investment');
  gameMap.analyticsMode = 'load';
  const load = gameMap.mapLibreAnalyticsSnapshot().features[0];
  assert.deepEqual(load.geometry.coordinates, [[20, 50], [20.01, 50.01]]);
  assert.equal(load.properties.load, 0.8);
  assert.equal(load.properties.observed, true);
});

test('MapLibre updates the independent analytics source only when its data signature changes', () => {
  const calls = [];
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  adapter.loaded = true; adapter.disposed = false;
  adapter.map = { getSource: () => ({ setData: data => calls.push(data) }) };
  const features = [{ type: 'Feature', properties: { value: 1 }, geometry: { type: 'Point', coordinates: [20, 50] } }];
  assert.equal(adapter.updateAnalytics(features, 'queues:1'), 1);
  assert.equal(adapter.updateAnalytics(features, 'queues:1'), 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].features[0].properties.value, 1);
});

test('MapLibre Midnight changes vector paint and City restores the original map palette without resetting camera', () => {
  const calls = [];
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  adapter.pmtilesUrl = 'http://127.0.0.1:3106/data/atlas-city/krakow-shortbread.pmtiles';
  adapter.fullStyle = buildAtlasCityStyle(adapter.pmtilesUrl);
  adapter.loaded = true;
  adapter.map = { setPaintProperty: (...args) => calls.push(args) };
  assert.equal(adapter.setTheme('midnight'), 'midnight');
  assert.equal(adapter.fullStyle.metadata['urbanflow:theme'], 'midnight');
  assert.ok(calls.some(([layer, property, value]) => layer === 'atlas-background' && property === 'background-color' && value === '#102221'));
  const darkCallCount = calls.length;
  assert.equal(adapter.setTheme('city'), 'city');
  const cityBackground = [...calls.slice(darkCallCount)].find(([layer, property]) => layer === 'atlas-background' && property === 'background-color');
  assert.equal(cityBackground[2], '#f2efe2');
  assert.equal(calls.some(([operation]) => operation === 'fitBounds'), false, 'theme changes must not reset camera');
});

test('Atlas City, Network and Midnight are distinct MapLibre style documents over the same OSM source', () => {
  const url = 'http://127.0.0.1:3106/data/atlas-city/krakow-shortbread.pmtiles';
  const city = buildAtlasCityStyle(url, 'city');
  const network = buildAtlasCityStyle(url, 'network');
  const midnight = buildAtlasCityStyle(url, 'midnight');
  const paint = (style, id, key) => style.layers.find(layer => layer.id === id).paint[key];
  assert.equal(city.metadata['urbanflow:theme'], 'city');
  assert.equal(network.metadata['urbanflow:theme'], 'network');
  assert.equal(midnight.metadata['urbanflow:theme'], 'midnight');
  assert.equal(city.sources.osm.url, network.sources.osm.url);
  assert.equal(city.sources.osm.url, midnight.sources.osm.url);
  assert.notDeepEqual(paint(city, 'atlas-background', 'background-color'), paint(network, 'atlas-background', 'background-color'));
  assert.notDeepEqual(paint(network, 'osm-water', 'fill-color'), paint(midnight, 'osm-water', 'fill-color'));
  assert.deepEqual(paint(midnight, 'osm-land', 'fill-color'), '#1b3432');
});

test('2.10.6 invalidates cached application and renderer bundle URLs', async () => {
  const main = await readFile(new URL('../public/js/main.js', import.meta.url), 'utf8');
  const index = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(main, /atlas-maplibre\.js\?v=2106/);
  assert.match(index, /styles\.css\?v=31/);
  assert.match(index, /main\.js\?v=35/);
});

test('Krakow landmark register uses stable OSM-linked locations and original illustrated assets', async () => {
  assert.deepEqual(ATLAS_LANDMARKS.map(item => item.id), ['wawel', 'sukiennice', 'st-marys', 'main-market-ensemble']);
  assert.ok(ATLAS_LANDMARKS.every(item => Number.isFinite(item.location[0]) && Number.isFinite(item.location[1])));
  assert.ok(ATLAS_LANDMARKS.every(item => (item.osmRef || item.wikidata || item.id === 'main-market-ensemble') && item.assetId && item.protectionStatus && item.geometrySource && item.license));
  const assetContents = await Promise.all(ATLAS_LANDMARKS.map(item => readFile(new URL(`../public/${item.assetPath}`, import.meta.url), 'utf8')));
  assert.ok(assetContents.every(svg => svg.includes('<svg') && svg.includes('<path')));
  assert.ok(assetContents[0].includes('tower') || assetContents[0].includes('castle'));
  assert.ok(assetContents[1].includes('cloth-hall'));
  assert.ok(assetContents[2].includes('twin-spires'));
  const style = buildAtlasCityStyle('http://127.0.0.1:3106/data/atlas-city/krakow-shortbread.pmtiles');
  assert.equal(style.sources['atlas-landmarks'].type, 'geojson');
  assert.ok(style.layers.some(layer => layer.id === 'atlas-landmark-illustrations' && layer.type === 'symbol'));
  const landmarkLayer = style.layers.find(layer => layer.id === 'atlas-landmark-illustrations');
  assert.deepEqual(landmarkLayer.layout['icon-size'], ['interpolate', ['linear'], ['zoom'], 13.4, 0.16, 15, 0.48, 17, 0.82]);
  assert.equal(landmarkLayer.layout['icon-allow-overlap'], true, 'landmark art must remain visible above ordinary map symbols');
  assert.ok(style.layers.some(layer => layer.id === 'atlas-landmark-names' && layer.type === 'symbol'));
  assert.deepEqual(style.layers.find(layer => layer.id === 'atlas-buildings-ground').paint['fill-pattern'], ['match', ['get', 'atlasRoofPattern'], 'terracotta', 'atlas-roof-terracotta', 'slate', 'atlas-roof-slate', 'atlas-roof-stone']);
  const register = JSON.parse(await readFile(new URL('../public/data/atlas-city/landmarks.json', import.meta.url), 'utf8'));
  assert.deepEqual(register.features.map(feature => feature.id), ATLAS_LANDMARKS.map(item => item.id));
  assert.deepEqual(register.features.map(feature => feature.geometry.coordinates), ATLAS_LANDMARKS.map(item => item.location));
  assert.ok(register.features.every(feature => feature.properties.illustrativeOnly === true));
});

test('mobile label collision selector keeps priority landmarks and removes overlapping lower-priority OSM labels', () => {
  const candidates = [
    { id: 'wawel', x: 120, y: 120, width: 96, height: 24, priority: 100, kind: 'landmark' },
    { id: 'street-name-a', x: 128, y: 121, width: 106, height: 24, priority: 10, kind: 'place' },
    { id: 'market', x: 260, y: 120, width: 84, height: 24, priority: 90, kind: 'landmark' }
  ];
  const visible = selectVisibleAtlasLabels(candidates, { viewportWidth: 360, viewportHeight: 800, mobile: true });
  assert.deepEqual(visible.map(item => item.id), ['wawel', 'market']);
  assert.deepEqual(selectVisibleAtlasLabels(candidates, { viewportWidth: 360, viewportHeight: 800, mobile: true }), visible, 'layout is deterministic');
});

test('landmark SVG assets are loaded into MapLibre images without creating per-landmark map markers', async () => {
  const previousFetch = globalThis.fetch;
  const previousBitmap = globalThis.createImageBitmap;
  const added = [];
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  Object.assign(adapter, { map: { addImage: (...args) => added.push(args), hasImage: () => false }, disposed: false, landmarkImagesLoading: false });
  globalThis.fetch = async url => ({ ok: String(url).includes('/assets/atlas/landmarks/'), status: 200, blob: async () => ({ url }) });
  globalThis.createImageBitmap = async blob => ({ source: blob.url, width: 520, height: 420, close() {} });
  try {
    await adapter.loadLandmarkImages();
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = previousBitmap;
  }
  assert.equal(added.length, 4);
  assert.deepEqual(added.map(([id]) => id), ATLAS_LANDMARKS.map(item => item.assetId));
  assert.ok(added.every(([, bitmap, options]) => bitmap.width > 0 && options.pixelRatio === 2));
  assert.equal(adapter.landmarkImagesReady, true);
});

test('landmark image loader falls back to HTMLImage decoding when SVG ImageBitmap decoding is unsupported', async () => {
  const previousFetch = globalThis.fetch;
  const previousBitmap = globalThis.createImageBitmap;
  const previousImage = globalThis.Image;
  const added = [];
  class MockImage {
    constructor() { this.width = 520; this.height = 420; }
    set src(value) { this.source = value; queueMicrotask(() => this.onload?.()); }
  }
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  Object.assign(adapter, { map: { addImage: (...args) => added.push(args), hasImage: () => false }, disposed: false, landmarkImagesLoading: false });
  globalThis.fetch = async () => ({ ok: true, blob: async () => new Blob(['<svg/>'], { type: 'image/svg+xml' }) });
  globalThis.createImageBitmap = async () => { throw new Error('SVG source image could not be decoded'); };
  globalThis.Image = MockImage;
  try { await adapter.loadLandmarkImages(); }
  finally {
    globalThis.fetch = previousFetch;
    if (previousBitmap === undefined) delete globalThis.createImageBitmap; else globalThis.createImageBitmap = previousBitmap;
    if (previousImage === undefined) delete globalThis.Image; else globalThis.Image = previousImage;
  }
  assert.equal(added.length, 4);
  assert.equal(adapter.landmarkImagesReady, true);
});

test('Atlas City style uses local OSM geometry, differentiated illustrative building forms, and source-independent heritage references', async () => {
  const style = buildAtlasCityStyle('http://127.0.0.1:3106/data/atlas-city/krakow-shortbread.pmtiles');
  assert.equal(style.sources.osm.type, 'vector');
  assert.equal(style.sources.osm.url, 'pmtiles://http://127.0.0.1:3106/data/atlas-city/krakow-shortbread.pmtiles');
  assert.equal(style.metadata['urbanflow:data-version'], 'bbbike-cracow-2026-11-29');
  assert.ok(style.layers.some(layer => layer.id === 'osm-water' && layer['source-layer'] === 'water_polygons'));
  assert.ok(style.layers.some(layer => layer.id === 'osm-streets' && layer['source-layer'] === 'streets'));
  assert.ok(style.layers.some(layer => layer.id === 'osm-landmark-halo' && layer['source-layer'] === 'pois'), 'Wawel and mapped worship sites are visually emphasized from OSM POI data');
  assert.equal(style.sources.osm.type, 'vector');
  assert.equal(style.sources['urbanflow-buildings'].type, 'geojson', 'OSM tile schema has no stable building ID or style fields, so decorative attributes are derived in a view cache');
  const buildings = style.layers.find(layer => layer.id === 'atlas-buildings-volume');
  assert.equal(buildings.source, 'urbanflow-buildings');
  assert.equal(buildings.type, 'fill-extrusion');
  assert.deepEqual(buildings.paint['fill-extrusion-height'], ['get', 'atlasIllustrativeHeight']);
  assert.equal(buildings.metadata['urbanflow:height-is-illustrative'], true);
  assert.equal(buildings.metadata['urbanflow:palette-is-decorative'], true);
  assert.ok(style.layers.some(layer => layer.id === 'atlas-buildings-shadow' && layer.source === 'urbanflow-buildings'));
  assert.ok(style.layers.some(layer => layer.id === 'atlas-buildings-contours' && layer.source === 'urbanflow-buildings'));
  const a = { type: 'Polygon', coordinates: [[[19.9, 50.0], [19.9001, 50.0], [19.9001, 50.0001], [19.9, 50.0]]] };
  const b = { type: 'Polygon', coordinates: [[[19.91, 50.0], [19.9101, 50.0], [19.9101, 50.0001], [19.91, 50.0]]] };
  assert.equal(atlasBuildingPaletteIndex(a), atlasBuildingPaletteIndex(structuredClone(a)), 'geometry styling is deterministic');
  assert.equal(atlasBuildingIllustrativeHeight(a), atlasBuildingIllustrativeHeight(structuredClone(a)), 'illustrative heights are deterministic');
  assert.ok(atlasBuildingIllustrativeHeight(a) >= 5 && atlasBuildingIllustrativeHeight(a) < 16);
  assert.notEqual(atlasBuildingPaletteIndex(a), atlasBuildingPaletteIndex(b), 'distinct actual footprints may use different decorative palette variants');

  const protectedSites = JSON.parse(await readFile(new URL('../public/data/atlas-city/protected-sites.geojson', import.meta.url), 'utf8'));
  assert.equal(protectedSites.metadata.sourceOsmModified, false);
  assert.equal(protectedSites.metadata.legalBoundaryClaim, false);
  assert.deepEqual(protectedSites.features.map(feature => feature.properties.reference), ['Zamek Wawel', 'Stare Miasto']);
  assert.ok(protectedSites.features.every(feature => feature.geometry.type === 'Point' && feature.properties.boundary === false));
});

test('illustrative building massing follows footprint scale instead of a location hash', () => {
  const square = (west, width) => ({ type: 'Polygon', coordinates: [[[west, 50], [west + width, 50], [west + width, 50 + width], [west, 50 + width], [west, 50]]] });
  const smallA = square(19.9, 0.00002);
  const smallB = square(19.91, 0.00002);
  const large = square(19.9, 0.0002);
  assert.equal(atlasBuildingIllustrativeHeight(smallA), atlasBuildingIllustrativeHeight(smallB), 'equal footprint dimensions use the same illustrative height tier irrespective of coordinates');
  assert.ok(atlasBuildingIllustrativeHeight(large) > atlasBuildingIllustrativeHeight(smallA), 'larger real footprints receive a taller illustrative tier');
});

test('Atlas City installs a repeatable green canopy pattern only over OSM green-space polygons', () => {
  const calls = [];
  const map = {
    addImage: (...args) => calls.push(['image', ...args]),
    addLayer: (...args) => calls.push(['layer', ...args]),
    addSource: () => {}, getSource: () => ({ setData() {} }),
    on: () => {}, off: () => {}, addControl: () => {}, remove: () => {},
    getCenter: () => ({ lng: 19.94, lat: 50.06 }), getZoom: () => 15, resize: () => {}, setStyle: () => {}, flyTo: () => {}, fitBounds: () => {},
    getCanvas: () => ({ addEventListener: () => {}, removeEventListener: () => {} }), querySourceFeatures: () => []
  };
  const maplibregl = { Map: class { constructor() { return map; } }, NavigationControl: class {}, addProtocol: () => {}, getVersion: () => '6.20.0', Marker: class { setLngLat() { return this; } addTo() { return this; } remove() {} } };
  const adapter = new MapLibreAtlasCityAdapter({ maplibre: maplibregl, pmtilesUrl: 'http://localhost/data/test.pmtiles' });
  adapter.initialize({}, {});
  adapter.onLoad();
  const canopyImage = calls.find(call => call[0] === 'image' && call[1] === 'atlas-green-canopy');
  const canopyLayer = calls.find(call => call[0] === 'layer' && call[1]?.id === 'osm-land-canopy');
  assert.ok(canopyImage, 'the renderer registers a small repeatable texture without adding DOM tree markers');
  assert.equal(canopyImage[2].width, 64);
  assert.equal(canopyImage[2].height, 64);
  assert.equal(canopyImage[2].data.length, 64 * 64 * 4);
  assert.ok(canopyLayer, 'the patterned overlay uses the real OSM land source');
  assert.equal(canopyLayer[1].source, 'osm');
  assert.equal(canopyLayer[1]['source-layer'], 'land');
  assert.ok(JSON.stringify(canopyLayer[1].filter).includes('park'));
  assert.equal(canopyLayer[2], 'osm-water');
  adapter.dispose();
});

test('building geometry scan is skipped below detail zoom and clears cached detail once', () => {
  let queries = 0, updates = 0;
  let zoom = 13;
  const map = {
    getBounds: () => ({ toArray: () => [[19.92, 50.04], [19.96, 50.08]] }), getZoom: () => zoom,
    querySourceFeatures: () => { queries++; return [{ geometry: { type: 'Polygon', coordinates: [[[19.9, 50], [19.91, 50], [19.91, 50.01], [19.9, 50]]] } }]; },
    getSource: () => ({ setData: () => updates++ })
  };
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  Object.assign(adapter, { map, loaded: true, disposed: false, lastBuildingsViewportKey: null, lastBuildingsFeatureKeys: new Set(),
    buildingJobToken: 0,
    buildingRefreshStats: { viewportCacheHits: 0, lowZoomSkips: 0, sourceQueries: 0, rawFeatures: 0, duplicateFeatures: 0, geometryProcessed: 0, visibleFeatures: 0, sourceUpdates: 0, lastDurationMs: 0 } });
  assert.equal(adapter.refreshAtlasBuildings(), false);
  assert.equal(adapter.refreshAtlasBuildings(), false);
  assert.equal(queries, 0);
  assert.equal(adapter.buildingRefreshStats.lowZoomSkips, 1);
  zoom = 16;
  map.getBounds = () => ({ toArray: () => [[19.921, 50.041], [19.961, 50.081]] });
  assert.equal(adapter.refreshAtlasBuildings(), true);
  assert.equal(queries, 1);
  assert.equal(updates, 1);
  zoom = 13;
  map.getBounds = () => ({ toArray: () => [[19.922, 50.042], [19.962, 50.082]] });
  assert.equal(adapter.refreshAtlasBuildings(), false);
  assert.equal(updates, 2, 'detail features are cleared once when leaving close zoom');
});

test('vector Atlas City inspector prioritizes selected line details and preserves a usable map viewport', async () => {
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(css, /atlas-city-vector-mode[^\n]*network-section/);
  assert.match(css, /atlas-city-vector-mode[^\n]*lineDetail/);
  assert.match(css, /atlas-city-vector-mode[^\n]*grid-template-columns/);
});

test('vehicle-only refreshes do not reparse or resend static route geometry', () => {
  let staticUpdates = 0;
  const source = { setData: () => staticUpdates++ };
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  Object.assign(adapter, {
    loaded: true, disposed: false, map: { getSource: id => id === 'urbanflow-transit' ? source : null },
    pendingTransit: { type: 'FeatureCollection', features: [] }, vehicleMarkers: new Map(),
    syncVehicleMarkers: () => {}
  });
  const snapshot = {
    lines: [{ id: 'L1', color: '#f60', type: 'bus', signature: 'route-v1', coordinates: [[50, 19], [50.01, 19.01]] }],
    stops: [{ id: 'S1', lineId: 'L1', position: [50, 19], color: '#f60' }],
    vehicles: [{ id: 'V1', lineId: 'L1', position: [50.001, 19.001], transportType: 'bus' }]
  };
  adapter.updateTransit(snapshot);
  assert.equal(staticUpdates, 1, 'initial static route and stop data is painted');
  adapter.updateTransit({ ...snapshot, vehicles: [{ ...snapshot.vehicles[0], position: [50.002, 19.002] }] });
  assert.equal(staticUpdates, 1, 'moving vehicles update DOM markers without sending route geometry again');
  assert.ok(adapter.pendingTransit.features.some(feature => feature.id === 'vehicle:V1'), 'the gameplay proof snapshot still reflects the live vehicle');
  adapter.updateTransit({ ...snapshot, lines: [{ ...snapshot.lines[0], selected: true }] });
  assert.equal(staticUpdates, 2, 'selection changes update the route styling source');
});

test('Atlas building rendering reuses unchanged viewport data and avoids redundant OSM scans and source updates', async () => {
  const calls = [];
  const sources = new Map();
  sources.set('urbanflow-buildings', { setData: data => calls.push(['setData', 'urbanflow-buildings', data]) });
  const handlers = new Map();
  const map = {
    on: (name, ...args) => { calls.push(['on', name]); if (typeof args.at(-1) === 'function') handlers.set(`${name}:${args.length > 1 ? String(args[0]) : ''}`, args.at(-1)); },
    off: () => {}, addSource: (id, spec) => sources.set(id, { spec, setData: data => calls.push(['setData', id, data]) }),
    getSource: id => sources.get(id), addLayer: layer => calls.push(['layer', layer.id]), addControl: () => {}, remove: () => {},
    getCenter: () => ({ lng: 19.94, lat: 50.06 }), getZoom: () => 15, resize: () => {}, setStyle: () => {}, flyTo: () => {}, fitBounds: () => {},
    getCanvas: () => ({ addEventListener: () => {}, removeEventListener: () => {} }),
    cameraBounds: [[19.92, 50.04], [19.96, 50.08]],
    getBounds() { return { toArray: () => this.cameraBounds }; },
    getZoom: () => 15,
    querySourceFeatures: (...args) => { calls.push(['querySourceFeatures', ...args]); return [{ geometry: { type: 'Polygon', coordinates: [[[19.9, 50], [19.91, 50], [19.91, 50.01], [19.9, 50]]] } }, { geometry: { type: 'Polygon', coordinates: [[[19.9, 50], [19.91, 50], [19.91, 50.01], [19.9, 50]]] } }]; }
  };
  const maplibregl = { Map: class { constructor() { return map; } }, NavigationControl: class {}, addProtocol: () => {}, getVersion: () => '6.20.0', Marker: class { setLngLat() { return this; } addTo() { return this; } remove() {} } };
  const adapter = new MapLibreAtlasCityAdapter({ maplibre: maplibregl, pmtilesUrl: 'http://localhost/data/test.pmtiles' });
  adapter.initialize({}, {});
  handlers.get('load:')();
  handlers.get('idle:')();
  handlers.get('idle:')();
  map.cameraBounds = [[19.921, 50.041], [19.961, 50.081]];
  handlers.get('idle:')();
  assert.equal(calls.filter(call => call[0] === 'querySourceFeatures' && call[1] === 'osm' && call[2]?.sourceLayer === 'buildings').length, 2);
  assert.equal(calls.filter(call => call[0] === 'setData' && call[1] === 'urbanflow-buildings').length, 1);
  assert.equal(adapter.visibleBuildingCount, 1, 'overlapping vector tile copies are deduplicated without a visible-feature cap');
  assert.equal(adapter.buildingRefreshStats.duplicateFeatures, 1);
  assert.equal(adapter.buildingRefreshStats.viewportCacheHits, 1);
  assert.equal(adapter.buildingRefreshStats.sourceQueries, 2);
  assert.equal(adapter.buildingRefreshStats.sourceUpdates, 1);
  adapter.dispose();
});

test('Atlas building refresh retries the same viewport after OSM tiles finish loading', async () => {
  let sourceLoaded = false;
  let queries = 0;
  let painted = 0;
  const map = {
    getBounds: () => ({ toArray: () => [[19.92, 50.04], [19.96, 50.08]] }),
    getZoom: () => 16,
    isSourceLoaded: id => id === 'osm' && sourceLoaded,
    querySourceFeatures: () => { queries++; return [{ geometry: { type: 'Polygon', coordinates: [[[19.9, 50], [19.91, 50], [19.91, 50.01], [19.9, 50]]] } }]; },
    getSource: () => ({ setData: () => painted++ })
  };
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  Object.assign(adapter, { map, loaded: true, disposed: false, lastBuildingsViewportKey: null, lastBuildingsFeatureKeys: new Set(),
    lastBuildingsFeatureSignature: null, buildingJobToken: 0, visibleBuildingCount: 0,
    buildingRefreshStats: { viewportCacheHits: 0, sourceQueries: 0, rawFeatures: 0, duplicateFeatures: 0, geometryProcessed: 0, visibleFeatures: 0, sourceUpdates: 0, lastDurationMs: 0 } });

  assert.equal(adapter.refreshAtlasBuildings(), false, 'a pending OSM source is not cached as an empty viewport');
  assert.equal(queries, 0);
  sourceLoaded = true;
  assert.equal(adapter.refreshAtlasBuildings(), true, 'the same viewport is queried once its tiles are ready');
  for (let attempt = 0; attempt < 30 && adapter.visibleBuildingCount === 0; attempt++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(queries, 1);
  assert.equal(adapter.visibleBuildingCount, 1);
  assert.equal(painted, 1);
});

test('Atlas building cache does not truncate visible features above the former 12000 geometry cap', () => {
  const calls = [];
  const geometryFor = index => ({ type: 'Polygon', coordinates: [[[19.9 + index / 1e6, 50], [19.9001 + index / 1e6, 50], [19.9001 + index / 1e6, 50.0001], [19.9 + index / 1e6, 50]]] });
  const features = Array.from({ length: 12005 }, (_, index) => ({ geometry: geometryFor(index) }));
  const map = { getBounds: () => ({ toArray: () => [[19.92, 50.04], [19.96, 50.08]] }), getZoom: () => 15,
    querySourceFeatures: () => features, getSource: () => ({ setData: data => calls.push(data) }) };
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  Object.assign(adapter, { map, loaded: true, disposed: false, lastBuildingsViewportKey: null, lastBuildingsFeatureSignature: null,
    buildingJobToken: 0,
    buildingRefreshStats: { viewportCacheHits: 0, sourceQueries: 0, rawFeatures: 0, duplicateFeatures: 0, geometryProcessed: 0, visibleFeatures: 0, sourceUpdates: 0, lastDurationMs: 0 } });
  assert.equal(adapter.refreshAtlasBuildings(), true);
  assert.equal(adapter.visibleBuildingCount, 12005);
  assert.equal(calls[0].features.length, 12005);
});

test('PMTiles header identifies the committed payload as a valid local vector tile archive', async () => {
  const bytes = await readFile(new URL('../public/data/atlas-city/krakow-shortbread.pmtiles', import.meta.url));
  // FileSource intentionally wraps the browser File API; use the package's
  // Source interface here so this archive integrity test also runs on Node 18.
  const source = {
    getKey: () => 'krakow-shortbread.pmtiles',
    getBytes: async (offset, length) => {
      const chunk = bytes.subarray(offset, offset + length);
      return { data: chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) };
    }
  };
  const archive = new PMTiles(source);
  const header = await archive.getHeader();
  assert.equal(header.tileType, 1, 'PMTiles should contain vector MVT tiles');
  assert.equal(header.minZoom, 0);
  assert.equal(header.maxZoom, 14);
  assert.ok(header.minLon < 19.94 && header.maxLon > 19.94);
  assert.ok(header.minLat < 50.06 && header.maxLat > 50.06);
});

test('transit overlay snapshots preserve route order, map coordinates, and source state', () => {
  const snapshot = {
    lines: [{ id: 'L1', color: '#ff6600', type: 'bus', coordinates: [[50.06, 19.94], [50.07, 19.96]] }],
    stops: [{ id: 'S1', lineId: 'L1', position: [50.06, 19.94] }],
    vehicles: [{ id: 'V1', lineId: 'L1', transportType: 'tram', heading: 42, position: [50.065, 19.95] }]
  };
  const before = structuredClone(snapshot);
  const collection = buildTransitFeatureCollection(snapshot);
  assert.equal(collection.features.length, 3);
  assert.deepEqual(collection.features[0].geometry.coordinates, [[19.94, 50.06], [19.96, 50.07]]);
  assert.deepEqual(collection.features[1].geometry.coordinates, [19.94, 50.06]);
  assert.equal(collection.features[2].properties.transportType, 'tram');
  assert.equal(collection.features[2].properties.heading, 42);
  assert.deepEqual(snapshot, before);
});

test('MapLibre exposes distinct draggable features for each adjacent stop segment without changing the route overlay', () => {
  const collection = buildTransitFeatureCollection({ lines: [{ id: 'L1', color: '#ff6600', type: 'bus',
    segments: [[[50.06, 19.94], [50.065, 19.95]], [[50.065, 19.95], [50.07, 19.96]]] }] });
  const line = collection.features.find(feature => feature.properties.featureType === 'line');
  const segments = collection.features.filter(feature => feature.properties.featureType === 'line-segment');
  assert.ok(line, 'normal route remains available for rendering and selection');
  assert.equal(segments.length, 2);
  assert.deepEqual(segments.map(feature => feature.properties.routeSegmentIndex), [0, 1]);
  assert.ok(segments.every(feature => feature.properties.lineId === 'L1' && feature.geometry.type === 'LineString'));
});

test('MapLibre renders the exact persisted route geometry while keeping edit segments separate', () => {
  const committed = [[50.06, 19.94], [50.065, 19.95], [50.07, 19.96]];
  const snappedHitTargets = [[[50.06, 19.94], [50.065, 19.95], [50.065, 19.95]], [[50.065, 19.95], [50.07, 19.96]]];
  const collection = buildTransitFeatureCollection({ lines: [{ id: 'L1', color: '#ff6600', type: 'bus',
    coordinates: committed, segments: snappedHitTargets }] });
  const route = collection.features.find(feature => feature.id === 'line:L1');
  const targets = collection.features.filter(feature => feature.properties.featureType === 'line-segment');
  assert.deepEqual(route.geometry.coordinates.map(([lng, lat]) => [lat, lng]), committed);
  assert.equal(targets.length, 2, 'separate road anchors remain available to drag editing');
});

test('route waypoint edit hit targets are enabled only for the selected line and stay separate from stop insertion', () => {
  const visibility = [];
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  adapter.map = { setLayoutProperty: (...args) => visibility.push(args), getCanvas: () => ({ style: {} }) };
  adapter.loaded = true; adapter.disposed = false;
  assert.equal(adapter.setRouteEditing('L1', true), true);
  assert.equal(adapter.routeEditLineId, 'L1');
  assert.equal(visibility.at(-1)[2], 'visible');
  assert.equal(adapter.setRouteEditing(null, false), false);
  assert.equal(adapter.routeEditLineId, null);
  assert.equal(visibility.at(-1)[2], 'none');
});

test('route editor treats a click as selection and only starts a route drag after deliberate pointer movement', () => {
  assert.equal(routeDragMoved({ x: 100, y: 80 }, { x: 103, y: 82 }), false);
  assert.equal(routeDragMoved({ x: 100, y: 80 }, { x: 106, y: 80 }), true);
  assert.equal(routeDragMoved(null, { x: 10, y: 10 }), false);
});

test('touch-shaped MapLibre drag events preview and stage a waypoint without panning the map', () => {
  const events = [];
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  const dragPan = { enabled: true, isEnabled() { return this.enabled; }, disable() { this.enabled = false; }, enable() { this.enabled = true; } };
  Object.assign(adapter, {
    map: { dragPan, getCanvas: () => ({ style: {} }), getSource: name => ({ setData: data => events.push({ name, data }) }) },
    routeEditLineId: 'L1', routeDrag: null, routeDragLastPosition: null,
    onRouteWaypointDrop: (...args) => events.push({ drop: args })
  });
  adapter.routeDragStart = adapter.handleRouteDragStart.bind(adapter);
  adapter.routeDragMove = adapter.handleRouteDragMove.bind(adapter);
  adapter.routeDragEnd = adapter.handleRouteDragEnd.bind(adapter);
  let prevented = false;
  adapter.routeDragStart({ features: [{ properties: { lineId: 'L1', routeSegmentIndex: 2 },
    geometry: { type: 'LineString', coordinates: [[19.94, 50.06], [19.95, 50.07]] } }],
  lngLat: { lng: 19.945, lat: 50.065 }, point: { x: 100, y: 80 }, preventDefault: () => { prevented = true; } });
  adapter.routeDragMove({ lngLat: { lng: 19.946, lat: 50.066 }, point: { x: 108, y: 80 } });
  adapter.routeDragEnd({ lngLat: { lng: 19.946, lat: 50.066 } });
  assert.equal(prevented, true);
  assert.equal(dragPan.enabled, true, 'map panning is restored after the touch drag ends');
  assert.equal(events.some(event => event.name === 'urbanflow-route-drag' && event.data.features.length === 1), true);
  assert.deepEqual(events.find(event => event.drop).drop, ['L1', 2, { lat: 50.066, lng: 19.946 }]);
});

test('MapLibre planning snapshot includes unserved real stops and preserves preview road geometry', () => {
  const gameMap = Object.create(GameMap.prototype);
  Object.assign(gameMap, {
    atlasWorkspace: 'planning', currentMapLibrePreview: { segments: [[[50.06, 19.94], [50.07, 19.95]]], access: [], color: '#cc3344' },
    currentGameState: { lines: [], selectedNodes: [] }, selectedLineId: null,
    lines: new Map(), vehicles: new Map(), currentPoints: [
      { id: 'real-stop', name: 'Przystanek A', type: 'stop', lat: 50.06, lng: 19.94 }
    ]
  });
  const snapshot = gameMap.mapLibreTransitSnapshot();
  const collection = buildTransitFeatureCollection(snapshot);
  assert.equal(snapshot.stops.length, 1);
  assert.equal(snapshot.stops[0].id, 'real-stop');
  const preview = collection.features.find(feature => feature.properties.featureType === 'preview');
  assert.deepEqual(preview.geometry.coordinates, [[19.94, 50.06], [19.95, 50.07]]);
  assert.equal(preview.properties.color, '#cc3344');
});

test('MapLibre transit snapshots are throttled during frequent simulation renders', () => {
  const updates = [];
  const map = Object.create(GameMap.prototype);
  Object.assign(map, {
    mapLibrePreviewActive: true,
    mapLibreAdapter: { updateTransit: snapshot => updates.push(snapshot) },
    lastMapLibreSnapshotAt: 0,
    mapLibreTransitSnapshot: () => ({ lines: [], stops: [], vehicles: [] })
  });
  map.syncMapLibrePreview(1000);
  map.syncMapLibrePreview(1100);
  map.syncMapLibrePreview(1219);
  map.syncMapLibrePreview(1220);
  assert.equal(updates.length, 2);
});

test('live map snapshot keeps a stable static signature while vehicle positions animate', () => {
  const gameMap = Object.create(GameMap.prototype);
  let vehiclePosition = { lat: 50.06, lng: 19.94 };
  const line = { id: 'L1', type: 'bus', stops: ['S1', 'S2'], routingUnavailable: false };
  Object.assign(gameMap, {
    currentGameState: { lines: [line], selectedNodes: [] }, selectedLineId: 'L1',
    lines: new Map([['L1', { line, signature: 'route-v1', color: '#f60', display: { roads: [[[50.06, 19.94], [50.07, 19.95]]] } }]]),
    currentPoints: [{ id: 'S1', type: 'stop', lat: 50.06, lng: 19.94 }, { id: 'S2', type: 'stop', lat: 50.07, lng: 19.95 }],
    vehicles: new Map([['V1', { record: { line }, index: 0, marker: { getLatLng: () => vehiclePosition } }]])
  });
  const first = gameMap.mapLibreTransitSnapshot();
  vehiclePosition = { lat: 50.061, lng: 19.941 };
  const moved = gameMap.mapLibreTransitSnapshot();
  assert.equal(first.staticSignature, moved.staticSignature);
  assert.notDeepEqual(first.vehicles[0].position, moved.vehicles[0].position);
  gameMap.lines.get('L1').signature = 'route-v2';
  assert.notEqual(gameMap.mapLibreTransitSnapshot().staticSignature, first.staticSignature);
});

test('simulation frame updates MapLibre vehicle markers independently from static route data', () => {
  const updates = [];
  const line = { id: 'line-1', type: 'bus', ageMinutes: 0 };
  const vehicle = { record: { line, metrics: { effectiveFrequency: 3, travelMinutes: 30, roundTripMinutes: 60 },
    geometry: { coordinates: [[50, 19], [50.1, 19.1]], cumulativeKm: [0, 10], totalKm: 10 }, activeFleet: 2 },
  index: 0, headingDegrees: 0, marker: { getLatLng: () => ({ lat: 50.03, lng: 19.03 }) }, heading: { style: { setProperty() {} } } };
  const gameMap = Object.create(GameMap.prototype);
  Object.assign(gameMap, {
    state: { elapsedMinutes: 0, speed: 2 }, clockAnchor: 0, mapLibrePreviewActive: true,
    mapLibreAdapter: { updateVehicles: vehicles => updates.push(vehicles) }, selectedLineId: 'line-1',
    vehicles: new Map([['vehicle', vehicle]]), shouldAnimate: () => true,
    renderer: { refreshGeometry() {} }
  });
  gameMap.drawVehicles(1000);
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0][0], { id: 'line-1:0', lineId: 'line-1', transportType: 'bus', selected: true,
    heading: vehicle.headingDegrees, position: [50.03, 19.03] });
});

test('adapter registers the local PMTiles protocol and updates transit without mutating campaign state', async () => {
  const calls = [];
  const sources = new Map();
  const handlers = new Map();
  const map = {
    on: (name, ...args) => { calls.push(['on', name]); if (typeof args.at(-1) === 'function') handlers.set(`${name}:${args.length > 1 ? String(args[0]) : ''}`, args.at(-1)); },
    off: () => {},
    addProtocol: () => calls.push(['protocol', 'pmtiles']),
    addSource: (id, spec) => sources.set(id, { spec, setData: data => { sources.get(id).data = data; } }),
    getSource: id => sources.get(id),
    addLayer: layer => calls.push(['layer', layer.id]),
    addControl: () => {},
    remove: () => calls.push(['remove']),
    getCenter: () => ({ lng: 19.94, lat: 50.06 }),
    getZoom: () => 12,
    resize: () => {},
    setStyle: () => {},
    flyTo: () => {},
    fitBounds: () => {},
    getCanvas: () => ({ addEventListener: () => {}, removeEventListener: () => {} }),
    querySourceFeatures: () => []
  };
  const maplibregl = {
    Map: class { constructor(options) { calls.push(['construct', options]); return map; } },
    NavigationControl: class {},
    addProtocol: (name, callback) => calls.push(['protocol', name, typeof callback]),
    getVersion: () => '6.20.0',
    Marker: class { setLngLat() { return this; } addTo() { return this; } remove() {} }
  };
  const adapter = new MapLibreAtlasCityAdapter({ maplibre: maplibregl, pmtilesUrl: 'http://localhost/data/test.pmtiles' });
  const container = {};
  const campaign = { budget: 2500, lines: [{ id: 'L1' }], carriedPassengers: 34 };
  const before = structuredClone(campaign);
  adapter.initialize(container, { center: [50.06, 19.94], zoom: 12 });
  adapter.updateTransit({ lines: [], stops: [], vehicles: [] });
  adapter.updateTransit({ lines: [{ id: 'L1', color: '#f60', type: 'bus', coordinates: [[50.06, 19.94], [50.07, 19.96]] }], stops: [], vehicles: [] });
  handlers.get('load:')();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(calls.some(call => call[0] === 'protocol' && call[1] === 'pmtiles'));
  assert.equal(calls.find(call => call[0] === 'construct')[1].style.sources.osm.type, 'vector');
  assert.equal(handlers.has('load:'), true);
  assert.equal(sources.get('urbanflow-transit').spec.data.features.length, 1);
  assert.deepEqual(campaign, before);
  adapter.dispose();
  assert.ok(calls.some(call => call[0] === 'remove'));
});
