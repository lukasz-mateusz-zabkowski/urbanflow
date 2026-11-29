import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const output = join(process.cwd(), 'artifacts', 'alpha-2.10.0-maplibre-city');
const baseUrl = `http://127.0.0.1:${process.env.UF_TEST_PORT || '3140'}`;
const fixtureTile = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e9eee4"/></svg>';

test('Atlas Vector loads local OSM PMTiles in an active campaign and returns to Leaflet without campaign mutation', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  // Do not stub Math.random globally: MapLibre uses it for worker/request IDs.
  await page.addInitScript(() => localStorage.clear());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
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
