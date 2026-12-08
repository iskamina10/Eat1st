import { h, tsMs, money, timeLeft, fmtDateTime, fmtTime, fmtKm, haversineKm, avg, stars, catLabel, routeLinks, debounce, okPerson, normPhone, fill } from "../util.js";
import { S, subscribe } from "../state.js";
import { CONFIG } from "../config.js";
import { t } from "../i18n.js";
import { badge, emptyState, loading, field, input, ok, err, humanError, withBusy, confirmDialog, errorState } from "../ui.js";
import * as D from "../services/data.js";
import { makeMap, mapsReady, locateMe, setManualPos } from "../services/geo.js";
import { listingCard, listingState, distanceOf, thumbImg, RES_KIND, complaintModal, reviewModal } from "./shared.js";
import { isVerified } from "../services/auth.js";
import { go } from "../router.js";

const errText = (e) => { const k = "err." + e.message; const s = t(k); return s === k ? humanError(e) : s; };

function locationBar(onChange) {
  const manual = h("button", { class: "btn small", type: "button", onclick: () => go("/map") }, t("rcv.set_manual"));
  const gps = h("button", { class: "btn small", type: "button", onclick: () => locateMe(onChange) }, "📍 " + t("rcv.use_gps"));
  return h("div", { class: "row wrap loc-bar" }, h("span", { class: "muted small" }, S.pos ? t(S.pos.source === "gps" ? "rcv.pos_gps" : "rcv.pos_manual") : t("rcv.pos_none")), gps, manual);
}

function useCatalog(ctx, onData) {
  const st = { listings: null, biz: {}, favs: new Set(), error: false };
  const fire = () => onData(st);
  ctx.sub(D.watchActiveListings((l, e) => { st.listings = l; st.error = !!e; fire(); }));
  ctx.sub(D.watchBusinesses((b) => { st.biz = Object.fromEntries((b || []).map((x) => [x.id, x])); fire(); }));
  ctx.sub(D.watchFavorites(S.user.uid, (f) => { st.favs = new Set((f || []).map((x) => x.id)); fire(); }));
  ctx.sub(subscribe(fire));
  return st;
}
const visible = (st) => (st.listings || []).filter((l) => listingState(l) === "active" && (!st.biz[l.businessId] || st.biz[l.businessId].verificationStatus === "verified"));
const toggleFav = (st, l) => (st.favs.has(l.id) ? D.removeFavorite(S.user.uid, l.id) : D.addFavorite(S.user.uid, l.id)).catch((e) => err(humanError(e)));

/* ---------- лента ---------- */
export function feedView(ctx) {
  const f = { q: "", cat: "", maxPrice: "", maxKm: "", within: "" };
  const grid = h("div", { class: "feed" });
  const catChips = h("div", { class: "chips" });
  let st;
  const paint = () => {
    fill(catChips, ...["", ...CONFIG.CATEGORIES].map((c) => h("button", { type: "button", class: "chip" + (f.cat === c ? " on" : ""), onclick: () => { f.cat = c; paint(); } }, c ? catLabel(c) : t("common.all"))));
    if (!st || st.listings === null) { fill(grid, loading()); return; }
    if (st.error) { fill(grid, errorState(t("err.network"))); return; }
    const now = Date.now(), q = f.q.trim().toLowerCase();
    let list = visible(st).filter((l) => {
      if (f.cat && l.category !== f.cat) return false;
      if (q && !(l.title + " " + l.businessName + " " + (l.description || "")).toLowerCase().includes(q)) return false;
      if (f.maxPrice && l.price > +f.maxPrice) return false;
      if (f.within && tsMs(l.availableUntil) - now > +f.within * 3600000) return false;
      const d = distanceOf(l);
      if (f.maxKm && d != null && d > +f.maxKm) return false;
      return true;
    });
    const key = (l) => { const d = distanceOf(l); const r = avg(st.biz[l.businessId]) || 0; return [d == null ? 0 : Math.round(d * 2) / 2, -r, tsMs(l.availableUntil)]; };
    list.sort((a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
    if (!list.length) { fill(grid, emptyState(t("rcv.empty"), t(st.listings.length ? "rcv.empty.filters" : "rcv.empty.d"))); return; }
    fill(grid, ...list.map((l) => listingCard(l, st.biz[l.businessId], { isFav: st.favs.has(l.id), onFav: () => toggleFav(st, l) })));
  };
  const num = (k, ph) => input({ type: "number", min: 0, placeholder: ph, class: "narrow-in", oninput: debounce((e) => { f[k] = e.target.value; paint(); }, 200) });
  const within = h("select", { onchange: (e) => { f.within = e.target.value; paint(); } }, h("option", { value: "" }, t("rcv.f.any_time")), h("option", { value: "1" }, t("rcv.f.within", { n: 1 })), h("option", { value: "3" }, t("rcv.f.within", { n: 3 })), h("option", { value: "6" }, t("rcv.f.within", { n: 6 })));
  const bar = h("div", { class: "stack" },
    input({ type: "search", placeholder: t("rcv.search_ph"), "aria-label": t("common.search"), oninput: debounce((e) => { f.q = e.target.value; paint(); }, 200) }),
    catChips, h("div", { class: "row wrap filters" }, num("maxPrice", t("rcv.f.price")), num("maxKm", t("rcv.f.km")), within), locationBar(paint));
  st = useCatalog(ctx, paint);
  paint();
  return h("div", { class: "stack" }, h("h2", null, t("rcv.title")), bar, grid);
}

/* ---------- карта ---------- */
export function mapView(ctx) {
  const box = h("div", { class: "map-box tall" });
  const list = h("div", { class: "feed" });
  let map = null, layer = null, pickMode = false, me = null, st;
  const pickBtn = h("button", { class: "btn small", type: "button", onclick: () => { pickMode = !pickMode; pickBtn.classList.toggle("primary", pickMode); box.classList.toggle("picking", pickMode); } }, t("rcv.pick_on_map"));
  const paint = () => {
    if (map && st.listings) {
      layer.clearLayers();
      const groups = {};
      visible(st).forEach((l) => (groups[l.businessId] = groups[l.businessId] || []).push(l));
      Object.values(groups).forEach((ls) => {
        const l0 = ls[0]; if (l0.lat == null) return;
        const html = `<strong>${esc(l0.businessName)}</strong>` + ls.slice(0, 4).map((l) => `<div><a href="#/l/${l.id}">${esc(l.title)}</a> — ${money(l.price)}</div>`).join("");
        window.L.marker([l0.lat, l0.lng]).bindPopup(html).addTo(layer);
      });
      if (me) me.remove(); me = null;
      if (S.pos) me = window.L.circleMarker([S.pos.lat, S.pos.lng], { radius: 8, color: "#36563D", fillColor: "#557B55", fillOpacity: 0.9 }).addTo(map).bindTooltip(t("rcv.you"));
    }
    if (!st.listings) { fill(list, loading()); return; }
    const vis = visible(st);
    fill(list, ...(vis.length ? vis.slice(0, 20).map((l) => listingCard(l, st.biz[l.businessId], { isFav: st.favs.has(l.id), onFav: () => toggleFav(st, l) })) : [emptyState(t("rcv.empty"), t("rcv.empty.d"))]));
  };
  st = useCatalog(ctx, paint);
  if (mapsReady()) setTimeout(() => {
    map = makeMap(box, { center: S.pos || undefined }); layer = window.L.layerGroup().addTo(map);
    map.on("click", (e) => { if (pickMode) { setManualPos({ lat: e.latlng.lat, lng: e.latlng.lng }); pickMode = false; pickBtn.classList.remove("primary"); box.classList.remove("picking"); } });
    paint();
  }, 50);
  const wrap = h("div", { class: "stack" }, h("h2", null, t("nav.map")),
    h("div", { class: "row wrap" }, h("button", { class: "btn small", type: "button", onclick: () => locateMe() }, "📍 " + t("rcv.use_gps")), pickBtn, h("span", { class: "muted small" }, t("rcv.map_hint"))),
    mapsReady() ? box : errorState(t("err.network")), list);
  paint();
  return wrap;
}
const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- страница объявления ---------- */
export function listingView(ctx) {
  const id = ctx.params[0];
  const root = h("div", { class: "stack" }, loading());
  let l = null, biz = null, imgs = [], loadedMedia = false, isFav = false, waitlist = [], qty = 1, miniMap = null;
  ctx.sub(D.watchFavorites(S.user.uid, (f) => { isFav = (f || []).some((x) => x.id === id); paint(); }));
  ctx.sub(D.watchListing(id, async (x, e) => {
    l = x; if (e) { fill(root, errorState()); return; }
    if (l && !biz) { try { const b = await D.watchBusinessOnce(l.businessId); biz = b; } catch (e2) {} }
    if (l && !loadedMedia) { loadedMedia = true; try { imgs = await D.getMedia(id); } catch (e3) {} }
    paint();
  }));
  ctx.sub(D.watchWaitlist(id, (w) => { waitlist = w || []; paint(); }));
  ctx.sub(subscribe(() => paint()));
  function paint() {
    if (l === null && !loadedMedia) return;
    if (!l) { fill(root, emptyState(t("err.listing_gone"), null, h("a", { class: "btn", href: "#/" }, t("common.back")))); return; }
    const state = listingState(l), until = tsMs(l.availableUntil), left = timeLeft(until), d = distanceOf(l);
    const inQueue = waitlist.some((w) => w.uid === S.user.uid), pos = waitlist.findIndex((w) => w.uid === S.user.uid) + 1;
    const maxQ = Math.max(1, Math.min(CONFIG.MAX_PER_ORDER, l.availableQuantity));
    if (qty > maxQ) qty = maxQ;
    const prio = l.priorityUid && tsMs(l.priorityUntil) > Date.now() ? (l.priorityUid === S.user.uid ? "me" : "other") : null;
    const qtyEl = h("select", { "aria-label": t("rcv.qty"), onchange: (e) => { qty = +e.target.value; paint(); } }, ...Array.from({ length: maxQ }, (_, i) => h("option", { value: i + 1, selected: i + 1 === qty }, String(i + 1))));
    const reserveBtn = h("button", { class: "btn primary wide", type: "button", disabled: state !== "active" || prio === "other" || !isVerified(), onclick: () => withBusy(reserveBtn, async () => {
      if (!isVerified()) { err(t("rcv.need_verify")); return; }
      await D.reserve(id, qty, { uid: S.user.uid, name: S.profile.name }); ok(t("rcv.reserved")); go("/my");
    }, errText) }, t("rcv.reserve_for", { sum: money(l.price * qty) }));
    const gallery = h("div", { class: "gallery" }, ...(imgs.length ? imgs : [null]).map((src) => src ? h("img", { src, alt: l.title }) : thumbImg(l, "post-photo")));
    const mapBox = h("div", { class: "map-box small-map" });
    const links = routeLinks(l.lat, l.lng);
    const fav = h("button", { class: "icon-btn" + (isFav ? " on" : ""), type: "button", "aria-pressed": String(isFav), "aria-label": t("rcv.fav"), onclick: () => (isFav ? D.removeFavorite(S.user.uid, id) : D.addFavorite(S.user.uid, id)).catch((e) => err(humanError(e))) }, isFav ? "♥" : "♡");
    fill(root, 
      h("a", { href: "#/", class: "muted" }, "← " + t("common.back")), gallery,
      h("div", { class: "row between" }, h("h2", null, l.title), fav),
      h("div", { class: "row wrap" }, h("span", { class: "price big" }, money(l.price)), badge(catLabel(l.category), "neutral"), state !== "active" ? badge(t("status." + state), "warn") : null),
      h("p", { class: "muted" }, `${l.businessName} · ${stars(avg(biz))}${biz && biz.ratingCount ? " (" + biz.ratingCount + ")" : ""}${d != null ? " · " + fmtKm(d) : ""}`),
      l.description ? h("p", null, l.description) : null,
      h("div", { class: "card stack" },
        h("div", null, "🕒 ", t("rcv.pickup_until", { time: fmtDateTime(until) }), left ? " · " + t("rcv.until_left", { t: left }) : ""),
        h("div", null, "📦 ", t("rcv.left_qty", { n: l.availableQuantity })),
        h("div", null, "📍 ", l.businessAddress),
        h("div", null, "🧾 ", t("rcv.produced", { time: fmtDateTime(tsMs(l.producedAt)) })),
        l.expirationInfo ? h("div", null, "⏳ ", l.expirationInfo) : null,
        l.ingredients ? h("div", null, "🌾 ", t("rcv.ingredients"), ": ", l.ingredients) : null,
        l.allergens ? h("div", { class: "allergen" }, "⚠️ ", t("rcv.allergens"), ": ", l.allergens) : h("div", { class: "muted small" }, t("rcv.allergens_none"))),
      mapBox, h("div", { class: "row wrap" }, h("a", { class: "btn small", target: "_blank", rel: "noopener", href: links.google }, t("rcv.route_google")), h("a", { class: "btn small", target: "_blank", rel: "noopener", href: links.osm }, t("rcv.route_osm"))),
      state === "active" ? h("div", { class: "card stack sticky-buy" },
        prio === "other" ? h("p", { class: "hint" }, t("rcv.prio_other")) : null, prio === "me" ? h("p", { class: "hint ok" }, t("rcv.prio_me", { n: CONFIG.QUEUE_PRIORITY_MIN })) : null,
        !isVerified() ? h("p", { class: "hint" }, t("rcv.need_verify")) : null,
        h("div", { class: "row" }, h("label", null, t("rcv.qty")), qtyEl), reserveBtn,
        h("p", { class: "muted small" }, t("rcv.hold_note", { n: l.holdMinutes }), " ", t("rcv.cancel_note", { n: CONFIG.CANCEL_MIN_BEFORE })),
        h("p", { class: "muted small" }, t("rcv.pay_note"))) : null,
      state === "sold_out" ? h("div", { class: "card stack" }, h("p", null, t("rcv.queue_text")),
        inQueue ? h("button", { class: "btn", type: "button", onclick: () => D.leaveQueue(id, S.user.uid).catch((e) => err(humanError(e))) }, t("rcv.queue_leave", { n: pos })) :
          h("button", { class: "btn primary", type: "button", onclick: () => D.joinQueue(id, { uid: S.user.uid, name: S.profile.name }).then(() => ok(t("rcv.queue_joined"))).catch((e) => err(humanError(e))) }, t("rcv.queue_join"))) : null,
      h("div", { class: "row" }, h("button", { class: "btn small ghost", type: "button", onclick: () => complaintModal({ targetType: "listing", targetId: id, targetName: l.title }) }, "⚑ " + t("complaint.btn")), h("a", { class: "btn small ghost", href: "#/legal/shelf" }, t("legal.shelf.short"))));
    if (mapsReady()) setTimeout(() => { const m = makeMap(mapBox, { center: { lat: l.lat, lng: l.lng }, zoom: 15 }); window.L.marker([l.lat, l.lng]).addTo(m); if (S.pos) window.L.circleMarker([S.pos.lat, S.pos.lng], { radius: 7 }).addTo(m); }, 30);
  }
  return root;
}

/* ---------- мои брони ---------- */
export function myReservationsView(ctx) {
  const root = h("div", { class: "stack" }, h("h2", null, t("nav.reservations")), loading());
  let list = null;
  const paint = () => {
    const body = [];
    if (list === null) body.push(loading());
    else if (!list.length) body.push(emptyState(t("res.empty"), t("res.empty.d"), h("a", { class: "btn primary", href: "#/" }, t("rcv.title"))));
    else {
      const eff = (r) => (r.status === "pending" && tsMs(r.pickupDeadline) < Date.now() ? "expired" : r.status);
      [...list].sort((a, b) => (tsMs(b.createdAt) || 0) - (tsMs(a.createdAt) || 0)).forEach((r) => {
        const s = eff(r), canCancel = r.status === "pending" && tsMs(r.pickupDeadline) - Date.now() > CONFIG.CANCEL_MIN_BEFORE * 60000;
        body.push(h("div", { class: "card stack res" },
          h("div", { class: "row between" }, h("strong", null, r.listingTitle), badge(t("status." + s), RES_KIND[s])),
          h("div", { class: "muted small" }, `${r.businessName} · ×${r.quantity} · ${money(r.total)}`),
          s === "pending" ? h("div", null, "⏰ ", t("res.pickup_until", { time: fmtTime(tsMs(r.pickupDeadline)) }), " · ", timeLeft(tsMs(r.pickupDeadline)) || "") : null,
          h("div", { class: "row wrap" },
            h("a", { class: "btn small", href: "#/l/" + r.listingId }, t("common.open")),
            s === "pending" ? (() => { const b = h("button", { class: "btn small danger", type: "button", disabled: !canCancel, title: canCancel ? "" : t("res.cancel_late", { n: CONFIG.CANCEL_MIN_BEFORE }), onclick: async () => { if (!(await confirmDialog(t("res.cancel_q"), { danger: true, okLabel: t("res.cancel") }))) return; withBusy(b, async () => { await D.releaseReservation(r, "cancel_receiver", S.user.uid); ok(t("res.cancelled")); }, errText); } }, t("res.cancel")); return b; })() : null,
            s === "completed" && !r.reviewed ? h("button", { class: "btn small primary", type: "button", onclick: () => reviewModal(r) }, "★ " + t("review.leave")) : null,
            s === "completed" && r.reviewed ? h("span", { class: "muted small" }, t("review.done")) : null,
            s !== "pending" ? null : null,
            h("button", { class: "btn small ghost", type: "button", onclick: () => complaintModal({ targetType: "reservation", targetId: r.id, targetName: r.businessName }) }, "⚑"))));
      });
    }
    fill(root, h("h2", null, t("nav.reservations")), ...body);
  };
  ctx.sub(D.watchReservations("receiverId", S.user.uid, (l) => { list = l || []; paint(); D.sweepExpired(list, S.user.uid).catch(() => {}); }));
  const tick = setInterval(() => { if (list) paint(); }, 30000); ctx.sub(() => clearInterval(tick));
  paint();
  return root;
}

/* ---------- избранное ---------- */
export function favoritesView(ctx) {
  const grid = h("div", { class: "feed" });
  const paint = (st) => {
    if (st.listings === null) { fill(grid, loading()); return; }
    const l = visible(st).filter((x) => st.favs.has(x.id));
    fill(grid, ...(l.length ? l.map((x) => listingCard(x, st.biz[x.businessId], { isFav: true, onFav: () => toggleFav(st, x) })) : [emptyState(t("fav.empty"), t("fav.empty.d"))]));
  };
  useCatalog(ctx, paint);
  return h("div", { class: "stack" }, h("h2", null, t("nav.favorites")), grid);
}

/* ---------- профиль получателя ---------- */
export function receiverProfileView() {
  const p = S.profile;
  const name = input({ value: p.name, maxlength: 80 }), phone = input({ value: p.phone || "", type: "tel" });
  const fn = field(t("auth.name"), name), fp = field(t("auth.phone.opt"), phone);
  const btn = h("button", { class: "btn primary", type: "button", onclick: () => {
    let bad = false;
    if (!okPerson(name.value)) { fn.setError(t("auth.err.name")); bad = true; } else fn.setError("");
    const ph = normPhone(phone.value);
    if (phone.value.trim() && !ph) { fp.setError(t("auth.err.phone")); bad = true; } else fp.setError("");
    if (bad) return;
    withBusy(btn, async () => { await D.updateUserProfile(S.user.uid, { name: name.value.trim().replace(/\s+/g, " "), phone: ph || "" }); ok(t("common.saved")); });
  } }, t("common.save"));
  return h("div", { class: "stack" }, h("h2", null, t("nav.profile")), h("div", { class: "card stack" }, h("div", { class: "muted" }, p.email), fn, fp, btn),
    h("div", { class: "card stack" }, h("h3", null, t("legal.title")), h("a", { href: "#/legal/terms" }, t("legal.terms")), h("a", { href: "#/legal/privacy" }, t("legal.privacy")), h("a", { href: "#/legal/complaints" }, t("legal.complaints"))));
}
