import { h, tsMs, money, timeLeft, fmtDateTime, fmtTime, dtLocal, avg, stars, catLabel, typeLabel, okAddr, okPerson, normPhone, inBounds, fill } from "../util.js";
import { S } from "../state.js";
import { CONFIG } from "../config.js";
import { t } from "../i18n.js";
import { badge, emptyState, loading, field, input, ok, err, humanError, withBusy, confirmDialog } from "../ui.js";
import * as D from "../services/data.js";
import { prepareImages } from "../services/media.js";
import { pointPicker } from "../services/geo.js";
import { listingState, STATE_KIND, RES_KIND, thumbImg } from "./shared.js";
import { go } from "../router.js";

const errText = (e) => { const k = "err." + e.message; const s = t(k); return s === k ? humanError(e) : s; };
const verified = () => S.business && S.business.verificationStatus === "verified";

function verifyNotice() {
  const b = S.business; if (!b) return null;
  if (b.verificationStatus === "verified") return null;
  return h("div", { class: "banner " + (b.verificationStatus === "pending" ? "warn" : "bad") },
    h("strong", null, t("ver." + b.verificationStatus)), h("span", null, " — ", t("dnr.ver_note." + b.verificationStatus)), b.verificationNote ? h("div", { class: "small" }, t("dnr.admin_note"), ": ", b.verificationNote) : null);
}

/* ---------- обзор ---------- */
export function dashboardView(ctx) {
  const root = h("div", { class: "stack" });
  let L = null, R = null;
  const paint = () => {
    if (L === null || R === null) { fill(root, h("h2", null, t("nav.dashboard")), loading()); return; }
    const done = R.filter((r) => r.status === "completed"), sum = done.reduce((s, r) => s + r.total, 0), comm = done.reduce((s, r) => s + (r.commissionEstimate || 0), 0);
    const active = L.filter((l) => listingState(l) === "active"), pend = R.filter((r) => r.status === "pending" && tsMs(r.pickupDeadline) >= Date.now());
    const card = (n, label) => h("div", { class: "stat" }, h("div", { class: "stat-n" }, String(n)), h("div", { class: "muted small" }, label));
    fill(root, h("h2", null, S.business ? S.business.name : t("nav.dashboard")), verifyNotice(),
      h("div", { class: "stats" }, card(active.length, t("dnr.s.active")), card(pend.length, t("dnr.s.pending")), card(done.length, t("dnr.s.done")), card(money(sum), t("dnr.s.revenue")), card(stars(avg(S.business)), t("dnr.s.rating"))),
      h("div", { class: "card stack" }, h("h3", null, t("dnr.commission")), h("div", null, t("dnr.comm_calc"), ": ", h("strong", null, money(Math.round(comm * 100) / 100))), h("div", null, t("dnr.comm_received"), ": ", h("strong", null, money(0))), h("p", { class: "muted small" }, t("dnr.comm_note", { p: CONFIG.COMMISSION_RATE * 100 }))),
      !L.length ? emptyState(t("dnr.empty"), t("dnr.empty.d"), h("a", { class: "btn primary", href: "#/donor/add" }, t("nav.add"))) : null,
      pend.length ? h("div", { class: "stack" }, h("h3", null, t("dnr.pending_list")), ...pend.map((r) => h("div", { class: "card row between" }, h("span", null, `${r.listingTitle} ×${r.quantity} — ${r.receiverName}`), h("a", { class: "btn small", href: "#/donor/reservations" }, t("common.open"))))) : null);
  };
  ctx.sub(D.watchMyListings(S.user.uid, (l) => { L = l || []; paint(); }));
  ctx.sub(D.watchReservations("donorId", S.user.uid, (r) => { R = r || []; paint(); }));
  ctx.sub(require_sub(paint));
  paint();
  return root;
}
import { subscribe } from "../state.js";
const require_sub = (f) => subscribe(f);

/* ---------- мои объявления ---------- */
export function listingsView(ctx) {
  const root = h("div", { class: "stack" });
  let L = null;
  const paint = () => {
    const head = h("div", { class: "row between" }, h("h2", null, t("nav.listings")), h("a", { class: "btn primary", href: "#/donor/add" }, "+ " + t("nav.add")));
    if (L === null) { fill(root, head, loading()); return; }
    if (!L.length) { fill(root, head, emptyState(t("dnr.empty"), t("dnr.empty.d"))); return; }
    fill(root, head, ...[...L].sort((a, b) => (tsMs(b.createdAt) || 0) - (tsMs(a.createdAt) || 0)).map((l) => {
      const s = listingState(l);
      const hideBtn = h("button", { class: "btn small", type: "button", disabled: l.status === "removed", onclick: () => withBusy(hideBtn, () => D.setListingStatus(l.id, l.status === "hidden" ? "active" : "hidden")) }, l.status === "hidden" ? t("common.show") : t("common.hide"));
      const delBtn = h("button", { class: "btn small danger", type: "button", disabled: l.reservedQuantity > 0, title: l.reservedQuantity > 0 ? t("dnr.del_blocked") : "", onclick: async () => { if (!(await confirmDialog(t("dnr.del_q"), { danger: true, okLabel: t("common.delete") }))) return; withBusy(delBtn, async () => { await D.deleteListing(l); ok(t("dnr.deleted")); }, errText); } }, t("common.delete"));
      return h("div", { class: "card row item" }, thumbImg(l, "mini"),
        h("div", { class: "grow stack tight" }, h("div", { class: "row between" }, h("strong", null, l.title), badge(t("status." + s), STATE_KIND[s])),
          h("div", { class: "muted small" }, `${money(l.price)} · ${t("dnr.counts", { a: l.availableQuantity, r: l.reservedQuantity, s: l.soldQuantity, n: l.totalQuantity })}`),
          h("div", { class: "muted small" }, t("rcv.pickup_until", { time: fmtDateTime(tsMs(l.availableUntil)) })), l.moderationNote ? h("div", { class: "small bad-t" }, t("dnr.admin_note"), ": ", l.moderationNote) : null,
          h("div", { class: "row wrap" }, h("a", { class: "btn small", href: "#/donor/edit/" + l.id }, t("common.edit")), hideBtn, delBtn)));
    }));
  };
  ctx.sub(D.watchMyListings(S.user.uid, (l) => { L = l || []; paint(); }));
  paint();
  return root;
}

/* ---------- добавить / изменить ---------- */
export function listingFormView(ctx) {
  const editId = ctx.params[0] || null;
  const root = h("div", { class: "stack" }, loading());
  if (editId) D.watchBusinessOnce; // совместимость импорта
  if (editId) { const un = D.watchListing(editId, (l) => { un(); if (!l || l.donorId !== S.user.uid) { fill(root, emptyState(t("err.listing_gone"))); return; } fill(root, form(l)); }); ctx.sub(un); }
  else fill(root, form(null));
  function form(l) {
    const now = Date.now();
    const f = {
      title: input({ maxlength: 60, value: l ? l.title : "" }), category: h("select", { disabled: !!l, onchange: () => hint() }, ...CONFIG.CATEGORIES.map((c) => h("option", { value: c, selected: l && l.category === c }, catLabel(c)))),
      description: h("textarea", { rows: 3, maxlength: 400 }, l ? l.description : ""), price: input({ type: "number", min: 1, max: 100000, value: l ? l.price : "" }),
      quantity: input({ type: "number", min: 1, max: 200, value: l ? l.totalQuantity : "" }),
      producedAt: input({ type: "datetime-local", disabled: !!l, value: dtLocal(l ? tsMs(l.producedAt) : now - 3600000) }), availableUntil: input({ type: "datetime-local", value: dtLocal(l ? tsMs(l.availableUntil) : now + 3 * 3600000) }),
      hold: h("select", null, ...CONFIG.HOLD_OPTIONS.map((m) => h("option", { value: m, selected: l && l.holdMinutes === m }, t("dnr.hold_opt", { n: m })))),
      expirationInfo: input({ maxlength: 120, value: l ? l.expirationInfo : "", placeholder: t("dnr.f.shelf_ph") }),
      ingredients: input({ maxlength: 200, value: l ? l.ingredients : "" }), allergens: input({ maxlength: 120, value: l ? l.allergens : "", placeholder: t("dnr.f.allergens_ph") }),
      photos: input({ type: "file", accept: "image/*", multiple: true, capture: "environment" })
    };
    f.category.value = l ? l.category : CONFIG.CATEGORIES[0];
    const prevBox = h("div", { class: "row wrap previews" });
    f.photos.addEventListener("change", () => { fill(prevBox, ...[...f.photos.files].slice(0, 3).map((x) => h("img", { class: "mini", src: URL.createObjectURL(x), alt: "" }))); });
    const F = {};
    const mk = (k, label, opt) => (F[k] = field(label, f[k], opt));
    const hintEl = h("div", { class: "hint" });
    const hint = () => { hintEl.textContent = t("dnr.f.max_hours", { n: CONFIG.SAFE_HOURS[f.category.value] }); };
    hint();
    const btn = h("button", { class: "btn primary wide", type: "submit" }, l ? t("common.save") : t("dnr.publish"));
    const fm = h("form", { class: "card stack", novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      let bad = false; const chk = (c, k, key) => { F[k].setError(c ? "" : t(key)); if (!c) bad = true; };
      const title = f.title.value.trim(), price = +f.price.value, qty = +f.quantity.value, pa = new Date(f.producedAt.value).getTime(), au = new Date(f.availableUntil.value).getTime();
      const cat = f.category.value, maxMs = CONFIG.SAFE_HOURS[cat] * 3600000, shelf = f.expirationInfo.value.trim();
      chk(title.length >= 3, "title", "dnr.err.title"); chk(Number.isInteger(price) && price >= 1 && price <= 100000, "price", "dnr.err.price");
      chk(Number.isInteger(qty) && qty >= 1 && qty <= 200 && (!l || qty >= l.reservedQuantity + l.soldQuantity), "quantity", "dnr.err.qty");
      chk(pa && pa <= now + 60000, "producedAt", "dnr.err.produced");
      chk(au && au > now + 10 * 60000 && au - pa <= maxMs && (!l || au <= tsMs(l.createdAt) + 86400000), "availableUntil", "dnr.err.until");
      chk(shelf.length >= 3, "expirationInfo", "dnr.err.shelf");
      if (!l && !f.photos.files.length) { F.photos.setError(t("dnr.err.photo")); bad = true; } else F.photos.setError("");
      if (l && l.reservedQuantity > 0 && price !== l.price) { F.price.setError(t("dnr.err.price_locked")); bad = true; }
      if (bad) return;
      await withBusy(btn, async () => {
        const imgs = f.photos.files.length ? await prepareImages([...f.photos.files].slice(0, 3)) : null;
        const d = { title, description: f.description.value.trim(), category: cat, price, quantity: qty, producedAt: pa, availableUntil: au, holdMinutes: +f.hold.value, expirationInfo: shelf, ingredients: f.ingredients.value.trim(), allergens: f.allergens.value.trim() };
        if (l) await D.updateListing(l, d, imgs); else await D.createListing(d, S.business, S.user.uid, imgs);
        ok(t(l ? "common.saved" : "dnr.published")); go("/donor/listings");
      });
    } },
      h("h2", null, t(l ? "dnr.edit_title" : "nav.add")), !verified() ? h("div", { class: "banner warn" }, t("dnr.need_verified")) : null,
      mk("title", t("dnr.f.title")), mk("category", t("dnr.f.category")), mk("description", t("dnr.f.description")),
      h("div", { class: "grid2" }, mk("price", t("dnr.f.price")), mk("quantity", t("dnr.f.qty"))),
      h("div", { class: "grid2" }, mk("producedAt", t("dnr.f.produced")), mk("availableUntil", t("dnr.f.until"), { hint: "" })), hintEl,
      mk("hold", t("dnr.f.hold")), mk("expirationInfo", t("dnr.f.shelf")), mk("ingredients", t("dnr.f.ingredients")), mk("allergens", t("dnr.f.allergens")),
      mk("photos", t(l ? "dnr.f.photos_replace" : "dnr.f.photos"), { hint: t("dnr.f.photos_hint") }), prevBox,
      h("p", { class: "muted small" }, t("dnr.f.legal"), " ", h("a", { href: "#/legal/rules", target: "_blank" }, t("legal.rules"))), btn);
    if (!verified()) btn.disabled = true;
    return fm;
  }
  return root;
}

/* ---------- брони донора ---------- */
export function donorReservationsView(ctx) {
  const root = h("div", { class: "stack" });
  let R = null;
  const eff = (r) => (r.status === "pending" && tsMs(r.pickupDeadline) < Date.now() ? "expired" : r.status);
  const paint = () => {
    const head = h("h2", null, t("nav.reservations"));
    if (R === null) { fill(root, head, loading()); return; }
    if (!R.length) { fill(root, head, emptyState(t("dnr.res_empty"), t("dnr.res_empty.d"))); return; }
    fill(root, head, ...[...R].sort((a, b) => (tsMs(b.createdAt) || 0) - (tsMs(a.createdAt) || 0)).map((r) => {
      const s = eff(r);
      return h("div", { class: "card stack res" }, h("div", { class: "row between" }, h("strong", null, r.listingTitle), badge(t("status." + s), RES_KIND[s])),
        h("div", { class: "muted small" }, `${r.receiverName} · ×${r.quantity} · ${money(r.total)} · ${t("dnr.comm_short")}: ${money(r.commissionEstimate || 0)}`),
        s === "pending" ? h("div", null, "⏰ ", t("res.pickup_until", { time: fmtTime(tsMs(r.pickupDeadline)) }), " · ", timeLeft(tsMs(r.pickupDeadline)) || "") : null,
        s === "pending" ? (() => {
          const done = h("button", { class: "btn small primary", type: "button", onclick: async () => { if (!(await confirmDialog(t("dnr.issue_q", { who: r.receiverName })))) return; withBusy(done, async () => { await D.completeReservation(r); ok(t("dnr.issued")); }, errText); } }, t("dnr.mark_issued"));
          const cancel = h("button", { class: "btn small danger", type: "button", onclick: async () => { if (!(await confirmDialog(t("dnr.cancel_q"), { danger: true, okLabel: t("res.cancel") }))) return; withBusy(cancel, async () => { await D.releaseReservation(r, "cancel_donor", S.user.uid); ok(t("res.cancelled")); }, errText); } }, t("res.cancel"));
          return h("div", { class: "row wrap" }, done, cancel);
        })() : null);
    }));
  };
  ctx.sub(D.watchReservations("donorId", S.user.uid, (r) => { R = r || []; paint(); D.sweepExpired(R, S.user.uid).catch(() => {}); }));
  const tick = setInterval(() => { if (R) paint(); }, 30000); ctx.sub(() => clearInterval(tick));
  paint();
  return root;
}

/* ---------- профиль бизнеса ---------- */
export function businessView(ctx) {
  const root = h("div", { class: "stack" }, loading());
  let priv = null, reviews = [];
  const paint = () => {
    const b = S.business; if (!b) return;
    let point = { lat: b.lat, lng: b.lng };
    const f = { name: input({ value: b.name, maxlength: 60 }), type: h("select", null, ...CONFIG.BUSINESS_TYPES.map((x) => h("option", { value: x, selected: b.type === x }, t("btype." + x)))),
      address: input({ value: b.address, maxlength: 120 }), from: input({ type: "time", value: b.openFrom || "08:00" }), to: input({ type: "time", value: b.openTo || "20:00" }),
      ig: input({ value: b.instagram || "", maxlength: 40 }), contact: input({ value: priv ? priv.contactName : "" }), phone: input({ value: priv ? priv.phone : "", type: "tel" }) };
    f.type.value = b.type;
    if (b.verificationStatus === "verified") { f.name.disabled = true; f.address.disabled = true; }
    const F = { name: field(t("auth.biz.name"), f.name), address: field(t("auth.biz.address"), f.address), contact: field(t("auth.biz.contact"), f.contact), phone: field(t("auth.phone"), f.phone) };
    const picker = pointPicker({ value: point, onPick: (p) => { point = p; }, address: () => f.address.value.trim() });
    const btn = h("button", { class: "btn primary", type: "button", onclick: () => {
      let bad = false; const chk = (c, k, key) => { F[k].setError(c ? "" : t(key)); if (!c) bad = true; };
      const ph = normPhone(f.phone.value);
      chk(f.name.value.trim().length >= 2 && f.name.value.trim().length <= 60, "name", "auth.err.biz"); chk(okAddr(f.address.value), "address", "auth.err.address"); chk(okPerson(f.contact.value), "contact", "auth.err.name"); chk(!!ph, "phone", "auth.err.phone");
      if (!inBounds(point.lat, point.lng)) { err(t("auth.err.coords")); bad = true; }
      if (bad) return;
      withBusy(btn, async () => {
        await D.updateBusinessProfile(S.user.uid, { name: f.name.value.trim(), type: f.type.value, address: f.address.value.trim(), lat: point.lat, lng: point.lng, openFrom: f.from.value, openTo: f.to.value, instagram: f.ig.value.trim().replace(/^@/, "") },
          { contactName: f.contact.value.trim(), phone: ph });
        ok(t("common.saved"));
      });
    } }, t("common.save"));
    fill(root, h("h2", null, t("nav.business")), verifyNotice(),
      h("div", { class: "card stack" }, h("div", { class: "muted" }, t("auth.biz.bin"), ": ", priv ? priv.bin : "…", " · ", t("dnr.bin_locked")), b.verificationStatus === "verified" ? h("p", { class: "hint" }, t("dnr.locked_after_verify")) : null, F.name, field(t("auth.biz.type"), f.type), F.address,
        h("div", { class: "grid2" }, field(t("dnr.open_from"), f.from), field(t("dnr.open_to"), f.to)), field("Instagram", f.ig), F.contact, F.phone, picker, btn),
      h("div", { class: "card stack" }, h("h3", null, t("dnr.reviews"), " ", stars(avg(b))), ...(reviews.length ? reviews.map((r) => h("div", null, h("strong", null, "★".repeat(r.rating)), " ", r.receiverName, r.comment ? " — " + r.comment : "")) : [h("p", { class: "muted" }, t("dnr.no_reviews"))])));
    setTimeout(() => picker.init(), 60);
  };
  D.getPrivateProfile(S.user.uid).then((p) => { priv = p; paint(); }).catch(() => paint());
  ctx.sub(D.watchBusinessReviews(S.user.uid, (r) => { reviews = r || []; if (priv) paint(); }));
  return root;
}

export function donorSettingsView() {
  return h("div", { class: "stack" }, h("h2", null, t("nav.settings")),
    h("div", { class: "card stack" }, h("div", null, S.profile.email), h("div", { class: "muted" }, t("role.donor")), h("p", { class: "muted small" }, t("dnr.settings_lang"))),
    h("div", { class: "card stack" }, h("h3", null, t("legal.title")), h("a", { href: "#/legal/terms" }, t("legal.terms")), h("a", { href: "#/legal/rules" }, t("legal.rules")), h("a", { href: "#/legal/shelf" }, t("legal.shelf")), h("a", { href: "#/legal/privacy" }, t("legal.privacy")), h("a", { href: "#/legal/complaints" }, t("legal.complaints"))));
}
