import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const output = join(process.cwd(), 'artifacts', 'alpha-2.10.5-unified-vector-gameplay');
const fixtureTile = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e9eee4"/><path d="M0 120H256M96 0V256" stroke="#d2d8ce" stroke-width="4"/></svg>';

test.use({ hasTouch: true });

for (const viewport of [
  { name: 'desktop-1366x768', width: 1366, height: 768 },
  { name: 'mobile-390x844', width: 390, height: 844 }
]) test(`${viewport.name}: renderer navigation preserves line selection and campaign data`, async ({ page }) => {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await page.addInitScript(() => { localStorage.clear(); Math.random = () => 0.1; });
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: fixtureTile }));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:3140/', { waitUntil: 'domcontentloaded' });
  await page.locator('#startKrakow').click();
  await expect(page.locator('#map.leaflet-container')).toBeVisible();
  await page.locator('#pauseButton').click();

  if (viewport.width <= 760 && await page.locator('#mobilePanelButton').getAttribute('aria-expanded') === 'true') await page.locator('#panelClose').tap();
  const starterRoute = page.locator('#routeOptions [data-route]').first();
  await starterRoute.scrollIntoViewIfNeeded();
  if (viewport.width <= 760) await starterRoute.tap(); else await starterRoute.click();
  const createLine = page.locator('#createLineButton');
  await createLine.scrollIntoViewIfNeeded();
  if (viewport.width <= 760) await createLine.tap(); else await createLine.click();
  if (viewport.width <= 760 && await page.locator('#mobilePanelButton').getAttribute('aria-expanded') !== 'true') await page.locator('#mobilePanelButton').tap();
  const selectedLine = page.locator('#lineList [data-action="select-line"]').first();
  await expect(selectedLine).toBeVisible();
  const lineId = await selectedLine.getAttribute('data-line');
  await expect(page.locator(`#lineList [data-action="select-line"][data-line="${lineId}"]`)).toHaveClass(/selected/);
  // Creation highlights the new line in the list; selecting it explicitly activates map highlight.
  await selectedLine.click();
  await selectedLine.click();
  await expect(page.locator('#map path.transport-line.selected')).toBeVisible();

  const campaignBefore = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state;
    // Workspace/layer selection may update analyticsMode and the tutorial's discovery flags.
    // Compare persistent simulation and campaign data, not those view/tutorial signals.
    return structuredClone({ status: state.status, budget: state.budget, elapsedMinutes: state.elapsedMinutes,
      carried: state.carried, passengers: state.passengers, lines: state.lines, fleet: state.fleet,
      investments: state.investments, cityEvolution: state.cityEvolution, campaign: state.campaign,
      goals: state.goals, financeHistory: state.financeHistory, rng: state.rng });
  });
  await mkdir(output, { recursive: true });
  for (const view of ['transport', 'planning', 'passengers', 'development', 'operations']) {
    await page.locator(`[data-action="atlas-view"][data-view="${view}"]`).click();
    await expect(page.locator(`[data-action="atlas-view"][data-view="${view}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator(`#lineList [data-action="select-line"][data-line="${lineId}"]`)).toHaveClass(/selected/);
    await page.screenshot({ path: join(output, `${viewport.name}-${view}.png`), animations: 'disabled' });
  }
  await page.locator('#atlasPerspectiveSelect').selectOption('regional');
  await expect(page.locator('#atlasRegionalPanel')).toBeVisible();
  await expect(page.locator('.map-wrap')).toHaveAttribute('data-perspective', 'regional');
  await page.screenshot({ path: join(output, `${viewport.name}-regional.png`), animations: 'disabled' });
  await page.locator('#atlasPerspectiveSelect').selectOption('city');

  const campaignAfter = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('urbanflow.krakow.v2')).state;
    return structuredClone({ status: state.status, budget: state.budget, elapsedMinutes: state.elapsedMinutes,
      carried: state.carried, passengers: state.passengers, lines: state.lines, fleet: state.fleet,
      investments: state.investments, cityEvolution: state.cityEvolution, campaign: state.campaign,
      goals: state.goals, financeHistory: state.financeHistory, rng: state.rng });
  });
  expect(campaignAfter).toEqual(campaignBefore);
  expect(errors).toEqual([]);
});
