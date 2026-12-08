# Eat1st — платформа спасения еды для Караганды

Роли: **Донор** (заведение), **Получатель** (покупатель), **Администратор**. Волонтёров в продукте нет.
Статический сайт (ES-модули, без сборки) + Firebase Auth + Firestore (тариф **Spark**). Хостинг — GitHub Pages.

## Структура
- `index.html`, `css/app.css`, `assets/hamster.jpg` — оболочка и дизайн-система (зелёная палитра, логотип-хомяк).
- `js/main.js` — старт, маршруты, уведомления. `js/router.js` — hash-роутер с guard'ами по роли (роль берётся из Firestore).
- `js/services/auth.js` — единая авторизация (Auth → admins/{uid} → users/{uid} → businesses/{uid}); регистрация, вход, сброс пароля, подтверждение email.
- `js/services/data.js` — все операции с Firestore (брони, отмены, выдача, отзывы, очередь, модерация) — транзакции/батчи.
- `js/services/geo.js` — Leaflet/OSM, геолокация только по кнопке, ручной выбор точки, поиск адреса (Nominatim).
- `js/views/*` — экраны Донора, Получателя, Админа, правовые страницы. `js/lang/*` — переводы RU/KZ.
- `firestore.rules` — правила безопасности (вся серверная защита: цена, остаток, статусы, роли, БИН).
- `tests/e2e.py` (+`tests/mock/*`) — E2E на подменённом Firebase; `tests/rules.test.js` — тесты правил для эмулятора; `scripts/check-i18n.mjs` — паритет RU/KZ.

Настройка Firebase, Google/Apple, GitHub Pages — в [docs/SETUP.md](docs/SETUP.md).

## Проверки
```
node scripts/check-i18n.mjs          # RU/KZ паритет и неопределённые ключи
python3 tests/e2e.py                 # E2E (нужны playwright и Chrome; Firebase и Leaflet подменяются)
npx firebase emulators:exec --only firestore --project demo-eat1st "npx mocha tests/rules.test.js --timeout 20000"
```
