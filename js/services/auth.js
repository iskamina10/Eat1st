import {
  auth, db, doc, getDoc, onSnapshot, writeBatch, serverTimestamp,
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  sendEmailVerification, sendPasswordResetEmail, GoogleAuthProvider, OAuthProvider, signInWithPopup, reload, deleteUser
} from "../fb.js";
import { S, emit } from "../state.js";
import { CONFIG } from "../config.js";
import { getLang } from "../i18n.js";

let unsubProfile = null, unsubBiz = null;

// Единая точка: Auth -> admins/{uid} -> users/{uid} (источник роли) -> businesses/{uid} для донора.
export function initAuth() {
  onAuthStateChanged(auth, async (user) => {
    if (unsubProfile) { unsubProfile(); unsubProfile = null; }
    if (unsubBiz) { unsubBiz(); unsubBiz = null; }
    S.user = user; S.business = null;
    if (!user) { S.isAdmin = false; S.profile = undefined; S.authReady = true; emit(); return; }
    S.profile = undefined; S.authReady = true; emit();
    try {
      const claim = (await user.getIdTokenResult()).claims.admin === true;
      S.isAdmin = claim || (await getDoc(doc(db, "admins", user.uid))).exists();
    } catch (e) { S.isAdmin = false; }
    unsubProfile = onSnapshot(doc(db, "users", user.uid), (snap) => {
      S.profile = snap.exists() ? snap.data() : null;
      if (S.profile && S.profile.role === "donor" && !unsubBiz) {
        unsubBiz = onSnapshot(doc(db, "businesses", user.uid), (b) => { S.business = b.exists() ? { id: b.id, ...b.data() } : null; emit(); });
      }
      emit();
    }, (err) => { console.error(err); S.profile = null; emit(); });
  });
}

const stamp = () => serverTimestamp();

function profileBatch(user, role, d) {
  const batch = writeBatch(db);
  batch.set(doc(db, "users", user.uid), {
    uid: user.uid, role, name: d.name, email: user.email || d.email, phone: d.phone || "", district: d.district || "",
    lang: getLang(), status: "active", createdAt: stamp(), updatedAt: stamp()
  });
  if (role === "donor") {
    batch.set(doc(db, "businesses", user.uid), {
      ownerId: user.uid, name: d.bizName, type: d.bizType, address: d.address, lat: d.lat, lng: d.lng, district: d.district || "",
      openFrom: d.openFrom || "08:00", openTo: d.openTo || "20:00", instagram: d.instagram || "",
      verificationStatus: "pending", verificationNote: "", ratingSum: 0, ratingCount: 0, createdAt: stamp(), updatedAt: stamp()
    });
    batch.set(doc(db, "businesses", user.uid, "private", "profile"), {
      bin: d.bin, contactName: d.name, contactPosition: d.position || "", phone: d.phone, email: user.email || d.email,
      ...(d.venuePhoto ? { venuePhoto: d.venuePhoto } : {}), updatedAt: stamp()
    });
    batch.set(doc(db, "binIndex", d.bin), { ownerId: user.uid, createdAt: stamp() });
  }
  return batch;
}

// Регистрация e-mail + пароль. При ошибке записи профиля созданный аккаунт откатывается (можно повторить).
export async function register(role, d, password) {
  S.registering = true; emit();
  let cred = null;
  try {
    cred = await createUserWithEmailAndPassword(auth, d.email, password);
    await profileBatch(cred.user, role, d).commit();
    try { auth.languageCode = getLang() === "kk" ? "kk" : "ru"; await sendEmailVerification(cred.user); } catch (e) { console.warn("verification mail", e); }
  } catch (e) {
    if (cred) { try { await deleteUser(cred.user); } catch (x) { console.warn(x); } }
    throw e;
  } finally { S.registering = false; emit(); }
}
// Профиль для уже существующего аккаунта (Google/Apple или недозавершённая регистрация).
export async function completeProfile(role, d) {
  const user = auth.currentUser;
  if (!user) throw new Error("no-user");
  S.registering = true; emit();
  try { await profileBatch(user, role, { ...d, email: user.email }).commit(); }
  finally { S.registering = false; emit(); }
}

export const signIn = (email, pw) => signInWithEmailAndPassword(auth, email, pw);
export const resetPassword = (email) => { auth.languageCode = getLang() === "kk" ? "kk" : "ru"; return sendPasswordResetEmail(auth, email); };
export const signOutUser = () => signOut(auth);
export const signInGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());
export const signInApple = () => signInWithPopup(auth, new OAuthProvider("apple.com"));
export const providersEnabled = () => CONFIG.PROVIDERS;

export async function resendVerification() { await sendEmailVerification(auth.currentUser); }
// После перехода по ссылке из письма: обновляем пользователя и ID-токен (правила читают email_verified из токена).
export async function refreshVerification() {
  await reload(auth.currentUser);
  await auth.currentUser.getIdToken(true);
  emit();
  return auth.currentUser.emailVerified;
}
export const isVerified = () => !!(S.user && S.user.emailVerified);
