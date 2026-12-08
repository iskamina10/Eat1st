// Тесты Firestore Security Rules для эмулятора. НЕ запускались в среде разработки (нет npm/эмулятора) — запустите у себя:
//   npm i -D @firebase/rules-unit-testing firebase mocha
//   npx firebase emulators:exec --only firestore --project demo-eat1st "npx mocha tests/rules.test.js --timeout 20000"
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const { doc, setDoc, getDoc, updateDoc, serverTimestamp, Timestamp, writeBatch, collection } = require("firebase/firestore");
const fs = require("fs");
let env;
const H = 3600000;
const ts = (ms) => Timestamp.fromMillis(ms);
const bizDoc = (uid, extra = {}) => ({ ownerId: uid, name: "Хлеб и Ко", type: "bakery", address: "пр. Бухар-Жырау, 10", lat: 49.8, lng: 73.1, district: "", openFrom: "08:00", openTo: "20:00", instagram: "", verificationStatus: "verified", verificationNote: "", ratingSum: 0, ratingCount: 0, createdAt: ts(Date.now()), updatedAt: ts(Date.now()), ...extra });
const userDoc = (uid, role, extra = {}) => ({ uid, role, name: "Тест Тестов", email: uid + "@t.kz", phone: "", district: "", lang: "ru", status: "active", createdAt: ts(Date.now()), updatedAt: ts(Date.now()), ...extra });
const listing = (uid, extra = {}) => ({ donorId: uid, businessId: uid, businessName: "Хлеб и Ко", businessAddress: "пр. Бухар-Жырау, 10", lat: 49.8, lng: 73.1, title: "Багет", description: "", category: "bread", thumb: "data:image/jpeg;base64," + "A".repeat(200), imageCount: 1, price: 450, totalQuantity: 3, availableQuantity: 3, reservedQuantity: 0, soldQuantity: 0, producedAt: ts(Date.now() - H), availableUntil: ts(Date.now() + 3 * H), holdMinutes: 30, expirationInfo: "до конца дня", ingredients: "", allergens: "", status: "active", priorityUid: null, priorityUntil: null, lastResId: null, createdAt: ts(Date.now()), updatedAt: ts(Date.now()), ...extra });
const verifiedToken = { email_verified: true };

before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-eat1st", firestore: { rules: fs.readFileSync("firestore.rules", "utf8") } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, "users/donor1"), userDoc("donor1", "donor")); await setDoc(doc(db, "businesses/donor1"), bizDoc("donor1"));
    await setDoc(doc(db, "users/rec1"), userDoc("rec1", "receiver")); await setDoc(doc(db, "users/rec2"), userDoc("rec2", "receiver"));
    await setDoc(doc(db, "admins/adm1"), { at: 1 });
    await setDoc(doc(db, "listings/L1"), listing("donor1"));
  });
});
const as = (uid, token = verifiedToken) => env.authenticatedContext(uid, token).firestore();

describe("роли", () => {
  it("нельзя зарегистрироваться как admin", async () => {
    await assertFails(setDoc(doc(as("new1"), "users/new1"), userDoc("new1", "admin", { createdAt: serverTimestamp() })));
  });
  it("получатель может создать профиль receiver", async () => {
    await assertSucceeds(setDoc(doc(as("new1"), "users/new1"), userDoc("new1", "receiver", { createdAt: serverTimestamp() })));
  });
  it("пользователь не может сменить свою роль", async () => {
    await assertFails(updateDoc(doc(as("rec1"), "users/rec1"), { role: "admin" }));
  });
  it("пользователь не может создать документ в admins", async () => {
    await assertFails(setDoc(doc(as("rec1"), "admins/rec1"), { at: 1 }));
  });
  it("чужой профиль читать нельзя, админ — можно", async () => {
    await assertFails(getDoc(doc(as("rec1"), "users/rec2")));
    await assertSucceeds(getDoc(doc(as("adm1"), "users/rec2")));
  });
});

describe("бизнес и БИН", () => {
  it("приватные данные бизнеса недоступны другим", async () => {
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), "businesses/donor1/private/profile"), { bin: "123456789012", contactName: "А Б", phone: "+7 701 111 22 33", email: "d@t.kz" }));
    await assertFails(getDoc(doc(as("rec1"), "businesses/donor1/private/profile")));
    await assertSucceeds(getDoc(doc(as("donor1"), "businesses/donor1/private/profile")));
    await assertSucceeds(getDoc(doc(as("adm1"), "businesses/donor1/private/profile")));
  });
  it("второй бизнес с тем же БИН создать нельзя", async () => {
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), "binIndex/123456789012"), { ownerId: "donor1", createdAt: ts(Date.now()) }));
    await assertFails(setDoc(doc(as("rec1"), "binIndex/123456789012"), { ownerId: "rec1", createdAt: serverTimestamp() }));
  });
  it("донор не может сам себя подтвердить", async () => {
    await assertFails(updateDoc(doc(as("donor1"), "businesses/donor1"), { verificationStatus: "verified" }));
  });
  it("админ может подтвердить бизнес", async () => {
    await assertSucceeds(updateDoc(doc(as("adm1"), "businesses/donor1"), { verificationStatus: "suspended", updatedAt: serverTimestamp() }));
  });
});

describe("объявления", () => {
  it("неподтверждённый бизнес не публикует", async () => {
    await env.withSecurityRulesDisabled(async (c) => updateDoc(doc(c.firestore(), "businesses/donor1"), { verificationStatus: "pending" }));
    await assertFails(setDoc(doc(as("donor1"), "listings/L2"), listing("donor1", { createdAt: serverTimestamp() })));
  });
  it("подтверждённый донор публикует корректное объявление", async () => {
    await assertSucceeds(setDoc(doc(as("donor1"), "listings/L2"), listing("donor1", { createdAt: serverTimestamp() })));
  });
  it("срок реализации сверх лимита категории отклоняется", async () => {
    await assertFails(setDoc(doc(as("donor1"), "listings/L2"), listing("donor1", { category: "cakes", availableUntil: ts(Date.now() + 20 * H), createdAt: serverTimestamp() })));
  });
  it("получатель не может править чужое объявление (цена/остаток)", async () => {
    await assertFails(updateDoc(doc(as("rec1"), "listings/L1"), { price: 1 }));
    await assertFails(updateDoc(doc(as("rec1"), "listings/L1"), { availableQuantity: 0 }));
  });
  it("донор не может нарушить баланс количества", async () => {
    await assertFails(updateDoc(doc(as("donor1"), "listings/L1"), { availableQuantity: 10, updatedAt: serverTimestamp() }));
  });
});

describe("бронирование", () => {
  const reserve = (db, uid, qty, extraRes = {}, extraL = {}) => {
    const b = writeBatch(db); const rid = "R" + Math.random().toString(36).slice(2, 7);
    b.set(doc(db, "reservations/" + rid), { receiverId: uid, receiverName: "Тест", donorId: "donor1", businessId: "donor1", businessName: "Хлеб и Ко", listingId: "L1", listingTitle: "Багет", quantity: qty, unitPrice: 450, total: 450 * qty, commissionEstimate: 22.5 * qty, status: "pending", createdAt: serverTimestamp(), pickupDeadline: ts(Date.now() + 25 * 60000), reviewed: false, ...extraRes });
    b.update(doc(db, "listings/L1"), { availableQuantity: 3 - qty, reservedQuantity: qty, lastResId: rid, updatedAt: serverTimestamp(), ...extraL });
    return b.commit();
  };
  it("корректная бронь проходит", async () => { await assertSucceeds(reserve(as("rec1"), "rec1", 2)); });
  it("бронь без подтверждённого email отклоняется", async () => { await assertFails(reserve(as("rec1", { email_verified: false }), "rec1", 2)); });
  it("подмена цены в брони отклоняется", async () => { await assertFails(reserve(as("rec1"), "rec1", 2, { unitPrice: 1, total: 2 })); });
  it("списание большего остатка, чем в брони, отклоняется", async () => { await assertFails(reserve(as("rec1"), "rec1", 1, {}, { availableQuantity: 0, reservedQuantity: 3 })); });
  it("бронь больше остатка отклоняется", async () => { await assertFails(reserve(as("rec1"), "rec1", 4)); });
  it("бронь на чужое имя отклоняется", async () => { await assertFails(reserve(as("rec1"), "rec2", 1)); });
  it("донор не может бронировать", async () => { await assertFails(reserve(as("donor1"), "donor1", 1)); });
});

describe("отзывы и рейтинг", () => {
  it("рейтинг нельзя изменить без отзыва", async () => {
    await assertFails(updateDoc(doc(as("rec1"), "businesses/donor1"), { ratingSum: 5, ratingCount: 1, lastReviewId: "x", updatedAt: serverTimestamp() }));
  });
  it("отзыв по невыданной брони отклоняется", async () => {
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), "reservations/R9"), { receiverId: "rec1", donorId: "donor1", businessId: "donor1", status: "pending", reviewed: false, listingId: "L1", quantity: 1 }));
    await assertFails(setDoc(doc(as("rec1"), "reviews/R9"), { receiverId: "rec1", receiverName: "Т", businessId: "donor1", businessName: "Хлеб", reservationId: "R9", rating: 5, comment: "", createdAt: serverTimestamp() }));
  });
});
