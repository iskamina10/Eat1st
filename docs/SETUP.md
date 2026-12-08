# Настройка Eat1st

## 1. Firebase Console (проект eat1st-111c3, тариф Spark)
1. **Authentication → Sign-in method**: включите **Email/Password**. Для Google — включите провайдер Google; для Apple — см. п. 5.
2. **Authentication → Settings → Authorized domains**: добавьте `iskamina10.github.io` (иначе Google/Apple и письма не заработают на GitHub Pages).
3. **Authentication → Templates**: при желании измените язык/текст писем (подтверждение email, сброс пароля).
4. **Firestore Database**: создайте базу (production mode, регион ближайший, напр. `eur3`).
5. Публикация правил (любой из способов):
   - Консоль: Firestore → Rules → вставьте содержимое `firestore.rules` → Publish;
   - CLI: `npm i -g firebase-tools && firebase login && firebase deploy --only firestore:rules --project eat1st-111c3`.
6. Индексы не нужны: запросы построены без составных индексов (`firestore.indexes.json` пуст).

## 2. Создание администратора (вручную — самостоятельно стать админом нельзя)
1. Зарегистрируйтесь на сайте обычным способом (например как «Получатель») или создайте пользователя в Authentication → Users.
2. Скопируйте **UID** пользователя.
3. Firestore → создайте коллекцию `admins`, документ с **ID = UID**, любое поле (например `at: 1`).
4. Перезайдите на сайт: откроется интерфейс администратора. Документ `users/{uid}` для админа не нужен.
   Альтернатива — custom claim `admin: true` через Admin SDK (`auth.setCustomUserClaims(uid, {admin:true})`), правила понимают оба способа.

Правила запрещают создавать/менять `admins/*` из клиента и выбирать роль admin при регистрации.

## 3. Google и Apple
- Кнопки скрыты, пока в `js/config.js` не включено `PROVIDERS.google/apple = true`. Включайте **только после** настройки провайдера.
- **Google**: Authentication → Sign-in method → Google → Enable → Save; добавить домен GitHub Pages (п. 1.2); в `js/config.js` поставить `google: true`.
- **Apple** (нужен платный Apple Developer Program): создать Services ID и Sign in with Apple key, указать в Firebase Console Team ID / Key ID / приватный ключ / Services ID; в Apple Developer добавить домен и redirect `https://eat1st-111c3.firebaseapp.com/__/auth/handler`; в `js/config.js` поставить `apple: true`.
- Войдя через Google/Apple впервые, пользователь попадает на «Завершите регистрацию» (выбор роли и данные).

## 4. GitHub Pages
Settings → Pages → Source: ветка (main) / корень. Файл `.nojekyll` уже есть. Адрес: https://iskamina10.github.io/Eat1st/ . Маршрутизация через `#/…`, поэтому 404-фолбэк не нужен.
`apiKey` в `js/firebase-config.js` — публичный веб-ключ Firebase (не секрет); защиту обеспечивают Security Rules и Authorized domains.

## 5. Что работает на Spark и что потребует Blaze
| Возможность | Spark | Комментарий |
|---|---|---|
| Auth, Firestore, правила | ✅ | |
| Фото | ✅ (в Firestore, сжатие в браузере) | Storage требует Blaze; заготовка `CONFIG.USE_STORAGE` в `js/services/media.js` |
| Освобождение просроченных броней | ✅ «лениво» | Выполняют клиенты донора/получателя при открытии брони; без Cloud Functions нет серверного таймера |
| Приоритет очереди | ✅ | 15 минут, бронь автоматически НЕ создаётся |
| Push/e-mail уведомления, Cloud Functions, авто-фоновая очистка, платежи | ❌ | Blaze + Functions; платёж/комиссия пока только расчёт |

## 6. Юридическая проверка перед запуском
Тексты на страницах «Правила» — черновик для пилота. Перед публичным запуском юрист должен проверить: договор оферты и посредническую модель; требования к реализации пищевой продукции и маркировке (в т. ч. аллергены), санитарные нормы; защиту прав потребителей; закон о персональных данных РК (хранение, согласие, локализация); налоговый режим комиссии 5%.
Платформа не гарантирует качество/безопасность продукции — это зафиксировано в интерфейсе и правилах.
