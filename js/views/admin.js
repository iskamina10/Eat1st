import { h, tsMs, money, fmtDateTime, catLabel, typeLabel, fill } from "../util.js";
import { S } from "../state.js";
import { CONFIG } from "../config.js";
import { t } from "../i18n.js";
import { badge, emptyState, loading, ok, err, humanError, withBusy, confirmDialog, field, input } from "../ui.js";
import * as D from "../services/data.js";
import { listingState, STATE_KIND, RES_KIND } from "./shared.js";

const VK = { pending: "warn", verified: "ok", rejected: "bad", suspended: "bad" };
const page = (title, ...kids) => h("div", { class: "stack" }, h("h2", null, title), ...kids);
const watch = (ctx, fn, set) => ctx.sub(fn((x) => set(x || [])));

export function adminMetricsView(ctx) {
  const root = page(t("nav.metrics"), loading());
  const data = { users: null, biz: null, listings: null, res: null, complaints: null };
  const paint = () => {
    if (Object.values(data).some((v) => v === null)) return;
    const done = data.res.filter((r) => r.status === "completed"), sum = done.reduce((s, r) => s + r.total, 0), comm = done.reduce((s, r) => s + (r.commissionEstimate || 0), 0);
    const c = (n, l) => h("div", { class: "stat" }, h("div", { class: "stat-n" }, String(n)), h("div", { class: "muted small" }, l));
    const portions = done.reduce((s, r) => s + r.quantity, 0);
    fill(root, h("h2", null, t("nav.metrics")), h("div", { class: "stats" },
      c(data.users.filter((u) => u.role === "receiver").length, t("adm.m.receivers")), c(data.users.filter((u) => u.role === "donor").length, t("adm.m.donors")),
      c(data.biz.filter((b) => b.verificationStatus === "pending").length, t("adm.m.pending_biz")), c(data.listings.filter((l) => listingState(l) === "active").length, t("adm.m.active_listings")),
      c(data.res.length, t("adm.m.reservations")), c(done.length, t("adm.m.completed")), c(portions, t("adm.m.portions")), c(money(sum), t("adm.m.turnover")),
      c(money(Math.round(comm * 100) / 100), t("adm.m.commission_calc")), c(data.complaints.filter((x) => x.status === "open").length, t("adm.m.open_complaints"))),
      h("p", { class: "muted small" }, t("adm.m.note")));
  };
  watch(ctx, D.watchAllUsers, (x) => { data.users = x; paint(); }); watch(ctx, D.watchBusinesses, (x) => { data.biz = x; paint(); });
  watch(ctx, D.watchAllListings, (x) => { data.listings = x; paint(); }); watch(ctx, D.watchAllReservations, (x) => { data.res = x; paint(); }); watch(ctx, D.watchAllComplaints, (x) => { data.complaints = x; paint(); });
  return root;
}

export function adminBusinessesView(ctx) {
  const root = page(t("nav.businesses"), loading());
  let B = null, taken = {};
  const paint = () => {
    if (B === null) return;
    if (!B.length) { fill(root, h("h2", null, t("nav.businesses")), emptyState(t("adm.empty"))); return; }
    const order = { pending: 0, suspended: 1, rejected: 2, verified: 3 };
    fill(root, h("h2", null, t("nav.businesses")), ...[...B].sort((a, b) => order[a.verificationStatus] - order[b.verificationStatus]).map((b) => {
      const box = h("div", { class: "card stack" });
      let priv = null, checked = false;
      const reveal = h("button", { class: "btn small", type: "button", onclick: async () => { try { priv = await D.getPrivateProfile(b.id); drawBody(); } catch (e) { err(humanError(e)); } } }, t("adm.show_private"));
      const check = h("label", { class: "check" }, h("input", { type: "checkbox", onchange: (e) => { checked = e.target.checked; drawBody(); } }), h("span", null, t("adm.check_done")));
      const act = (st) => async () => {
        const note = await confirmDialog(t("adm.q_" + st), { reason: true, danger: st !== "verified" }); if (note === null) return;
        try { await D.verifyBusiness(b.id, st, note); ok(t("common.saved")); } catch (e) { err(humanError(e)); }
      };
      function drawBody() {
        fill(box, h("div", { class: "row between" }, h("strong", null, b.name), badge(t("ver." + b.verificationStatus), VK[b.verificationStatus])),
          h("div", { class: "muted small" }, `${typeLabel(b.type)} · ${b.address}`),
          priv ? h("div", { class: "small" }, `${t("auth.biz.bin")}: ${priv.bin} · ${priv.contactName} · ${priv.phone} · ${priv.email}`) : reveal,
          priv && b.verificationStatus !== "verified" ? check : null, b.verificationNote ? h("div", { class: "small" }, t("dnr.admin_note"), ": ", b.verificationNote) : null,
          h("div", { class: "row wrap" },
            b.verificationStatus !== "verified" ? h("button", { class: "btn small primary", type: "button", disabled: !checked, title: checked ? "" : t("adm.need_check"), onclick: act("verified") }, t("adm.approve")) : null,
            b.verificationStatus !== "rejected" ? h("button", { class: "btn small danger", type: "button", onclick: act("rejected") }, t("adm.reject")) : null,
            b.verificationStatus === "verified" ? h("button", { class: "btn small danger", type: "button", onclick: act("suspended") }, t("adm.suspend")) : null));
      }
      drawBody();
      return box;
    }));
  };
  watch(ctx, D.watchBusinesses, (x) => { B = x; paint(); });
  return root;
}

export function adminUsersView(ctx) {
  const root = page(t("nav.users"), loading());
  const paint = (U) => {
    fill(root, h("h2", null, t("nav.users")), ...(U.length ? U.map((u) => {
      const blocked = u.status === "blocked";
      const b = h("button", { class: "btn small " + (blocked ? "" : "danger"), type: "button", disabled: u.uid === S.user.uid, onclick: async () => { if (!(await confirmDialog(t(blocked ? "adm.unblock_q" : "adm.block_q", { name: u.name }), { danger: !blocked }))) return; withBusy(b, async () => { await D.setUserStatus(u, blocked ? "active" : "blocked"); ok(t("common.saved")); }); } }, t(blocked ? "adm.unblock" : "adm.block"));
      return h("div", { class: "card row between" }, h("div", null, h("strong", null, u.name), h("div", { class: "muted small" }, `${u.email} · ${t("role." + u.role)}`)), h("div", { class: "row" }, blocked ? badge(t("adm.blocked"), "bad") : null, b));
    }) : [emptyState(t("adm.empty"))]));
  };
  watch(ctx, D.watchAllUsers, paint);
  return root;
}

export function adminListingsView(ctx) {
  const root = page(t("nav.moderation"), loading());
  const paint = (L) => {
    fill(root, h("h2", null, t("nav.moderation")), ...(L.length ? L.map((l) => {
      const s = listingState(l);
      const act = h("button", { class: "btn small " + (l.status === "removed" ? "" : "danger"), type: "button", onclick: async () => {
        const removing = l.status !== "removed";
        const note = await confirmDialog(t(removing ? "adm.remove_q" : "adm.restore_q"), { reason: removing, danger: removing }); if (note === null) return;
        withBusy(act, async () => { await D.moderateListing(l, removing ? "removed" : "active", note); ok(t("common.saved")); });
      } }, t(l.status === "removed" ? "adm.restore" : "adm.remove"));
      return h("div", { class: "card row between" }, h("div", null, h("strong", null, l.title), h("div", { class: "muted small" }, `${l.businessName} · ${money(l.price)} · ${catLabel(l.category)} · ${fmtDateTime(tsMs(l.availableUntil))}`)), h("div", { class: "row" }, badge(t("status." + s), STATE_KIND[s]), act));
    }) : [emptyState(t("adm.empty"))]));
  };
  watch(ctx, D.watchAllListings, paint);
  return root;
}

export function adminReservationsView(ctx) {
  const root = page(t("nav.reservations"), loading());
  watch(ctx, D.watchAllReservations, (R) => {
    fill(root, h("h2", null, t("nav.reservations")), ...(R.length ? R.map((r) => {
      const s = r.status === "pending" && tsMs(r.pickupDeadline) < Date.now() ? "expired" : r.status;
      return h("div", { class: "card row between" }, h("div", null, h("strong", null, r.listingTitle), h("div", { class: "muted small" }, `${r.businessName} → ${r.receiverName} · ×${r.quantity} · ${money(r.total)} · ${fmtDateTime(tsMs(r.createdAt))}`)), badge(t("status." + s), RES_KIND[s]));
    }) : [emptyState(t("adm.empty"))]));
  });
  return root;
}

export function adminComplaintsView(ctx) {
  const root = page(t("nav.complaints"), loading());
  watch(ctx, D.watchAllComplaints, (C) => {
    fill(root, h("h2", null, t("nav.complaints")), ...(C.length ? C.map((c) => {
      const open = c.status === "open";
      const mk = (st) => { const b = h("button", { class: "btn small" + (st === "resolved" ? " primary" : ""), type: "button", onclick: async () => { const note = await confirmDialog(t("adm.complaint_q"), { reason: true }); if (note === null) return; withBusy(b, async () => { await D.resolveComplaint(c.id, st, note); ok(t("common.saved")); }); } }, t("adm.c_" + st)); return b; };
      return h("div", { class: "card stack" }, h("div", { class: "row between" }, h("strong", null, `${t("complaint.reason." + c.reason)} · ${c.targetName || c.targetId}`), badge(t("adm.cs_" + c.status), open ? "warn" : "ok")),
        h("p", null, c.text), h("div", { class: "muted small" }, `${t("complaint.target." + c.targetType)} · ${fmtDateTime(tsMs(c.createdAt))}`), c.adminNote ? h("div", { class: "small" }, t("dnr.admin_note"), ": ", c.adminNote) : null,
        open ? h("div", { class: "row" }, mk("resolved"), mk("dismissed")) : null);
    }) : [emptyState(t("adm.empty"))]));
  });
  return root;
}
