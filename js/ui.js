// Общие UI-компоненты: toast, modal, confirm, empty state, spinner, поля форм, логотип, переключатель языка.
import { h } from "./util.js";
import { t, getLang, setLang } from "./i18n.js";

export function toast(msg, kind = "info", ms = 3600) {
  let box = document.getElementById("toasts");
  if (!box) { box = h("div", { id: "toasts", class: "toasts", role: "status", "aria-live": "polite" }); document.body.appendChild(box); }
  const el = h("div", { class: "toast toast-" + kind }, msg);
  box.appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 250); }, ms);
}
export const ok = (m) => toast(m, "ok");
export const err = (m) => toast(m, "err", 5200);

export function modal(title, body, { wide = false, onClose } = {}) {
  const prev = document.activeElement;
  const close = () => { back.remove(); document.removeEventListener("keydown", onKey); if (prev && prev.focus) prev.focus(); if (onClose) onClose(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const box = h("div", { class: "modal" + (wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title },
    h("div", { class: "modal-head" }, h("h3", null, title), h("button", { class: "icon-btn", type: "button", "aria-label": t("common.close"), onclick: close }, "✕")),
    h("div", { class: "modal-body" }, body));
  const back = h("div", { class: "modal-back", onclick: (e) => { if (e.target === back) close(); } }, box);
  document.body.appendChild(back);
  document.addEventListener("keydown", onKey);
  const first = box.querySelector("input,textarea,select,button.primary");
  if (first) first.focus();
  return { close, box };
}

export function confirmDialog(message, { okLabel, danger = false, reason = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; m.close(); resolve(v); };
    const ta = reason ? h("textarea", { rows: 3, maxlength: 300, placeholder: t("common.reason_ph") }) : null;
    const m = modal(t("common.confirm"), h("div", { class: "stack" },
      h("p", null, message), ta,
      h("div", { class: "row end" },
        h("button", { class: "btn", type: "button", onclick: () => finish(null) }, t("common.cancel")),
        h("button", { class: "btn " + (danger ? "danger" : "primary"), type: "button", onclick: () => finish(reason ? (ta.value.trim() || "") : true) }, okLabel || t("common.ok")))),
      { onClose: () => { if (!done) { done = true; resolve(null); } } });
  });
}

export const spinner = () => h("div", { class: "spinner", role: "progressbar", "aria-label": t("common.loading") });
export const loading = () => h("div", { class: "center-pad" }, spinner());
export const emptyState = (title, text, action) =>
  h("div", { class: "empty" }, h("div", { class: "empty-ico", "aria-hidden": "true" }, "🌿"), h("h3", null, title), text ? h("p", null, text) : null, action || null);
export const errorState = (text) => h("div", { class: "empty err" }, h("div", { class: "empty-ico" }, "⚠️"), h("p", null, text || t("err.generic")));

export const badge = (text, kind = "neutral") => h("span", { class: "badge badge-" + kind }, text);

export function field(label, input, { hint, error, id } = {}) {
  const fid = id || "f" + Math.random().toString(36).slice(2, 8);
  if (input && input.setAttribute && !input.id) input.id = fid;
  const hintEl = hint ? h("div", { class: "hint" }, hint) : null;
  const errEl = h("div", { class: "field-err", role: "alert" }, error || "");
  const wrap = h("div", { class: "field" }, h("label", { for: input.id }, label), input, hintEl, errEl);
  wrap.setError = (m) => { errEl.textContent = m || ""; wrap.classList.toggle("bad", !!m); };
  return wrap;
}
export const input = (attrs) => h("input", attrs);

export const logo = (size = 36) =>
  h("span", { class: "logo" }, h("img", { src: "assets/hamster.jpg", alt: "", width: size, height: size }), h("span", { class: "logo-t" }, "Eat1st"));

export function langSwitch(onChange) {
  const mk = (code, label) => h("button", {
    type: "button", class: "lang-btn" + (getLang() === code ? " on" : ""), "aria-pressed": String(getLang() === code),
    onclick: () => { setLang(code); if (onChange) onChange(); }
  }, label);
  return h("div", { class: "lang-switch", role: "group", "aria-label": "Language" }, mk("ru", "RU"), mk("kk", "KZ"));
}

// Блокирует кнопку на время async-действия и показывает понятную ошибку.
export async function withBusy(btn, fn, errMap) {
  if (btn.disabled) return;
  btn.disabled = true;
  try { return await fn(); }
  catch (e) { console.error(e); err(errMap ? errMap(e) : humanError(e)); }
  finally { btn.disabled = false; }
}
export function humanError(e) {
  const code = (e && (e.code || e.message)) || "";
  if (/permission-denied/.test(code)) return t("err.denied");
  if (/unavailable|network/.test(code)) return t("err.network");
  const key = "err." + String(code).replace(/^.*\//, "");
  const s = t(key);
  return s === key ? t("err.generic") : s;
}
