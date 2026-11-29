export const MAP_RENDER_LAYER_ROLES = Object.freeze([
  'osm-world',
  'heritage',
  'existing-transit',
  'player-infrastructure',
  'simulated-buildings',
  'analytics',
  'atlas-decoration'
]);

const LAYER_ROLE_SET = new Set(MAP_RENDER_LAYER_ROLES);
const ADAPTER_METHODS = Object.freeze([
  'initialize', 'dispose', 'setView', 'setZoom', 'panTo', 'flyTo', 'getZoom', 'fitBounds', 'invalidateSize', 'on', 'off',
  'toContainerPoint', 'toLatLng', 'mouseEventToLatLng', 'addLayer', 'setLayerVisible', 'removeLayer',
  'drawRoute', 'drawStop', 'drawVehicle', 'refreshGeometry', 'setSelection', 'setInteractionEnabled', 'isInteractionEnabled', 'getNativeMap'
]);

/** Application-facing renderer contract. Keep campaign and persistence state outside this object. */
export class MapRendererFacade {
  constructor(adapter, onError = () => {}) {
    if (!adapter || typeof adapter !== 'object') throw new TypeError('A map renderer adapter is required.');
    const missing = ADAPTER_METHODS.filter(method => typeof adapter[method] !== 'function');
    if (missing.length) throw new TypeError(`Map renderer adapter is missing: ${missing.join(', ')}.`);
    this.adapter = adapter;
    this.onError = onError;
    this.initialized = false;
    this.disposed = false;
    this.subscriptions = new Set();
    this.layerRoles = new Map();
  }

  initialize(container, options = {}) {
    if (this.initialized) return this;
    this.disposed = false;
    try {
      this.adapter.initialize(container, options);
      this.initialized = true;
      return this;
    } catch (error) {
      this.reportError(error, 'initialize');
      try { this.adapter.dispose(); } catch (cleanupError) { this.reportError(cleanupError, 'initialize-cleanup'); }
      if (error.cleanupError) this.reportError(error.cleanupError, 'initialize-cleanup');
      this.disposed = true;
      throw error;
    }
  }

  reportError(error, operation) {
    try { this.onError(error, operation); } catch { /* Error reporting must not mask the renderer failure. */ }
  }

  call(method, ...args) {
    if (!this.initialized || this.disposed) throw new Error(`Map renderer is not active (${method}).`);
    try { return this.adapter[method](...args); }
    catch (error) { this.reportError(error, method); throw error; }
  }

  assertRole(role) {
    if (!LAYER_ROLE_SET.has(role)) throw new TypeError(`Unknown map layer role: ${role}`);
    return role;
  }

  dispose() {
    if (this.disposed || !this.initialized) { this.disposed = true; return; }
    for (const unsubscribe of [...this.subscriptions]) {
      try { unsubscribe(); }
      catch (error) { this.reportError(error, 'dispose-unsubscribe'); }
    }
    try { this.adapter.dispose(); }
    catch (error) { this.reportError(error, 'dispose'); }
    finally {
      this.subscriptions.clear();
      this.initialized = false;
      this.disposed = true;
      this.layerRoles.clear();
    }
  }

  get legacyMap() { return this.call('getNativeMap'); }
  setView(center, zoom, options) { return this.call('setView', center, zoom, options); }
  setZoom(zoom, options) { return this.call('setZoom', zoom, options); }
  panTo(center, options) { return this.call('panTo', center, options); }
  flyTo(center, zoom, options) { return this.call('flyTo', center, zoom, options); }
  getZoom() { return this.call('getZoom'); }
  fitBounds(bounds, options) { return this.call('fitBounds', bounds, options); }
  invalidateSize(options) { return this.call('invalidateSize', options); }
  toContainerPoint(latlng) { return this.call('toContainerPoint', latlng); }
  toLatLng(point) { return this.call('toLatLng', point); }
  mouseEventToLatLng(event) { return this.call('mouseEventToLatLng', event); }

  on(eventName, handler) {
    if (typeof handler !== 'function') throw new TypeError('Map event handler must be a function.');
    const nativeUnsubscribe = this.call('on', eventName, handler);
    let active = true;
    const unsubscribe = () => {
      if (!active) return;
      active = false;
      this.subscriptions.delete(unsubscribe);
      try {
        if (typeof nativeUnsubscribe === 'function') nativeUnsubscribe();
        else this.call('off', eventName, handler);
      } catch (error) { this.reportError(error, 'unsubscribe'); throw error; }
    };
    unsubscribe.subscription = { eventName, handler };
    this.subscriptions.add(unsubscribe);
    return unsubscribe;
  }

  off(eventName, handler) {
    let found = false;
    for (const unsubscribe of [...this.subscriptions]) {
      const record = unsubscribe.subscription;
      if (record?.eventName === eventName && (!handler || record.handler === handler)) { found = true; unsubscribe(); }
    }
    if (handler && !found) return this.call('off', eventName, handler);
  }

  addLayer(role, layer) {
    this.assertRole(role);
    if (!layer) throw new TypeError('A renderer layer is required.');
    const result = this.call('addLayer', role, layer);
    this.layerRoles.set(layer, role);
    return result ?? layer;
  }

  setLayerVisible(role, visible) { return this.call('setLayerVisible', this.assertRole(role), Boolean(visible)); }

  removeLayer(role, layer) {
    if (layer === undefined) { layer = role; role = this.layerRoles.get(layer); }
    this.assertRole(role);
    const result = this.call('removeLayer', role, layer);
    this.layerRoles.delete(layer);
    return result;
  }

  roleFor(layer) { return this.layerRoles.get(layer) || null; }

  drawRoute(spec) {
    const role = this.assertRole(spec?.role || 'existing-transit');
    const handle = this.call('drawRoute', { ...spec, role });
    this.addLayer(role, handle.layer || handle.group || handle);
    this.layerRoles.set(handle, role);
    return handle;
  }

  drawStop(spec) {
    const role = this.assertRole(spec?.role || 'existing-transit');
    const handle = this.call('drawStop', { ...spec, role });
    this.addLayer(role, handle.layer || handle);
    this.layerRoles.set(handle, role);
    return handle;
  }

  drawVehicle(spec) {
    const role = this.assertRole(spec?.role || 'existing-transit');
    const handle = this.call('drawVehicle', { ...spec, role });
    this.addLayer(role, handle.layer || handle);
    this.layerRoles.set(handle, role);
    return handle;
  }

  refreshGeometry(handle, geometry) { return this.call('refreshGeometry', handle, geometry); }
  setSelection(selection) { return this.call('setSelection', selection ? { ...selection } : null); }
  setInteractionEnabled(interaction, enabled) { return this.call('setInteractionEnabled', interaction, Boolean(enabled)); }
  isInteractionEnabled(interaction) { return this.call('isInteractionEnabled', interaction); }
}
