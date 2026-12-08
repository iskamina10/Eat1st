// Централизованные переводы RU/KZ. Тексты лежат в js/lang/*.js, здесь только движок.
import common from "./lang/common.js";
import auth from "./lang/auth.js";
import receiver from "./lang/receiver.js";
import donor from "./lang/donor.js";
import admin from "./lang/admin.js";
import legal from "./lang/legal.js";

export const DICT = { ru: {}, kk: {} };
[common, auth, receiver, donor, admin, legal].forEach((m) => {
  Object.assign(DICT.ru, m.ru); Object.assign(DICT.kk, m.kk);
});

let lang = "ru";
try {
  const saved = localStorage.getItem("eat1st_lang");
  lang = saved === "kk" || saved === "ru" ? saved : (navigator.language || "").toLowerCase().startsWith("kk") ? "kk" : "ru";
} catch (e) {}
const listeners = new Set();

export const getLang = () => lang;
export const onLang = (f) => { listeners.add(f); return () => listeners.delete(f); };
export function setLang(l) {
  if (l !== "ru" && l !== "kk") return;
  lang = l;
  try { localStorage.setItem("eat1st_lang", l); } catch (e) {}
  document.documentElement.lang = l;
  listeners.forEach((f) => f(l));
}
export function t(key, params) {
  let s = DICT[lang][key];
  if (s == null) { s = DICT.ru[key]; if (s == null) { console.warn("[i18n] нет ключа:", key); return key; } }
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => (params[k] != null ? params[k] : m)) : s;
}
document.documentElement.lang = lang;
