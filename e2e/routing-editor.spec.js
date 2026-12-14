import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const baseUrl = `http://127.0.0.1:${process.env.UF_TEST_PORT || '3140'}`;
const artifactDir = join(process.cwd(), 'artifacts', 'alpha-2.10.6-routing-editor');
const blankTile = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e9eee4"/></svg>';

test('real MapLibre route drag previews, commits and restores the same saved Krakow road route', async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('urbanflow-routing-editor-test-initialized')) return;
    localStorage.clear();
    sessionStorage.setItem('urbanflow-routing-editor-test-initialized', '1');
  });
  const errors = [];
  page.on('pageerror', error => errors.push(`${error.message}\n${error.stack || ''}`));
  page.on('console', message => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: blankTile }));
  await page.goto(`${baseUrl}/?atlasRenderer=dev`, { waitUntil: 'load' });
  await page.locator('#startKrakow').click();
  await page.locator('#map .node-icon').first().click();
  await page.locator('#clearSelectionButton').click();
  await page.locator('#routeOptions [data-route]').first().click();
  const selectedStopIds = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.selectedNodes);
  if (!(await page.locator('#trafficStatus').innerText()).includes('Pauza')) await page.locator('#pauseButton').click();
  await page.locator('#createLineButton').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines.length)).toBe(1);
  const line = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines[0]);
  const original = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state;
    return { budget: state.budget, geometry: state.lines[0].routeGeometry };
  });
  expect(line.stops).toEqual(selectedStopIds);
  await page.locator('#lineList .line-item').first().click();
  await page.locator('#atlasViewNav [data-action="atlas-view"][data-view="transport"]').click();
  const pmtilesRange = page.waitForResponse(response => response.url().includes('krakow-shortbread.pmtiles') && response.status() === 206);
  await page.locator('#atlasRendererToggle').click();
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.loaded && window.__urbanflowAtlasVector?.pendingTransit.features.some(feature => feature.id === `line:${JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines[0].id}`), null, { timeout: 60000 });
  await pmtilesRange;
  await mkdir(artifactDir, { recursive: true });
  await page.screenshot({ path: join(artifactDir, 'route-waypoint-automatic-desktop.png'), animations: 'disabled' });

  const target = await page.evaluate(async () => {
    const { getCity } = await import('/js/cities.js?v=11');
    const { routeLineDetails, snapRouteWaypointForCity } = await import('/js/routing.js?v=15');
    const city = getCity('krakow');
    const stopsResponse = await fetch('/data/krakow-stops.json');
    const stopData = (await stopsResponse.json()).stops;
    const taken = new Set(city.points.map(point => point.id));
    city.points.push(...stopData.filter(stop => !taken.has(stop.id)).map(stop => ({ id: stop.id, name: stop.name,
      lat: stop.lat, lng: stop.lng, type: 'stop', demand: stop.w || 1, unlock: 0 })));
    const line = JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines[0];
    const base = routeLineDetails(line.stops, 'bus', city);
    const baseGeometry = line.routeGeometry;
    const baseWays = new Set(base.segments.flatMap(segment => segment.matchedWays || []));
    const coordinates = base.segments[0]?.roadCoordinates || baseGeometry;
    const offsets = [[0.0003, 0], [-0.0003, 0], [0, 0.0003], [0, -0.0003], [0.0005, 0.0003], [-0.0005, -0.0003], [0.0007, 0], [-0.0007, 0], [0, 0.0007], [0, -0.0007]];
    const sampleStep = Math.max(1, Math.floor(coordinates.length / 36));
    const sampleIndices = Array.from({ length: Math.ceil((coordinates.length - 3) / sampleStep) }, (_, index) => 2 + index * sampleStep)
      .filter(index => index < coordinates.length - 1)
      .sort((a, b) => Math.hypot(coordinates[a][0] - 50.06, coordinates[a][1] - 19.94) - Math.hypot(coordinates[b][0] - 50.06, coordinates[b][1] - 19.94));
    for (const index of sampleIndices) {
      const [lat, lng] = coordinates[index];
      for (const [dLat, dLng] of offsets) {
        const point = { lat: lat + dLat, lng: lng + dLng };
        const anchor = snapRouteWaypointForCity('krakow', point, 'bus');
        if (!anchor.valid || baseWays.has(anchor.wayId)) continue;
        const waypoint = { ...anchor, afterStopIndex: 0, fromStopId: line.stops[0], toStopId: line.stops[1], sequence: 1 };
        const preview = routeLineDetails(line.stops, 'bus', city, null, 720, { routeWaypoints: [waypoint] });
        if (!preview.valid) continue;
        const geometry = preview.vehicleCoordinates?.length >= 2 ? preview.vehicleCoordinates : preview.coordinates;
        if (JSON.stringify(geometry) === JSON.stringify(baseGeometry)) continue;
        return { segment: 0, origin: [lat, lng], point: [point.lat, point.lng], wayId: anchor.wayId, expectedGeometry: geometry };
      }
    }
    throw new Error('No legal nearby alternate OSM road was found for the real campaign route.');
  });
  expect(target.expectedGeometry).not.toEqual(original.geometry);
  await expect(page.locator('#lineDetail [data-action="route-edit-toggle"]')).toBeVisible();
  await page.locator('#lineDetail [data-action="route-edit-toggle"]').click();
  await expect(page.locator('#lineDetail [data-action="route-edit-toggle"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.routeEditLineId)).toBe(line.id);
  const drag = await page.evaluate(async ({ origin, point }) => {
    const adapter = window.__urbanflowAtlasVector;
    const map = adapter.map;
    map.jumpTo({ center: [point[1], point[0]], zoom: 17, pitch: 0, bearing: 0 });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const feature = adapter.pendingTransit.features.find(item => item.properties.featureType === 'line-segment' && item.properties.routeSegmentIndex === 0);
    if (!feature) throw new Error(`No live route-segment feature was published: ${adapter.pendingTransit.features.filter(item => item.properties.featureType === 'line-segment').length}`);
    let closest = feature.geometry.coordinates[0], closestDistance = Infinity;
    for (const coordinate of feature.geometry.coordinates) {
      const distance = Math.hypot((coordinate[0] - origin[1]) * Math.cos(origin[0] * Math.PI / 180), coordinate[1] - origin[0]);
      if (distance < closestDistance) { closest = coordinate; closestDistance = distance; }
    }
    const projected = map.project(closest);
    const hits = map.queryRenderedFeatures([[projected.x - 12, projected.y - 12], [projected.x + 12, projected.y + 12]], { layers: ['urbanflow-editable-segments'] });
    const bounds = map.getCanvas().getBoundingClientRect();
    const target = map.project([point[1], point[0]]);
    return { hits: hits.map(item => item.properties.routeSegmentIndex), closestDistance, layerVisibility: map.getLayoutProperty('urbanflow-editable-segments', 'visibility'),
      segmentFeaturePoints: feature.geometry.coordinates.length,
      selected: feature.properties.selected,
      start: { x: bounds.left + projected.x, y: bounds.top + projected.y },
      end: { x: bounds.left + target.x, y: bounds.top + target.y } };
  }, target);
  expect(drag.hits, JSON.stringify(drag)).toContain(0);
  await page.mouse.move(drag.start.x, drag.start.y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) {
    const ratio = step / 8;
    await page.mouse.move(drag.start.x + (drag.end.x - drag.start.x) * ratio, drag.start.y + (drag.end.y - drag.start.y) * ratio);
  }
  await page.mouse.up();
  await expect(page.locator('#lineDetail [data-route-waypoint-list]')).toContainText(`Droga OSM ${target.wayId}`);
  await expect(page.locator('#createLineButton')).toBeEnabled();
  const beforeCommit = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state);
  expect(beforeCommit.budget).toBe(original.budget);
  expect(beforeCommit.lines[0].routeWaypoints).toBeUndefined();
  expect(beforeCommit.lines[0].routeGeometry).toEqual(original.geometry);
  await page.screenshot({ path: join(artifactDir, 'route-waypoint-preview-desktop.png'), animations: 'disabled' });

  await page.locator('#createLineButton').click();
  const committed = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state);
  expect(committed.lines[0].routeWaypoints).toHaveLength(1);
  expect(committed.lines[0].routeWaypoints[0].wayId).toBe(target.wayId);
  expect(committed.lines[0].routeGeometry).not.toEqual(original.geometry);
  expect(committed.budget).toBeLessThan(original.budget);
  const approvedGeometry = committed.lines[0].routeGeometry;
  await page.screenshot({ path: join(artifactDir, 'route-waypoint-committed-desktop.png'), animations: 'disabled' });

  await page.reload({ waitUntil: 'load' });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines[0].routeWaypoints?.length)).toBe(1);
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines[0]);
  expect(restored.routeGeometry).toEqual(approvedGeometry);
  expect(restored.routeWaypoints[0].wayId).toBe(target.wayId);
  await page.locator('#atlasViewNav [data-action="atlas-view"][data-view="transport"]').click();
  await page.locator('#atlasRendererToggle').click();
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.loaded, null, { timeout: 60000 });
  await expect.poll(() => page.evaluate(lineId => window.__urbanflowAtlasVector?.pendingTransit.features.some(feature => feature.id === `line:${lineId}`), restored.id)).toBe(true);
  const restoredVector = await page.evaluate(id => {
    const adapter = window.__urbanflowAtlasVector;
    const record = adapter?.gameMap?.lines?.get?.(id);
    return {
      published: adapter?.pendingTransit.features.find(feature => feature.id === `line:${id}`)?.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      recordGeometry: record?.geometry?.coordinates,
      routeGeometry: record?.line?.routeGeometry,
      coordinates: record?.line?.coordinates
    };
  }, restored.id);
  expect(restoredVector.published).toEqual(approvedGeometry);
  await page.screenshot({ path: join(artifactDir, 'route-waypoint-restored-desktop.png'), animations: 'disabled' });
  expect(errors).toEqual([]);
});
