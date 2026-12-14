import * as maplibregl from 'maplibre-gl';
import { Protocol } from 'pmtiles';

export { Protocol };

const DEFAULT_CENTER = [19.9372, 50.0614];
const EMPTY_COLLECTION = Object.freeze({ type: 'FeatureCollection', features: [] });
const BUILDING_PALETTE = ['#e7d2bd', '#ead8c3', '#dfc9b5', '#eee0cb', '#e3d4c2', '#e9d8bd'];
const protocolsByMapLibre = new WeakMap();
const GREEN_LAND_KINDS = ['forest', 'park', 'garden', 'grass', 'grassland', 'meadow', 'orchard', 'recreation_ground', 'village_green', 'scrub'];

export function routeDragMoved(start, end, threshold = 6) {
  if (!start || !end || !Number.isFinite(start.x) || !Number.isFinite(start.y) || !Number.isFinite(end.x) || !Number.isFinite(end.y)) return false;
  return Math.hypot(end.x - start.x, end.y - start.y) >= threshold;
}
const ATLAS_STYLE_PAINT = Object.freeze({
  city: Object.freeze({}),
  network: Object.freeze({
    'atlas-background': { 'background-color': '#eaf1f6' },
    'osm-land': { 'fill-color': ['match', ['get', 'kind'], 'forest', '#d2e2d5', 'park', '#d8e9d8', 'grass', '#e1ecd9', 'water', '#dcebed', 'residential', '#edf2ee', '#edf2ee'] },
    'osm-water': { 'fill-color': '#9acbd3', 'fill-outline-color': '#68aebc' },
    'osm-water-lines': { 'line-color': '#51aaba' },
    'osm-sites': { 'fill-color': '#d6e7dc', 'fill-outline-color': '#bad5c6' },
    'osm-streets-casing': { 'line-color': '#b8cbd3', 'line-opacity': 0.9 },
    'osm-streets': { 'line-color': ['match', ['get', 'kind'], 'motorway', '#e9a94f', 'trunk', '#e5b46e', 'primary', '#c4d6dc', 'secondary', '#d5e2e5', '#f7fbfc'] },
    'osm-rail': { 'line-color': '#527f91' },
    'osm-building-footprints': { 'fill-color': '#d5e0e5', 'fill-outline-color': '#aebfc6' },
    'atlas-landmark-names': { 'text-color': '#264d60', 'text-halo-color': '#f5fbfd' }
  }),
  midnight: Object.freeze({
    'atlas-background': { 'background-color': '#102221' },
    'osm-land': { 'fill-color': '#1b3432', 'fill-opacity': 0.98 },
    'osm-water': { 'fill-color': '#145c62', 'fill-outline-color': '#237d7b' },
    'osm-water-lines': { 'line-color': '#258c8c' },
    'osm-sites': { 'fill-color': '#29483c', 'fill-outline-color': '#3d6551', 'fill-opacity': 0.82 },
    'osm-streets-casing': { 'line-color': '#091817', 'line-opacity': 0.94 },
    'osm-streets': { 'line-color': ['match', ['get', 'kind'], 'motorway', '#db9a5c', 'trunk', '#bd8f65', 'primary', '#829a89', 'secondary', '#536e68', '#334b48'] },
    'osm-rail': { 'line-color': '#b3aaa0' },
    'osm-building-footprints': { 'fill-color': '#36504b', 'fill-outline-color': '#50665d', 'fill-opacity': 0.7 },
    'atlas-buildings-shadow': { 'fill-color': '#071514', 'fill-opacity': 0.34 },
    'atlas-buildings-ground': { 'fill-opacity': 0.9, 'fill-outline-color': '#897c69' },
    'atlas-buildings-volume': { 'fill-extrusion-opacity': 0.86 },
    'atlas-buildings-contours': { 'line-color': '#aa9c84', 'line-opacity': 0.82 },
    'atlas-landmark-names': { 'text-color': '#f0dca8', 'text-halo-color': '#172b29' },
    'osm-landmark-halo': { 'circle-stroke-color': '#e5d7b4' },
    'osm-heritage-markers': { 'circle-stroke-color': '#e5d7b4' },
    'urbanflow-transit-casing': { 'line-color': '#102221' }
  })
});

/** Locations are representative geospatial anchors; artwork is illustrative, never footprint geometry. */
export const ATLAS_LANDMARKS = Object.freeze([
  Object.freeze({ id: 'wawel', name: 'Wawel', location: [19.93470311164856, 50.0537944561995], osmRef: 'relation/2270819', assetId: 'atlas-landmark-wawel', assetPath: 'assets/atlas/landmarks/wawel.svg', orientation: 0, iconSize: [[13, 0.19], [15, 0.34], [17, 0.58]], geometrySource: 'OSM representative point from the committed Krakow extract', protectionStatus: 'designated-historic-site', illustrativeOnly: true, source: 'OSM relation 2270819; original UrbanFlow SVG artwork', license: 'Artwork © UrbanFlow project; OSM data ODbL 1.0' }),
  Object.freeze({ id: 'sukiennice', name: 'Sukiennice', location: [19.93738389, 50.06167806], osmRef: null, wikidata: 'Q1072350', assetId: 'atlas-landmark-sukiennice', assetPath: 'assets/atlas/landmarks/sukiennice.svg', orientation: 0, iconSize: [[13, 0.16], [15, 0.32], [17, 0.54]], geometrySource: 'Wikidata coordinate location for Q1072350; OSM footprint remains independently rendered', protectionStatus: 'designated-historic-site', illustrativeOnly: true, source: 'Wikidata Q1072350 representative coordinate; original UrbanFlow SVG artwork', license: 'Artwork © UrbanFlow project; OSM data ODbL 1.0' }),
  Object.freeze({ id: 'st-marys', name: 'Bazylika Mariacka', location: [19.939444, 50.061667], osmRef: null, wikidata: 'Q1143171', assetId: 'atlas-landmark-st-marys', assetPath: 'assets/atlas/landmarks/st-marys.svg', orientation: 0, iconSize: [[13, 0.16], [15, 0.34], [17, 0.56]], geometrySource: 'Wikidata coordinate location for Q1143171; OSM footprint remains independently rendered', protectionStatus: 'designated-historic-site', illustrativeOnly: true, source: 'Wikidata Q1143171 representative coordinate; original UrbanFlow SVG artwork', license: 'Artwork © UrbanFlow project; OSM data ODbL 1.0' }),
  Object.freeze({ id: 'main-market-ensemble', name: 'Rynek Główny', location: [19.9372, 50.0614], osmRef: null, assetId: 'atlas-landmark-main-market', assetPath: 'assets/atlas/landmarks/main-market.svg', orientation: 0, iconSize: [[12, 0.12], [14, 0.22], [16, 0.36]], geometrySource: 'OSM place-label representative point; not a legal or surveyed market boundary', protectionStatus: 'reference-only', illustrativeOnly: true, source: 'OSM place-label representative point; original UrbanFlow SVG artwork', license: 'Artwork © UrbanFlow project; OSM data ODbL 1.0' })
]);

export function selectVisibleAtlasLabels(candidates, { viewportWidth = Infinity, viewportHeight = Infinity, mobile = false } = {}) {
  const padding = mobile ? 7 : 3;
  const gap = mobile ? 8 : 4;
  const accepted = [];
  const sorted = [...(candidates || [])].filter(item => Number.isFinite(item.x) && Number.isFinite(item.y))
    .sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0) || String(a.id).localeCompare(String(b.id)));
  for (const item of sorted) {
    const width = Math.max(12, Number(item.width) || 12);
    const height = Math.max(12, Number(item.height) || 12);
    const left = item.x - width / 2, top = item.y - height / 2;
    if (left < padding || top < padding || left + width > viewportWidth - padding || top + height > viewportHeight - padding) continue;
    const collides = accepted.some(other => left < other.right + gap && left + width + gap > other.left && top < other.bottom + gap && top + height + gap > other.top);
    if (collides) continue;
    accepted.push({ ...item, left, top, right: left + width, bottom: top + height });
  }
  return accepted.map(({ left, top, right, bottom, ...item }) => item);
}

function landmarkFeatureCollection() {
  return { type: 'FeatureCollection', features: ATLAS_LANDMARKS.map(item => ({
    type: 'Feature', id: item.id,
    properties: { id: item.id, name: item.name, assetId: item.assetId, orientation: item.orientation, protectionStatus: item.protectionStatus, illustrativeOnly: item.illustrativeOnly },
    geometry: { type: 'Point', coordinates: [...item.location] }
  })) };
}

function inspectBuildingGeometry(geometry) {
  const coordinates = geometry?.coordinates;
  if (!coordinates) return { hash: 0, key: null, area: 0 };
  let hash = 2166136261;
  let second = 0x9e3779b9;
  const visit = value => {
    if (Array.isArray(value)) { for (const item of value) visit(item); return; }
    const number = Math.round(Number(value) * 1e7);
    for (const byte of [number & 255, (number >>> 8) & 255, (number >>> 16) & 255, (number >>> 24) & 255]) {
      hash = Math.imul(hash ^ byte, 16777619);
      second = Math.imul(second ^ byte, 0x85ebca6b);
    }
  };
  visit(coordinates);
  const polygons = geometry.type === 'Polygon' ? [coordinates] : geometry.type === 'MultiPolygon' ? coordinates : [];
  let area = 0;
  for (const polygon of polygons) {
    const ring = polygon?.[0];
    if (!Array.isArray(ring) || ring.length < 4) continue;
    const latitude = ring.reduce((sum, point) => sum + (Number(point?.[1]) || 0), 0) / ring.length;
    const metersPerLon = 111320 * Math.cos(latitude * Math.PI / 180);
    const projected = ring.map(point => [Number(point?.[0]) * metersPerLon, Number(point?.[1]) * 111132]);
    let twiceArea = 0;
    for (let index = 0; index < projected.length - 1; index++) {
      twiceArea += projected[index][0] * projected[index + 1][1] - projected[index + 1][0] * projected[index][1];
    }
    area += Math.abs(twiceArea) / 2;
  }
  return { hash: hash >>> 0, key: `${geometry.type}:${hash >>> 0}:${second >>> 0}`, area };
}

export const atlasBuildingPaletteIndex = geometry => inspectBuildingGeometry(geometry).hash % BUILDING_PALETTE.length;
// Decorative massing tiers use footprint area, not real OSM height/function data.
export const atlasBuildingIllustrativeHeight = geometry => Math.max(5, Math.min(15, 4 + Math.sqrt(inspectBuildingGeometry(geometry).area) * 0.32));

function canopyPatternImage() {
  const width = 64, height = 64, data = new Uint8Array(width * height * 4);
  const canopies = [
    { x: 12, y: 12, r: 7, color: [66, 119, 71, 238], highlight: [139, 173, 104, 210] },
    { x: 42, y: 16, r: 8, color: [81, 132, 76, 238], highlight: [151, 181, 111, 218] },
    { x: 23, y: 44, r: 8, color: [58, 107, 66, 238], highlight: [131, 165, 99, 210] },
    { x: 55, y: 49, r: 6, color: [100, 145, 83, 226], highlight: [163, 187, 120, 204] }
  ];
  for (const canopy of canopies) for (let y = -canopy.r; y <= canopy.r; y++) for (let x = -canopy.r; x <= canopy.r; x++) {
    if (x * x + y * y > canopy.r * canopy.r) continue;
    const px = (canopy.x + x + width) % width, py = (canopy.y + y + height) % height;
    const edge = x * x + y * y > canopy.r * canopy.r * 0.62;
    data.set(edge ? canopy.color : canopy.highlight, (py * width + px) * 4);
  }
  return { width, height, data };
}

function roofPatternImage(kind) {
  const width = 24, height = 24, data = new Uint8Array(width * height * 4);
  const base = kind === 'terracotta' ? [177, 105, 75, 120] : kind === 'slate' ? [91, 112, 111, 110] : [165, 143, 111, 100];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const ridge = kind === 'stone' ? (x % 8 === 0 || y % 8 === 0) : (y % 6 === 0 || (kind === 'terracotta' && (x + (Math.floor(y / 6) % 2) * 4) % 12 === 0));
    if (!ridge) continue;
    const offset = (y * width + x) * 4;
    data.set([base[0], base[1], base[2], Math.min(175, base[3] + 35)], offset);
  }
  return { width, height, data };
}

function sameSet(a, b) {
  if (!a || a.size !== b.size) return false;
  for (const item of b) if (!a.has(item)) return false;
  return true;
}

function atlasViewportSignature(map) {
  const bounds = map?.getBounds?.()?.toArray?.();
  const zoom = map?.getZoom?.();
  if (!Array.isArray(bounds) || bounds.length !== 2 || !Number.isFinite(zoom)) return null;
  return `${zoom.toFixed(3)}:${bounds.flat().map(value => Number(value).toFixed(5)).join(',')}`;
}

const landColors = [
  'match', ['get', 'kind'],
  'forest', '#b8d6b0', 'grass', '#cde0b9', 'meadow', '#d7e6c4', 'orchard', '#c6dba9',
  'park', '#c2dfbb', 'garden', '#c7e1bf', 'industrial', '#e3dfd3', 'commercial', '#ece2c8',
  'retail', '#ede3cf', 'residential', '#eee9dc', '#eee9dc'
];

function ensurePMTilesProtocol(maplibre) {
  if (protocolsByMapLibre.has(maplibre)) return protocolsByMapLibre.get(maplibre);
  const protocol = new Protocol();
  maplibre.addProtocol('pmtiles', protocol.tile);
  protocolsByMapLibre.set(maplibre, protocol);
  return protocol;
}

/** Build an illustrative Atlas style over genuine Shortbread vector tile layers. */
export function buildAtlasCityStyle(pmtilesUrl, theme = 'city') {
  if (typeof pmtilesUrl !== 'string' || !/^https?:\/\//.test(pmtilesUrl)) {
    throw new TypeError('Atlas City requires a local PMTiles URL.');
  }
  const selectedTheme = Object.hasOwn(ATLAS_STYLE_PAINT, theme) ? theme : 'city';
  const osmLayer = layer => layer;
  const style = {
    version: 8,
    name: 'UrbanFlow Atlas City - Shortbread 1.0',
    metadata: {
      'urbanflow:data-version': 'bbbike-cracow-2026-11-29',
      'urbanflow:building-height': 'illustrative, not surveyed',
      'urbanflow:landmarks': 'representative coordinate anchors with original illustrative SVG symbols; not footprint geometry'
    },
    sources: {
      osm: {
        type: 'vector',
        url: `pmtiles://${pmtilesUrl}`,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> - <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a> - <a href="https://download.bbbike.org/osm/bbbike/Cracow/">BBBike extract</a>',
        bounds: [19.756, 49.963, 20.156, 50.136],
        minzoom: 0,
        maxzoom: 14
      },
      'urbanflow-buildings': { type: 'geojson', data: EMPTY_COLLECTION },
      'atlas-landmarks': { type: 'geojson', data: landmarkFeatureCollection() },
      'urbanflow-analytics': { type: 'geojson', data: EMPTY_COLLECTION }
    },
    layers: [
      { id: 'atlas-background', type: 'background', paint: { 'background-color': '#f2efe2' } },
      osmLayer({ id: 'osm-land', type: 'fill', source: 'osm', 'source-layer': 'land', paint: { 'fill-color': landColors, 'fill-opacity': 0.96 } }),
      osmLayer({ id: 'osm-water', type: 'fill', source: 'osm', 'source-layer': 'water_polygons', paint: { 'fill-color': '#98d2dc', 'fill-outline-color': '#78bdc9' } }),
      osmLayer({ id: 'osm-water-lines', type: 'line', source: 'osm', 'source-layer': 'water_lines', paint: { 'line-color': '#82c7d3', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.2, 15, 4] } }),
      osmLayer({ id: 'osm-sites', type: 'fill', source: 'osm', 'source-layer': 'sites', paint: { 'fill-color': '#cfe2c1', 'fill-opacity': 0.62, 'fill-outline-color': '#b6d2a9' } }),
      osmLayer({ id: 'osm-streets-casing', type: 'line', source: 'osm', 'source-layer': 'streets', filter: ['!=', ['get', 'rail'], true], paint: { 'line-color': '#d9d1bf', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.2, 12, 1.6, 16, 5.2], 'line-opacity': 0.82 } }),
      osmLayer({ id: 'osm-streets', type: 'line', source: 'osm', 'source-layer': 'streets', filter: ['!=', ['get', 'rail'], true], paint: { 'line-color': ['match', ['get', 'kind'], 'motorway', '#e6c8a5', 'trunk', '#e8d1b3', 'primary', '#f4e9ca', 'secondary', '#fff9e8', '#fffdf5'], 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.1, 12, 1, 16, 3.8], 'line-opacity': 0.98 } }),
      osmLayer({ id: 'osm-rail', type: 'line', source: 'osm', 'source-layer': 'streets', filter: ['==', ['get', 'rail'], true], paint: { 'line-color': '#9b8e84', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.45, 15, 1.8], 'line-dasharray': [2, 1] } }),
      osmLayer({ id: 'osm-building-footprints', type: 'fill', source: 'osm', 'source-layer': 'buildings', minzoom: 12, maxzoom: 15, paint: { 'fill-color': '#e5d5bf', 'fill-outline-color': '#c4ad91', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.26, 14, 0.72] } }),
      { id: 'atlas-buildings-shadow', type: 'fill', source: 'urbanflow-buildings', minzoom: 14, paint: { 'fill-color': '#87725f', 'fill-translate': [1.4, 2.1], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.12, 16, 0.2] } },
      { id: 'atlas-buildings-ground', type: 'fill', source: 'urbanflow-buildings', minzoom: 14, paint: { 'fill-color': ['match', ['get', 'atlasPalette'], 0, BUILDING_PALETTE[0], 1, BUILDING_PALETTE[1], 2, BUILDING_PALETTE[2], 3, BUILDING_PALETTE[3], 4, BUILDING_PALETTE[4], BUILDING_PALETTE[5]], 'fill-pattern': ['match', ['get', 'atlasRoofPattern'], 'terracotta', 'atlas-roof-terracotta', 'slate', 'atlas-roof-slate', 'atlas-roof-stone'], 'fill-outline-color': '#ad9275', 'fill-opacity': 0.98 } },
      { id: 'atlas-buildings-volume', type: 'fill-extrusion', source: 'urbanflow-buildings', minzoom: 15.3, metadata: { 'urbanflow:height-is-illustrative': true, 'urbanflow:palette-is-decorative': true }, paint: { 'fill-extrusion-color': ['match', ['get', 'atlasPalette'], 0, BUILDING_PALETTE[0], 1, BUILDING_PALETTE[1], 2, BUILDING_PALETTE[2], 3, BUILDING_PALETTE[3], 4, BUILDING_PALETTE[4], BUILDING_PALETTE[5]], 'fill-extrusion-height': ['get', 'atlasIllustrativeHeight'], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 0.98, 'fill-extrusion-vertical-gradient': true } },
      { id: 'atlas-buildings-contours', type: 'line', source: 'urbanflow-buildings', minzoom: 15.5, paint: { 'line-color': '#a58d75', 'line-width': ['interpolate', ['linear'], ['zoom'], 15.5, 0.25, 17, 0.65], 'line-opacity': 0.84 } },
      { id: 'atlas-landmark-illustrations', type: 'symbol', source: 'atlas-landmarks', minzoom: 13.4, layout: { 'icon-image': ['get', 'assetId'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 13.4, 0.16, 15, 0.48, 17, 0.82], 'icon-anchor': 'center', 'icon-rotate': ['get', 'orientation'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-padding': 8 }, paint: { 'icon-opacity': 0.98 } },
      { id: 'atlas-landmark-names', type: 'symbol', source: 'atlas-landmarks', minzoom: 14.2, layout: { 'text-field': ['get', 'name'], 'text-font': ['Open Sans Semibold', 'Arial Unicode MS Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14.2, 10, 16, 12], 'text-offset': [0, 2.7], 'text-anchor': 'top', 'text-max-width': 10, 'text-allow-overlap': false, 'text-ignore-placement': false }, paint: { 'text-color': '#4f4438', 'text-halo-color': '#fff7e7', 'text-halo-width': 2, 'text-halo-blur': 0.5 } },
      { id: 'osm-landmark-halo', type: 'circle', source: 'osm', 'source-layer': 'pois', minzoom: 14, filter: ['any', ['==', ['get', 'historic'], 'castle'], ['==', ['get', 'amenity'], 'place_of_worship']], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 3.2, 17, 7], 'circle-color': ['case', ['==', ['get', 'historic'], 'castle'], '#a65b3e', '#687e5a'], 'circle-stroke-color': '#fff9e8', 'circle-stroke-width': 2, 'circle-opacity': 0.98 } },
      { id: 'osm-heritage-markers', type: 'circle', source: 'osm', 'source-layer': 'pois', filter: ['in', ['get', 'historic'], ['literal', ['castle', 'monument', 'ruins', 'archaeological_site']]], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 2.6, 16, 5], 'circle-color': '#b87545', 'circle-stroke-color': '#fff8e9', 'circle-stroke-width': 1.6, 'circle-opacity': 0.96 } },
      osmLayer({ id: 'osm-place-points', type: 'circle', source: 'osm', 'source-layer': 'place_labels', minzoom: 6, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 1.4, 12, 3], 'circle-color': '#526f63', 'circle-stroke-color': '#f8f5e8', 'circle-stroke-width': 1 } }),
      osmLayer({ id: 'osm-transport-stops', type: 'circle', source: 'osm', 'source-layer': 'public_transport', minzoom: 12, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 16, 3], 'circle-color': '#367b70', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } })
    ]
  };
  style.name = `UrbanFlow Atlas ${selectedTheme === 'midnight' ? 'Midnight' : selectedTheme === 'network' ? 'Network' : 'City'} - Shortbread 1.0`;
  style.metadata['urbanflow:theme'] = selectedTheme;
  for (const layer of style.layers) Object.assign(layer.paint, ATLAS_STYLE_PAINT[selectedTheme][layer.id] || {});
  return style;
}

function pointFeature(kind, item, position) {
  if (!Array.isArray(position) || position.length < 2 || !position.every(Number.isFinite)) return null;
  return {
    type: 'Feature',
    id: `${kind}:${String(item.id)}`,
    properties: {
      featureType: kind,
      id: String(item.id),
      lineId: String(item.lineId || ''),
      color: /^#[\da-f]{3,8}$/i.test(item.color || '') ? item.color : '#448575',
      ...(kind === 'stop' ? { name: String(item.name || item.id), selected: Boolean(item.selected), served: Boolean(item.served) } : {}),
      ...(kind === 'vehicle' ? {
        transportType: item.transportType === 'tram' ? 'tram' : 'bus',
        heading: Number.isFinite(item.heading) ? item.heading : 0
      } : {})
    },
    geometry: { type: 'Point', coordinates: [position[1], position[0]] }
  };
}

function normalizeLineParts(line) {
  // Render the persisted route geometry when supplied; segments are editing
  // hit targets and may include road-snapping seams not present in the route.
  const parts = Array.isArray(line.coordinates) && Array.isArray(line.coordinates[0]?.[0]) ? line.coordinates
    : Array.isArray(line.coordinates) ? [line.coordinates]
      : Array.isArray(line.segments) ? line.segments : [];
  return parts.map(part => (part || [])
    .filter(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]))
    .map(([lat, lng]) => [lng, lat]))
    .filter(part => part.length >= 2);
}

/** Convert live game's [lat,lng] observations to GeoJSON [lng,lat] without mutation. */
export function buildTransitFeatureCollection(snapshot = {}) {
  const features = [];
  for (const line of snapshot.lines || []) {
    if (!line || line.routingUnavailable) continue;
    const coordinates = normalizeLineParts(line);
    if (!coordinates.length) continue;
    features.push({
      type: 'Feature',
      id: `line:${String(line.id)}`,
      properties: {
        featureType: 'line', id: String(line.id),
        color: /^#[\da-f]{3,8}$/i.test(line.color || '') ? line.color : '#448575',
        selected: Boolean(line.selected), transportType: String(line.type || '')
      },
      geometry: coordinates.length === 1
        ? { type: 'LineString', coordinates: coordinates[0] }
        : { type: 'MultiLineString', coordinates }
    });
    for (const [routeSegmentIndex, segment] of (line.segments || []).entries()) {
      const segmentCoordinates = (segment || []).filter(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]))
        .map(([lat, lng]) => [lng, lat]);
      if (segmentCoordinates.length < 2) continue;
      features.push({ type: 'Feature', id: `line-segment:${String(line.id)}:${routeSegmentIndex}`,
        properties: { featureType: 'line-segment', lineId: String(line.id), routeSegmentIndex, selected: Boolean(line.selected) },
        geometry: { type: 'LineString', coordinates: segmentCoordinates } });
    }
  }
  for (const [index, path] of (snapshot.preview?.segments || []).entries()) {
    const coordinates = (path || []).filter(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1])).map(([lat, lng]) => [lng, lat]);
    if (coordinates.length < 2) continue;
    features.push({ type: 'Feature', id: `preview:${index}`, properties: { featureType: 'preview', color: /^#[\da-f]{3,8}$/i.test(snapshot.preview.color || '') ? snapshot.preview.color : '#c43f38' }, geometry: { type: 'LineString', coordinates } });
  }
  for (const [index, path] of (snapshot.preview?.access || []).entries()) {
    const coordinates = (path || []).filter(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1])).map(([lat, lng]) => [lng, lat]);
    if (coordinates.length < 2) continue;
    features.push({ type: 'Feature', id: `preview-access:${index}`, properties: { featureType: 'preview-access', color: '#f0a744' }, geometry: { type: 'LineString', coordinates } });
  }
  for (const stop of snapshot.stops || []) {
    const feature = pointFeature('stop', stop, stop.position);
    if (feature) features.push(feature);
  }
  for (const vehicle of snapshot.vehicles || []) {
    const feature = pointFeature('vehicle', vehicle, vehicle.position);
    if (feature) features.push(feature);
  }
  return { type: 'FeatureCollection', features };
}

export class MapLibreAtlasCityAdapter {
  constructor({ maplibre = maplibregl, pmtilesUrl, onLineSelect = null, onStopSelect = null, onMapClick = null, onRouteWaypointDrop = null, onLandmarkSelect = null, onFallback = null } = {}) {
    if (!pmtilesUrl) throw new TypeError('A PMTiles URL is required.');
    this.maplibre = maplibre;
    this.pmtilesUrl = pmtilesUrl;
    this.onLineSelect = onLineSelect;
    this.onStopSelect = onStopSelect;
    this.onMapClick = onMapClick;
    this.onRouteWaypointDrop = onRouteWaypointDrop;
    this.onLandmarkSelect = onLandmarkSelect;
    this.onFallback = onFallback;
    this.map = null;
    this.loaded = false;
    this.disposed = false;
    this.pendingTransit = EMPTY_COLLECTION;
    this.markers = new Map();
    this.vehicleMarkers = new Map();
    this.protectedMarkers = new Map();
    this.protectedReferenceNames = new Set();
    this.landmarkInspector = null;
    this.lastError = null;
    this.lastHeritageQueryAt = 0;
    this.lastBuildingsViewportKey = null;
    this.lastBuildingsFeatureSignature = null;
    this.buildingRefreshStats = { viewportCacheHits: 0, lowZoomSkips: 0, sourceQueries: 0, rawFeatures: 0, duplicateFeatures: 0, geometryProcessed: 0, visibleFeatures: 0, sourceUpdates: 0, lastDurationMs: 0 };
    this.visibleBuildingCount = 0;
    this.lastBuildingsFeatureKeys = new Set();
    this.buildingJobToken = 0;
    this.lastTransitStaticSignature = null;
    this.lastTransitStaticFeatures = [];
    this.routeEditLineId = null;
    this.routeDrag = null;
  }

  initialize(container, { center = DEFAULT_CENTER, zoom = 14.25, workspace = 'transport' } = {}) {
    if (this.map && !this.disposed) return this.map;
    this.disposed = false;
    this.loaded = false;
    this.container = container;
    this.setWorkspace(workspace);
    ensurePMTilesProtocol(this.maplibre);
    if (typeof document !== 'undefined' && !document.getElementById('atlas-maplibre-css')) {
      const stylesheet = document.createElement('link');
      stylesheet.id = 'atlas-maplibre-css';
      stylesheet.rel = 'stylesheet';
      stylesheet.href = `/vendor/maplibre-gl.css?v=${encodeURIComponent(this.maplibre.getVersion())}`;
      document.head.append(stylesheet);
    }
    try {
    this.fullStyle = buildAtlasCityStyle(this.pmtilesUrl, this.theme || 'city');
      this.map = new this.maplibre.Map({
        container, style: this.fullStyle, center, zoom, pitch: 42, bearing: -8,
        minZoom: 8, maxZoom: 18, attributionControl: true,
        cooperativeGestures: true, maxTileCacheSize: 96, antialias: false
      });
      this.map.addControl(new this.maplibre.NavigationControl({ showCompass: false }), 'bottom-right');
      this.map.on('load', () => this.onLoad());
      this.map.on('error', event => {
        const error = event?.error;
        if (!error) return;
        this.lastMapEvent = event;
        this.lastError = error;
        if (this.loaded && !this.disposed) this.onFallback?.(error);
      });
      const canvas = this.map.getCanvas?.();
      if (canvas) {
        this.contextLost = event => {
          event.preventDefault?.();
          this.onFallback?.(new Error('WebGL context lost; restored Leaflet map.'));
        };
        canvas.addEventListener('webglcontextlost', this.contextLost);
      }
      return this.map;
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  onLoad() {
    if (!this.map || this.disposed || this.loaded) return;
    const map = this.map;
    this.loaded = true;
    map.addSource('urbanflow-transit', { type: 'geojson', data: { type: 'FeatureCollection', features: this.lastTransitStaticFeatures } });
    map.addSource('urbanflow-route-drag', { type: 'geojson', data: EMPTY_COLLECTION });
    if (typeof map.addImage === 'function') {
      map.addImage('atlas-green-canopy', canopyPatternImage(), { pixelRatio: 2 });
      map.addImage('atlas-roof-terracotta', roofPatternImage('terracotta'), { pixelRatio: 2 });
      map.addImage('atlas-roof-stone', roofPatternImage('stone'), { pixelRatio: 2 });
      map.addImage('atlas-roof-slate', roofPatternImage('slate'), { pixelRatio: 2 });
      map.addLayer({ id: 'osm-land-canopy', type: 'fill', source: 'osm', 'source-layer': 'land', filter: ['in', ['get', 'kind'], ['literal', GREEN_LAND_KINDS]], paint: { 'fill-pattern': 'atlas-green-canopy', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.16, 16, 0.4] } }, 'osm-water');
    }
    this.loadLandmarkImages();
    this.refreshProtectedSites();
    map.addLayer({ id: 'urbanflow-transit-casing', type: 'line', source: 'urbanflow-transit', filter: ['==', ['get', 'featureType'], 'line'], paint: { 'line-color': '#fffdf6', 'line-width': ['case', ['boolean', ['get', 'selected'], false], 10, 7], 'line-opacity': 0.96 } });
    map.addLayer({ id: 'urbanflow-transit-routes', type: 'line', source: 'urbanflow-transit', filter: ['==', ['get', 'featureType'], 'line'], paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['boolean', ['get', 'selected'], false], 6.8, 4.2], 'line-opacity': 0.98 } });
    map.addLayer({ id: 'urbanflow-editable-segments', type: 'line', source: 'urbanflow-transit', filter: ['all', ['==', ['get', 'featureType'], 'line-segment'], ['==', ['get', 'selected'], true]], layout: { visibility: 'none' }, paint: { 'line-color': '#f0b443', 'line-width': 18, 'line-opacity': 0.12, 'line-blur': 1.2 } });
    map.addLayer({ id: 'urbanflow-route-drag-preview', type: 'line', source: 'urbanflow-route-drag', paint: { 'line-color': '#f0a92e', 'line-width': 7, 'line-dasharray': [2, 1.6], 'line-opacity': 0.96 } });
    map.addLayer({ id: 'urbanflow-transit-preview-casing', type: 'line', source: 'urbanflow-transit', filter: ['in', ['get', 'featureType'], ['literal', ['preview', 'preview-access']]], paint: { 'line-color': '#fffdf6', 'line-width': 9, 'line-opacity': 0.94 } });
    map.addLayer({ id: 'urbanflow-transit-preview', type: 'line', source: 'urbanflow-transit', filter: ['==', ['get', 'featureType'], 'preview'], paint: { 'line-color': ['get', 'color'], 'line-width': 5.5, 'line-dasharray': [2, 1.5], 'line-opacity': 0.98 } });
    map.addLayer({ id: 'urbanflow-transit-preview-access', type: 'line', source: 'urbanflow-transit', filter: ['==', ['get', 'featureType'], 'preview-access'], paint: { 'line-color': ['get', 'color'], 'line-width': 3.5, 'line-dasharray': [1, 1.6], 'line-opacity': 0.96 } });
    map.addLayer({ id: 'urbanflow-transit-stops', type: 'circle', source: 'urbanflow-transit', filter: ['==', ['get', 'featureType'], 'stop'], paint: {
      'circle-radius': ['case', ['boolean', ['get', 'selected'], false], 8, ['boolean', ['get', 'served'], false], 6, 4],
      'circle-color': ['case', ['boolean', ['get', 'selected'], false], '#f0b443', '#fffdf6'],
      'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2.5
    } });
    map.addLayer({ id: 'urbanflow-analytics-lines', type: 'line', source: 'urbanflow-analytics', filter: ['==', ['get', 'geometryType'], 'line'], paint: {
      'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['get', 'ratio'], 0, 4, 1, 11],
      'line-opacity': 0.88, 'line-blur': 0.15
    } });
    map.addLayer({ id: 'urbanflow-analytics-points', type: 'circle', source: 'urbanflow-analytics', filter: ['==', ['get', 'geometryType'], 'point'], paint: {
      'circle-radius': ['interpolate', ['linear'], ['get', 'ratio'], 0, 6, 1, 22],
      'circle-color': ['get', 'color'], 'circle-opacity': 0.32,
      'circle-stroke-color': ['get', 'color'], 'circle-stroke-opacity': 0.9, 'circle-stroke-width': 2.2
    } });
    map.on('click', 'urbanflow-transit-routes', event => {
      const lineId = event?.features?.[0]?.properties?.id;
      if (lineId) this.onLineSelect?.(lineId);
    });
    this.routeDragStart = this.handleRouteDragStart.bind(this);
    this.routeDragMove = this.handleRouteDragMove.bind(this);
    this.routeDragEnd = this.handleRouteDragEnd.bind(this);
    map.on('mousedown', 'urbanflow-editable-segments', this.routeDragStart);
    map.on('touchstart', 'urbanflow-editable-segments', this.routeDragStart);
    map.on('mousemove', this.routeDragMove);
    map.on('touchmove', this.routeDragMove);
    map.on('mouseup', this.routeDragEnd);
    map.on('touchend', this.routeDragEnd);
    map.on('click', 'urbanflow-transit-stops', event => {
      const stopId = event?.features?.[0]?.properties?.id;
      if (stopId) this.onStopSelect?.(String(stopId));
    });
    map.on('click', 'urbanflow-analytics-points', event => {
      const properties = event?.features?.[0]?.properties;
      if (!properties?.targetId || typeof window === 'undefined') return;
      const eventName = properties.targetType === 'investment' ? 'urbanflow:select-investment-area'
        : properties.targetType === 'land-use' ? 'urbanflow:select-land-use' : 'urbanflow:select-city-evolution';
      window.dispatchEvent(new CustomEvent(eventName, { detail: { id: properties.targetId } }));
    });
    map.on('click', 'atlas-landmark-illustrations', event => {
      const id = String(event?.features?.[0]?.properties?.id || '');
      const item = ATLAS_LANDMARKS.find(landmark => landmark.id === id);
      if (item) this.showLandmarkInspector(item);
    });
    map.on('mouseenter', 'atlas-landmark-illustrations', () => { if (map.getCanvas) map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'atlas-landmark-illustrations', () => { if (map.getCanvas) map.getCanvas().style.cursor = ''; });
    map.on('click', event => {
      const interactiveLayers = ['urbanflow-transit-routes', 'urbanflow-transit-stops', 'atlas-landmark-illustrations'];
      const feature = map.queryRenderedFeatures?.(event.point, { layers: interactiveLayers })?.[0];
      if (!feature && Number.isFinite(event.lngLat?.lat) && Number.isFinite(event.lngLat?.lng)) {
        this.onMapClick?.({ lat: event.lngLat.lat, lng: event.lngLat.lng });
      }
    });
    map.on('idle', () => { this.refreshOsmLabels(); this.refreshAtlasBuildings(); });
    this.lastTransitSourceSignature = this.lastTransitStaticSignature;
    this.setTheme(this.theme || 'city');
  }

  updateTransit(snapshot) {
    const suppliedSignature = typeof snapshot?.staticSignature === 'string' ? snapshot.staticSignature : null;
    if (suppliedSignature && suppliedSignature === this.lastTransitStaticSignature) {
      const vehicles = buildTransitFeatureCollection({ vehicles: snapshot.vehicles || [] }).features;
      this.pendingTransit = { type: 'FeatureCollection', features: [...this.lastTransitStaticFeatures, ...vehicles] };
    } else {
      const collection = buildTransitFeatureCollection(snapshot);
      this.pendingTransit = collection;
      this.lastTransitStaticFeatures = collection.features.filter(feature => feature.properties.featureType !== 'vehicle');
      this.lastTransitStaticSignature = suppliedSignature || JSON.stringify(this.lastTransitStaticFeatures);
    }
    const source = this.loaded ? this.map?.getSource('urbanflow-transit') : null;
    if (source && this.lastTransitSourceSignature !== this.lastTransitStaticSignature) {
      source.setData({ type: 'FeatureCollection', features: this.lastTransitStaticFeatures });
      this.lastTransitSourceSignature = this.lastTransitStaticSignature;
    }
    this.syncVehicleMarkers(snapshot.vehicles || []);
    return this.pendingTransit.features.length;
  }

  updateVehicles(vehicles) {
    this.syncVehicleMarkers(vehicles || []);
    return this.vehicleMarkers.size;
  }

  setRouteEditing(lineId, enabled = true) {
    const active = Boolean(enabled && lineId && this.map && this.loaded && !this.disposed);
    this.routeEditLineId = active ? String(lineId) : null;
    this.cancelRouteDrag();
    try { this.map?.setLayoutProperty?.('urbanflow-editable-segments', 'visibility', active ? 'visible' : 'none'); } catch { /* Optional until the style is loaded. */ }
    return active;
  }

  handleRouteDragStart(event) {
    const feature = event?.features?.[0], properties = feature?.properties;
    if (!this.routeEditLineId || !properties || String(properties.lineId) !== this.routeEditLineId || !event.lngLat) return;
    const coordinates = feature.geometry?.coordinates;
    if (feature.geometry?.type !== 'LineString' || !Array.isArray(coordinates) || coordinates.length < 2) return;
    event.preventDefault?.();
    this.routeDrag = { lineId: this.routeEditLineId, segmentIndex: Number(properties.routeSegmentIndex), endpoints: [coordinates[0], coordinates.at(-1)],
      wasDragPanEnabled: this.map.dragPan?.isEnabled?.() !== false, startPoint: event.point, moved: false };
    this.map.dragPan?.disable?.();
    if (this.map.getCanvas) this.map.getCanvas().style.cursor = 'grabbing';
  }

  handleRouteDragMove(event) {
    if (!this.routeDrag || !event.lngLat) return;
    if (!this.routeDrag.moved && !routeDragMoved(this.routeDrag.startPoint, event.point)) return;
    this.routeDrag.moved = true;
    this.updateRouteDragPreview(event.lngLat);
  }

  handleRouteDragEnd(event) {
    if (!this.routeDrag) return;
    const state = this.routeDrag;
    const lngLat = event?.lngLat || this.routeDragLastPosition;
    this.cancelRouteDrag();
    if (state.moved && lngLat && Number.isInteger(state.segmentIndex)) this.onRouteWaypointDrop?.(state.lineId, state.segmentIndex, { lat: lngLat.lat, lng: lngLat.lng });
  }

  updateRouteDragPreview(lngLat) {
    if (!this.routeDrag || !lngLat || !Number.isFinite(lngLat.lat) || !Number.isFinite(lngLat.lng)) return;
    this.routeDragLastPosition = lngLat;
    const [start, end] = this.routeDrag.endpoints;
    this.map?.getSource?.('urbanflow-route-drag')?.setData?.({ type: 'FeatureCollection', features: [{ type: 'Feature',
      properties: { lineId: this.routeDrag.lineId, routeSegmentIndex: this.routeDrag.segmentIndex },
      geometry: { type: 'LineString', coordinates: [start, [lngLat.lng, lngLat.lat], end] } }] });
  }

  cancelRouteDrag() {
    const state = this.routeDrag;
    this.routeDrag = null; this.routeDragLastPosition = null;
    this.map?.getSource?.('urbanflow-route-drag')?.setData?.(EMPTY_COLLECTION);
    if (state?.wasDragPanEnabled) this.map?.dragPan?.enable?.();
    if (this.map?.getCanvas) this.map.getCanvas().style.cursor = '';
  }

  updateAnalytics(features, signature = null) {
    if (!this.map || !this.loaded || this.disposed) return 0;
    const source = this.map.getSource('urbanflow-analytics');
    if (!source) return 0;
    const safeFeatures = Array.isArray(features) ? features : [];
    const nextSignature = signature || JSON.stringify(safeFeatures);
    this.lastAnalyticsFeatures = safeFeatures;
    if (nextSignature !== this.lastAnalyticsSignature) {
      source.setData({ type: 'FeatureCollection', features: safeFeatures });
      this.lastAnalyticsSignature = nextSignature;
    }
    return safeFeatures.length;
  }

  syncVehicleMarkers(vehicles) {
    if (!this.map || !this.loaded || this.disposed || typeof document === 'undefined') return;
    const wanted = new Set();
    for (const vehicle of vehicles) {
      const position = vehicle?.position;
      if (!Array.isArray(position) || position.length < 2 || !position.every(Number.isFinite)) continue;
      const id = String(vehicle.id);
      wanted.add(id);
      let entry = this.vehicleMarkers.get(id);
      if (!entry) {
        const element = document.createElement('span');
        element.className = 'atlas-vector-vehicle';
        const body = document.createElement('span'); body.className = 'atlas-vector-vehicle__body';
        const windows = document.createElement('span'); windows.className = 'atlas-vector-vehicle__windows';
        const front = document.createElement('span'); front.className = 'atlas-vector-vehicle__front';
        body.append(windows, front); element.append(body);
        entry = { element, marker: new this.maplibre.Marker({ element, anchor: 'center' }), added: false };
        this.vehicleMarkers.set(id, entry);
      }
      const type = vehicle.transportType === 'tram' ? 'tram' : 'bus';
      entry.element.dataset.transportType = type;
      entry.element.dataset.selected = String(Boolean(vehicle.selected));
      entry.element.style.setProperty('--vehicle-heading', `${Number.isFinite(vehicle.heading) ? vehicle.heading : 0}deg`);
      entry.element.setAttribute('aria-label', `${type === 'tram' ? 'Tramwaj' : 'Autobus'} · linia ${vehicle.lineId || ''}`);
      entry.element.title = `${type === 'tram' ? 'Tramwaj' : 'Autobus'} · linia ${vehicle.lineId || ''}`;
      entry.marker.setLngLat([position[1], position[0]]);
      if (!entry.added) { entry.marker.addTo(this.map); entry.added = true; }
    }
    for (const [id, entry] of this.vehicleMarkers) {
      if (wanted.has(id)) continue;
      entry.marker.remove(); this.vehicleMarkers.delete(id);
    }
  }

  refreshAtlasBuildings() {
    if (!this.map || !this.loaded || this.disposed) return false;
    const viewportKey = atlasViewportSignature(this.map);
    if (!viewportKey) return false;
    if (viewportKey === this.lastBuildingsViewportKey) {
      this.buildingRefreshStats.viewportCacheHits++;
      return false;
    }
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      if (this.map.getZoom() < 15) {
        this.buildingJobToken++;
        this.buildingRefreshStats.lowZoomSkips++;
        this.visibleBuildingCount = 0;
        if (this.lastBuildingsFeatureKeys.size) {
          this.map.getSource('urbanflow-buildings')?.setData(EMPTY_COLLECTION);
          this.lastBuildingsFeatureKeys = new Set();
          this.buildingRefreshStats.sourceUpdates++;
        }
        this.lastBuildingsViewportKey = viewportKey;
        this.buildingRefreshStats.lastDurationMs = Math.max(0, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
        return false;
      }
      // Do not cache an empty viewport while PMTiles is still loading its visible
      // vector tiles. MapLibre emits another idle event after the source settles;
      // leaving the viewport uncached lets that event process the real features.
      if (typeof this.map.isSourceLoaded === 'function' && !this.map.isSourceLoaded('osm')) return false;
      const sourceFeatures = this.map.querySourceFeatures('osm', { sourceLayer: 'buildings' }) || [];
      const seen = new Set();
      const features = [];
      this.buildingRefreshStats.sourceQueries++;
      this.buildingRefreshStats.rawFeatures = sourceFeatures.length;
      this.lastBuildingsViewportKey = viewportKey;
      const token = ++this.buildingJobToken;
      let index = 0, geometryProcessed = 0, processingMs = 0;
      const now = () => typeof performance !== 'undefined' ? performance.now() : Date.now();
      const scheduleChunk = () => {
        if (typeof globalThis.requestIdleCallback !== 'function') {
          if (typeof window !== 'undefined' && typeof setTimeout === 'function') setTimeout(() => processChunk(null), 0);
          else processChunk({ timeRemaining: () => 50 });
          return;
        }
        let settled = false;
        let fallbackTimer;
        const run = deadline => {
          if (settled) return;
          settled = true;
          clearTimeout(fallbackTimer);
          processChunk(deadline);
        };
        const idleHandle = globalThis.requestIdleCallback(run, { timeout: 100 });
        // A continuously busy map can starve idle callbacks in some browsers.
        // Bound each chunk's wait while still yielding between short jobs.
        fallbackTimer = setTimeout(() => {
          if (settled) return;
          globalThis.cancelIdleCallback?.(idleHandle);
          run(null);
        }, 160);
      };
      const finish = () => {
        if (this.disposed || token !== this.buildingJobToken) return;
        this.buildingRefreshStats.duplicateFeatures = Math.max(0, geometryProcessed - features.length);
        this.buildingRefreshStats.geometryProcessed = geometryProcessed;
        this.buildingRefreshStats.visibleFeatures = features.length;
        this.visibleBuildingCount = features.length;
        if (!sameSet(this.lastBuildingsFeatureKeys, seen)) {
          this.map.getSource('urbanflow-buildings')?.setData({ type: 'FeatureCollection', features });
          this.lastBuildingsFeatureKeys = seen;
          this.lastBuildingsFeatureSignature = seen;
          this.buildingRefreshStats.sourceUpdates++;
        }
        this.buildingRefreshStats.lastDurationMs = Number(processingMs.toFixed(2));
        this.buildingRefreshStats.lastWallDurationMs = Math.max(0, now() - startedAt);
      };
      const processChunk = deadline => {
        if (this.disposed || token !== this.buildingJobToken) return;
        const chunkStartedAt = now();
        let chunkCount = 0;
        while (index < sourceFeatures.length && chunkCount < 160) {
          if (chunkCount > 0 && (now() - chunkStartedAt >= 5 || (deadline && deadline.timeRemaining() <= 1))) break;
          const geometry = sourceFeatures[index++]?.geometry;
          chunkCount++;
          if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) continue;
          geometryProcessed++;
          const profile = inspectBuildingGeometry(geometry);
          const key = profile.key;
          if (!key || seen.has(key)) continue;
          seen.add(key);
          const atlasIllustrativeHeight = Math.max(5, Math.min(15, 4 + Math.sqrt(profile.area) * 0.32));
          const atlasRoofPattern = ['terracotta', 'stone', 'slate'][profile.hash % 3];
          features.push({ type: 'Feature', id: key, properties: { atlasPalette: profile.hash % BUILDING_PALETTE.length, atlasRoofPattern, atlasIllustrativeHeight }, geometry });
        }
        processingMs += Math.max(0, now() - chunkStartedAt);
        if (index < sourceFeatures.length) {
          scheduleChunk();
        } else finish();
      };
      scheduleChunk();
      return true;
    } catch (error) {
      this.lastError = error;
      return false;
    }
  }

  async refreshProtectedSites() {
    if (!this.map || this.disposed || this.protectedSitesLoaded) return;
    this.protectedSitesLoaded = true;
    try {
      const response = await fetch('/data/atlas-city/protected-sites.geojson', { cache: 'force-cache' });
      if (!response.ok) throw new Error(`Protected reference layer returned ${response.status}`);
      const collection = await response.json();
      if (this.disposed || !this.map) return;
      for (const feature of collection.features || []) {
        const [lng, lat] = feature.geometry?.coordinates || [];
        if (feature.geometry?.type !== 'Point' || !Number.isFinite(lng) || !Number.isFinite(lat)) continue;
        const referenceName = feature.properties?.reference || feature.id;
        this.protectedReferenceNames.add(String(referenceName));
        if (String(feature.id) === 'wawel-castle-anchor') continue; // replaced by the clickable, illustrated landmark layer
        const element = document.createElement('span');
        element.className = 'atlas-protected-anchor';
        const protectedKind = feature.properties?.sourceTag === 'historic=castle' ? 'castle' : 'quarter';
        element.dataset.osmKind = protectedKind;
        const mark = document.createElement('span');
        mark.className = 'atlas-protected-anchor__mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = protectedKind === 'castle' ? '♜' : '⌂';
        const label = document.createElement('span');
        label.className = 'atlas-protected-anchor__label';
        label.textContent = referenceName;
        element.append(mark, label);
        element.setAttribute('role', 'img');
        element.setAttribute('aria-label', `${feature.properties?.reference || feature.id}. Punkt referencyjny z OSM; nie oznacza granicy prawnej.`);
        element.title = feature.properties?.note || 'Punkt referencyjny OSM; nie jest granicą prawną.';
        const marker = new this.maplibre.Marker({ element, anchor: 'center' }).setLngLat([lng, lat]).addTo(this.map);
        this.protectedMarkers.set(String(feature.id), marker);
      }
    } catch (error) {
      this.lastError = error;
    }
  }

  refreshOsmLabels() {
    if (!this.map || !this.loaded || this.disposed) return;
    const viewportKey = atlasViewportSignature(this.map);
    if (!viewportKey || viewportKey === this.lastLabelsViewportKey) return;
    const candidates = [];
    for (const [sourceLayer, predicate, className, limit] of [
      ['place_labels', feature => Boolean(feature.properties?.name), 'atlas-osm-place-label', 12],
      ['pois', feature => (['castle', 'monument', 'ruins', 'archaeological_site'].includes(feature.properties?.historic)
        || feature.properties?.amenity === 'place_of_worship' || feature.properties?.tourism === 'attraction') && Boolean(feature.properties?.name), 'atlas-osm-heritage-label', 18]
    ]) {
      try {
        for (const feature of this.map.querySourceFeatures('osm', { sourceLayer })) {
          if (!predicate(feature) || feature.geometry?.type !== 'Point') continue;
          const name = String(feature.properties.name).trim();
          const [lng, lat] = feature.geometry.coordinates || [];
          if (!name || this.protectedReferenceNames.has(name) || !Number.isFinite(lng) || !Number.isFinite(lat)) continue;
          const key = `${className}:${name}:${lng.toFixed(5)}:${lat.toFixed(5)}`;
          if (candidates.some(item => item.key === key)) continue;
          const properties = feature.properties;
          const kind = properties.historic === 'castle' ? 'castle'
            : properties.amenity === 'place_of_worship' ? 'worship'
              : properties.tourism === 'attraction' ? 'attraction'
                : properties.historic ? 'heritage' : 'place';
          candidates.push({ key, name, lng, lat, className, historic: properties.historic || '', kind });
          if (candidates.filter(item => item.className === className).length >= limit) break;
        }
        this.lastLabelsViewportKey = viewportKey;
      } catch (error) {
        this.lastError = error;
      }
    }
    const mobile = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 760px)').matches;
    const viewport = this.map.getCanvas?.();
    const projected = candidates.map(item => {
      const point = this.map.project?.([item.lng, item.lat]);
      const width = Math.max(34, Math.min(mobile ? 150 : 190, item.name.length * (mobile ? 5.8 : 6.5) + 32));
      return { ...item, x: point?.x, y: point?.y, width, height: mobile ? 24 : 27,
        priority: item.kind === 'castle' ? 100 : item.kind === 'worship' ? 80 : item.kind === 'attraction' ? 60 : item.className === 'atlas-osm-place-label' ? 15 : 30 };
    });
    const visible = this.map.project ? selectVisibleAtlasLabels(projected, {
      viewportWidth: viewport?.clientWidth || Infinity, viewportHeight: viewport?.clientHeight || Infinity, mobile: Boolean(mobile)
    }) : candidates;
    this.lastVisibleOsmLabelIds = visible.map(item => item.key);
    const wanted = new Set(visible.map(item => item.key));
    for (const [key, marker] of this.markers) {
      if (!wanted.has(key)) { marker.remove(); this.markers.delete(key); }
    }
    for (const item of visible) {
      if (this.markers.has(item.key)) continue;
      const element = document.createElement('span');
      element.className = item.className;
      element.dataset.osmKind = item.kind;
      const icon = document.createElement('span');
      icon.className = 'atlas-osm-label-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = item.kind === 'castle' ? '♜' : item.kind === 'worship' ? '✣' : item.kind === 'attraction' ? '◆' : '•';
      const label = document.createElement('span');
      label.className = 'atlas-osm-label-name';
      label.textContent = item.name;
      element.append(icon, label);
      element.setAttribute('aria-label', `${item.name}${item.historic ? ` - OSM historic feature (${item.historic})` : ''}`);
      if (item.historic) element.dataset.osmHistoric = item.historic;
      const marker = new this.maplibre.Marker({ element, anchor: 'bottom', offset: [0, -4] })
        .setLngLat([item.lng, item.lat]).addTo(this.map);
      this.markers.set(item.key, marker);
    }
  }

  async loadLandmarkImages() {
    if (!this.map || this.disposed || this.landmarkImagesLoading) return;
    this.landmarkImagesLoading = true;
    try {
      for (const landmark of ATLAS_LANDMARKS) {
        if (this.disposed || !this.map) return;
        if (this.map.hasImage?.(landmark.assetId)) continue;
        const response = await fetch(`/${landmark.assetPath}`, { cache: 'force-cache' });
        if (!response.ok) throw new Error(`Landmark artwork ${landmark.id} returned ${response.status}`);
        const blob = await response.blob();
        let image;
        if (typeof createImageBitmap === 'function') {
          try { image = await createImageBitmap(blob); }
          catch { image = await this.decodeLandmarkImage(URL.createObjectURL(blob)); }
        } else image = await this.decodeLandmarkImage(URL.createObjectURL(blob));
        if (this.disposed || !this.map) { image.close?.(); return; }
        this.map.addImage(landmark.assetId, image, { pixelRatio: 2, sdf: false });
      }
      this.landmarkImagesReady = true;
    } catch (error) {
      this.lastError = error;
    } finally {
      this.landmarkImagesLoading = false;
    }
  }

  decodeLandmarkImage(source) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const objectUrl = source;
      image.onload = () => { URL.revokeObjectURL(objectUrl); resolve(image); };
      image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('Could not decode local Atlas landmark artwork.')); };
      image.src = source;
    });
  }

  showLandmarkInspector(landmark) {
    const container = this.map?.getContainer?.();
    if (!container || typeof document === 'undefined') return;
    this.landmarkInspector?.remove();
    const panel = document.createElement('section');
    panel.className = 'atlas-landmark-inspector';
    panel.setAttribute('aria-label', `Informacje o obiekcie: ${landmark.name}`);
    const title = document.createElement('strong');
    title.textContent = landmark.name;
    const description = document.createElement('p');
    description.textContent = 'Autorska ilustracja zakotwiczona w lokalizacji obiektu. Nie jest dokładną rekonstrukcją ani granicą ochrony.';
    const close = document.createElement('button');
    close.type = 'button'; close.className = 'atlas-landmark-inspector__close';
    close.setAttribute('aria-label', 'Zamknij informacje o obiekcie'); close.textContent = '×';
    close.addEventListener('click', () => { panel.remove(); if (this.landmarkInspector === panel) this.landmarkInspector = null; });
    panel.append(title, close, description);
    container.append(panel);
    this.landmarkInspector = panel;
    this.onLandmarkSelect?.(landmark);
  }

  getCamera() {
    if (!this.map) return null;
    const center = this.map.getCenter();
    return { center: [center.lat, center.lng], zoom: this.map.getZoom() };
  }

  setWorkspace(workspace) {
    const valid = new Set(['transport', 'planning', 'passengers', 'development', 'operations']);
    this.workspace = valid.has(workspace) ? workspace : 'transport';
    if (this.container?.dataset) this.container.dataset.atlasWorkspace = this.workspace;
    return this.workspace;
  }

  setTheme(theme) {
    this.theme = ['city', 'network', 'midnight'].includes(theme) ? theme : 'city';
    const map = this.map;
    if (!map || !this.loaded || typeof map.setPaintProperty !== 'function') return this.theme;
    // Keep an explicit, inspectable MapLibre style document per Atlas theme,
    // then apply its paint to the live style so sources, camera and user layers survive.
    this.fullStyle = buildAtlasCityStyle(this.pmtilesUrl, this.theme);
    for (const layer of this.fullStyle.layers) {
      for (const [property, value] of Object.entries(layer.paint || {})) {
        try { map.setPaintProperty(layer.id, property, value); } catch { /* A theme can be selected before optional data layers exist. */ }
      }
    }
    try { map.setPaintProperty('urbanflow-transit-casing', 'line-color', this.theme === 'midnight' ? '#102221' : '#fffdf6'); } catch { /* Transit layers are installed after the base style loads. */ }
    try { map.setPaintProperty('osm-land-canopy', 'fill-opacity', this.theme === 'midnight' ? 0.2 : ['interpolate', ['linear'], ['zoom'], 10, 0.16, 16, 0.4]); } catch { /* Canopy is optional in extracts. */ }
    return this.theme;
  }

  resize() { this.map?.resize(); }
  fitBounds(bounds, options) { this.map?.fitBounds(bounds, options); }
  fitLatLngBounds(points, options = {}) {
    const valid = (points || []).filter(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]));
    if (!valid.length || !this.map) return false;
    const longitudes = valid.map(point => point[1]);
    const latitudes = valid.map(point => point[0]);
    const bounds = [[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]];
    this.map.fitBounds(bounds, options);
    return true;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.loaded = false;
    for (const marker of this.markers.values()) marker.remove();
    this.markers.clear();
    for (const marker of this.protectedMarkers.values()) marker.remove();
    this.protectedMarkers.clear();
    this.landmarkInspector?.remove(); this.landmarkInspector = null;
    for (const entry of this.vehicleMarkers.values()) entry.marker.remove();
    this.vehicleMarkers.clear();
    const map = this.map;
    this.map = null;
    if (map && this.contextLost) map.getCanvas?.()?.removeEventListener('webglcontextlost', this.contextLost);
    map?.remove();
    this.contextLost = null;
  }
}
