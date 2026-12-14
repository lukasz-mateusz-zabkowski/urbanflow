import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const output = join(process.cwd(), 'artifacts', 'alpha-2.10.5-unified-vector-gameplay');
const baseUrl = `http://127.0.0.1:${process.env.UF_TEST_PORT || '3140'}`;
const fixtureTile = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e9eee4"/></svg>';

test('renderer demonstration fixture draws synthetic features without claiming gameplay proof', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  // Do not stub Math.random globally: MapLibre uses it for worker/request IDs.
  await page.addInitScript(() => localStorage.clear());
  const errors = [];
  page.on('pageerror', error => errors.push(`${error.message}\n${error.stack || ''}`));
  page.on('console', message => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: fixtureTile }));
  await page.goto(`${baseUrl}/?atlasRenderer=dev`, { waitUntil: 'load' });
  await page.locator('#startKrakow').click();
  await page.locator('#pauseButton').click();
  await expect(page.locator('#atlasRendererDevTools')).toBeVisible();
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state);
  const pmtilesRange = page.waitForResponse(item => item.url().includes('krakow-shortbread.pmtiles') && item.status() === 206);
  await page.locator('#atlasRendererToggle').click();
  await pmtilesRange;
  await expect.poll(() => page.locator('#atlasVectorMap').evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThan(300);
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.loaded, null, { timeout: 15000 });
  await expect.poll(async () => page.evaluate(() => window.__urbanflowAtlasVector?.map?.queryRenderedFeatures()?.filter(feature => feature.source === 'osm').length || 0)).toBeGreaterThan(0);
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.9372, 50.0614], zoom: 14 }));
  await expect.poll(async () => page.evaluate(() => window.__urbanflowAtlasVector?.map?.queryRenderedFeatures()?.filter(feature => feature.source === 'osm').length || 0)).toBeGreaterThan(0);
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: join(output, 'atlas-vector-desktop-1366x768.png'), animations: 'disabled' });
  await page.evaluate(() => window.__urbanflowAtlasVector.updateTransit({
    lines: [{ id: 'visual-proof', type: 'bus', color: '#ed775f', selected: true, coordinates: [[50.0605, 19.9340], [50.0614, 19.9372], [50.0624, 19.9400]] }],
    stops: [{ id: 'proof-a', lineId: 'visual-proof', position: [50.0605, 19.9340], color: '#ed775f' }, { id: 'proof-b', lineId: 'visual-proof', position: [50.0624, 19.9400], color: '#ed775f' }],
    vehicles: [{ id: 'proof-vehicle', lineId: 'visual-proof', position: [50.0614, 19.9372], color: '#ed775f' }]
  }));
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.pendingTransit.features.some(feature => feature.properties.id === 'visual-proof'))).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.map?.queryRenderedFeatures({ layers: ['urbanflow-transit-routes'] })
    .some(feature => feature.properties.id === 'visual-proof') || false)).toBe(true);
  await page.screenshot({ path: join(output, 'atlas-vector-transit-overlay-desktop-1366x768.png'), animations: 'disabled' });
  await expect(page.locator('.map-wrap')).toHaveClass(/is-vector-preview/);
  await expect(page.locator('.atlas-vector-map canvas')).toBeVisible();
  await expect(page.locator('#atlasRendererToggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#atlasRendererStatus')).toContainText('OSM lokalnie');

  const afterEnable = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state);
  expect(afterEnable).toEqual(before);
  await page.locator('#atlasRendererToggle').click();
  await expect(page.locator('#map')).toBeVisible();
  await expect(page.locator('#atlasRendererToggle')).toHaveAttribute('aria-pressed', 'false');
  const afterDisable = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state);
  expect(afterDisable).toEqual(before);
  expect(errors).toEqual([]);
  await page.screenshot({ path: join(output, 'leaflet-desktop-after-fallback-1366x768.png'), animations: 'disabled' });
});

test('real Krakow campaign builds and runs a player-selected bus line in Atlas Vector', async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => localStorage.clear());
  const errors = [];
  const pmtilesStatuses = [];
  page.on('pageerror', error => errors.push(`${error.message}\n${error.stack || ''}`));
  page.on('console', message => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  page.on('response', response => { if (response.url().includes('krakow-shortbread.pmtiles')) pmtilesStatuses.push(response.status()); });
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: fixtureTile }));
  await page.goto(`${baseUrl}/?atlasRenderer=dev`, { waitUntil: 'load' });
  await page.locator('#startKrakow').click();
  await expect(page.locator('#map.leaflet-container')).toBeVisible();
  await page.locator('#map .node-icon').first().click();
  await page.locator('#clearSelectionButton').click();
  const routeChoice = page.locator('#routeOptions [data-route]').first();
  await expect(routeChoice).toBeVisible();
  await routeChoice.click();
  await expect(page.locator('#lineDecisionSummary')).toBeVisible();
  await expect(page.locator('#createLineButton')).toBeEnabled();

  const initialSave = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')));
  const selectedStopIds = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.selectedNodes);
  const budgetBeforeBuild = initialSave.state.budget;
  if (!(await page.locator('#trafficStatus').innerText()).includes('Pauza')) await page.locator('#pauseButton').click();
  await page.locator('#createLineButton').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines.length)).toBe(1);
  const built = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')));
  const campaignLine = built.state.lines[0];
  expect(campaignLine.stops).toEqual(selectedStopIds);
  expect(built.state.budget).toBeLessThan(budgetBeforeBuild);

  // The vector preview intentionally belongs to the city/network workspace;
  // leave the normal planning workspace after committing the line.
  await page.locator('#atlasViewNav [data-action="atlas-view"][data-view="transport"]').click();
  await page.locator('#atlasRendererToggle').click();
  await expect(page.locator('#atlasVectorMap canvas')).toBeVisible();
  const rendererControlStyle = await page.locator('#atlasRendererToggle').evaluate(element => ({
    background: getComputedStyle(element).backgroundColor,
    color: getComputedStyle(element).color
  }));
  expect(rendererControlStyle).toEqual({ background: 'rgb(229, 199, 111)', color: 'rgb(18, 61, 56)' });
  const cityChrome = await page.evaluate(() => ({
    rootClass: document.documentElement.classList.contains('atlas-city-vector-mode'),
    statusbar: getComputedStyle(document.querySelector('.statusbar')).backgroundColor,
    panel: getComputedStyle(document.querySelector('.build-panel')).backgroundColor
  }));
  expect(cityChrome).toEqual({ rootClass: true, statusbar: 'rgb(16, 51, 49)', panel: 'rgb(16, 51, 49)' });
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.loaded && window.__urbanflowAtlasVector?.landmarkImagesReady, null, { timeout: 60000 });
  const rendererDiagnostics = await page.evaluate(() => {
    const adapter = window.__urbanflowAtlasVector;
    return { loaded: adapter?.loaded, disposed: adapter?.disposed, error: adapter?.lastError?.message || null,
      pmtilesRequests: performance.getEntriesByType('resource').filter(entry => entry.name.includes('krakow-shortbread.pmtiles')).map(entry => entry.name),
      mapExists: Boolean(adapter?.map), imageReady: adapter?.landmarkImagesReady };
  });
  await expect.poll(() => pmtilesStatuses.includes(206)).toBe(true);
  const landmarkDiagnostics = await page.evaluate(() => ({ ready: window.__urbanflowAtlasVector?.landmarkImagesReady,
    loading: window.__urbanflowAtlasVector?.landmarkImagesLoading, error: window.__urbanflowAtlasVector?.lastError?.message || null }));
  expect(landmarkDiagnostics, JSON.stringify(landmarkDiagnostics)).toMatchObject({ ready: true });
  const registeredLandmarks = await page.evaluate(() => window.__urbanflowAtlasVector.fullStyle.sources['atlas-landmarks'].data.features.map(feature => feature.id));
  expect(registeredLandmarks).toEqual(['wawel', 'sukiennice', 'st-marys', 'main-market-ensemble']);
  for (const assetId of ['atlas-landmark-wawel', 'atlas-landmark-sukiennice', 'atlas-landmark-st-marys', 'atlas-landmark-main-market']) {
    expect(await page.evaluate(id => window.__urbanflowAtlasVector.map.hasImage(id), assetId)).toBe(true);
  }
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.map?.getLayer('osm-land-canopy')?.id || '')).toBe('osm-land-canopy');
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.pendingTransit.features.some(feature => feature.properties.featureType === 'line'))).toBe(true);

  const realFeature = await page.evaluate(lineId => {
    const adapter = window.__urbanflowAtlasVector;
    const line = JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines.find(item => item.id === lineId);
    const feature = adapter.pendingTransit.features.find(item => item.id === `line:${lineId}`);
    const stateCoordinates = line.routeGeometry.map(([lat, lng]) => [lng, lat]);
    return { line, feature, stateCoordinates, vehicles: adapter.pendingTransit.features.filter(item => item.properties.featureType === 'vehicle') };
  }, campaignLine.id);
  expect(realFeature.feature).toBeTruthy();
  expect(realFeature.feature.properties.id).toBe(campaignLine.id);
  expect(realFeature.feature.geometry.coordinates).toEqual(realFeature.stateCoordinates);
  expect(realFeature.feature.geometry.coordinates.length).toBeGreaterThan(2);
  expect(realFeature.feature.properties.selected).toBe(true);
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.9372, 50.0614], zoom: 15.4, pitch: 36, bearing: -8 }));
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.visibleBuildingCount || 0)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector.map.queryRenderedFeatures({ layers: ['osm-land-canopy'] }).length)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector.map.queryRenderedFeatures({ layers: ['atlas-buildings-ground'] }).length)).toBeGreaterThan(0);
  const cityDataEvidence = await page.evaluate(() => ({
    greenSpaceFeatures: window.__urbanflowAtlasVector.map.queryRenderedFeatures({ layers: ['osm-land-canopy'] }).length,
    illustrativeBuildings: window.__urbanflowAtlasVector.map.queryRenderedFeatures({ layers: ['atlas-buildings-ground'] }).length,
    buildingRefreshStats: window.__urbanflowAtlasVector.buildingRefreshStats
  }));
  expect(cityDataEvidence.greenSpaceFeatures).toBeGreaterThan(0);
  expect(cityDataEvidence.illustrativeBuildings).toBeGreaterThan(0);

  const elapsedBeforeMovement = await page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.elapsedMinutes);
  await page.locator('#pauseButton').click();
  await page.locator('#speedButton').click();
  await page.locator('#speedButton').click();
  await page.waitForFunction(({ elapsedMinutes, lineId }) => {
    const save = JSON.parse(localStorage.getItem('urbanflow.krakow.v2'));
    const adapter = window.__urbanflowAtlasVector;
    return save?.state?.elapsedMinutes > elapsedMinutes && [...(adapter?.vehicleMarkers?.keys() || [])].some(id => id.startsWith(`${lineId}:`));
  }, { elapsedMinutes: elapsedBeforeMovement, lineId: campaignLine.id }, { timeout: 30000 });
  const firstMovingSnapshot = await page.evaluate(() => ({
    elapsedMinutes: JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.elapsedMinutes,
    marker: [...window.__urbanflowAtlasVector.vehicleMarkers.entries()].map(([id, entry]) => ({ id, position: entry.marker.getLngLat().toArray() }))[0]
  }));
  expect(firstMovingSnapshot.marker).toBeTruthy();
  await page.waitForFunction(({ elapsedMinutes, markerId, position }) => {
    const save = JSON.parse(localStorage.getItem('urbanflow.krakow.v2'));
    const entry = window.__urbanflowAtlasVector?.vehicleMarkers.get(markerId);
    if (!entry || !(save?.state?.elapsedMinutes > elapsedMinutes)) return false;
    const next = entry.marker.getLngLat().toArray();
    return Math.hypot(next[0] - position[0], next[1] - position[1]) > 1e-7;
  }, { elapsedMinutes: firstMovingSnapshot.elapsedMinutes, markerId: firstMovingSnapshot.marker.id,
    position: firstMovingSnapshot.marker.position }, { timeout: 30000 });
  const liveEvidence = await page.evaluate(lineId => {
    const save = JSON.parse(localStorage.getItem('urbanflow.krakow.v2'));
    const adapter = window.__urbanflowAtlasVector;
    const route = adapter.pendingTransit.features.find(feature => feature.properties.featureType === 'line' && feature.properties.id === lineId)?.geometry.coordinates || [];
    const routeDistanceMeters = position => {
      const [lng, lat] = position;
      const xScale = 111320 * Math.cos(lat * Math.PI / 180), yScale = 111320;
      let minimum = Infinity;
      for (let index = 1; index < route.length; index++) {
        const [ax, ay] = route[index - 1], [bx, by] = route[index];
        const px = (lng - ax) * xScale, py = (lat - ay) * yScale;
        const dx = (bx - ax) * xScale, dy = (by - ay) * yScale;
        const lengthSquared = dx * dx + dy * dy;
        const t = lengthSquared ? Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSquared)) : 0;
        minimum = Math.min(minimum, Math.hypot(px - dx * t, py - dy * t));
      }
      return minimum;
    };
    return {
      elapsedMinutes: save.state.elapsedMinutes,
      line: save.state.lines.find(item => item.id === lineId),
      vehicleFeatures: adapter.pendingTransit.features.filter(feature => feature.properties.featureType === 'vehicle' && feature.properties.lineId === lineId),
      routeFeatures: adapter.pendingTransit.features.filter(feature => feature.properties.featureType === 'line' && feature.properties.id === lineId),
      vehicleMarkers: [...adapter.vehicleMarkers.entries()].map(([id, entry]) => ({
        id,
        position: entry.marker.getLngLat().toArray(),
        distanceToRouteMeters: routeDistanceMeters(entry.marker.getLngLat().toArray()),
        box: (() => { const rect = entry.element.getBoundingClientRect(); return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }; })(),
        display: getComputedStyle(entry.element).display,
        bodyColor: getComputedStyle(entry.element.querySelector('.atlas-vector-vehicle__body')).backgroundColor
      }))
    };
  }, campaignLine.id);
  expect(liveEvidence.elapsedMinutes).toBeGreaterThan(0);
  expect(liveEvidence.line.id).toBe(campaignLine.id);
  expect(liveEvidence.vehicleFeatures.length).toBeGreaterThan(0);
  expect(liveEvidence.vehicleFeatures.every(feature => feature.id.startsWith(`vehicle:${campaignLine.id}:`))).toBe(true);
  expect(liveEvidence.routeFeatures).toHaveLength(1);
  expect(liveEvidence.vehicleMarkers.length).toBeGreaterThan(0);
  for (const marker of liveEvidence.vehicleMarkers) {
    expect(marker.position).toHaveLength(2);
    // GeoJSON vehicle features refresh on a throttled snapshot cadence; DOM markers
    // interpolate each frame. Verify geography against the actual route, not a stale sample.
    expect(marker.distanceToRouteMeters).toBeLessThan(30);
    expect(marker.box.width).toBeGreaterThan(0);
    expect(marker.box.height).toBeGreaterThan(0);
    expect(marker.display).not.toBe('none');
  }
  await expect(page.locator('.atlas-vector-vehicle').first()).toBeVisible();
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.evaluate(() => window.__urbanflowAtlasVector.resize());
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.9372, 50.0614], zoom: 14.5, pitch: 32, bearing: -8 }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(output, 'actual-atlas-city-overview-1672x941.png'), animations: 'disabled' });
  const performanceEvidence = await page.evaluate(async () => {
    const startedAt = performance.now();
    const intervals = [];
    let previousFrame = 0;
    await new Promise(resolve => {
      const sample = now => {
        if (previousFrame) intervals.push(now - previousFrame);
        previousFrame = now;
        if (now - startedAt < 1200) requestAnimationFrame(sample);
        else resolve();
      };
      requestAnimationFrame(sample);
    });
    const sorted = [...intervals].sort((a, b) => a - b);
    return {
      sampleWindowMs: Math.round(performance.now() - startedAt),
      renderedFrames: intervals.length,
      frameIntervalMedianMs: sorted.length ? Number(sorted[Math.floor(sorted.length * 0.5)].toFixed(2)) : null,
      frameIntervalP95Ms: sorted.length ? Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(2)) : null,
      browserHeapUsedMb: performance.memory ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(1)) : null
    };
  });
  if (!(await page.locator('#trafficStatus').innerText()).includes('Pauza')) await page.locator('#pauseButton').click();
  await page.evaluate(() => {
    const adapter = window.__urbanflowAtlasVector;
    const entry = adapter.vehicleMarkers.values().next().value;
    adapter.map.jumpTo({ center: entry.marker.getLngLat().toArray(), zoom: 16.8, pitch: 42, bearing: -8 });
  });
  await page.waitForTimeout(500);
  const mapBox = await page.locator('#atlasVectorMap').boundingBox();
  const visibleVehicleMarker = await page.locator('.atlas-vector-vehicle').first().evaluate(element => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, display: getComputedStyle(element).display,
      bodyColor: getComputedStyle(element.querySelector('.atlas-vector-vehicle__body')).backgroundColor };
  });
  expect(visibleVehicleMarker.x).toBeGreaterThanOrEqual(mapBox.x);
  expect(visibleVehicleMarker.x).toBeLessThan(mapBox.x + mapBox.width);
  expect(visibleVehicleMarker.y).toBeGreaterThanOrEqual(mapBox.y);
  expect(visibleVehicleMarker.y).toBeLessThan(mapBox.y + mapBox.height);
  await mkdir(output, { recursive: true });
  await writeFile(join(output, 'actual-gameplay-proof.json'), JSON.stringify({
    campaign: 'Kraków (new campaign, normal UI)',
    lineId: campaignLine.id,
    selectedStopIds,
    routeCoordinateCount: realFeature.feature.geometry.coordinates.length,
    geometryMatchesSavedCampaign: true,
    selectedRouteMatchesLineInspector: true,
    localOsmCityData: cityDataEvidence,
    elapsedMinutes: liveEvidence.elapsedMinutes,
    performance: performanceEvidence,
    liveVehicleIds: liveEvidence.vehicleFeatures.map(feature => feature.id),
    vehicleMarkersFollowSavedRoute: liveEvidence.vehicleMarkers.every(marker => marker.distanceToRouteMeters < 30),
    maximumVehicleDistanceToRouteMeters: Math.max(...liveEvidence.vehicleMarkers.map(marker => marker.distanceToRouteMeters)),
    vehicleMarkerDisplay: visibleVehicleMarker
  }, null, 2));
  await page.screenshot({ path: join(output, 'actual-krakow-campaign-bus-atlas-vector-1366x768.png'), animations: 'disabled' });
  const lineRow = page.locator('#lineList .line-item').first();
  await lineRow.click();
  await expect(page.locator('#lineDetail')).toBeVisible();
  await page.locator('.build-panel').evaluate(element => { element.scrollTop = 0; });
  await expect(page.locator('#lineList .line-item.selected')).toHaveAttribute('data-line', campaignLine.id);
  await expect(page.locator('#lineDetail [data-action="edit-line"]')).toHaveAttribute('data-line', campaignLine.id);
  await expect(page.locator('#lineDetail .line-inspector-hero')).toBeVisible();
  await expect(page.locator('#lineDetail [data-detail="transport-type"]')).toHaveText('AUTOBUS');
  await expect(page.locator('#lineDetail [data-detail="route-stops"] li')).toHaveCount(campaignLine.stops.length);
  const selectedLineLayout = await page.evaluate(() => ({
    inspectorTop: document.querySelector('#lineDetail').getBoundingClientRect().top,
    listTop: document.querySelector('#lineList').getBoundingClientRect().top,
    panelWidth: document.querySelector('.build-panel').getBoundingClientRect().width,
    mapWidth: document.querySelector('#map').getBoundingClientRect().width,
    panelOpen: document.querySelector('#buildPanel').classList.contains('open'),
    inspectorSlot: document.querySelector('#lineDetail').parentElement.id
  }));
  expect(selectedLineLayout.inspectorTop).toBeLessThan(selectedLineLayout.listTop);
  expect(selectedLineLayout.panelWidth).toBeLessThanOrEqual(360);
  expect(selectedLineLayout.mapWidth).toBeGreaterThan(900);
  expect(selectedLineLayout.panelOpen).toBe(true);
  expect(selectedLineLayout.inspectorSlot).toBe('atlasLineInspectorSlot');
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.evaluate(() => window.__urbanflowAtlasVector.resize());
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(output, 'actual-krakow-campaign-selected-line-1672x941.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.__urbanflowAtlasVector.resize());
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(output, 'actual-krakow-campaign-selected-line-mobile-390x844.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.evaluate(() => window.__urbanflowAtlasVector.resize());
  await page.screenshot({ path: join(output, 'actual-atlas-city-gameplay-1672x941.png'), animations: 'disabled' });
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.93738389, 50.06167806], zoom: 16.25, pitch: 32, bearing: -8 }));
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector.map.queryRenderedFeatures({ layers: ['atlas-landmark-illustrations'] }).map(feature => feature.properties.id))).toContain('sukiennice');
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector.map.queryRenderedFeatures({ layers: ['atlas-landmark-illustrations'] }).map(feature => feature.properties.id))).toContain('st-marys');
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(output, 'actual-sukiennice-main-market-1672x941.png'), animations: 'disabled' });
  await page.screenshot({ path: join(output, 'actual-st-marys-basilica-1672x941.png'), animations: 'disabled' });
  const wawelPoint = await page.evaluate(() => {
    const adapter = window.__urbanflowAtlasVector;
    adapter.map.jumpTo({ center: [19.93470311164856, 50.0537944561995], zoom: 16.1, pitch: 28, bearing: -8 });
    const projected = adapter.map.project([19.93470311164856, 50.0537944561995]);
    return [projected.x, projected.y];
  });
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.map?.isMoving() === false);
  await expect.poll(() => page.evaluate(point => window.__urbanflowAtlasVector.map.queryRenderedFeatures(point, { layers: ['atlas-landmark-illustrations'] }).map(feature => feature.properties.id), wawelPoint)).toContain('wawel');
  const vectorCanvasRect = await page.locator('#atlasVectorMap canvas').boundingBox();
  await page.mouse.click(vectorCanvasRect.x + wawelPoint[0], vectorCanvasRect.y + wawelPoint[1]);
  await expect(page.locator('.atlas-landmark-inspector')).toContainText('Wawel');
  await page.screenshot({ path: join(output, 'actual-wawel-inspector-1672x941.png'), animations: 'disabled' });
  await page.locator('.atlas-landmark-inspector__close').click();
  await page.evaluate(lineId => {
    const adapter = window.__urbanflowAtlasVector;
    const line = JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines.find(item => item.id === lineId);
    const point = line.routeGeometry[Math.floor(line.routeGeometry.length / 2)];
    adapter.map.jumpTo({ center: [point[1], point[0]], zoom: 16.2, pitch: 42, bearing: -8 });
  }, campaignLine.id);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: join(output, 'actual-krakow-campaign-route-detail-1672x941.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.__urbanflowAtlasVector.resize());
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(output, 'actual-krakow-campaign-bus-atlas-vector-mobile-390x844.png'), animations: 'disabled' });
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.9347031, 50.0537945], zoom: 16 }));
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.map?.isMoving() === false);
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.visibleBuildingCount || 0)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.protectedMarkers?.size || 0)).toBe(1);
  const wawelLabels = await page.locator('.atlas-protected-anchor__label,.atlas-osm-heritage-label .atlas-osm-label-name').allTextContents();
  expect(wawelLabels.filter(label => label.trim() === 'Zamek Wawel')).toHaveLength(0);
  await expect(page.locator('.atlas-protected-anchor[data-osm-kind="quarter"] .atlas-protected-anchor__mark')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector.map.queryRenderedFeatures({ layers: ['atlas-landmark-illustrations'] }).map(feature => feature.properties.id))).toContain('wawel');
  await page.screenshot({ path: join(output, 'actual-krakow-wawel-old-town-390x844.png'), animations: 'disabled' });
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.9372, 50.0614], zoom: 15.4, pitch: 30, bearing: -8 }));
  await page.waitForTimeout(700);
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector.visibleBuildingCount || 0)).toBeGreaterThan(0);
  await page.screenshot({ path: join(output, 'actual-krakow-green-river-city-390x844.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.evaluate(() => window.__urbanflowAtlasVector.resize());
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(output, 'actual-krakow-green-river-city-1672x941.png'), animations: 'disabled' });
  const cityProof = await page.evaluate(() => ({
    visibleOsmBuildingFootprints: window.__urbanflowAtlasVector.visibleBuildingCount,
    protectedReferenceAnchors: window.__urbanflowAtlasVector.protectedMarkers.size,
    camera: { center: window.__urbanflowAtlasVector.map.getCenter().toArray(), zoom: window.__urbanflowAtlasVector.map.getZoom(), pitch: window.__urbanflowAtlasVector.map.getPitch() }
  }));
  expect(cityProof.visibleOsmBuildingFootprints).toBeGreaterThan(0);
  await writeFile(join(output, 'actual-city-map-proof.json'), JSON.stringify(cityProof, null, 2));
  expect(errors).toEqual([]);
});

test('Atlas Vector stays active across all five workspaces and Regional without changing campaign state', async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#atlasRendererDevTools')).toBeHidden();
  await page.locator('#startKrakow').click();
  await page.locator('#map .node-icon').first().click();
  await page.locator('#clearSelectionButton').click();
  await page.locator('#routeOptions [data-route]').first().click();
  if (!(await page.locator('#trafficStatus').innerText()).includes('Pauza')) await page.locator('#pauseButton').click();
  await page.locator('#createLineButton').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines.length)).toBe(1);
  await expect(page.locator('#atlasRendererDevTools')).toBeVisible();
  await expect(page.locator('#atlasRendererToggle')).toHaveAttribute('aria-pressed', 'false');
  const pmtilesRange = page.waitForResponse(item => item.url().includes('krakow-shortbread.pmtiles') && item.status() === 206);
  await page.locator('#atlasRendererToggle').click();
  await pmtilesRange;
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.loaded, null, { timeout: 20000 });
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.9347, 50.0538], zoom: 14.5, pitch: 0, bearing: 0 }));
  const before = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state));
  const resizerAlignment = await page.evaluate(() => {
    const handle = document.querySelector('#panelResizer').getBoundingClientRect();
    const panel = document.querySelector('#buildPanel').getBoundingClientRect();
    return Math.abs(handle.left + handle.width / 2 - panel.left);
  });
  expect(resizerAlignment).toBeLessThanOrEqual(2);
  for (const workspace of ['transport', 'planning', 'passengers', 'development', 'operations']) {
    await page.locator(`#atlasViewNav [data-action="atlas-view"][data-view="${workspace}"]`).click();
    await expect(page.locator('#atlasRendererDevTools')).toBeVisible();
    await expect(page.locator('#atlasVectorMap canvas')).toBeVisible();
    await expect(page.locator('#atlasRendererToggle')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.workspace)).toBe(workspace);
    if (workspace === 'passengers' || workspace === 'development' || workspace === 'operations') {
      await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.lastAnalyticsFeatures?.length || 0)).toBeGreaterThan(0);
    }
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: join(output, `atlas-vector-${workspace}-1366x768.png`), animations: 'disabled' });
  }
  await page.locator('#atlasThemeSelect').selectOption('midnight');
  await expect(page.locator('html')).toHaveAttribute('data-atlas-theme', 'midnight');
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.theme)).toBe('midnight');
  await expect.poll(() => page.evaluate(() => JSON.stringify(window.__urbanflowAtlasVector?.map?.getPaintProperty('osm-land', 'fill-color')))).toContain('#1b3432');
  expect(await page.evaluate(() => window.__urbanflowAtlasVector.fullStyle.metadata['urbanflow:theme'])).toBe('midnight');
  expect(await page.evaluate(() => window.__urbanflowAtlasVector.map.getPaintProperty('osm-water', 'fill-color'))).toBe('#145c62');
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(output, 'atlas-vector-midnight-1366x768.png'), animations: 'disabled' });
  await page.locator('#atlasThemeSelect').selectOption('city');
  await page.locator('#panelCollapseButton').click();
  await expect(page.locator('#playfield')).toHaveClass(/panel-collapsed/);
  await expect(page.locator('#panelResizer')).toBeHidden();
  await expect(page.locator('#panelExpandButton')).toBeVisible();
  await expect(page.locator('#atlasVectorMap canvas')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1366);
  await page.screenshot({ path: join(output, 'atlas-vector-panel-collapsed-1366x768.png'), animations: 'disabled' });
  await page.locator('#panelExpandButton').click();
  await expect(page.locator('#playfield')).not.toHaveClass(/panel-collapsed/);
  await page.locator('#atlasPerspectiveSelect').selectOption('regional');
  await expect(page.locator('#atlasVectorMap canvas')).toBeVisible();
  await expect(page.locator('#atlasRendererToggle')).toHaveAttribute('aria-pressed', 'true');
  const after = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state));
  expect(after).toBe(before);
});

test('Atlas City left rail synchronizes the five real workspaces and returns to Leaflet cleanly', async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
  await page.locator('#startKrakow').click();
  await page.locator('#pauseButton').click();
  const pmtilesRange = page.waitForResponse(item => item.url().includes('krakow-shortbread.pmtiles') && item.status() === 206);
  await page.locator('#atlasRendererToggle').click();
  await pmtilesRange;
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.loaded, null, { timeout: 20000 });
  const rail = page.locator('#atlasCityToolRail');
  await expect(rail).toBeVisible();
  await expect(rail.locator('button')).toHaveCount(5);
  await expect(rail.locator('[data-view="transport"]')).toHaveAttribute('aria-pressed', 'true');
  await rail.locator('[data-view="development"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-atlas-view', 'development');
  await expect(rail.locator('[data-view="development"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#atlasViewNav [data-view="development"]')).toHaveAttribute('aria-pressed', 'true');
  const atlasChrome = await page.evaluate(() => ({
    workspaceIconFill: getComputedStyle(document.querySelector('#atlasViewNav svg')).fill,
    placeProfileBackground: getComputedStyle(document.querySelector('#placeProfile')).backgroundColor,
    evolutionCardBackground: getComputedStyle(document.querySelector('.city-evolution-week')).backgroundColor,
    analyticsBackground: getComputedStyle(document.querySelector('.analytics-section')).backgroundColor,
    diagnosticsBackground: getComputedStyle(document.querySelector('.diagnostic-grid > div')).backgroundColor
  }));
  expect(atlasChrome).toEqual({ workspaceIconFill: 'none', placeProfileBackground: 'rgb(20, 60, 58)', evolutionCardBackground: 'rgb(23, 63, 61)', analyticsBackground: 'rgb(20, 60, 58)', diagnosticsBackground: 'rgb(20, 60, 58)' });
  await page.screenshot({ path: join(output, 'atlas-city-workspace-rail-1366x768.png'), animations: 'disabled' });
  await page.locator('#atlasRendererToggle').click();
  await expect(rail).toBeHidden();
  await expect(page.locator('#map')).toBeVisible();
});

test.describe('mobile touch viewport', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } });

  test('loads viewport data, keeps controls usable, and safely falls back on WebGL context loss', async ({ page }) => {
    await page.addInitScript(() => localStorage.clear());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: fixtureTile }));
    await page.goto(`${baseUrl}/?atlasRenderer=dev`, { waitUntil: 'load' });
    await page.locator('#startKrakow').tap();
    await page.locator('#pauseButton').tap();
    const response = page.waitForResponse(item => item.url().includes('krakow-shortbread.pmtiles') && item.status() === 206);
    await page.locator('#atlasRendererToggle').tap();
    await response;
    await expect(page.locator('.atlas-vector-map canvas')).toBeVisible();
    await expect.poll(() => page.locator('.statusbar .budget-mobile').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(20, 60, 58)');
    await expect.poll(async () => page.evaluate(() => window.__urbanflowAtlasVector?.map?.queryRenderedFeatures()?.filter(feature => feature.source === 'osm').length || 0)).toBeGreaterThan(0);
    await expect.poll(async () => page.evaluate(() => window.__urbanflowAtlasVector?.map?.queryRenderedFeatures()?.length || 0)).toBeGreaterThan(0);
    await expect(page.locator('body')).not.toHaveCSS('overflow-x', 'scroll');
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: join(output, 'atlas-vector-mobile-360x800.png'), animations: 'disabled' });
    await page.locator('.atlas-vector-map canvas').dispatchEvent('webglcontextlost', { bubbles: true, cancelable: true });
    await expect(page.locator('.map-wrap')).not.toHaveClass(/is-vector-preview/);
    await expect(page.locator('#atlasRendererToggle')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#atlasRendererStatus')).toContainText('Przywrócono Leaflet');
    expect(errors).toEqual([]);
  });
});
