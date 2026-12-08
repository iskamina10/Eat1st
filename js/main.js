import { h, clear, fill } from "./util.js";
import { S, subscribe, emit, role } from "./state.js";
import { t, onLang } from "./i18n.js";
import { initAuth } from "./services/auth.js";
import * as D from "./services/data.js";
import { route, resolve, go, current, HOME } from "./router.js";
import { shell, publicShell } from "./views/layout.js";
import { loginView, registerView, resetView, blockedView } from "./views/auth.js";
import * as R from "./views/receiver.js";
import * as Dn from "./views/donor.js";
import * as A from "./views/admin.js";
import { legalView } from "./views/legal.js";
import { notificationsView } from "./views/shared.js";
import { loading, toast } from "./ui.js";

const root = document.getElementById("app");
let subs = [];
const dispose = () => { subs.forEach((f) => { try { f(); } catch (e) {} }); subs = []; };

const notifPage = (ctx) => { const box = h("div"); const paint = () => fill(box, notificationsView()); paint(); ctx.sub(subscribe(paint)); return box; };

const rcv = ["receiver"], dnr = ["donor"], adm = ["admin"];
route("/login", { public: true, auth: true, view: (c) => loginView(c.rerender) });
route("/register", { public: true, auth: true, view: (c) => registerView(c.rerender) });
route("/reset", { public: true, auth: true, view: (c) => resetView(c.rerender) });
route("/complete", { public: true, complete: true, view: (c) => registerView(c.rerender, "complete") });
route("/blocked", { public: true, blocked: true, view: (c) => blockedView(c.rerender) });
route("/legal/:p", { public: true, shell: "any", view: legalView });
route("/", { roles: rcv, view: R.feedView });
route("/map", { roles: rcv, view: R.mapView });
route("/l/:id", { roles: rcv, view: R.listingView });
route("/my", { roles: rcv, view: R.myReservationsView });
route("/favorites", { roles: rcv, view: R.favoritesView });
route("/profile", { roles: rcv, view: () => R.receiverProfileView() });
route("/notifications", { roles: ["receiver", "donor"], view: notifPage });
route("/donor", { roles: dnr, view: Dn.dashboardView });
route("/donor/listings", { roles: dnr, view: Dn.listingsView });
route("/donor/add", { roles: dnr, view: Dn.listingFormView });
route("/donor/edit/:id", { roles: dnr, view: Dn.listingFormView });
route("/donor/reservations", { roles: dnr, view: Dn.donorReservationsView });
route("/donor/business", { roles: dnr, view: Dn.businessView });
route("/donor/settings", { roles: dnr, view: () => Dn.donorSettingsView() });
route("/admin", { roles: adm, view: A.adminMetricsView });
route("/admin/businesses", { roles: adm, view: A.adminBusinessesView });
route("/admin/users", { roles: adm, view: A.adminUsersView });
route("/admin/listings", { roles: adm, view: A.adminListingsView });
route("/admin/reservations", { roles: adm, view: A.adminReservationsView });
route("/admin/complaints", { roles: adm, view: A.adminComplaintsView });

function render() {
  dispose();
  window.scrollTo(0, 0);
  if (!S.authReady) { fill(root, h("div", { class: "splash" }, loading())); return; }
  const path = current();
  const r = resolve(path);
  if (r.wait) { fill(root, h("div", { class: "splash" }, loading())); return; }
  if (r.redirect) { go(r.redirect); return; }
  const { def, params } = r;
  // Единая точка пост-авторизационной навигации: роль берётся из Firestore, а не «общей главной».
  if (def.auth && S.user) {
    if (S.registering) { fill(root, h("div", { class: "splash" }, loading())); return; }
    if (S.profile === undefined) { fill(root, h("div", { class: "splash" }, loading())); return; }
    if (role()) { go(HOME[role()]); return; }
    go("/complete"); return;
  }
  if (def.complete && (!S.user || role())) { go(S.user ? HOME[role()] : "/login"); return; }
  const ctx = { params, rerender: render, sub: (f) => { subs.push(f); return f; } };
  const view = def.view(ctx);
  let out = view;
  if (!def.public || def.shell === "any" && S.user && role()) out = shell(view, render);
  else if (def.shell === "any") out = publicShell(view, render);
  fill(root, out);
}

const sig = () => [S.authReady, S.user && S.user.uid, S.user && S.user.emailVerified, S.profile === undefined ? "u" : S.profile === null ? "n" : S.profile.role + S.profile.status, S.isAdmin, S.registering].join("|");
let last = "";
subscribe(() => { const s = sig(); if (s !== last) { last = s; render(); } });
window.addEventListener("hashchange", render);
onLang(() => { document.title = "Eat1st — " + t("app.tagline"); render(); });

// Уведомления: подписка пока есть пользователь с ролью (кроме админа).
let unN = null, seen = null, nUid = null;
subscribe(() => {
  const uid = S.user && S.profile && !S.isAdmin ? S.user.uid : null;
  if (uid === nUid) return;
  if (unN) { unN(); unN = null; } nUid = uid; S.notifications = []; S.unread = 0; seen = null;
  if (!uid) return;
  unN = D.watchNotifications(uid, (list) => {
    if (!list) return;
    const fresh = list.filter((n) => !n.read);
    if (seen) fresh.filter((n) => !seen.has(n.id)).forEach((n) => toast(t("notif." + n.type, n.params || {}), "info", 5000));
    seen = new Set(list.map((n) => n.id));
    S.notifications = list; S.unread = fresh.length;
    const bell = document.querySelector(".bell");
    if (bell) { const dot = bell.querySelector(".dot"); if (dot) dot.remove(); if (S.unread) bell.append(h("b", { class: "dot" }, String(S.unread > 99 ? "99+" : S.unread))); }
    emit();
  });
});

document.title = "Eat1st — " + t("app.tagline");
initAuth();
