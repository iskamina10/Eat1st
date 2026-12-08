// Слой данных Eat1st. Все критичные операции (бронь, отмена, выдача, отзыв) выполняются Firestore-транзакцией,
// а их допустимость дополнительно проверяют правила firestore.rules (цену/остаток/статус подделать через DevTools нельзя).
import {
  db, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, onSnapshot, query, where, orderBy, limit,
  runTransaction, writeBatch, serverTimestamp, Timestamp, getCountFromServer
} from "../fb.js";
import { CONFIG } from "../config.js";
import { tsMs } from "../util.js";

const ts = () => serverTimestamp();
const pack = (d) => ({ id: d.id, ...d.data() });
const packAll = (s) => s.docs.map(pack);
const listen = (q, cb) => onSnapshot(q, (s) => cb(packAll(s)), (e) => { console.error(e); cb(null, e); });

/* ---------- каталог ---------- */
export const watchActiveListings = (cb) =>
  listen(query(collection(db, "listings"), where("availableUntil", ">", Timestamp.now()), orderBy("availableUntil"), limit(80)), cb);
export const watchBusinesses = (cb) => listen(query(collection(db, "businesses"), limit(300)), cb);
export const watchListing = (id, cb) => onSnapshot(doc(db, "listings", id), (s) => cb(s.exists() ? pack(s) : null), (e) => { console.error(e); cb(null, e); });
export async function getMedia(id) {
  const s = await getDocs(collection(db, "listings", id, "media"));
  return packAll(s).sort((a, b) => a.n - b.n).map((m) => m.data);
}
export const watchMyListings = (uid, cb) => listen(query(collection(db, "listings"), where("donorId", "==", uid), limit(200)), cb);
export const watchReservations = (field, uid, cb) => listen(query(collection(db, "reservations"), where(field, "==", uid), limit(300)), cb);
export const watchBusinessReviews = (bid, cb) => listen(query(collection(db, "reviews"), where("businessId", "==", bid), limit(100)), cb);
export const getPrivateProfile = async (bid) => { const s = await getDoc(doc(db, "businesses", bid, "private", "profile")); return s.exists() ? s.data() : null; };

/* ---------- объявления ---------- */
export async function createListing(d, biz, uid, imgs) {
  const lref = doc(collection(db, "listings"));
  const batch = writeBatch(db);
  batch.set(lref, {
    donorId: uid, businessId: uid, businessName: biz.name, businessAddress: biz.address, lat: biz.lat, lng: biz.lng,
    title: d.title, description: d.description || "", category: d.category, thumb: imgs.thumb, imageCount: imgs.fulls.length,
    price: d.price, totalQuantity: d.quantity, availableQuantity: d.quantity, reservedQuantity: 0, soldQuantity: 0,
    producedAt: Timestamp.fromMillis(d.producedAt), availableUntil: Timestamp.fromMillis(d.availableUntil), holdMinutes: d.holdMinutes,
    expirationInfo: d.expirationInfo, ingredients: d.ingredients || "", allergens: d.allergens || "",
    status: "active", priorityUid: null, priorityUntil: null, lastResId: null, createdAt: ts(), updatedAt: ts()
  });
  imgs.fulls.forEach((data, n) => batch.set(doc(db, "listings", lref.id, "media", String(n)), { data, n }));
  await batch.commit();
  return lref.id;
}
// Редактирование: количество меняется через общий остаток, цена — только пока нет активных броней (проверяют и правила).
export async function updateListing(l, d, imgs) {
  const batch = writeBatch(db);
  const total = d.quantity, avail = total - l.reservedQuantity - l.soldQuantity;
  const patch = {
    title: d.title, description: d.description || "", price: d.price, totalQuantity: total, availableQuantity: avail,
    availableUntil: Timestamp.fromMillis(d.availableUntil), holdMinutes: d.holdMinutes, expirationInfo: d.expirationInfo,
    ingredients: d.ingredients || "", allergens: d.allergens || "", updatedAt: ts()
  };
  if (imgs) { patch.thumb = imgs.thumb; patch.imageCount = imgs.fulls.length; }
  batch.update(doc(db, "listings", l.id), patch);
  if (imgs) {
    for (let n = imgs.fulls.length; n < 3; n++) batch.delete(doc(db, "listings", l.id, "media", String(n)));
    imgs.fulls.forEach((data, n) => batch.set(doc(db, "listings", l.id, "media", String(n)), { data, n }));
  }
  await batch.commit();
}
export const setListingStatus = (id, status) => updateDoc(doc(db, "listings", id), { status, updatedAt: ts() });
export async function deleteListing(l) {
  const batch = writeBatch(db);
  for (let n = 0; n < 3; n++) batch.delete(doc(db, "listings", l.id, "media", String(n)));
  batch.delete(doc(db, "listings", l.id));
  await batch.commit();
}

/* ---------- бронирование (атомарно) ---------- */
export async function reserve(listingId, qty, me) {
  const lref = doc(db, "listings", listingId);
  const rref = doc(collection(db, "reservations"));
  return runTransaction(db, async (tx) => {
    const ls = await tx.get(lref);
    if (!ls.exists()) throw new Error("listing_gone");
    const l = ls.data();
    const now = Date.now(), until = tsMs(l.availableUntil);
    if (l.status !== "active") throw new Error("listing_inactive");
    if (until <= now) throw new Error("listing_expired");
    if (!(qty >= 1 && qty <= CONFIG.MAX_PER_ORDER)) throw new Error("bad_qty");
    if (l.availableQuantity < qty) throw new Error("not_enough");
    if (l.priorityUid && l.priorityUid !== me.uid && tsMs(l.priorityUntil) > now) throw new Error("queue_priority");
    const deadline = Math.min(until, now + l.holdMinutes * 60000 - 60000);
    const total = l.price * qty;
    tx.update(lref, {
      availableQuantity: l.availableQuantity - qty, reservedQuantity: l.reservedQuantity + qty, lastResId: rref.id,
      priorityUid: l.priorityUid === me.uid ? null : l.priorityUid || null, priorityUntil: l.priorityUid === me.uid ? null : l.priorityUntil || null,
      updatedAt: ts()
    });
    tx.set(rref, {
      receiverId: me.uid, receiverName: me.name, donorId: l.donorId, businessId: l.businessId, businessName: l.businessName,
      listingId, listingTitle: l.title, quantity: qty, unitPrice: l.price, total, commissionEstimate: Math.round(total * CONFIG.COMMISSION_RATE * 100) / 100,
      status: "pending", createdAt: ts(), pickupDeadline: Timestamp.fromMillis(deadline), reviewed: false
    });
    tx.set(doc(collection(db, "notifications")), {
      userId: l.donorId, type: "reservation_new", params: { title: l.title, qty, who: me.name }, refId: rref.id, read: false, createdAt: ts()
    });
    if (l.priorityUid === me.uid) tx.delete(doc(db, "listings", listingId, "waitlist", me.uid));
    return rref.id;
  });
}

// mode: cancel_receiver | cancel_donor | expire. Освобождённое количество возвращается в остаток;
// первый в очереди получает 15-минутный приоритет (но бронь за него не создаётся автоматически).
export async function releaseReservation(res, mode, actorUid) {
  let next = null;
  try {
    const q = await getDocs(query(collection(db, "listings", res.listingId, "waitlist"), orderBy("createdAt"), limit(3)));
    next = q.docs.map((d) => d.data()).find((w) => w.uid !== res.receiverId) || null;
  } catch (e) { console.warn("queue read", e); }
  await runTransaction(db, async (tx) => {
    const rref = doc(db, "reservations", res.id), lref = doc(db, "listings", res.listingId);
    const rs = await tx.get(rref), ls = await tx.get(lref);
    if (!rs.exists() || rs.data().status !== "pending") throw new Error("not_pending");
    const r = rs.data();
    if (mode === "expire" && Date.now() <= tsMs(r.pickupDeadline)) throw new Error("not_expired");
    const upd = { status: mode === "expire" ? "expired" : "cancelled", updatedAt: ts() };
    if (mode === "expire") upd.expiredAt = ts(); else { upd.cancelledAt = ts(); upd.cancelledBy = mode === "cancel_donor" ? "donor" : "receiver"; }
    tx.update(rref, upd);
    if (ls.exists()) {
      const l = ls.data(), live = l.status === "active" && tsMs(l.availableUntil) > Date.now();
      const patch = { availableQuantity: l.availableQuantity + r.quantity, reservedQuantity: l.reservedQuantity - r.quantity, lastResId: res.id, priorityUid: null, priorityUntil: null, updatedAt: ts() };
      if (next && live) { patch.priorityUid = next.uid; patch.priorityUntil = Timestamp.fromMillis(Date.now() + CONFIG.QUEUE_PRIORITY_MIN * 60000); }
      tx.update(lref, patch);
      if (patch.priorityUid) tx.set(doc(collection(db, "notifications")), { userId: next.uid, type: "queue_available", params: { title: r.listingTitle, min: CONFIG.QUEUE_PRIORITY_MIN }, refId: res.listingId, read: false, createdAt: ts() });
    }
    const other = actorUid === r.receiverId ? r.donorId : r.receiverId;
    tx.set(doc(collection(db, "notifications")), {
      userId: other, type: mode === "expire" ? "reservation_expired" : "reservation_cancelled",
      params: { title: r.listingTitle, qty: r.quantity, by: mode === "cancel_donor" ? "donor" : mode === "cancel_receiver" ? "receiver" : "time" }, refId: res.id, read: false, createdAt: ts()
    });
  });
}
export async function completeReservation(res) {
  await runTransaction(db, async (tx) => {
    const rref = doc(db, "reservations", res.id), lref = doc(db, "listings", res.listingId);
    const rs = await tx.get(rref), ls = await tx.get(lref);
    if (!rs.exists() || rs.data().status !== "pending") throw new Error("not_pending");
    const r = rs.data(), l = ls.data();
    tx.update(rref, { status: "completed", completedAt: ts(), updatedAt: ts() });
    tx.update(lref, { reservedQuantity: l.reservedQuantity - r.quantity, soldQuantity: l.soldQuantity + r.quantity, lastResId: res.id, updatedAt: ts() });
    tx.set(doc(collection(db, "notifications")), { userId: r.receiverId, type: "reservation_completed", params: { title: r.listingTitle, biz: r.businessName }, refId: res.id, read: false, createdAt: ts() });
  });
}
// «Ленивая» просрочка: без Cloud Functions освобождение просроченных броней запускают клиенты сторон (донор и получатель).
export async function sweepExpired(list, uid) {
  const now = Date.now();
  const due = (list || []).filter((r) => r.status === "pending" && tsMs(r.pickupDeadline) < now);
  let n = 0;
  for (const r of due) { try { await releaseReservation(r, "expire", uid); n++; } catch (e) { console.warn("sweep", r.id, e.message); } }
  return n;
}

/* ---------- очередь ---------- */
export const joinQueue = (listingId, me, quantity = 1) =>
  setDoc(doc(db, "listings", listingId, "waitlist", me.uid), { uid: me.uid, name: me.name.split(" ")[0].slice(0, 60), quantity, createdAt: ts() });
export const leaveQueue = (listingId, uid) => deleteDoc(doc(db, "listings", listingId, "waitlist", uid));
export const watchWaitlist = (listingId, cb) => listen(query(collection(db, "listings", listingId, "waitlist"), orderBy("createdAt"), limit(50)), cb);

/* ---------- отзывы ---------- */
export async function submitReview(res, rating, comment, me) {
  await runTransaction(db, async (tx) => {
    const bref = doc(db, "businesses", res.businessId), rref = doc(db, "reservations", res.id);
    const bs = await tx.get(bref), rs = await tx.get(rref);
    if (!rs.exists() || rs.data().status !== "completed" || rs.data().reviewed) throw new Error("cannot_review");
    const b = bs.data();
    tx.set(doc(db, "reviews", res.id), {
      receiverId: me.uid, receiverName: me.name.split(" ")[0].slice(0, 60), businessId: res.businessId, businessName: res.businessName,
      reservationId: res.id, rating, comment: comment || "", createdAt: ts()
    });
    tx.update(bref, { ratingSum: b.ratingSum + rating, ratingCount: b.ratingCount + 1, lastReviewId: res.id, updatedAt: ts() });
    tx.update(rref, { reviewed: true, updatedAt: ts() });
    tx.set(doc(collection(db, "notifications")), { userId: res.businessId, type: "review_new", params: { rating, title: res.listingTitle }, refId: res.id, read: false, createdAt: ts() });
  });
}

/* ---------- уведомления, избранное, жалобы ---------- */
export const watchNotifications = (uid, cb) => listen(query(collection(db, "notifications"), where("userId", "==", uid), limit(60)), cb);
export const markRead = (id) => updateDoc(doc(db, "notifications", id), { read: true });
export async function markAllRead(list) {
  const batch = writeBatch(db);
  list.filter((n) => !n.read).slice(0, 400).forEach((n) => batch.update(doc(db, "notifications", n.id), { read: true }));
  await batch.commit();
}
export const watchFavorites = (uid, cb) => listen(query(collection(db, "users", uid, "favorites"), limit(200)), cb);
export const addFavorite = (uid, lid) => setDoc(doc(db, "users", uid, "favorites", lid), { createdAt: ts() });
export const removeFavorite = (uid, lid) => deleteDoc(doc(db, "users", uid, "favorites", lid));
export const createComplaint = (uid, d) => addDoc(collection(db, "complaints"), {
  reporterId: uid, targetType: d.targetType, targetId: d.targetId, targetName: d.targetName || "", reason: d.reason, text: d.text, status: "open", createdAt: ts()
});
export const watchMyComplaints = (uid, cb) => listen(query(collection(db, "complaints"), where("reporterId", "==", uid), limit(50)), cb);

/* ---------- профили ---------- */
export const updateUserProfile = (uid, d) => updateDoc(doc(db, "users", uid), { ...d, updatedAt: ts() });
export async function updateBusinessProfile(uid, biz, priv) {
  const batch = writeBatch(db);
  batch.update(doc(db, "businesses", uid), { ...biz, updatedAt: ts() });
  if (priv) batch.update(doc(db, "businesses", uid, "private", "profile"), { ...priv, updatedAt: ts() });
  await batch.commit();
}

/* ---------- администратор ---------- */
export const watchAllUsers = (cb) => listen(query(collection(db, "users"), orderBy("createdAt", "desc"), limit(300)), cb);
export const watchAllReservations = (cb) => listen(query(collection(db, "reservations"), orderBy("createdAt", "desc"), limit(300)), cb);
export const watchAllListings = (cb) => listen(query(collection(db, "listings"), orderBy("createdAt", "desc"), limit(300)), cb);
export const watchAllComplaints = (cb) => listen(query(collection(db, "complaints"), orderBy("createdAt", "desc"), limit(200)), cb);
export async function verifyBusiness(bizId, status, note) {
  const batch = writeBatch(db);
  batch.update(doc(db, "businesses", bizId), { verificationStatus: status, verificationNote: note || "", updatedAt: ts() });
  const type = status === "verified" ? "business_verified" : status === "rejected" ? "business_rejected" : "business_suspended";
  batch.set(doc(collection(db, "notifications")), { userId: bizId, type, params: { note: note || "" }, refId: bizId, read: false, createdAt: ts() });
  await batch.commit();
}
export async function setUserStatus(user, status) {
  const batch = writeBatch(db);
  batch.update(doc(db, "users", user.uid), { status, updatedAt: ts() });
  if (user.role === "donor") batch.update(doc(db, "businesses", user.uid), { verificationStatus: status === "blocked" ? "suspended" : "pending", updatedAt: ts() });
  if (status === "blocked") batch.set(doc(collection(db, "notifications")), { userId: user.uid, type: "account_blocked", params: {}, refId: user.uid, read: false, createdAt: ts() });
  await batch.commit();
}
export async function moderateListing(l, status, note) {
  const batch = writeBatch(db);
  batch.update(doc(db, "listings", l.id), { status, moderationNote: note || "", updatedAt: ts() });
  if (status === "removed") batch.set(doc(collection(db, "notifications")), { userId: l.donorId, type: "listing_removed", params: { title: l.title, note: note || "" }, refId: l.id, read: false, createdAt: ts() });
  await batch.commit();
}
export const resolveComplaint = (id, status, note) => updateDoc(doc(db, "complaints", id), { status, adminNote: note || "", resolvedAt: ts() });
export async function count(col, ...cons) { return (await getCountFromServer(query(collection(db, col), ...cons))).data().count; }
export { where };
export async function watchBusinessOnce(id) { const s = await getDoc(doc(db, "businesses", id)); return s.exists() ? { id: s.id, ...s.data() } : null; }
