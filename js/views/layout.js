import { h } from "../util.js";
import { S, role } from "../state.js";
import { t } from "../i18n.js";
import { logo, langSwitch } from "../ui.js";
import { signOutUser, isVerified, resendVerification, refreshVerification } from "../services/auth.js";
import { go, current } from "../router.js";
import { ok, err, humanError } from "../ui.js";

const NAV = {
  receiver: [["/", "nav.feed"], ["/map", "nav.map"], ["/my", "nav.reservations"], ["/favorites", "nav.favorites"], ["/profile", "nav.profile"]],
  donor: [["/donor", "nav.dashboard"], ["/donor/listings", "nav.listings"], ["/donor/add", "nav.add"], ["/donor/reservations", "nav.reservations"], ["/donor/business", "nav.business"], ["/donor/settings", "nav.settings"]],
  admin: [["/admin", "nav.metrics"], ["/admin/businesses", "nav.businesses"], ["/admin/users", "nav.users"], ["/admin/listings", "nav.moderation"], ["/admin/reservations", "nav.reservations"], ["/admin/complaints", "nav.complaints"]]
};

export function verifyBanner() {
  if (!S.user || isVerified() || S.isAdmin) return null;
  const b = h("div", { class: "banner warn" }, h("span", null, t("auth.verify.text", { email: S.user.email })),
    h("div", { class: "row" },
      h("button", { class: "btn small", type: "button", onclick: async () => { try { await resendVerification(); ok(t("auth.verify.resent")); } catch (e) { err(humanError(e)); } } }, t("auth.verify.resend")),
      h("button", { class: "btn small primary", type: "button", onclick: async () => { try { if (await refreshVerification()) ok(t("common.saved")); else err(t("auth.verify.not_yet")); } catch (e) { err(humanError(e)); } } }, t("auth.verify.done"))));
  return b;
}

// Оболочка для авторизованных ролей. content — готовый DOM страницы.
export function shell(content, rerender) {
  const r = role();
  const cur = current();
  const items = NAV[r] || [];
  const link = (p, k) => h("a", { href: "#" + p, class: "nav-link" + (cur === p || (p !== "/" && p.length > 6 && cur.startsWith(p + "/")) ? " on" : "") }, t(k));
  const bell = r === "admin" ? null : h("a", { href: "#/notifications", class: "bell", "aria-label": t("nav.notifications") }, "🔔", S.unread ? h("b", { class: "dot" }, String(S.unread > 99 ? "99+" : S.unread)) : null);
  const head = h("header", { class: "topbar " + (r === "donor" ? "t-donor" : r === "admin" ? "t-admin" : "t-recv") },
    h("a", { href: "#" + ({ donor: "/donor", admin: "/admin" }[r] || "/"), class: "brand" }, logo(32)),
    h("nav", { class: "nav" }, ...items.map(([p, k]) => link(p, k))),
    h("div", { class: "top-right" }, bell, langSwitch(rerender),
      h("span", { class: "role-chip" }, t("role." + r)),
      h("button", { class: "btn small ghost", type: "button", onclick: async () => { await signOutUser(); go("/login"); } }, t("nav.logout"))));
  const tabs = h("nav", { class: "tabbar" }, ...items.map(([p, k]) => link(p, k)));
  const foot = h("footer", { class: "foot" }, h("a", { href: "#/legal/terms" }, t("nav.legal")), h("span", null, t("footer.disclaimer")));
  return h("div", { class: "app app-" + r }, head, verifyBanner(), h("main", { class: "page" }, content), foot, tabs);
}

export function publicShell(content, rerender) {
  return h("div", { class: "app app-public" },
    h("header", { class: "topbar t-public" }, h("a", { href: "#/login", class: "brand" }, logo(32)), h("div", { class: "top-right" }, langSwitch(rerender), h("a", { class: "btn small ghost", href: "#/legal/terms" }, t("nav.legal")))),
    h("main", { class: "page narrow" }, content),
    h("footer", { class: "foot" }, h("span", null, t("footer.disclaimer"))));
}
