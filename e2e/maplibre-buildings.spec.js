import { test, expect } from '@playwright/test';

test('Atlas City reveals local OSM building geometry after navigating to the Wawel area', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('http://127.0.0.1:3140/?atlasRenderer=dev', { waitUntil: 'domcontentloaded' });
  await page.locator('#startKrakow').click();
  await page.locator('#atlasRendererToggle').click();
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.loaded, null, { timeout: 60000 });
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.93738389, 50.06167806], zoom: 16.25, pitch: 32, bearing: -8 }));
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.map?.isMoving() === false);
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.93470311164856, 50.0537944561995], zoom: 16.1, pitch: 28, bearing: -8 }));
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.map?.isMoving() === false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.__urbanflowAtlasVector.resize());
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__urbanflowAtlasVector.map.jumpTo({ center: [19.9347031, 50.0537945], zoom: 16 }));
  await page.waitForFunction(() => window.__urbanflowAtlasVector?.map?.isMoving() === false);
  await expect.poll(() => page.evaluate(() => window.__urbanflowAtlasVector?.visibleBuildingCount || 0), {
    timeout: 15000, message: 'the asynchronous building layer should finish processing the loaded local OSM features'
  }).toBeGreaterThan(0);
  const diagnostics = await page.evaluate(() => {
    const adapter = window.__urbanflowAtlasVector;
    return { count: adapter?.visibleBuildingCount, sourceCount: adapter?.map?.querySourceFeatures('osm', { sourceLayer: 'buildings' })?.length,
      renderedCount: adapter?.map?.queryRenderedFeatures({ layers: ['osm-building-footprints'] })?.length,
      sourceLoaded: adapter?.map?.isSourceLoaded('osm'), stats: adapter?.buildingRefreshStats, lastError: adapter?.lastError?.message };
  });
  expect(diagnostics.count).toBeGreaterThan(0);
});
