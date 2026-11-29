import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import * as esbuild from 'esbuild';
import { fileURLToPath } from 'node:url';

const vendor = new URL('../public/vendor/', import.meta.url);
const licenses = new URL('../public/vendor/licenses/', import.meta.url);
await mkdir(vendor, { recursive: true });
await mkdir(licenses, { recursive: true });
const atlasBundle = await esbuild.build({
  entryPoints: [fileURLToPath(new URL('../public/js/maplibre-atlas-adapter.js', import.meta.url))],
  bundle: true,
  external: ['maplibre-gl'],
  platform: 'browser',
  target: ['es2020'],
  format: 'esm',
  minify: true,
  legalComments: 'eof',
  write: false
});
const adapterBundle = atlasBundle.outputFiles[0].text.replace(/from\"maplibre-gl\"/g, 'from\"/vendor/maplibre-gl.mjs\"');
await writeFile(fileURLToPath(new URL('../public/vendor/atlas-maplibre.js', import.meta.url)), adapterBundle, 'utf8');

await Promise.all([
  copyFile(new URL('../node_modules/maplibre-gl/dist/maplibre-gl.mjs', import.meta.url), new URL('maplibre-gl.mjs', vendor)),
  copyFile(new URL('../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url), new URL('maplibre-gl-worker.mjs', vendor)),
  copyFile(new URL('../node_modules/maplibre-gl/dist/maplibre-gl.css', import.meta.url), new URL('maplibre-gl.css', vendor)),
  copyFile(new URL('../node_modules/maplibre-gl/LICENSE.txt', import.meta.url), new URL('maplibre-gl-LICENSE.txt', licenses))
]);
const pmtiles = JSON.parse(await readFile(new URL('../node_modules/pmtiles/package.json', import.meta.url), 'utf8'));
await writeFile(new URL('pmtiles-LICENSE.txt', licenses), `pmtiles JavaScript library ${pmtiles.version}\nLicense: ${pmtiles.license}\nhttps://github.com/protomaps/PMTiles\n`, 'utf8');
console.log('Built local Atlas MapLibre bundle, worker, stylesheet, and license notices.');
