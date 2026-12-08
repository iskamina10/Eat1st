import { h, okPerson, normPhone, okEmail, okBin, okAddr, okPassword, igNorm, fill } from "../util.js";
import { S } from "../state.js";
import { CONFIG } from "../config.js";
import { t } from "../i18n.js";
import { field, input, ok, err, humanError, withBusy, logo } from "../ui.js";
import { register, signIn, resetPassword, signInGoogle, signInApple, completeProfile, signOutUser } from "../services/auth.js";
import { pointPicker, mapsReady } from "../services/geo.js";
import { go, HOME } from "../router.js";
import { publicShell } from "./layout.js";
import { inBounds } from "../util.js";

const hero = () => h("div", { class: "hero" }, h("img", { src: "assets/hamster.jpg", alt: "", width: 72, height: 72 }),
  h("h1", null, "Eat1st"), h("p", { class: "tag" }, t("app.tagline")), h("blockquote", { class: "quote" }, t("quote")));

const socials = () => {
  const p = CONFIG.PROVIDERS, items = [];
  const run = (fn) => async (e) => withBusy(e.currentTarget, async () => { await fn(); });
  if (p.google) items.push(h("button", { type: "button", class: "btn wide", onclick: run(signInGoogle) }, t("auth.google")));
  if (p.apple) items.push(h("button", { type: "button", class: "btn wide", onclick: run(signInApple) }, t("auth.apple")));
  return items.length ? h("div", { class: "stack" }, h("div", { class: "or" }, t("auth.or")), ...items) : null;
};
const authErr = (e) => { const k = "err." + (e.code || e.message); const s = t(k); return s === k ? humanError(e) : s; };

export function loginView(rerender) {
  const email = input({ type: "email", autocomplete: "email", required: true }), pw = input({ type: "password", autocomplete: "current-password", required: true });
  const fe = field(t("auth.email"), email), fp = field(t("auth.password"), pw);
  const form = h("form", { class: "card stack", novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    fe.setError(okEmail(email.value) ? "" : t("auth.err.email")); fp.setError(pw.value ? "" : t("auth.err.password"));
    if (!okEmail(email.value) || !pw.value) return;
    await withBusy(form.querySelector("button[type=submit]"), async () => { await signIn(email.value.trim(), pw.value); }, authErr);
  } }, h("h2", null, t("auth.login.title")), h("p", { class: "muted" }, t("auth.login.sub")), fe, fp,
    h("button", { class: "btn primary wide", type: "submit" }, t("auth.submit.login")),
    h("div", { class: "row between" }, h("a", { href: "#/reset" }, t("auth.forgot")), h("a", { href: "#/register" }, t("auth.to_register"))), socials());
  return publicShell(h("div", { class: "stack" }, hero(), form), rerender);
}

export function resetView(rerender) {
  const email = input({ type: "email", required: true }); const fe = field(t("auth.email"), email);
  const form = h("form", { class: "card stack", novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    if (!okEmail(email.value)) { fe.setError(t("auth.err.email")); return; }
    await withBusy(form.querySelector("button[type=submit]"), async () => { try { await resetPassword(email.value.trim()); } catch (e) { if (!/user-not-found/.test(e.code || "")) throw e; } ok(t("auth.reset.sent")); }, authErr);
  } }, h("h2", null, t("auth.reset.title")), fe, h("button", { class: "btn primary wide", type: "submit" }, t("auth.reset.send")), h("a", { href: "#/login" }, t("auth.to_login")));
  return publicShell(form, rerender);
}

// Форма регистрации и «завершения профиля». mode: 'register' | 'complete'
export function registerView(rerender, mode = "register") {
  let roleSel = null;
  const root = h("div", { class: "stack" });
  const draw = () => {
    fill(root, mode === "register" ? hero() : h("h2", null, t("auth.complete.title")), mode === "complete" ? h("p", { class: "muted" }, t("auth.complete.text")) : null,
      roleSel ? form(roleSel) : picker());
  };
  const picker = () => h("div", { class: "card stack" }, h("h2", null, t("auth.register.title")), h("p", { class: "muted" }, t("auth.register.sub")),
    ...["donor", "receiver"].map((r) => h("button", { type: "button", class: "role-card role-" + r, onclick: () => { roleSel = r; draw(); } },
      h("strong", null, t("auth.role." + r)), h("span", null, t("auth.role." + r + ".d")))),
    mode === "register" ? h("div", { class: "row between" }, h("a", { href: "#/login" }, t("auth.to_login"))) : h("button", { class: "btn ghost", type: "button", onclick: async () => { await signOutUser(); go("/login"); } }, t("nav.logout")), mode === "register" ? socials() : null);

  const form = (r) => {
    const isDonor = r === "donor";
    const f = {
      name: input({ autocomplete: "name", maxlength: 80, value: S.user && S.user.displayName || "" }),
      email: input({ type: "email", autocomplete: "email", value: S.user ? S.user.email : "", disabled: !!S.user }),
      phone: input({ type: "tel", autocomplete: "tel", placeholder: "+7 700 000 00 00" }),
      pw: input({ type: "password", autocomplete: "new-password" }), pw2: input({ type: "password", autocomplete: "new-password" }),
      bizName: input({ maxlength: 60 }), bizType: h("select", null, h("option", { value: "" }, "—"), ...CONFIG.BUSINESS_TYPES.map((b) => h("option", { value: b }, t("btype." + b)))),
      bin: input({ inputmode: "numeric", maxlength: 12, placeholder: "123456789012" }), address: input({ maxlength: 120, autocomplete: "street-address" }),
      ig: input({ maxlength: 40, placeholder: "@" }), agree: input({ type: "checkbox" })
    };
    let point = null;
    const F = {
      name: field(t(isDonor ? "auth.biz.contact" : "auth.name"), f.name), email: field(t("auth.email"), f.email), phone: field(t(isDonor ? "auth.phone" : "auth.phone.opt"), f.phone),
      pw: field(t("auth.password"), f.pw, { hint: t("auth.password.hint") }), pw2: field(t("auth.password2"), f.pw2),
      bizName: field(t("auth.biz.name"), f.bizName), bizType: field(t("auth.biz.type"), f.bizType), bin: field(t("auth.biz.bin"), f.bin),
      address: field(t("auth.biz.address"), f.address)
    };
    const picker = isDonor ? pointPicker({ onPick: (p) => { point = p; coordErr.textContent = ""; }, address: () => f.address.value.trim() }) : null;
    const coordErr = h("div", { class: "field-err" });
    const agreeErr = h("div", { class: "field-err" });
    const submit = h("button", { class: "btn primary wide", type: "submit" }, t("auth.submit.register"));
    const fm = h("form", { class: "card stack", novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      let bad = false; const chk = (c, fld, key) => { fld.setError(c ? "" : t(key)); if (!c) bad = true; };
      chk(okPerson(f.name.value), F.name, "auth.err.name");
      const phone = normPhone(f.phone.value);
      chk(isDonor ? !!phone : (!f.phone.value.trim() || !!phone), F.phone, "auth.err.phone");
      if (!S.user) { chk(okEmail(f.email.value), F.email, "auth.err.email"); chk(okPassword(f.pw.value), F.pw, "auth.err.password"); chk(f.pw.value === f.pw2.value, F.pw2, "auth.err.password2"); }
      if (isDonor) {
        chk(f.bizName.value.trim().length >= 2 && f.bizName.value.trim().length <= 60, F.bizName, "auth.err.biz");
        chk(!!f.bizType.value, F.bizType, "auth.err.type"); chk(okBin(f.bin.value), F.bin, "auth.err.bin"); chk(okAddr(f.address.value), F.address, "auth.err.address");
        if (!point || !inBounds(point.lat, point.lng)) { coordErr.textContent = t("auth.err.coords"); bad = true; }
      }
      if (!f.agree.checked) { agreeErr.textContent = t("auth.err.agree"); bad = true; } else agreeErr.textContent = "";
      if (bad) return;
      const d = { name: f.name.value.trim().replace(/\s+/g, " "), email: (S.user ? S.user.email : f.email.value.trim()), phone: phone || "" };
      if (isDonor) Object.assign(d, { bizName: f.bizName.value.trim(), bizType: f.bizType.value, bin: f.bin.value.trim(), address: f.address.value.trim(), lat: point.lat, lng: point.lng });
      await withBusy(submit, async () => {
        if (S.user) await completeProfile(r, d); else await register(r, d, f.pw.value);
        go(HOME[r]);
      }, (e) => { const m = authErr(e); return /permission-denied/.test(e.code || "") && isDonor ? t("err.bin_taken") : m; });
    } },
      h("div", { class: "row between" }, h("h2", null, t("auth.role." + r)), h("button", { type: "button", class: "btn small ghost", onclick: () => { roleSel = null; draw(); } }, t("common.back"))),
      isDonor ? h("p", { class: "hint" }, t("auth.donor.notice")) : null,
      isDonor ? F.bizName : null, isDonor ? F.bizType : null, isDonor ? F.bin : null, F.name, F.phone, F.email, S.user ? null : F.pw, S.user ? null : F.pw2,
      isDonor ? F.address : null, isDonor ? h("div", { class: "stack" }, h("label", null, t("auth.biz.coords")), h("p", { class: "hint" }, t("auth.biz.map_hint")), picker, coordErr) : null,
      h("label", { class: "check" }, f.agree, h("span", null, t("auth.agree"), " ", h("a", { href: "#/legal/terms", target: "_blank" }, "→"))), agreeErr, submit,
      mode === "register" ? h("a", { href: "#/login" }, t("auth.to_login")) : null);
    if (picker) setTimeout(() => picker.init(), 60);
    return fm;
  };
  draw();
  return publicShell(root, rerender);
}

export function blockedView(rerender) {
  return publicShell(h("div", { class: "card stack center" }, h("h2", null, t("auth.blocked.title")), h("p", null, t("auth.blocked.text")),
    h("button", { class: "btn", type: "button", onclick: async () => { await signOutUser(); go("/login"); } }, t("nav.logout"))), rerender);
}
