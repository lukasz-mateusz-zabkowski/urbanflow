import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeRoutingGraphBinary } from '../public/js/routing.js';
import { routeOnOsmGraph } from '../public/js/routing-osm.js';
import { encodeRoutingGraphBinary, graphFor } from '../scripts/build-routing-graph.mjs';
import { attachStops, CITIES } from '../public/js/cities.js';
import { UrbanFlowGame } from '../public/js/game.js';
import { loadGame, saveGame, SAVE_VERSION } from '../public/js/storage.js';
import { registerRoutingGraph } from '../public/js/routing.js?v=15';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

function fixture() {
  const bounds = { south: 49.99, north: 50.03, west: 18.99, east: 19.04 };
  const coordinates = new Map([
    [1, { lat: 50, lng: 19 }], [2, { lat: 50.01, lng: 19.01 }], [3, { lat: 50.02, lng: 19.02 }],
    [4, { lat: 50.01, lng: 19.02 }]
  ]);
  const ways = [
    { id: 101, refs: [1, 2, 3], tags: { highway: 'primary', oneway: 'yes' } },
    { id: 202, refs: [1, 4, 3], tags: { highway: 'residential', oneway: 'yes' } }
  ];
  const source = graphFor(ways, coordinates, [], bounds, 'road').graph;
  const graph = decodeRoutingGraphBinary(encodeRoutingGraphBinary(source), bounds);
  graph.graphVersion = 'fixture-v1';
  return graph;
}

test('a saved graph-bound waypoint constrains a route to its directed OSM edge', async () => {
  const { snapRouteWaypoint } = await import('../public/js/routing.js');
  const graph = fixture();
  const waypoint = snapRouteWaypoint({ lat: 50.005, lng: 19.005 }, graph, 'fixture-v1');
  assert.equal(waypoint.valid, true);
  assert.equal(waypoint.wayId, 101);
  const toWaypoint = routeOnOsmGraph({ lat: 50, lng: 19 }, { lat: waypoint.coordinate[0], lng: waypoint.coordinate[1] }, graph, { endAnchor: waypoint });
  const fromWaypoint = routeOnOsmGraph({ lat: waypoint.coordinate[0], lng: waypoint.coordinate[1] }, { lat: 50.02, lng: 19.02 }, graph, { startAnchor: waypoint });
  assert.equal(toWaypoint.valid, true, toWaypoint.reason);
  assert.equal(fromWaypoint.valid, true, fromWaypoint.reason);
  assert.ok(toWaypoint.roadCoordinates.some(([lat, lng]) => Math.abs(lat - waypoint.coordinate[0]) < 1e-6 && Math.abs(lng - waypoint.coordinate[1]) < 1e-6));
  assert.ok(toWaypoint.matchedWays.includes(101));
  assert.ok(fromWaypoint.matchedWays.includes(101));
});

test('a waypoint from a different graph version is rejected explicitly instead of being silently re-snapped', async () => {
  const { snapRouteWaypoint } = await import('../public/js/routing.js');
  const graph = fixture();
  const waypoint = snapRouteWaypoint({ lat: 50.005, lng: 19.005 }, graph, 'old-version');
  assert.equal(waypoint.valid, false);
  assert.match(waypoint.reason, /graf|wersj/i);
});

test('a route waypoint must be close to the roadway, and off-road targets are rejected instead of stored', async () => {
  const { snapRouteWaypoint } = await import('../public/js/routing.js');
  const graph = fixture();
  const near = snapRouteWaypoint({ lat: 50.005, lng: 19.005 }, graph, 'fixture-v1');
  const far = snapRouteWaypoint({ lat: 50.007, lng: 19.005 }, graph, 'fixture-v1');
  assert.equal(near.valid, true);
  assert.equal(far.valid, false);
  assert.match(far.reason, /120 m/);
});

test('a bus route waypoint is preview-only until approval, then survives schema-13 save and reload', async () => {
  const manifest = JSON.parse(await readFile(new URL('../public/data/routing/krakow.json', import.meta.url), 'utf8'));
  const graphBytes = gunzipSync(await readFile(new URL('../public/data/routing/krakow-road-graph.bin.gz', import.meta.url)));
  registerRoutingGraph('krakow', manifest, graphBytes);
  const stopData = JSON.parse(await readFile(new URL('../public/data/krakow-stops.json', import.meta.url), 'utf8')).stops;
  const city = { ...CITIES.krakow, points: CITIES.krakow.points.map(point => ({ ...point })), stopsAttached: false };
  attachStops(city, stopData);
  const game = new UrbanFlowGame(city, { startScenarioId: 'wieliczka' });
  const built = game.chooseStarterRoute('starter-local');
  assert.equal(built.ok, true, built.message);
  const line = built.line;
  const original = structuredClone({ stops: line.stops, routeGeometry: line.routeGeometry, budget: game.state.budget,
    carried: line.stats.carried, campaign: game.state.campaign });
  const middle = line.routeGeometry[Math.floor(line.routeGeometry.length / 2)];
  const staged = game.stageRouteWaypoint(line.id, 0, middle[0], middle[1]);
  assert.equal(staged.ok, true, staged.message);
  assert.equal(game.state.lines[0].routeWaypoints, undefined, 'preview does not mutate the committed line');
  assert.deepEqual(game.state.lines[0].routeGeometry, original.routeGeometry);
  assert.equal(game.state.budget, original.budget);
  game.cancelEdit();
  assert.equal(game.state.lines[0].routeWaypoints, undefined);
  assert.deepEqual(game.state.lines[0].stops, original.stops);
  assert.equal(game.state.budget, original.budget);

  game.stageRouteWaypoint(line.id, 0, middle[0], middle[1]);
  const committed = game.editLine(line.id, line.stops);
  assert.equal(committed.ok, true, committed.message);
  assert.equal(committed.line.routeWaypoints.length, 1);
  assert.equal(committed.line.routeWaypoints[0].graphVersion, manifest.metadata.graphVersion);
  const committedGeometry = structuredClone(committed.line.routeGeometry);
  const memory = { value: null, setItem(_key, value) { this.value = value; }, getItem() { return this.value; } };
  assert.equal(saveGame(memory, game.state).ok, true);
  assert.equal(JSON.parse(memory.value).version, 13);
  assert.equal(SAVE_VERSION, 13);
  const loaded = loadGame(memory, city);
  assert.equal(loaded.error, null);
  const resumed = new UrbanFlowGame(city, {}, loaded.state);
  const refresh = resumed.refreshRoutesFromGraph('bus');
  assert.deepEqual(refresh.unavailable, []);
  assert.deepEqual(resumed.state.lines[0].routeGeometry, committedGeometry);
  assert.deepEqual(resumed.state.lines[0].routeWaypoints, committed.line.routeWaypoints);
});

test('schema 13 accepts legacy lines without waypoints and preserves stale graph references for explicit recovery', async () => {
  const manifest = JSON.parse(await readFile(new URL('../public/data/routing/krakow.json', import.meta.url), 'utf8'));
  const graphBytes = gunzipSync(await readFile(new URL('../public/data/routing/krakow-road-graph.bin.gz', import.meta.url)));
  registerRoutingGraph('krakow', manifest, graphBytes);
  const stopData = JSON.parse(await readFile(new URL('../public/data/krakow-stops.json', import.meta.url), 'utf8')).stops;
  const city = { ...CITIES.krakow, points: CITIES.krakow.points.map(point => ({ ...point })), stopsAttached: false };
  attachStops(city, stopData);
  const game = new UrbanFlowGame(city, { startScenarioId: 'wieliczka' });
  assert.equal(game.chooseStarterRoute('starter-local').ok, true);
  const line = game.state.lines[0];
  const originalGeometry = structuredClone(line.routeGeometry);
  const waypoint = game.stageRouteWaypoint(line.id, 0, ...line.routeGeometry[Math.floor(line.routeGeometry.length / 2)]);
  assert.equal(waypoint.ok, true);
  assert.equal(game.editLine(line.id, line.stops).ok, true);
  line.routeWaypoints[0].graphVersion = 'retired-graph-version';
  const memory = { value: null, setItem(_key, value) { this.value = value; }, getItem() { return this.value; } };
  assert.equal(saveGame(memory, game.state).ok, true);
  const loaded = loadGame(memory, city);
  assert.equal(loaded.error, null);
  const resumed = new UrbanFlowGame(city, {}, loaded.state);
  const refresh = resumed.refreshRoutesFromGraph('bus');
  assert.equal(refresh.unavailable.length, 1);
  assert.deepEqual(resumed.state.lines[0].routeGeometry, line.routeGeometry);
  assert.equal(resumed.state.lines[0].routeWaypoints[0].graphVersion, 'retired-graph-version');
  assert.ok(originalGeometry.length > 2);
});

test('route waypoint references stay tied to the same adjacent stop pair', async () => {
  const manifest = JSON.parse(await readFile(new URL('../public/data/routing/krakow.json', import.meta.url), 'utf8'));
  const graphBytes = gunzipSync(await readFile(new URL('../public/data/routing/krakow-road-graph.bin.gz', import.meta.url)));
  registerRoutingGraph('krakow', manifest, graphBytes);
  const stopData = JSON.parse(await readFile(new URL('../public/data/krakow-stops.json', import.meta.url), 'utf8')).stops;
  const city = { ...CITIES.krakow, points: CITIES.krakow.points.map(point => ({ ...point })), stopsAttached: false };
  attachStops(city, stopData);
  const game = new UrbanFlowGame(city, { startScenarioId: 'wieliczka' });
  assert.equal(game.chooseStarterRoute('starter-local').ok, true);
  const line = game.state.lines[0];
  const middle = line.routeGeometry[Math.floor(line.routeGeometry.length / 2)];
  assert.equal(game.stageRouteWaypoint(line.id, 0, middle[0], middle[1]).ok, true);
  const { routeLineDetails } = await import('../public/js/routing.js');
  const changedOrder = [line.stops[1], line.stops[0], ...line.stops.slice(2)];
  const result = routeLineDetails(changedOrder, line.type, city, null, 720, { routeWaypoints: game.routeWaypointDraft });
  assert.equal(result.valid, false);
  assert.match(result.reason, /Kolejność przystanków/);
});

test('invalid waypoint removal or automatic-route restore does not poison undo history', async () => {
  const manifest = JSON.parse(await readFile(new URL('../public/data/routing/krakow.json', import.meta.url), 'utf8'));
  const graphBytes = gunzipSync(await readFile(new URL('../public/data/routing/krakow-road-graph.bin.gz', import.meta.url)));
  registerRoutingGraph('krakow', manifest, graphBytes);
  const stopData = JSON.parse(await readFile(new URL('../public/data/krakow-stops.json', import.meta.url), 'utf8')).stops;
  const city = { ...CITIES.krakow, points: CITIES.krakow.points.map(point => ({ ...point })), stopsAttached: false };
  attachStops(city, stopData);
  const game = new UrbanFlowGame(city, { startScenarioId: 'wieliczka' });
  assert.equal(game.chooseStarterRoute('starter-local').ok, true);
  const line = game.state.lines[0];
  const middle = line.routeGeometry[Math.floor(line.routeGeometry.length / 2)];
  assert.equal(game.stageRouteWaypoint(line.id, 0, middle[0], middle[1]).ok, true);
  assert.equal(game.removeRouteWaypoint(line.id, 0, 9).ok, false);
  assert.equal(game.routeWaypointUndo.length, 1);
  assert.equal(game.routeWaypointDraft.length, 1);
  assert.equal(game.restoreAutomaticRoute(line.id, 99).ok, false);
  assert.equal(game.routeWaypointUndo.length, 1);
  assert.equal(game.routeWaypointDraft.length, 1);
  assert.equal(game.undoRouteWaypoint().ok, true);
  assert.equal(game.routeWaypointDraft.length, 0);
});
