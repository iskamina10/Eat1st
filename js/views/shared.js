import { h, tsMs, money, timeLeft, fmtDateTime, fmtKm, haversineKm, avg, stars, catLabel, fill } from "../util.js";
import { S } from "../state.js";
import { CONFIG } from "../config.js";
import { t } from "../i18n.js";
import { badge, modal, field, input, emptyState, ok, err, humanError, withBusy, loading } from "../ui.js";
import { markRead, markAllRead, createComplaint, submitReview } from "../services/data.js";

// Статус объявления с учётом времени (серверных таймеров на Spark нет — «истёк» выводится из availableUntil).
export function listingState(l, now = Date.now()) {
  if (l.status === "removed") return "removed";
  if (l.status === "hidden") return "hidden";
  if (tsMs(l.availableUntil) <= now) return "ended";
  if (l.availableQuantity <= 0) return "sold_out";
  return "active";
}
export const STATE_KIND = { active: "ok", hidden: "neutral", removed: "bad", sold_out: "warn", ended: "neutral" };
export const RES_KIND = { pending: "warn", completed: "ok", cancelled: "neutral", expired: "bad" };

export const distanceOf = (l) => (S.pos && l.lat != null ? haversineKm(S.pos, l) : null);

export function thumbImg(l, cls = "thumb") {
  return l.thumb ? h("img", { class: cls, src: l.thumb, alt: l.title, loading: "lazy" }) : h("div", { class: cls + " ph" }, "🥐");
}

export function listingCard(l, biz, { onFav, isFav, href } = {}) {
  const d = distanceOf(l), rating = avg(biz), left = timeLeft(tsMs(l.availableUntil));
  return h("article", { class: "post" },
    h("header", { class: "post-head" }, h("div", { class: "avatar" }, (l.businessName || "?").slice(0, 1).toUpperCase()),
      h("div", { class: "grow" }, h("strong", null, l.businessName), h("div", { class: "muted small" }, [stars(rating), d != null ? fmtKm(d) : null].filter(Boolean).join(" · "))),
      onFav ? h("button", { class: "icon-btn" + (isFav ? " on" : ""), type: "button", "aria-label": t("rcv.fav"), "aria-pressed": String(!!isFav), onclick: onFav }, isFav ? "♥" : "♡") : null),
    h("a", { href: href || "#/l/" + l.id, class: "post-img" }, thumbImg(l, "post-photo"), h("span", { class: "tag-cat" }, catLabel(l.category))),
    h("div", { class: "post-body" },
      h("div", { class: "row between" }, h("h3", null, l.title), h("div", { class: "price" }, money(l.price))),
      h("div", { class: "muted small" }, t("rcv.left_qty", { n: l.availableQuantity }), " · ", left ? t("rcv.until_left", { t: left }) : t("status.ended")),
      h("a", { class: "btn primary wide", href: href || "#/l/" + l.id }, t("rcv.reserve"))));
}

export function stateBadge(l) { const s = listingState(l); return badge(t("status." + s), STATE_KIND[s]); }

export function notifText(n) { const k = "notif." + n.type; const s = t(k, n.params || {}); return s; }
export function notificationsView() {
  const list = S.notifications;
  const wrap = h("div", { class: "stack" }, h("div", { class: "row between" }, h("h2", null, t("nav.notifications")),
    list.some((n) => !n.read) ? h("button", { class: "btn small", type: "button", onclick: () => markAllRead(list).catch((e) => err(humanError(e))) }, t("notif.read_all")) : null));
  if (!list.length) wrap.append(emptyState(t("notif.empty"), t("notif.empty.d")));
  const sorted = [...list].sort((a, b) => (tsMs(b.createdAt) || 0) - (tsMs(a.createdAt) || 0));
  sorted.forEach((n) => wrap.append(h("div", { class: "note" + (n.read ? "" : " unread"), onclick: () => { if (!n.read) markRead(n.id).catch(() => {}); } },
    h("div", null, notifText(n)), h("div", { class: "muted small" }, fmtDateTime(tsMs(n.createdAt))))));
  return wrap;
}

export function complaintModal(target) {
  const reason = h("select", null, ...["expired", "unsafe", "fraud", "no_show", "rude", "other"].map((r) => h("option", { value: r }, t("complaint.reason." + r))));
  const text = h("textarea", { rows: 4, maxlength: 600 });
  const ft = field(t("complaint.text"), text);
  const btn = h("button", { class: "btn primary", type: "button", onclick: () => {
    if (!S.user.emailVerified) { err(t("rcv.need_verify")); return; }
    if (text.value.trim().length < 10) { ft.setError(t("complaint.err_short")); return; }
    withBusy(btn, async () => { await createComplaint(S.user.uid, { ...target, reason: reason.value, text: text.value.trim() }); ok(t("complaint.sent")); m.close(); });
  } }, t("common.send"));
  const m = modal(t("complaint.title"), h("div", { class: "stack" }, h("p", { class: "muted" }, t("complaint.intro")), field(t("complaint.reason"), reason), ft, btn));
}

export function reviewModal(res) {
  let rating = 0;
  const starsEl = h("div", { class: "star-pick" });
  const draw = () => fill(starsEl, ...[1, 2, 3, 4, 5].map((n) => h("button", { type: "button", class: "star" + (n <= rating ? " on" : ""), "aria-label": String(n), onclick: () => { rating = n; draw(); } }, "★")));
  draw();
  const text = h("textarea", { rows: 3, maxlength: 400 });
  const btn = h("button", { class: "btn primary", type: "button", onclick: () => {
    if (!rating) { err(t("review.pick")); return; }
    withBusy(btn, async () => { await submitReview(res, rating, text.value.trim(), { uid: S.user.uid, name: S.profile.name.slice(0, 80) }); ok(t("review.thanks")); m.close(); }, (e) => t("err." + e.message) !== "err." + e.message ? t("err." + e.message) : humanError(e));
  } }, t("common.send"));
  const m = modal(t("review.title", { biz: res.businessName }), h("div", { class: "stack" }, starsEl, field(t("review.comment"), text), btn));
}

export { loading };
