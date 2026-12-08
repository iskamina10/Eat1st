import { h } from "../util.js";
import { t } from "../i18n.js";
import { S } from "../state.js";

const PAGES = { terms: "legal.terms", rules: "legal.rules", shelf: "legal.shelf", privacy: "legal.privacy", complaints: "legal.complaints" };
// Тексты — в js/lang/legal.js (RU/KZ). Структура: {key}.title и {key}.p1..pN
export function legalView(ctx) {
  const key = PAGES[ctx.params[0]] ? ctx.params[0] : "terms";
  const base = "legal." + key;
  const paras = [];
  for (let i = 1; i <= 12; i++) { const k = base + ".p" + i, v = t(k); if (v === k) break; paras.push(h("p", null, v)); }
  const tabs = h("div", { class: "chips" }, ...Object.entries(PAGES).map(([k, l]) => h("a", { class: "chip" + (k === key ? " on" : ""), href: "#/legal/" + k }, t(l))));
  return h("div", { class: "stack" }, h("a", { class: "muted", href: S.user ? "#/" : "#/login", onclick: () => history.back() }, "← " + t("common.back")), tabs, h("h2", null, t(base)),
    h("div", { class: "card prose" }, ...paras), h("p", { class: "muted small" }, t("legal.review_note")));
}
