import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_RENDER_LAYER_ROLES, MapRendererFacade } from '../public/js/map-renderer.js';
import { LeafletRendererAdapter } from '../public/js/leaflet-renderer-adapter.js';

function createAdapter(overrides = {}) {
  const calls = [];
  const adapter = {
    initialize: (target, options) => { calls.push(['initialize', target, options]); return { map: true }; },
    dispose: () => calls.push(['dispose']),
    setView: (...args) => calls.push(['setView', ...args]),
    setZoom: (...args) => calls.push(['setZoom', ...args]),
    panTo: (...args) => calls.push(['panTo', ...args]),
    flyTo: (...args) => calls.push(['flyTo', ...args]),
    getZoom: () => 9,
    fitBounds: (...args) => calls.push(['fitBounds', ...args]),
    invalidateSize: (...args) => calls.push(['invalidateSize', ...args]),
    on: (name, handler) => { calls.push(['on', name, handler]); return () => calls.push(['unsubscribe', name, handler]); },
    off: (...args) => calls.push(['off', ...args]),
    toContainerPoint: value => ['pixel', value],
    toLatLng: value => ['latlng', value],
    mouseEventToLatLng: value => ['mouse-latlng', value],
    addLayer: (...args) => calls.push(['addLayer', ...args]),
    setLayerVisible: (...args) => calls.push(['setLayerVisible', ...args]),
    removeLayer: (...args) => calls.push(['removeLayer', ...args]),
    drawRoute: spec => ({ kind: 'route', spec }),
    drawStop: spec => ({ kind: 'stop', spec }),
    drawVehicle: spec => ({ kind: 'vehicle', spec }),
    refreshGeometry: (...args) => calls.push(['refreshGeometry', ...args]),
    setSelection: (...args) => calls.push(['setSelection', ...args]),
    setInteractionEnabled: (...args) => calls.push(['setInteractionEnabled', ...args]),
    isInteractionEnabled: interaction => { calls.push(['isInteractionEnabled', interaction]); return true; },
    getNativeMap: () => ({ native: true }),
    ...overrides
  };
  return { adapter, calls };
}

test('renderer facade publishes explicit immutable semantic layer roles', () => {
  assert.deepEqual(MAP_RENDER_LAYER_ROLES, [
    'osm-world', 'heritage', 'existing-transit', 'player-infrastructure',
    'simulated-buildings', 'analytics', 'atlas-decoration'
  ]);
  assert.equal(Object.isFrozen(MAP_RENDER_LAYER_ROLES), true);
});

test('facade initializes once, delegates regional camera operations and disposes idempotently', () => {
  const { adapter, calls } = createAdapter();
  const renderer = new MapRendererFacade(adapter);
  const target = { id: 'map' };

  renderer.initialize(target, { zoomControl: false });
  renderer.initialize(target, { zoomControl: false });
  renderer.fitBounds([[50, 19], [50.2, 20]], { padding: [64, 64], maxZoom: 9 });
  renderer.setView([50.05, 19.95], 12, { animate: false });
  renderer.setZoom(11, { animate: false });
  renderer.panTo([50.06, 19.96], { animate: true });
  renderer.flyTo([50.07, 19.97], 13, { duration: 0.25 });
  renderer.invalidateSize({ pan: false, animate: false });
  assert.equal(renderer.getZoom(), 9);
  renderer.dispose();
  renderer.dispose();

  assert.equal(calls.filter(([name]) => name === 'initialize').length, 1);
  assert.equal(calls.filter(([name]) => name === 'dispose').length, 1);
  assert.deepEqual(calls.find(([name]) => name === 'fitBounds').slice(1), [[[50, 19], [50.2, 20]], { padding: [64, 64], maxZoom: 9 }]);
  assert.deepEqual(calls.find(([name]) => name === 'setZoom'), ['setZoom', 11, { animate: false }]);
  assert.deepEqual(calls.find(([name]) => name === 'panTo'), ['panTo', [50.06, 19.96], { animate: true }]);
  assert.deepEqual(calls.find(([name]) => name === 'flyTo'), ['flyTo', [50.07, 19.97], 13, { duration: 0.25 }]);
});

test('facade owns event subscriptions and removes them on disposal', () => {
  const { adapter, calls } = createAdapter();
  const renderer = new MapRendererFacade(adapter).initialize('map');
  const handler = () => {};
  const unsubscribe = renderer.on('click', handler);
  assert.equal(typeof unsubscribe, 'function');
  renderer.dispose();
  assert.equal(calls.filter(([name]) => name === 'unsubscribe').length, 1);
});

test('facade continues disposal after a broken unsubscribe and reports cleanup errors', () => {
  const calls = [];
  const errors = [];
  const { adapter } = createAdapter({
    on(name) {
      return () => {
        calls.push(['unsubscribe', name]);
        if (name === 'broken') throw new Error('unsubscribe failure');
      };
    },
    dispose() { calls.push(['dispose']); }
  });
  const renderer = new MapRendererFacade(adapter, (error, operation) => errors.push([error.message, operation])).initialize('map');
  renderer.on('broken', () => {});
  renderer.on('healthy', () => {});
  renderer.dispose();
  renderer.dispose();
  assert.deepEqual(calls.map(([name]) => name), ['unsubscribe', 'unsubscribe', 'dispose']);
  assert.equal(renderer.disposed, true);
  assert.equal(errors.some(([message, operation]) => message === 'unsubscribe failure' && operation === 'unsubscribe'), true);
});

test('facade forwards coordinate transforms, selection, interactions, and semantic overlays', () => {
  const { adapter, calls } = createAdapter();
  const renderer = new MapRendererFacade(adapter).initialize('map');
  const route = renderer.drawRoute({ id: 'line-1', role: 'existing-transit', coordinates: [[50, 19], [50.1, 19.1]] });
  const stop = renderer.drawStop({ id: 'stop-1', role: 'existing-transit', position: [50, 19] });
  const vehicle = renderer.drawVehicle({ id: 'bus-1', role: 'existing-transit', position: [50, 19] });
  renderer.refreshGeometry(route, [[50, 19], [50.2, 19.2]]);
  renderer.setSelection({ type: 'line', id: 'line-1' });
  renderer.setInteractionEnabled('dragging', false);
  assert.deepEqual(renderer.toContainerPoint([50, 19]), ['pixel', [50, 19]]);
  assert.deepEqual(renderer.toLatLng([20, 40]), ['latlng', [20, 40]]);
  assert.deepEqual(renderer.mouseEventToLatLng({ clientX: 1, clientY: 2 }), ['mouse-latlng', { clientX: 1, clientY: 2 }]);
  assert.deepEqual([route.kind, stop.kind, vehicle.kind], ['route', 'stop', 'vehicle']);
  assert.ok(calls.some(([name]) => name === 'refreshGeometry'));
  assert.ok(calls.some(([name, selection]) => name === 'setSelection' && selection.id === 'line-1'));
  assert.ok(calls.some(([name, interaction, enabled]) => name === 'setInteractionEnabled' && interaction === 'dragging' && enabled === false));
  renderer.dispose();
});

test('unknown layer roles fail before reaching the adapter', () => {
  const { adapter, calls } = createAdapter();
  const renderer = new MapRendererFacade(adapter).initialize('map');
  assert.throws(() => renderer.drawRoute({ id: 'line-1', role: 'fictional', coordinates: [] }), /Unknown map layer role/);
  assert.throws(() => renderer.addLayer('fictional', {}), /Unknown map layer role/);
  assert.equal(calls.some(([name]) => name === 'addLayer'), false);
  renderer.dispose();
});

test('adapter failures are reported and propagated without mutating the game state', () => {
  const campaign = Object.freeze({ elapsedMinutes: 42, budget: 12345, lines: Object.freeze([{ id: 'line-1' }]), fleet: 3, demand: 21, population: 17, history: Object.freeze([1]), saveSchema: 13 });
  const before = structuredClone(campaign);
  const errors = [];
  const { adapter } = createAdapter({ setView() { throw new Error('camera failure'); } });
  const renderer = new MapRendererFacade(adapter, error => errors.push(error)).initialize('map');
  assert.throws(() => renderer.setView([50, 19], 10), /camera failure/);
  assert.equal(errors.length, 1);
  assert.deepEqual(campaign, before);
  renderer.dispose();
});

test('adapter initialization failure is reported and releases a partially-created instance', () => {
  const calls = [];
  const errors = [];
  const { adapter } = createAdapter({ initialize() { calls.push('partial'); throw new Error('init failure'); }, dispose() { calls.push('dispose'); } });
  const renderer = new MapRendererFacade(adapter, error => errors.push(error));
  assert.throws(() => renderer.initialize('map'), /init failure/);
  assert.deepEqual(calls, ['partial', 'dispose']);
  assert.equal(errors.length, 1);
});

function fakeLeaflet() {
  const state = { maps: [], groups: [] };
  const makeLayer = (kind, coordinates = [], options = {}) => ({
    kind, coordinates, options, events: new Map(),
    addTo(group) { group.addLayer(this); return this; },
    on(name, handler) { this.events.set(name, handler); return this; },
    getElement() { return { classList: { toggle() {} } }; },
    setLatLngs(value) { this.coordinates = value; },
    setLatLng(value) { this.coordinates = value; },
    setStyle() {},
    remove() {}
  });
  const leaflet = {
    map(container, options) {
      const events = new Map(), layers = new Set();
      const handlers = new Map();
      const makeInteraction = () => ({ active: true, enabled() { return this.active; }, enable() { this.active = true; }, disable() { this.active = false; } });
      const map = {
        container, options, events, layers, handlers, removed: false, zoom: 10,
        setView(center, zoom, settings) { this.view = [center, zoom, settings]; return this; },
        setZoom(zoom, settings) { this.zoom = zoom; this.zoomSettings = settings; return this; },
        panTo(center, settings) { this.center = center; this.panSettings = settings; return this; },
        flyTo(center, zoom, settings) { this.flight = [center, zoom, settings]; return this; },
        getZoom() { return this.zoom; }, fitBounds(bounds, settings) { this.bounds = [bounds, settings]; return this; },
        invalidateSize(settings) { this.invalidatedWith = settings; },
        latLngToContainerPoint(value) { return `pixel:${JSON.stringify(value)}`; },
        containerPointToLatLng(value) { return `latlng:${JSON.stringify(value)}`; },
        mouseEventToLatLng(value) { return `mouse:${value.clientX}`; },
        on(name, handler) { const list = handlers.get(name) || new Set(); list.add(handler); handlers.set(name, list); return this; },
        off(name, handler) { handlers.get(name)?.delete(handler); return this; },
        fire(name, ...args) { for (const handler of handlers.get(name) || []) handler(...args); },
        addLayer(layer) { layers.add(layer); return this; }, removeLayer(layer) { layers.delete(layer); return this; },
        remove() { this.removed = true; layers.clear(); },
        dragging: makeInteraction(), scrollWheelZoom: makeInteraction()
      };
      state.maps.push(map); return map;
    },
    layerGroup(layers = []) {
      const group = { children: new Set(layers), addTo(map) { map.addLayer(this); this.map = map; return this; },
        addLayer(layer) { this.children.add(layer); return this; }, removeLayer(layer) { this.children.delete(layer); return this; } };
      state.groups.push(group); return group;
    },
    polyline(coordinates, options) { return makeLayer('polyline', coordinates, options); },
    marker(position, options) { return makeLayer('marker', position, options); },
    circleMarker(position, options) { return makeLayer('circle', position, options); }
  };
  return { leaflet, state };
}

test('Leaflet adapter backs camera, event, semantic layer and cleanup operations', () => {
  const { leaflet, state } = fakeLeaflet();
  const renderer = new MapRendererFacade(new LeafletRendererAdapter(leaflet)).initialize('map', { preferCanvas: true });
  const map = renderer.legacyMap;
  const handler = () => {};
  renderer.on('click', handler);
  renderer.fitBounds([[50, 19], [50.2, 20]], { padding: [64, 64], maxZoom: 9 });
  const route = renderer.drawRoute({ id: 'line-1', role: 'existing-transit', coordinates: [[50, 19], [50.1, 19.1]], routeStyle: {}, casingStyle: {}, accessStyle: {} });
  renderer.refreshGeometry(route, { coordinates: [[50, 19], [50.2, 19.2]], accessCoordinates: [] });
  renderer.setSelection({ type: 'line', id: 'line-1' });
  renderer.setInteractionEnabled('dragging', false);
  assert.equal(renderer.isInteractionEnabled('dragging'), false);
  assert.equal(map.bounds[0].length, 2);
  assert.equal(route.route.coordinates[1][0], 50.2);
  assert.equal(state.groups.length, 2);
  renderer.setLayerVisible('existing-transit', false);
  assert.equal(map.layers.has(state.groups[1]), false);
  renderer.setLayerVisible('existing-transit', true);
  renderer.dispose();
  assert.equal(map.removed, true);
  assert.equal(map.handlers.get('click').size, 0);
});

test('Leaflet adapter can be reinitialized after dispose without duplicate event delivery', () => {
  const { leaflet, state } = fakeLeaflet();
  const adapter = new LeafletRendererAdapter(leaflet);
  const renderer = new MapRendererFacade(adapter).initialize('map');
  let deliveries = 0;
  renderer.on('click', () => { deliveries += 1; });
  renderer.dispose();
  renderer.initialize('map');
  renderer.on('click', () => { deliveries += 1; });
  state.maps.at(-1).fire('click');
  assert.equal(deliveries, 1);
  assert.equal(state.maps.length, 2);
  renderer.dispose();
});
