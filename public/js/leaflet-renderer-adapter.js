const ROLE_NAMES = new Set([
  'osm-world', 'heritage', 'existing-transit', 'player-infrastructure',
  'simulated-buildings', 'analytics', 'atlas-decoration'
]);

/** Leaflet implementation for the renderer facade. Leaflet-specific work stays inside this adapter. */
export class LeafletRendererAdapter {
  constructor(leaflet = globalThis.L) {
    if (!leaflet) throw new Error('Leaflet is unavailable.');
    this.L = leaflet;
    this.map = null;
    this.roleLayers = new Map();
    this.routeHandles = new Map();
    this.subscriptions = new Set();
    this.selection = null;
    this.disposed = false;
  }

  requireMap() {
    if (!this.map || this.disposed) throw new Error('Leaflet renderer is not active.');
    return this.map;
  }

  initialize(container, options = {}) {
    if (this.map && !this.disposed) return this.map;
    this.disposed = false;
    try {
      this.map = this.L.map(container, options);
      this.roleLayers.clear();
      this.routeHandles.clear();
      return this.map;
    } catch (error) {
      try { this.dispose(); } catch (cleanupError) { error.cleanupError = cleanupError; }
      throw error;
    }
  }

  dispose() {
    if (this.disposed) return;
    const errors = [];
    for (const { eventName, handler } of this.subscriptions) {
      try { this.map?.off(eventName, handler); }
      catch (error) { errors.push(error); }
    }
    this.subscriptions.clear();
    this.roleLayers.clear();
    this.routeHandles.clear();
    this.selection = null;
    const map = this.map;
    this.map = null;
    this.disposed = true;
    try { map?.remove(); }
    catch (error) { errors.push(error); }
    if (errors.length) throw new AggregateError(errors, 'Leaflet adapter cleanup was incomplete.');
  }

  setView(center, zoom, options = {}) { return this.requireMap().setView(center, zoom, options); }
  setZoom(zoom, options = {}) { return this.requireMap().setZoom(zoom, options); }
  panTo(center, options = {}) { return this.requireMap().panTo(center, options); }
  flyTo(center, zoom, options = {}) { return this.requireMap().flyTo(center, zoom, options); }
  getZoom() { return this.requireMap().getZoom(); }
  fitBounds(bounds, options = {}) { return this.requireMap().fitBounds(bounds, options); }
  invalidateSize(options = {}) { return this.requireMap().invalidateSize(options); }
  toContainerPoint(latlng) { return this.requireMap().latLngToContainerPoint(latlng); }
  toLatLng(point) { return this.requireMap().containerPointToLatLng(point); }
  mouseEventToLatLng(event) { return this.requireMap().mouseEventToLatLng(event); }

  on(eventName, handler) {
    const map = this.requireMap();
    map.on(eventName, handler);
    const record = { eventName, handler };
    this.subscriptions.add(record);
    return () => {
      if (!this.subscriptions.delete(record)) return;
      this.map?.off(eventName, handler);
    };
  }

  off(eventName, handler) {
    this.requireMap().off(eventName, handler);
    for (const record of this.subscriptions) if (record.eventName === eventName && record.handler === handler) this.subscriptions.delete(record);
  }

  ensureRole(role) {
    if (!ROLE_NAMES.has(role)) throw new TypeError(`Unknown map layer role: ${role}`);
    let record = this.roleLayers.get(role);
    if (!record) {
      const group = this.L.layerGroup().addTo(this.requireMap());
      record = { group, visible: true, layers: new Set() };
      this.roleLayers.set(role, record);
    }
    return record;
  }

  addLayer(role, layer) {
    const record = this.ensureRole(role);
    if (!record.layers.has(layer)) {
      record.layers.add(layer);
      if (record.visible) layer.addTo(record.group);
    }
    return layer;
  }

  setLayerVisible(role, visible) {
    const record = this.ensureRole(role);
    const next = Boolean(visible);
    if (record.visible === next) return;
    record.visible = next;
    const map = this.requireMap();
    if (next) map.addLayer(record.group);
    else map.removeLayer(record.group);
  }

  removeLayer(role, layer) {
    const record = this.roleLayers.get(role);
    if (!record || !record.layers.delete(layer)) return;
    record.group.removeLayer(layer);
    for (const [id, handle] of this.routeHandles) if (handle.layer === layer) this.routeHandles.delete(id);
  }

  drawRoute(spec) {
    const routeStyle = { ...spec.routeStyle, renderer: spec.renderer, pane: spec.pane || 'routes' };
    const casingStyle = { ...spec.casingStyle, renderer: spec.renderer, pane: spec.pane || 'routes' };
    const accessStyle = { ...spec.accessStyle, renderer: spec.renderer, pane: spec.accessPane || 'routes' };
    const casing = this.L.polyline(spec.coordinates, casingStyle);
    const route = this.L.polyline(spec.coordinates, routeStyle);
    const access = this.L.polyline(spec.accessCoordinates || [], accessStyle);
    const group = this.L.layerGroup([casing, route, access]);
    if (spec.onSelect) route.on('click', spec.onSelect);
    const handle = { kind: 'route', id: spec.id, layer: group, group, casing, route, access };
    this.routeHandles.set(spec.id, handle);
    return handle;
  }

  drawStop(spec) {
    const { kind = 'marker', position, options = {}, icon } = spec;
    if (kind === 'circle') return this.L.circleMarker(position, options);
    return this.L.marker(position, { ...options, ...(icon ? { icon } : {}) });
  }

  drawVehicle(spec) {
    return this.L.marker(spec.position, { ...spec.options, icon: spec.icon });
  }

  refreshGeometry(handle, geometry) {
    if (handle?.kind === 'route') {
      const { coordinates = [], accessCoordinates = [] } = geometry || {};
      handle.casing.setLatLngs(coordinates);
      handle.route.setLatLngs(coordinates);
      handle.access.setLatLngs(accessCoordinates);
      return;
    }
    if (handle?.kind === 'stop' || handle?.kind === 'vehicle' || typeof handle?.setLatLng === 'function') {
      handle.setLatLng(geometry);
      return;
    }
    if (handle?.setLatLngs) { handle.setLatLngs(geometry); return; }
    throw new TypeError('Unsupported renderer geometry handle.');
  }

  setSelection(selection) {
    this.selection = selection;
    for (const [id, handle] of this.routeHandles) {
      const element = handle.route?.getElement?.();
      if (element) element.classList.toggle('renderer-selected', selection?.type === 'line' && selection.id === id);
    }
  }

  setInteractionEnabled(interaction, enabled) {
    const map = this.requireMap();
    const control = map[interaction];
    if (!control || typeof control.enable !== 'function' || typeof control.disable !== 'function') {
      throw new TypeError(`Unsupported map interaction: ${interaction}`);
    }
    if (enabled) control.enable(); else control.disable();
  }

  isInteractionEnabled(interaction) {
    const control = this.requireMap()[interaction];
    if (!control || typeof control.enabled !== 'function') throw new TypeError(`Unsupported map interaction: ${interaction}`);
    return control.enabled();
  }

  getNativeMap() { return this.requireMap(); }
}
