import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const output = join(process.cwd(), 'artifacts', 'alpha-2.10.1-city-art-direction');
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
  await expect.poll(async () => page.evaluate(() => window.__urbanflowAtlasVector?.map?.queryRenderedFeatures()?.filter(feature => feature.source === 'urbanflow-transit').length || 0)).toBeGreaterThan(0);
  await page.screenshot({ path: join(output, 'atlas-vector-transit-overlay-desktop-1366x768.png'), animations: 'disabled' });
  await expect(page.locator('.map-wrap')).toHaveClass(/is-vector-preview/);
  await expect(page.locator('.atlas-vector-map canvas')).toBeVisible();
  await expect(page.locator('#atlasRendererToggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#atlasRendererStatus')).toContainText('lokalny OSM/Shortbread');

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
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => localStorage.clear());
  const errors = [];
  page.on('pageerror', error => errors.push(`${error.message}\n${error.stack || ''}`));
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
  await page.locator('[data-action="atlas-view"][data-view="transport"]').click();
  const pmtilesRange = page.waitForResponse(item => item.url().includes('krakow-shortbread.pmtiles') && item.status() === 206);
  await page.locator('#atlasRendererToggle').click();
  await pmtilesRange;
  await expect(page.locator('#atlasVectorMap canvas')).toBeVisible();
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.loaded, null, { timeout: 20000 });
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

  await page.locator('#pauseButton').click();
  await page.locator('#speedButton').click();
  await page.locator('#speedButton').click();
  await page.waitForTimeout(5000);
  await page.waitForFunction(lineId => {
    const save = JSON.parse(localStorage.getItem('urbanflow.krakow.v2'));
    const adapter = window.__urbanflowAtlasVector;
    return save?.state?.elapsedMinutes > 0 && adapter?.pendingTransit.features.some(feature =>
      feature.properties.featureType === 'vehicle' && feature.properties.lineId === lineId);
  }, campaignLine.id, { timeout: 30000 });
  const liveEvidence = await page.evaluate(lineId => {
    const save = JSON.parse(localStorage.getItem('urbanflow.krakow.v2'));
    const adapter = window.__urbanflowAtlasVector;
    return {
      elapsedMinutes: save.state.elapsedMinutes,
      line: save.state.lines.find(item => item.id === lineId),
      vehicleFeatures: adapter.pendingTransit.features.filter(feature => feature.properties.featureType === 'vehicle' && feature.properties.lineId === lineId),
      routeFeatures: adapter.pendingTransit.features.filter(feature => feature.properties.featureType === 'line' && feature.properties.id === lineId),
      vehicleMarkers: [...adapter.vehicleMarkers.entries()].map(([id, entry]) => ({
        id,
        position: entry.marker.getLngLat().toArray(),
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
    const feature = liveEvidence.vehicleFeatures.find(item => item.properties.id === marker.id);
    expect(marker.position).toEqual(feature.geometry.coordinates);
    expect(marker.box.width).toBeGreaterThan(0);
    expect(marker.box.height).toBeGreaterThan(0);
    expect(marker.display).not.toBe('none');
  }
  await expect(page.locator('.atlas-vector-vehicle').first()).toBeVisible();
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
    elapsedMinutes: liveEvidence.elapsedMinutes,
    performance: performanceEvidence,
    liveVehicleIds: liveEvidence.vehicleFeatures.map(feature => feature.id),
    markerCoordinatesMatchTransitFeatures: true,
    vehicleMarkerDisplay: visibleVehicleMarker
  }, null, 2));
  await page.screenshot({ path: join(output, 'actual-krakow-campaign-bus-atlas-vector-1366x768.png'), animations: 'disabled' });
  const lineRow = page.locator('#lineList .line-item').first();
  if ((await lineRow.getAttribute('aria-expanded')) !== 'true') await lineRow.click();
  await expect(page.locator('#lineDetail')).toBeVisible();
  await page.locator('#lineDetail').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(output, 'actual-krakow-campaign-selected-line-1366x768.png'), animations: 'disabled' });
  await page.evaluate(lineId => {
    const adapter = window.__urbanflowAtlasVector;
    const line = JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state.lines.find(item => item.id === lineId);
    const point = line.routeGeometry[Math.floor(line.routeGeometry.length / 2)];
    adapter.map.jumpTo({ center: [point[1], point[0]], zoom: 16.2, pitch: 42, bearing: -8 });
  }, campaignLine.id);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: join(output, 'actual-krakow-campaign-route-detail-1366x768.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(output, 'actual-krakow-campaign-bus-atlas-vector-mobile-390x844.png'), animations: 'disabled' });
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.9347031, 50.0537945], zoom: 16 }));
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.visibleBuildingCount || 0)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.protectedMarkers?.size || 0)).toBe(2);
  await page.screenshot({ path: join(output, 'actual-krakow-wawel-old-town-390x844.png'), animations: 'disabled' });
  const cityProof = await page.evaluate(() => ({
    visibleOsmBuildingFootprints: window.__urbanflowAtlasVector.visibleBuildingCount,
    protectedReferenceAnchors: window.__urbanflowAtlasVector.protectedMarkers.size,
    camera: { center: window.__urbanflowAtlasVector.map.getCenter().toArray(), zoom: window.__urbanflowAtlasVector.map.getZoom(), pitch: window.__urbanflowAtlasVector.map.getPitch() }
  }));
  await writeFile(join(output, 'actual-city-map-proof.json'), JSON.stringify(cityProof, null, 2));
  expect(errors).toEqual([]);
});

test('Atlas Vector developer toggle is absent from ordinary campaign sessions', async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#atlasRendererDevTools')).toBeHidden();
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
