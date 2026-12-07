// Eat1st — слой данных на Firebase (Firestore + Authentication).
// Подключается из index.html как <script type="module" src="firebase.js">.
// Даёт странице тот же интерфейс, что раньше давала среда Claude: claude.use('db') и claude.use('user').

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, getDoc,
  onSnapshot, query, orderBy, limit, runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signInAnonymously, signOut, EmailAuthProvider, linkWithCredential
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// ВАЖНО: сверьте этот блок со своим (Project settings → General → Your apps → Config).
// Ключи веб-приложения Firebase не секретны: защищают данные правила firestore.rules.
const firebaseConfig = {
  apiKey: "AIzaSyCrFg5_zxNzbsDTRuWmpLdyiGDr0jQIy_k",
  authDomain: "eat1st-111c3.firebaseapp.com",
  projectId: "eat1st-111c3",
  storageBucket: "eat1st-111c3.firebasestorage.app",
  messagingSenderId: "524090440230",
  appId: "1:524090440230:web:7398db3aca3e601f0a04e7"
};

// Если страница открыта внутри Claude, там уже есть своя база — ничего не подменяем.
if (!window.claude) {
  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app);
  const auth = getAuth(app);

  // ---------- адаптер Firestore под интерфейс страницы ----------
  const snap = (s) => ({ id: s.id, exists: s.exists(), data: () => s.data() });

  function ref(path) {
    const r = doc(db, path);
    return {
      id: r.id,
      path,
      get: async () => snap(await getDoc(r)),
      set: (d) => setDoc(r, d),
      update: (d) => updateDoc(r, d),
      delete: () => deleteDoc(r),
      onSnapshot: (cb, eb) => onSnapshot(r, (s) => cb(snap(s)), (e) => eb && eb(e)),
      // Замок на 8 секунд: защита от двойной брони одного и того же поста.
      acquire: async ({ holder, ttlMs }) => {
        const lk = doc(db, "locks", path.replace(/\//g, "_"));
        try {
          const ok = await runTransaction(db, async (tx) => {
            const s = await tx.get(lk);
            const v = s.exists() ? s.data() : null;
            if (v && v.until > Date.now() && v.holder !== holder) return false;
            tx.set(lk, { holder, until: Date.now() + ttlMs });
            return true;
          });
          return { acquired: ok, release: () => deleteDoc(lk) };
        } catch (e) {
          return { acquired: false };
        }
      }
    };
  }

  function col(name, cons = []) {
    return {
      doc: (id) => ref(name + "/" + (id || doc(collection(db, name)).id)),
      add: async (d) => ref(name + "/" + (await addDoc(collection(db, name), d)).id),
      orderBy: (f, dir) => col(name, [...cons, orderBy(f, dir || "asc")]),
      limit: (n) => col(name, [...cons, limit(n)]),
      onSnapshot: (cb, eb) =>
        onSnapshot(query(collection(db, name), ...cons),
          (sn) => cb({ docs: sn.docs.map(snap) }),
          (e) => eb && eb(e))
    };
  }

  const dbApi = { collection: (n) => col(n), doc: (p) => ref(p) };

  // ---------- вход ----------
  const kk = () => document.documentElement.lang === "kk";
  const T = (ru, kz) => (kk() ? kz : ru);

  function errText(e) {
    const c = (e && e.code) || "";
    if (c.includes("email-already-in-use")) return T("Этот e-mail уже зарегистрирован — нажмите «Войти»", "Бұл e-mail тіркелген — «Кіру» басыңыз");
    if (c.includes("weak-password")) return T("Пароль короткий: минимум 6 символов", "Құпиясөз қысқа: кемінде 6 таңба");
    if (c.includes("invalid-email")) return T("Проверьте e-mail", "E-mail тексеріңіз");
    if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return T("Неверный e-mail или пароль", "E-mail немесе құпиясөз қате");
    if (c.includes("network")) return T("Нет соединения с интернетом", "Интернет байланысы жоқ");
    if (c.includes("operation-not-allowed")) return T("Вход по e-mail не включён в Firebase", "Firebase-те e-mail арқылы кіру қосылмаған");
    return T("Не получилось. Попробуйте ещё раз", "Болмады. Қайталап көріңіз");
  }

  function showLogin(allowGuest) {
    return new Promise((resolve) => {
      const logo = (document.querySelector("header img") || {}).src || "";
      const ov = document.createElement("div");
      ov.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(47,90,43,.55);display:flex;align-items:center;justify-content:center;padding:16px;font-family:var(--f,Rubik,sans-serif)";
      const box = document.createElement("div");
      box.style.cssText = "background:#f4ede1;border-radius:16px;padding:22px;width:100%;max-width:380px;box-shadow:0 10px 40px rgba(0,0,0,.25);box-sizing:border-box";
      const inp = "width:100%;box-sizing:border-box;padding:12px;margin:6px 0;border:1px solid #d8ccb4;border-radius:10px;font:inherit;font-size:16px;background:#fff";
      const btn = "width:100%;box-sizing:border-box;padding:12px;margin-top:8px;border-radius:10px;font:inherit;font-size:16px;cursor:pointer;line-height:1.3";
      box.innerHTML =
        (logo ? '<img src="' + logo + '" alt="" style="width:56px;height:56px;border-radius:12px;display:block;margin:0 auto 8px">' : "") +
        '<h3 style="margin:0 0 4px;text-align:center;color:#2f5a2b">' + T("Вход в Eat1st", "Eat1st-ке кіру") + "</h3>" +
        '<p style="margin:0 0 10px;text-align:center;color:#6b6252;font-size:14px">' + T("Аккаунт нужен, чтобы публиковать и бронировать", "Жариялау және брондау үшін аккаунт қажет") + "</p>" +
        '<input id="e1" type="email" autocomplete="email" placeholder="e-mail" style="' + inp + '">' +
        '<input id="p1" type="password" autocomplete="current-password" placeholder="' + T("Пароль (от 6 символов)", "Құпиясөз (6 таңбадан)") + '" style="' + inp + '">' +
        '<div id="m1" style="color:#b3261e;font-size:14px;min-height:18px"></div>' +
        '<button id="bin" style="' + btn + ';background:#2f5a2b;color:#fff;border:0">' + T("Войти", "Кіру") + "</button>" +
        '<button id="breg" style="' + btn + ';background:#fff;color:#2f5a2b;border:1px solid #2f5a2b">' + T("Создать аккаунт", "Аккаунт ашу") + "</button>" +
        (allowGuest ? '<button id="bg" style="' + btn + ';background:transparent;color:#6b6252;border:0">' + T("Только посмотреть как гость", "Қонақ ретінде қарап шығу") + "</button>" : '<button id="bx" style="' + btn + ';background:transparent;color:#6b6252;border:0">' + T("Закрыть", "Жабу") + "</button>");
      ov.appendChild(box);
      document.body.appendChild(ov);
      const q = (id) => box.querySelector(id);
      const msg = (t) => { q("#m1").textContent = t || ""; };
      const done = () => { ov.remove(); resolve(); };
      const creds = () => {
        const e = q("#e1").value.trim(), p = q("#p1").value;
        if (!e || !p) { msg(T("Введите e-mail и пароль", "E-mail мен құпиясөзді енгізіңіз")); return null; }
        return { e, p };
      };
      const busy = (b) => box.querySelectorAll("button").forEach((x) => (x.disabled = b));
      q("#bin").onclick = async () => {
        const c = creds(); if (!c) return; busy(true); msg("");
        try {
          await signInWithEmailAndPassword(auth, c.e, c.p);
          if (!allowGuest) location.reload(); else done();
        } catch (e) { msg(errText(e)); busy(false); }
      };
      q("#breg").onclick = async () => {
        const c = creds(); if (!c) return; busy(true); msg("");
        try {
          if (auth.currentUser && auth.currentUser.isAnonymous) {
            await linkWithCredential(auth.currentUser, EmailAuthProvider.credential(c.e, c.p));
          } else {
            await createUserWithEmailAndPassword(auth, c.e, c.p);
          }
          if (!allowGuest) location.reload(); else done();
        } catch (e) { msg(errText(e)); busy(false); }
      };
      if (allowGuest) {
        q("#bg").onclick = async () => {
          busy(true);
          try { await signInAnonymously(auth); done(); }
          catch (e) { msg(errText(e)); busy(false); }
        };
      } else {
        q("#bx").onclick = () => ov.remove();
      }
    });
  }

  const authReady = new Promise((res) => {
    const off = onAuthStateChanged(auth, async (u) => {
      off();
      if (!u) await showLogin(true);
      res(auth.currentUser);
    });
  });

  let adminCache = null;
  async function isAdmin() {
    if (adminCache !== null) return adminCache;
    const u = auth.currentUser;
    if (!u) return (adminCache = false);
    try { adminCache = (await getDoc(doc(db, "admins", u.uid))).exists(); }
    catch (e) { adminCache = false; }
    return adminCache;
  }

  const userApi = {
    id: async () => { const u = await authReady; return u ? u.uid : null; },
    can: async () => true,      // реальные ограничения задаёт firestore.rules
    canEdit: async () => { await authReady; return isAdmin(); }
  };

  window.Eat1stAuth = {
    isGuest: () => !auth.currentUser || auth.currentUser.isAnonymous,
    show: () => showLogin(false),
    signOut: async () => { await signOut(auth); location.reload(); }
  };

  window.claude = {
    use: async (name) => {
      if (name === "db") return dbApi;
      if (name === "user") return userApi;
      throw new Error("unknown capability: " + name);
    }
  };
}

if (window.__fbResolve) window.__fbResolve();
