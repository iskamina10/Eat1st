// Заглушка Leaflet для тестов UI (реальные тайлы OSM в песочнице недоступны). Проверяет только вызовы API и логику выбора точки.
(function () {
  window.__markers = []; window.__maps = [];
  const chain = (o) => new Proxy(o, { get: (t, k) => (k in t ? t[k] : () => chain(t)) });
  window.L = {
    map(el) { const m = { el, handlers: {}, on(e, f) { this.handlers[e] = f; return this; }, setView() { return this; }, invalidateSize() {}, remove() {}, fire(e, p) { this.handlers[e] && this.handlers[e](p); }, addLayer() {} }; window.__maps.push(m); return m; },
    tileLayer() { return { addTo() { return this; } }; },
    layerGroup() { return { clearLayers() { window.__markers.length = 0; }, addTo() { return this; } }; },
    marker(ll, o) { const m = { ll, popup: "", draggable: o && o.draggable, handlers: {}, bindPopup(h) { this.popup = h; return this; }, addTo(layer) { window.__markers.push(this); return this; }, on(e, f) { this.handlers[e] = f; return this; }, setLatLng(p) { this.ll = p; return this; }, getLatLng() { return { lat: this.ll[0], lng: this.ll[1] }; } }; return m; },
    circleMarker() { return { addTo() { return this; }, bindTooltip() { return this; }, remove() {} }; }
  };
})();
