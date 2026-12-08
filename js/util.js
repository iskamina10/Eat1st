import { t, getLang } from "./i18n.js";
import { CONFIG } from "./config.js";

/* ---------- DOM ---------- */
function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
}
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  let value;
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "value") value = v;
      else if (k === "checked") el.checked = !!v;
      else if (k === "disabled") el.disabled = !!v;
      else if (v === true) el.setAttribute(k, "");
      else el.setAttribute(k, v);
    }
  }
  append(el, kids);
  if (value !== undefined) el.value = value;
  return el;
}
// Безопасная замена содержимого: null/false пропускаются (нативный replaceChildren(null) выводит текст «null»).
export const fill = (el, ...kids) => { clear(el); append(el, kids); return el; };
export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
export const mount = (el, ...kids) => { clear(el); append(el, kids); return el; };

/* ---------- время и деньги ---------- */
export const tsMs = (v) => (v == null ? null : typeof v === "number" ? v : v.toMillis ? v.toMillis() : v.seconds ? v.seconds * 1000 : new Date(v).getTime());
export const money = (n) => (Number(n) || 0).toLocaleString("ru-RU") + " ₸";
export function timeLeft(ms, now = Date.now()) {
  const m = Math.round((ms - now) / 60000);
  if (m <= 0) return null;
  return m >= 60 ? t("time.hm", { h: Math.floor(m / 60), m: m % 60 }) : t("time.m", { m });
}
export const fmtTime = (ms) => new Date(ms).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
export const fmtDateTime = (ms) => ms == null ? "—" : new Date(ms).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const fmtDate = (ms) => ms == null ? "—" : new Date(ms).toLocaleDateString("ru-RU");
export const dtLocal = (ms) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

/* ---------- расстояние ---------- */
export function haversineKm(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371, r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lng - a.lng) * r;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
export const fmtKm = (k) => (k == null ? "" : k < 1 ? Math.round(k * 1000) + " " + t("unit.m") : k.toFixed(1) + " " + t("unit.km"));
export const inBounds = (lat, lng) => lat >= CONFIG.BOUNDS.minLat && lat <= CONFIG.BOUNDS.maxLat && lng >= CONFIG.BOUNDS.minLng && lng <= CONFIG.BOUNDS.maxLng;
export const routeLinks = (lat, lng) => ({
  google: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
  twogis: `https://2gis.kz/karaganda?m=${lng},${lat}/16`
});

/* ---------- валидация ---------- */
export const words = (v) => String(v || "").trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
export function okPerson(v) {
  const w = words(v);
  return w.length >= 2 && w.length <= 4 && w.every((x) => x.length >= 2 && /^\p{L}[\p{L}'’\-]*$/u.test(x));
}
export function normPhone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.length === 11 && (d[0] === "8" || d[0] === "7")) d = "7" + d.slice(1);
  else if (d.length === 10) d = "7" + d;
  else return null;
  return /^7[67]\d{9}$/.test(d) ? `+7 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7, 9)} ${d.slice(9)}` : null;
}
export const okEmail = (v) => { const s = String(v || "").trim(); return s.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s); };
// Проверка ФОРМАТА БИН/ИИН (12 цифр, месяц, контрольная сумма). Это НЕ подтверждение существования предприятия.
export function okBin(v) {
  const s = String(v || "").replace(/\s/g, "");
  if (!/^\d{12}$/.test(s)) return false;
  const d = s.split("").map(Number), mm = d[2] * 10 + d[3];
  if (mm < 1 || mm > 12) return false;
  const w1 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], w2 = [3, 4, 5, 6, 7, 8, 9, 10, 11, 1, 2];
  let c = d.slice(0, 11).reduce((a, x, i) => a + x * w1[i], 0) % 11;
  if (c === 10) { c = d.slice(0, 11).reduce((a, x, i) => a + x * w2[i], 0) % 11; if (c === 10) return false; }
  return c === d[11];
}
export const okAddr = (v) => { const s = String(v || "").trim(); return s.length >= 8 && s.length <= 120 && /\d/.test(s) && /\p{L}/u.test(s); };
export const okPassword = (v) => typeof v === "string" && v.length >= 8 && /\p{L}/u.test(v) && /\d/.test(v);
export const igNorm = (v) => String(v || "").trim().replace(/^@/, "");

/* ---------- изображения: сжатие на клиенте ---------- */
export async function fileToJpeg(file, { max = 900, quality = 0.7, square = true } = {}) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (e) {
    bmp = await new Promise((res, rej) => {
      const im = new Image(), u = URL.createObjectURL(file);
      im.onload = () => { URL.revokeObjectURL(u); res(im); };
      im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("bad image")); };
      im.src = u;
    });
  }
  const w = bmp.width || bmp.naturalWidth, hh = bmp.height || bmp.naturalHeight;
  const s = square ? Math.min(w, hh) : null;
  const sw = square ? s : w, sh = square ? s : hh, sx = square ? (w - s) / 2 : 0, sy = square ? (hh - s) / 2 : 0;
  const k = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement("canvas");
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  c.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}

/* ---------- прочее ---------- */
export const debounce = (f, ms = 250) => { let id; return (...a) => { clearTimeout(id); id = setTimeout(() => f(...a), ms); }; };
export const uidShort = (s) => String(s || "").slice(0, 6);
export const catLabel = (c) => t("cat." + c);
export const typeLabel = (c) => t("btype." + c);
export function avg(b) { return b && b.ratingCount > 0 ? b.ratingSum / b.ratingCount : null; }
export const stars = (n) => (n == null ? "—" : "★ " + n.toFixed(1));
