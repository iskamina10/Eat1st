// Hash-роутер + guard'ы по роли. Роль берётся из Firestore (S.profile / S.isAdmin), а не из URL или localStorage.
import { S, role } from "./state.js";

const routes = [];
export const route = (pattern, def) => routes.push({ re: new RegExp("^" + pattern.replace(/:[a-z]+/gi, "([^/]+)") + "$"), def });
export const go = (path) => { if (location.hash === "#" + path) window.dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = path; };
export const current = () => location.hash.replace(/^#/, "") || "/";

export const HOME = { donor: "/donor", receiver: "/", admin: "/admin" };

// Возвращает {view, params} или {redirect}
export function resolve(path) {
  const r = role();
  for (const { re, def } of routes) {
    const m = path.match(re);
    if (!m) continue;
    const params = m.slice(1).map(decodeURIComponent);
    if (def.public) return { def, params };
    if (!S.user) return { redirect: "/login" };
    if (S.profile === undefined) return { wait: true };
    if (!r) return { redirect: "/complete" };
    if (S.profile && S.profile.status === "blocked" && !S.isAdmin) return { redirect: "/blocked" };
    if (def.roles && !def.roles.includes(r)) return { redirect: HOME[r] || "/" };
    return { def, params };
  }
  return { redirect: S.user && r ? HOME[r] : "/login" };
}
