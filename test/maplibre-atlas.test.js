import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PMTiles } from 'pmtiles';
import { GameMap } from '../public/js/map.js';
import {
  MapLibreAtlasCityAdapter,
  atlasBuildingIllustrativeHeight,
  atlasBuildingPaletteIndex,
  buildAtlasCityStyle,
  buildTransitFeatureCollection
} from '../public/js/maplibre-atlas-adapter.js';

test('versioned local Krakow PMTiles payload matches its manifest checksum and licensing metadata', async () => {
  const packageInfo = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const lockInfo = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8'));
  assert.equal(packageInfo.version, '2.10.2-alpha');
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

test('Atlas building cache does not truncate visible features above the former 12000 geometry cap', () => {
  const calls = [];
  const geometryFor = index => ({ type: 'Polygon', coordinates: [[[19.9 + index / 1e6, 50], [19.9001 + index / 1e6, 50], [19.9001 + index / 1e6, 50.0001], [19.9 + index / 1e6, 50]]] });
  const features = Array.from({ length: 12005 }, (_, index) => ({ geometry: geometryFor(index) }));
  const map = { getBounds: () => ({ toArray: () => [[19.92, 50.04], [19.96, 50.08]] }), getZoom: () => 15,
    querySourceFeatures: () => features, getSource: () => ({ setData: data => calls.push(data) }) };
  const adapter = Object.create(MapLibreAtlasCityAdapter.prototype);
  Object.assign(adapter, { map, loaded: true, disposed: false, lastBuildingsViewportKey: null, lastBuildingsFeatureSignature: null,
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
  assert.equal(sources.get('urbanflow-transit').data.features.length, 1);
  assert.deepEqual(campaign, before);
  adapter.dispose();
  assert.ok(calls.some(call => call[0] === 'remove'));
});
