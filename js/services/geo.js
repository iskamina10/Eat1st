// Карта Leaflet + OSM. Геолокация запрашивается ТОЛЬКО по нажатию кнопки; есть ручной выбор точки и поиск адреса (Nominatim).
import { h } from "../util.js";
import { CONFIG } from "../config.js";
import { S, emit } from "../state.js";
import { t } from "../i18n.js";
import { inBounds } from "../util.js";
import { toast } from "../ui.js";

const L = () => window.L;
export const mapsReady = () => !!window.L;

export function makeMap(el, { center, zoom } = {}) {
  const c = center || { lat: CONFIG.CITY.lat, lng: CONFIG.CITY.lng };
  const map = L().map(el, { zoomControl: true }).setView([c.lat, c.lng], zoom || CONFIG.CITY.zoom);
  L().tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
  setTimeout(() => map.invalidateSize(), 150);
  return map;
}

export async function geocode(q) {
  const url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=ru&countrycodes=kz&viewbox=" +
    `${CONFIG.BOUNDS.minLng},${CONFIG.BOUNDS.maxLat},${CONFIG.BOUNDS.maxLng},${CONFIG.BOUNDS.minLat}&bounded=1&q=` + encodeURIComponent(q);
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error("geocode");
  const j = await r.json();
  return j[0] ? { lat: +j[0].lat, lng: +j[0].lon, label: j[0].display_name } : null;
}

// Выбор точки: клик по карте, перетаскивание маркера, поиск адреса. onPick({lat,lng}) вызывается при каждом изменении.
export function pointPicker({ value, onPick, address }) {
  const box = h("div", { class: "map-box" });
  const info = h("div", { class: "hint" });
  let marker = null, map = null;
  const set = (p, fly) => {
    if (!inBounds(p.lat, p.lng)) { toast(t("auth.err.coords"), "err"); return; }
    if (!marker) { marker = L().marker([p.lat, p.lng], { draggable: true }).addTo(map); marker.on("dragend", () => { const q = marker.getLatLng(); set({ lat: q.lat, lng: q.lng }); }); }
    else marker.setLatLng([p.lat, p.lng]);
    if (fly) map.setView([p.lat, p.lng], 16);
    info.textContent = p.lat.toFixed(5) + ", " + p.lng.toFixed(5);
    onPick({ lat: p.lat, lng: p.lng });
  };
  const search = h("button", { type: "button", class: "btn small", onclick: async (e) => {
    const q = address && address();
    if (!q) return;
    e.target.disabled = true;
    try { const r = await geocode("Караганда, " + q); if (r) set(r, true); else toast(t("map.not_found"), "err"); }
    catch (x) { toast(t("err.network"), "err"); } finally { e.target.disabled = false; }
  } }, t("map.find_address"));
  const mount = () => { map = makeMap(box, { center: value, zoom: value ? 16 : undefined }); map.on("click", (e) => set({ lat: e.latlng.lat, lng: e.latlng.lng })); if (value) set(value); };
  const wrap = h("div", { class: "stack" }, h("div", { class: "row" }, search), box, info);
  wrap.init = () => { if (!map && mapsReady()) mount(); else if (map) map.invalidateSize(); };
  return wrap;
}

// Геолокация — только по запросу пользователя.
export function locateMe(onDone) {
  if (!navigator.geolocation) { toast(t("map.no_geo"), "err"); return; }
  navigator.geolocation.getCurrentPosition(
    (p) => { S.pos = { lat: p.coords.latitude, lng: p.coords.longitude, source: "gps" }; emit(); if (onDone) onDone(S.pos); },
    () => toast(t("map.geo_denied"), "err"),
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
  );
}
export function setManualPos(p) { S.pos = { ...p, source: "manual" }; emit(); }
