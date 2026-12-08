// Глобальное состояние + подписки. Источник истины о роли — документ users/{uid} в Firestore.
export const S = {
  authReady: false,     // Firebase Auth определил, есть ли сессия
  user: null,           // firebase.User
  isAdmin: false,       // admins/{uid} существует или custom claim admin
  profile: undefined,   // undefined = грузится, null = нет документа, object = users/{uid}
  business: null,       // businesses/{uid} для донора
  registering: false,   // идёт регистрация: не показывать экран «завершите профиль»
  pos: null,            // {lat,lng,source:'gps'|'manual'}
  notifications: [],
  unread: 0
};
const subs = new Set();
export const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const emit = () => subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
export const role = () => (S.isAdmin ? 'admin' : S.profile ? S.profile.role : null);
