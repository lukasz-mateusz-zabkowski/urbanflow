import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const baseUrl = process.env.UF_BENCHMARK_URL || 'http://127.0.0.1:3118';
const output = resolve(process.env.UF_BENCHMARK_OUT || 'artifacts/alpha-2.10.4-landmarks-illustration/benchmark.json');
const landmarkMode = process.env.UF_BENCHMARK_LANDMARKS || 'visible';
const phases = [
  { name: 'city-overview-z14', center: [19.9372, 50.0614], zoom: 14.2, pitch: 32, bearing: -8 },
  { name: 'old-town-z16', center: [19.9347, 50.0538], zoom: 16, pitch: 42, bearing: -8 },
  { name: 'green-corridor-z15', center: [19.9347, 50.0538], zoom: 15.2, pitch: 38, bearing: 18 }
];

const percentile = (values, ratio) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? Number(sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio))].toFixed(2)) : null;
};

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1672, height: 941 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const health = await (await fetch(`${baseUrl}/health`)).json();
await page.goto(`${baseUrl}/?atlasRenderer=dev`, { waitUntil: 'load' });
await page.locator('#startKrakow').click();
if (!(await page.locator('#trafficStatus').innerText()).includes('Pauza')) await page.locator('#pauseButton').click();
const pmtiles = page.waitForResponse(response => response.url().includes('krakow-shortbread.pmtiles') && response.status() === 206);
await page.locator('#atlasRendererToggle').click();
await pmtiles;
await page.waitForFunction(() => window.__urbanflowAtlasVector?.loaded, null, { timeout: 30000 });
if (landmarkMode === 'hidden') {
  await page.evaluate(() => {
    const map = window.__urbanflowAtlasVector?.map;
    for (const id of ['atlas-landmark-illustrations', 'atlas-landmark-names']) {
      if (map?.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
    }
  });
}

const samples = [];
for (const phase of phases) {
  await page.evaluate(camera => window.__urbanflowAtlasVector.map.easeTo({ ...camera, duration: 2500 }), phase);
  await page.waitForTimeout(3000);
  if (phase.zoom >= 15) await page.waitForFunction(() => window.__urbanflowAtlasVector?.visibleBuildingCount > 0, null, { timeout: 20000 });
  const frame = await page.evaluate(async () => {
    const start = performance.now(), intervals = [];
    let previous = 0;
    await new Promise(resolve => {
      const sample = now => {
        if (previous) intervals.push(now - previous);
        previous = now;
        if (now - start < 6000) requestAnimationFrame(sample); else resolve();
      };
      requestAnimationFrame(sample);
    });
    const adapter = window.__urbanflowAtlasVector;
    return {
      windowMs: Math.round(performance.now() - start),
      frames: intervals.length,
      fps: Number((intervals.length / ((performance.now() - start) / 1000)).toFixed(1)),
      frameIntervalMedianMs: percentileLocal(intervals, 0.5),
      frameIntervalP95Ms: percentileLocal(intervals, 0.95),
      maxFrameIntervalMs: intervals.length ? Number(Math.max(...intervals).toFixed(2)) : null,
      stallsOver50ms: intervals.filter(interval => interval > 50).length,
      heapUsedMb: performance.memory ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(1)) : null,
      buildings: adapter.visibleBuildingCount || 0,
      buildingStats: { ...adapter.buildingRefreshStats },
      vehicleMarkers: adapter.vehicleMarkers.size,
      webglContext: adapter.map?.painter ? 'maplibre-webgl-active' : 'maplibre-loaded',
      frameIntervalsMs: intervals
    };
    function percentileLocal(values, ratio) {
      const sorted = [...values].sort((a, b) => a - b);
      return sorted.length ? Number(sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio))].toFixed(2)) : null;
    }
  });
  samples.push({ phase, ...frame });
}
const report = {
  generatedAt: new Date().toISOString(), baseUrl, landmarkMode,
  version: health.version, commit: health.commit || health.sha || null,
  viewport: { width: 1672, height: 941, deviceScaleFactor: 1 },
  browser: await browser.version(),
  methodology: 'Headless Chromium, paused deterministic new Krakow campaign; three fixed MapLibre camera phases, 2.5 s easing plus 6 s rAF sampling each. rAF is renderer/browser presentation cadence, not game simulation tick rate and not physical Surface Book performance.',
  samples,
  aggregate: {
    frameIntervalMedianMs: percentile(samples.flatMap(sample => sample.frameIntervalsMs), 0.5),
    frameIntervalP95Ms: percentile(samples.flatMap(sample => sample.frameIntervalsMs), 0.95),
    maxFrameIntervalMs: samples.length ? Math.max(...samples.map(sample => sample.maxFrameIntervalMs || 0)) : null,
    stallsOver50ms: samples.reduce((sum, sample) => sum + sample.stallsOver50ms, 0),
    totalFrames: samples.reduce((sum, sample) => sum + sample.frames, 0),
    maxHeapUsedMb: samples.map(sample => sample.heapUsedMb).filter(Number.isFinite).length ? Math.max(...samples.map(sample => sample.heapUsedMb).filter(Number.isFinite)) : null
  },
  pageErrors: errors
};
report.samples = samples.map(({ frameIntervalsMs, ...sample }) => sample);
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
await browser.close();
console.log(JSON.stringify({ output, version: report.version, commit: report.commit, aggregate: report.aggregate, samples: report.samples.map(({ phase, fps, frameIntervalMedianMs, frameIntervalP95Ms, buildings, buildingStats }) => ({ phase: phase.name, fps, frameIntervalMedianMs, frameIntervalP95Ms, buildings, buildingRefreshMs: buildingStats.lastDurationMs })), pageErrors: report.pageErrors }, null, 2));
