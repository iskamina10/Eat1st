// Тестовая подмена Firebase SDK: общее хранилище в localStorage между вкладками, сессия — в sessionStorage (вкладка = пользователь).
// ПРАВИЛА БЕЗОПАСНОСТИ ЗДЕСЬ НЕ ВЫПОЛНЯЮТСЯ — это проверка UI и клиентской логики, а не firestore.rules.
const K = "mockdb";
const load = () => { try { return JSON.parse(localStorage.getItem(K)) || { docs: {}, users: {}, seq: 1 }; } catch (e) { return { docs: {}, users: {}, seq: 1 }; } };
let DB = load();
const save = () => { localStorage.setItem(K, JSON.stringify(DB)); fire(); };
const listeners = new Set();
const fire = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
window.addEventListener("storage", (e) => { if (e.key === K) { DB = load(); fire(); } });
export class Timestamp {
  constructor(ms) { this.ms = ms; this.seconds = Math.floor(ms / 1000); }
  toMillis() { return this.ms; } toDate() { return new Date(this.ms); }
  static now() { return new Timestamp(Date.now()); } static fromMillis(ms) { return new Timestamp(ms); }
}
const SERVER = { __server: true };
export const serverTimestamp = () => SERVER;
const enc = (v) => { if (v === SERVER) return { __ts: Date.now() }; if (v instanceof Timestamp) return { __ts: v.ms }; if (Array.isArray(v)) return v.map(enc); if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])); return v; };
const dec = (v) => { if (v && typeof v === "object") { if ("__ts" in v) return new Timestamp(v.__ts); if (Array.isArray(v)) return v.map(dec); return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)])); } return v; };
const clone = (v) => JSON.parse(JSON.stringify(v));
export const initializeApp = () => ({});
export const getFirestore = () => ({ __db: true });
export const getAuth = () => AUTH;

class Ref { constructor(path) { this.path = path; this.id = path.split("/").pop(); this.parent = { path: path.split("/").slice(0, -1).join("/") }; } }
export const collection = (_d, ...p) => ({ __col: true, path: p.join("/") });
export const doc = (a, ...p) => { if (a && a.__col) { const id = p[0] || "m" + (DB.seq++) + Math.random().toString(36).slice(2, 6); return new Ref(a.path + "/" + id); } return new Ref(p.join("/")); };
const snap = (path) => { const raw = DB.docs[path]; return { id: path.split("/").pop(), ref: new Ref(path), exists: () => raw !== undefined, data: () => (raw === undefined ? undefined : dec(clone(raw))) }; };
export const getDoc = async (r) => snap(r.path);
const colDocs = (path) => Object.keys(DB.docs).filter((k) => k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/"));
const val = (d, f) => f.split(".").reduce((o, k) => (o == null ? undefined : o[k]), d);
const num = (x) => (x && typeof x === "object" && "__ts" in x ? x.__ts : x);
const run = (q) => {
  let ids = colDocs(q.path).map((p) => snap(p));
  for (const c of q.cons) {
    if (c.t === "where") ids = ids.filter((s) => { const raw = DB.docs[s.ref.path]; const a = num(val(raw, c.f)), b = c.v instanceof Timestamp ? c.v.ms : c.v; return c.op === "==" ? a === b : c.op === ">" ? a > b : c.op === ">=" ? a >= b : c.op === "<" ? a < b : c.op === "<=" ? a <= b : c.op === "in" ? b.includes(a) : false; });
  }
  const ob = q.cons.filter((c) => c.t === "order");
  if (ob.length) ids.sort((x, y) => { for (const o of ob) { const a = num(val(DB.docs[x.ref.path], o.f)), b = num(val(DB.docs[y.ref.path], o.f)); if (a === b) continue; return ((a ?? 0) > (b ?? 0) ? 1 : -1) * (o.dir === "desc" ? -1 : 1); } return 0; });
  const lim = q.cons.find((c) => c.t === "limit"); if (lim) ids = ids.slice(0, lim.n);
  return ids;
};
export const query = (col, ...cons) => ({ __q: true, path: col.path, cons });
export const where = (f, op, v) => ({ t: "where", f, op, v });
export const orderBy = (f, dir) => ({ t: "order", f, dir });
export const limit = (n) => ({ t: "limit", n });
const asQ = (c) => (c.__q ? c : { __q: true, path: c.path, cons: [] });
export const getDocs = async (c) => { const d = run(asQ(c)); return { docs: d, size: d.length, empty: !d.length }; };
export const getCountFromServer = async (q) => ({ data: () => ({ count: run(q).length }) });
export const onSnapshot = (target, cb, errCb) => {
  let last = null;
  const emit = () => {
    const s = target instanceof Ref ? snap(target.path) : (() => { const d = run(asQ(target)); return { docs: d, size: d.length, empty: !d.length }; })();
    const key = JSON.stringify(target instanceof Ref ? DB.docs[target.path] : s.docs.map((x) => [x.id, DB.docs[x.ref.path]]));
    if (key === last) return; last = key; cb(s);
  };
  const f = () => emit(); listeners.add(f); setTimeout(emit, 0);
  return () => listeners.delete(f);
};
const apply = (ops) => {
  DB = load();
  for (const o of ops) {
    const cur = DB.docs[o.path];
    if (o.k === "set") DB.docs[o.path] = enc(o.d);
    else if (o.k === "update") { if (cur === undefined) throw Object.assign(new Error("not-found"), { code: "not-found" }); const n = clone(cur); for (const [k, v] of Object.entries(o.d)) n[k] = enc(v); DB.docs[o.path] = n; }
    else if (o.k === "delete") delete DB.docs[o.path];
  }
  save();
};
export const setDoc = async (r, d) => apply([{ k: "set", path: r.path, d }]);
export const updateDoc = async (r, d) => apply([{ k: "update", path: r.path, d }]);
export const deleteDoc = async (r) => apply([{ k: "delete", path: r.path }]);
export const addDoc = async (c, d) => { const r = doc(c); apply([{ k: "set", path: r.path, d }]); return r; };
export const writeBatch = () => { const ops = []; const b = { set: (r, d) => (ops.push({ k: "set", path: r.path, d }), b), update: (r, d) => (ops.push({ k: "update", path: r.path, d }), b), delete: (r) => (ops.push({ k: "delete", path: r.path }), b), commit: async () => apply(ops) }; return b; };
export const runTransaction = async (_db, fn) => {
  DB = load(); const ops = [];
  const tx = { get: async (r) => snap(r.path), set: (r, d) => (ops.push({ k: "set", path: r.path, d }), tx), update: (r, d) => (ops.push({ k: "update", path: r.path, d }), tx), delete: (r) => (ops.push({ k: "delete", path: r.path }), tx) };
  const out = await fn(tx); apply(ops); return out;
};
/* ---- Auth ---- */
const authListeners = new Set();
const uidNow = () => sessionStorage.getItem("mockuid");
const mkUser = (u) => u && ({ uid: u.uid, email: u.email, get emailVerified() { return !!(load().users[u.uid] || {}).verified; }, getIdTokenResult: async () => ({ claims: (load().users[u.uid] || {}).claims || {} }), getIdToken: async () => "tok", displayName: null });
const AUTH = { get currentUser() { const u = load().users[uidNow()]; return mkUser(u); }, languageCode: "ru" };
const notifyAuth = () => authListeners.forEach((f) => f(AUTH.currentUser));
export const onAuthStateChanged = (_a, cb) => { authListeners.add(cb); setTimeout(() => cb(AUTH.currentUser), 0); return () => authListeners.delete(cb); };
const authErr = (code) => Object.assign(new Error(code), { code });
export const createUserWithEmailAndPassword = async (_a, email, pw) => {
  DB = load(); if (Object.values(DB.users).some((u) => u.email === email)) throw authErr("auth/email-already-in-use");
  if (pw.length < 6) throw authErr("auth/weak-password");
  const uid = "u" + (DB.seq++); DB.users[uid] = { uid, email, pw, verified: false, claims: {} }; localStorage.setItem(K, JSON.stringify(DB)); sessionStorage.setItem("mockuid", uid); notifyAuth(); return { user: AUTH.currentUser };
};
export const signInWithEmailAndPassword = async (_a, email, pw) => {
  DB = load(); const u = Object.values(DB.users).find((x) => x.email === email && x.pw === pw); if (!u) throw authErr("auth/invalid-credential");
  sessionStorage.setItem("mockuid", u.uid); notifyAuth(); return { user: AUTH.currentUser };
};
export const signOut = async () => { sessionStorage.removeItem("mockuid"); notifyAuth(); };
export const sendEmailVerification = async () => { window.__mails = (window.__mails || 0) + 1; };
export const sendPasswordResetEmail = async (_a, email) => { window.__reset = email; };
export const reload = async () => { DB = load(); };
export const deleteUser = async (u) => { DB = load(); delete DB.users[u.uid]; localStorage.setItem(K, JSON.stringify(DB)); sessionStorage.removeItem("mockuid"); notifyAuth(); };
export class GoogleAuthProvider {} export class OAuthProvider { constructor(id) { this.id = id; } }
export const signInWithPopup = async () => { throw authErr("auth/operation-not-allowed"); };
