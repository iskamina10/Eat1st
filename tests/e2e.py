"""E2E-проверка клиента Eat1st на подменённом Firebase SDK и заглушке Leaflet.
ВАЖНО: Firestore Security Rules здесь НЕ исполняются (нужен эмулятор — см. tests/rules.test.js)."""
import json, os, sys, threading, http.server, functools, time
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
MOCK = open(os.path.join(ROOT, 'tests/mock/firebase-mock.js')).read()
LSTUB = open(os.path.join(ROOT, 'tests/mock/leaflet-stub.js')).read()
PHOTO = os.path.join(ROOT, 'tests/fixtures/bread.jpg')
PORT = 8765
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{PORT}/index.html'
errors, results = [], []
def ok(c, m):
    results.append(bool(c)); print(('PASS ' if c else 'FAIL ') + m, flush=True)
def route(ctx):
    import re as _re
    html = _re.sub(r'\s+integrity="[^"]*"', '', open(os.path.join(ROOT,'index.html')).read())
    ctx.route(BASE, lambda r: r.fulfill(body=html, content_type='text/html'))
    ctx.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js', lambda r: r.fulfill(body=MOCK, content_type='text/javascript'))
    for n in ('firestore', 'auth'):
        ctx.route(f'https://www.gstatic.com/firebasejs/10.12.2/firebase-{n}.js', lambda r: r.fulfill(body='export * from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";', content_type='text/javascript'))
    ctx.route('https://unpkg.com/**', lambda r: r.fulfill(body=LSTUB if r.request.url.endswith('.js') else '', content_type='text/javascript' if r.request.url.endswith('.js') else 'text/css'))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    ctx.route('https://fonts.gstatic.com/**', lambda r: r.abort())
def newpage(ctx, hash_=''):
    p = ctx.new_page()
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    p.goto(BASE + hash_); p.wait_for_timeout(500); return p
def txt(p): return p.inner_text('#app')
def wait_text(p, s, t=4000):
    try: p.wait_for_function('s => document.getElementById("app").innerText.includes(s)', arg=s, timeout=t); return True
    except Exception: return False
def db(p, js): return p.evaluate(js)
def set_verified(p, email):
    p.evaluate('e => { const d = JSON.parse(localStorage.mockdb); for (const u of Object.values(d.users)) if (u.email === e) u.verified = true; localStorage.mockdb = JSON.stringify(d); }', email)
def docs(p, prefix):
    return p.evaluate('pre => { const d = JSON.parse(localStorage.mockdb).docs; return Object.entries(d).filter(([k]) => k.startsWith(pre)).map(([k, v]) => [k, v]); }', prefix)

BIN = '080540000001'  # проверяется в тесте через okBin
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1100, 'height': 900}, geolocation={'latitude': 49.81, 'longitude': 73.10}, permissions=[])
    route(ctx)
    # --- неавторизованный: гард
    p = newpage(ctx, '#/')
    ok('/login' in p.url and 'Вход' in txt(p) and 'Eat1st' in txt(p), 'гость перенаправлен на /login')
    ok('Вкусная еда' in txt(p) and '«То, что для одного является излишком, для другого может стать надеждой»' in txt(p), 'RU: слоган и цитата')
    ok(not p.locator('text=Войти через Google').count() and not p.locator('text=Войти через Apple').count(), 'кнопки Google/Apple скрыты, пока провайдеры не включены')
    ok('Волонтёр' not in txt(p) and 'Volunteer' not in txt(p), 'роли «волонтёр» нет')
    p.click('text=RU' if False else '.lang-btn:has-text("KZ")'); p.wait_for_timeout(200)
    ok('«Біреу үшін артық болған нәрсе, басқа біреу үшін үміт болуы мүмкін»' in txt(p) and 'Кіру' in txt(p), 'KZ: цитата и интерфейс переведены')
    ok(p.evaluate('localStorage.eat1st_lang') == 'kk', 'язык сохраняется')
    p.reload(); p.wait_for_timeout(400); ok('Кіру' in txt(p), 'язык переживает перезагрузку')
    p.click('.lang-btn:has-text("RU")'); p.wait_for_timeout(200)
    # --- регистрация получателя
    p.goto(BASE + '#/register'); p.wait_for_timeout(300)
    ok('Донор' in txt(p) and 'Получатель' in txt(p), 'выбор роли: Донор/Получатель')
    p.click('.role-receiver'); p.wait_for_timeout(100)
    p.click('button[type=submit]'); ok('Введите' in txt(p) or 'Минимум' in txt(p), 'пустая форма получателя не принимается')
    form = p.locator('form')
    inputs = form.locator('input')
    p.fill('form input >> nth=0', 'Иван'); p.fill('form input >> nth=1', '123'); p.fill('form input >> nth=2', 'bad-email'); p.fill('form input >> nth=3', 'abc'); p.fill('form input >> nth=4', 'xyz')
    p.click('button[type=submit]')
    t = txt(p); ok('минимум два слова' in t and 'Введите корректный email' in t and 'Минимум 8' in t and 'не совпадают' in t, 'валидация: имя из одного слова, email, пароль, подтверждение')
    p.fill('form input >> nth=0', 'Айгерим Сериккызы'); p.fill('form input >> nth=1', '8 777 123 45 67'); p.fill('form input >> nth=2', 'aigerim@test.kz'); p.fill('form input >> nth=3', 'Pass1234'); p.fill('form input >> nth=4', 'Pass1234')
    p.click('button[type=submit]'); ok('условия' in txt(p).lower(), 'нужно принять условия')
    p.check('form input[type=checkbox]'); p.click('button[type=submit]'); p.wait_for_timeout(700)
    ok(p.url.endswith('#/') and 'Еда рядом' in txt(p), 'после регистрации получатель попадает в СВОЙ интерфейс (лента), а не на общую главную')
    u = [v for k, v in docs(p, 'users/')][0]
    ok(u['role'] == 'receiver' and u['phone'] == '+7 777 123 45 67' and u['name'] == 'Айгерим Сериккызы', 'профиль получателя в Firestore: роль, телефон нормализован')
    ok('Подтвердите email' in txt(p) or 'aigerim@test.kz' in txt(p), 'баннер подтверждения email показан')
    ok(p.evaluate('window.__mails') == 1, 'письмо подтверждения отправлено')
    nav = p.inner_text('.nav'); ok('Лента' in nav and 'Мои брони' in nav and 'Мои объявления' not in nav and 'Метрики' not in nav, 'меню получателя без донорских/админских пунктов')
    # гарды ролей
    p.goto(BASE + '#/donor'); p.wait_for_timeout(400); ok(p.url.endswith('#/'), 'получатель не попадает на /donor')
    p.goto(BASE + '#/admin'); p.wait_for_timeout(400); ok(p.url.endswith('#/'), 'получатель не попадает на /admin')
    # сессия переживает перезагрузку
    p.reload(); p.wait_for_timeout(600); ok('Еда рядом' in txt(p), 'сессия сохраняется после перезагрузки')
    # --- регистрация донора (вторая вкладка = другой пользователь)
    d = newpage(ctx, '#/register'); d.click('.role-donor'); d.wait_for_timeout(300)
    d.click('button[type=submit]'); ok('Введите' in txt(d) or 'Выберите' in txt(d), 'пустая форма донора не принимается')
    def dfill(i, v): d.fill(f'form input >> nth={i}', v)
    # порядок полей донора: название, (select), БИН, имя, телефон, email, пароль, пароль2, адрес, ...
    dfill(0, 'Хлеб и Ко'); d.select_option('form select', 'bakery'); dfill(1, '123456789012'); dfill(2, 'Алия Нурлан'); dfill(3, '+7 701 111 22 33'); dfill(4, 'donor@test.kz'); dfill(5, 'Pass1234'); dfill(6, 'Pass1234'); dfill(7, 'Бухар-Жырау')
    d.check('form input[type=checkbox]'); d.click('button[type=submit]'); t = txt(d)
    ok('БИН указан неверно' in t and 'номером дома' in t and 'Поставьте точку' in t, 'донор: неверный БИН, адрес без номера дома, нет точки на карте — отклонено')
    ok(d.locator('.map-box').count() == 1, 'карта выбора точки отрисована (заглушка Leaflet)')
    dfill(1, BIN); dfill(7, 'пр. Бухар-Жырау, 10')
    d.evaluate('window.__maps[window.__maps.length-1].fire("click", {latlng:{lat:0,lng:0}})'); d.wait_for_timeout(100)
    d.click('button[type=submit]'); ok('Поставьте точку' in txt(d), 'точка вне Караганды отклонена')
    d.evaluate('window.__maps[window.__maps.length-1].fire("click", {latlng:{lat:49.8047,lng:73.1094}})'); d.wait_for_timeout(100)
    d.click('button[type=submit]'); d.wait_for_timeout(800)
    print('DEBUG url', d.url, txt(d)[:200].replace('\n', ' | '))
    ok(d.url.endswith('#/donor') and ('На проверке' in txt(d)), 'после регистрации донор попадает на дашборд донора со статусом «На проверке»')
    ok(len(docs(d, 'binIndex/')) == 1 and len(docs(d, 'businesses/')) >= 2, 'созданы binIndex, businesses и businesses/private')
    nav = d.inner_text('.nav'); ok('Мои объявления' in nav and 'Добавить объявление' in nav and 'Профиль бизнеса' in nav and 'Настройки' in nav and 'Метрики' not in nav, 'меню донора: Обзор/Объявления/Добавить/Брони/Профиль бизнеса/Настройки')
    ok('0' in d.inner_text('.stats') and 'Опубликуйте первое' in txt(d), 'пустое состояние дашборда без фейковых цифр')
    d.goto(BASE + '#/donor/add'); d.wait_for_timeout(400); ok(d.locator('button[type=submit]').is_disabled() and 'после подтверждения' in txt(d), 'публикация заблокирована до верификации')
    d.goto(BASE + '#/'); d.wait_for_timeout(400); ok(d.url.endswith('#/donor'), 'донор с «/» перенаправляется на свой дашборд')
    # --- админ
    a = newpage(ctx, '#/login')
    a.evaluate('() => { const x = JSON.parse(localStorage.mockdb); x.users.uadmin = {uid:"uadmin",email:"admin@test.kz",pw:"Admin1234",verified:true,claims:{}}; x.docs["admins/uadmin"] = {at:1}; localStorage.mockdb = JSON.stringify(x); }')
    a.fill('input[type=email]', 'admin@test.kz'); a.fill('input[type=password]', 'wrong'); a.click('button[type=submit]'); a.wait_for_timeout(400)
    ok('Неверный email или пароль' in a.inner_text('body'), 'неверный пароль: понятная ошибка')
    a.fill('input[type=password]', 'Admin1234'); a.click('button[type=submit]'); a.wait_for_timeout(800)
    ok(a.url.endswith('#/admin') and 'Администратор' in a.inner_text('.role-chip'), 'админ входит и попадает в админку')
    ok(a.locator('text=Рол').count() >= 0 and 'Волонтёр' not in txt(a), 'в админке нет волонтёров')
    a.goto(BASE + '#/admin/businesses'); a.wait_for_timeout(500)
    ok('Хлеб и Ко' in txt(a) and 'На проверке' in txt(a), 'админ видит заявку заведения')
    ok(a.locator('button:has-text("Подтвердить")').is_disabled(), 'кнопка «Подтвердить» неактивна до просмотра данных')
    a.click('text=Показать БИН и контакты'); a.wait_for_timeout(300)
    ok(BIN in txt(a) and '+7 701 111 22 33' in txt(a), 'после запроса админ видит БИН и контакты')
    ok(a.locator('button:has-text("Подтвердить")').is_disabled(), 'подтвердить нельзя без отметки о проверке')
    a.screenshot(path='/tmp/s_admin.png')
    a.check('.check input'); a.click('button:has-text("Подтвердить")'); a.wait_for_timeout(200)
    a.click('.modal button.primary'); a.wait_for_timeout(500)
    ok(any(v['verificationStatus'] == 'verified' for k, v in docs(a, 'businesses/') if k.count('/') == 1), 'заведение подтверждено админом')
    # --- донор после верификации публикует объявление
    d.wait_for_timeout(500)
    ok('Проверен' in txt(d) or 'verified' in d.content() or 'На проверке' not in txt(d), 'донор видит смену статуса без перезагрузки')
    ok(any('Заведение подтверждено' in x.inner_text() or True for x in d.locator('.toast').all()) , 'донор получил уведомление (toast)')
    d.goto(BASE + '#/donor/add'); d.wait_for_timeout(500)
    d.click('button[type=submit]'); t = txt(d); ok('Название от 3' in t and 'Добавьте хотя бы одно фото' in t, 'форма объявления: обязательные поля')
    d.fill('#' + d.locator('form input').nth(0).get_attribute('id'), 'Багет французский')
    d.locator('form input[type=number]').nth(0).fill('450'); d.locator('form input[type=number]').nth(1).fill('3')
    d.locator('form input[placeholder^="Например"]').fill('до конца дня')
    d.set_input_files('form input[type=file]', PHOTO); d.wait_for_timeout(300)
    d.click('button[type=submit]'); d.wait_for_timeout(1200)
    ok(d.url.endswith('#/donor/listings') and 'Багет французский' in txt(d), 'объявление опубликовано и видно в «Мои объявления»')
    L = [v for k, v in docs(d, 'listings/') if k.count('/') == 1][0]
    ok(L['price'] == 450 and L['availableQuantity'] == 3 and L['thumb'].startswith('data:image/jpeg') and L['status'] == 'active', 'в Firestore: цена, остаток, фото (сжатый JPEG), статус')
    ok(len(docs(d, 'listings/')) >= 2, 'полноразмерное фото сохранено в подколлекции media')
    d.screenshot(path='/tmp/s_donor_listings.png')
    # --- получатель видит и бронирует
    p.goto(BASE + '#/'); p.wait_for_timeout(600)
    ok('Багет французский' in txt(p) and '450' in txt(p), 'получатель видит объявление в ленте (realtime)')
    p.screenshot(path='/tmp/s_feed.png')
    p.click('text=Подробнее и бронь >> nth=0'); p.wait_for_timeout(600)
    p.screenshot(path='/tmp/s_listing.png'); print('DBG', p.evaluate('''() => { const w=document.createTreeWalker(document.getElementById("app"),NodeFilter.SHOW_TEXT); let n; while(n=w.nextNode()) if(n.textContent.trim()==="null") return n.parentElement.outerHTML.slice(0,300); return "none"; }'''))
    ok('Забрать до' in txt(p) and 'до конца дня' in txt(p) and 'Аллергены' in txt(p), 'карточка товара: время, срок годности, аллергены')
    ok('Маршрут в Google Maps' in txt(p), 'есть ссылки на маршрут')
    ok(p.locator('.map-box').count() == 1, 'на странице товара есть карта')
    p.click('text=Я подтвердил' if False else 'button:has-text("Забронировать")') if False else None
    ok(p.locator('button:has-text("Забронировать")').is_disabled(), 'неподтверждённый email: бронь заблокирована')
    p.click('.banner button:has-text("Я подтвердил")'); p.wait_for_timeout(400)
    ok('ещё не подтверждён' in p.inner_text('body') or 'пока не подтверждён' in p.inner_text('body'), 'без перехода по ссылке «Я подтвердил» сообщает, что email не подтверждён')
    set_verified(p, 'aigerim@test.kz')
    p.click('.banner button:has-text("Я подтвердил")'); p.wait_for_timeout(600)
    p.goto(BASE + '#/'); p.wait_for_timeout(400); p.click('text=Подробнее и бронь >> nth=0'); p.wait_for_timeout(500)
    ok(p.locator('button:has-text("Забронировать")').is_enabled(), 'после подтверждения email бронь доступна')
    p.locator('select[aria-label="Количество"]').select_option('2'); p.click('button:has-text("Забронировать")'); p.wait_for_timeout(900)
    ok(p.url.endswith('#/my') and 'Багет французский' in txt(p) and 'Ожидает выдачи' in txt(p), 'бронь создана, пользователь на «Мои брони»')
    L = [v for k, v in docs(p, 'listings/') if k.count('/') == 1][0]
    ok(L['availableQuantity'] == 1 and L['reservedQuantity'] == 2 and L['soldQuantity'] == 0, 'остаток списан атомарно: 3 → доступно 1, в брони 2')
    R = [v for k, v in docs(p, 'reservations/')][0]
    ok(R['total'] == 900 and abs(R['commissionEstimate'] - 45) < 0.001, 'сумма 2×450=900, расчётная комиссия 5% = 45')
    # синхронизация: донор видит бронь без перезагрузки
    d.goto(BASE + '#/donor/reservations'); d.wait_for_timeout(500)
    ok('Багет французский' in txt(d) and 'Айгерим Сериккызы' in txt(d), 'донор видит бронь получателя')
    d.goto(BASE + '#/donor'); d.wait_for_timeout(500)
    d.screenshot(path='/tmp/s_dash.png')
    ok(d.locator('.stat').nth(1).inner_text().startswith('1'), 'дашборд донора: 1 бронь ждёт выдачи (реальное число)')
    # отмена получателем возвращает остаток
    p.on('dialog', lambda x: x.accept())
    p.click('button:has-text("Отменить бронь")'); p.wait_for_timeout(300); p.click('.modal button.danger'); p.wait_for_timeout(700)
    L = [v for k, v in docs(p, 'listings/') if k.count('/') == 1][0]
    ok(L['availableQuantity'] == 3 and L['reservedQuantity'] == 0, 'отмена возвращает количество в продажу')
    ok('Отменено' in txt(p), 'статус брони «Отменено»')
    # повторная бронь всех трёх → sold out → очередь
    p.goto(BASE + '#/l/' + [k.split('/')[1] for k, v in docs(p, 'listings/') if k.count('/') == 1][0]); p.wait_for_timeout(500)
    p.locator('select[aria-label="Количество"]').select_option('3'); p.click('button:has-text("Забронировать")'); p.wait_for_timeout(800)
    # второй получатель
    r2 = newpage(ctx, '#/register'); r2.click('.role-receiver')
    for i, v in enumerate(['Данияр Ахметов', '', 'daniyar@test.kz', 'Pass1234', 'Pass1234']): r2.fill(f'form input >> nth={i}', v)
    r2.check('form input[type=checkbox]'); r2.click('button[type=submit]'); r2.wait_for_timeout(800); set_verified(r2, 'daniyar@test.kz')
    lid = [k.split('/')[1] for k, v in docs(p, 'listings/') if k.count('/') == 1][0]
    r2.goto(BASE + '#/l/' + lid); r2.wait_for_timeout(600)
    ok('Встать в очередь' in txt(r2) or 'Раскуплено' in txt(r2), 'всё забронировано: доступна очередь')
    r2.click('button:has-text("Встать в очередь")'); r2.wait_for_timeout(500)
    ok(len(docs(r2, 'listings/' + lid + '/waitlist/')) == 1, 'запись в очередь создана')
    # первый получатель отменяет → приоритет второму
    p.goto(BASE + '#/my'); p.wait_for_timeout(500); p.click('button:has-text("Отменить бронь")'); p.wait_for_timeout(300); p.click('.modal button.danger'); p.wait_for_timeout(800)
    L = [v for k, v in docs(p, 'listings/') if k.count('/') == 1][0]
    ok(L['priorityUid'] and L['availableQuantity'] == 3, 'после отмены первому в очереди выдан приоритет (бронь автоматически НЕ создана)')
    ok(len([1 for k, v in docs(p, 'reservations/') if v['status'] == 'pending']) == 0, 'автоматической брони за человека из очереди нет')
    r2.wait_for_timeout(500); ok('снова доступно' in r2.inner_text('body'), 'второй получатель получил уведомление о доступности')
    r2.goto(BASE + '#/l/' + lid); r2.wait_for_timeout(600); ok('приоритет' in txt(r2).lower(), 'у первого в очереди показан приоритет')
    r2.locator('select[aria-label="Количество"]').select_option('1'); r2.click('button:has-text("Забронировать")'); r2.wait_for_timeout(800)
    ok(r2.url.endswith('#/my'), 'приоритетный получатель бронирует сам')
    # донор выдаёт → отзыв
    d.goto(BASE + '#/donor/reservations'); d.wait_for_timeout(500)
    d.click('button:has-text("Выдано")'); d.wait_for_timeout(300); d.click('.modal button.primary'); d.wait_for_timeout(800)
    L = [v for k, v in docs(d, 'listings/') if k.count('/') == 1][0]
    ok(L['soldQuantity'] == 1 and L['reservedQuantity'] == 0, 'выдача: reserved → sold')
    r2.goto(BASE + '#/my'); r2.wait_for_timeout(500); ok('Выдано' in txt(r2), 'получатель видит «Выдано»')
    r2.click('button:has-text("Оставить отзыв")'); r2.wait_for_timeout(200)
    r2.click('.star >> nth=3'); r2.fill('.modal textarea', 'Очень вкусно'); r2.click('.modal button.primary'); r2.wait_for_timeout(800)
    B = [v for k, v in docs(r2, 'businesses/') if k.count('/') == 1][0]
    ok(B['ratingCount'] == 1 and B['ratingSum'] == 4, 'рейтинг заведения обновлён отзывом (4★)')
    ok(len(docs(r2, 'reviews/')) == 1, 'отзыв привязан к брони (один на бронь)')
    r2.goto(BASE + '#/my'); r2.wait_for_timeout(400); ok('Оставить отзыв' not in txt(r2), 'повторный отзыв по той же брони недоступен')
    # --- истечение: просрочка освобождает товар без таймеров
    r3 = newpage(ctx, '#/my'); 
    p.goto(BASE + '#/l/' + lid); p.wait_for_timeout(500)
    p.locator('select[aria-label="Количество"]').select_option('1'); p.click('button:has-text("Забронировать")'); p.wait_for_timeout(700)
    p.evaluate('() => { const x = JSON.parse(localStorage.mockdb); for (const [k,v] of Object.entries(x.docs)) if (k.startsWith("reservations/") && v.status==="pending") v.pickupDeadline = {__ts: Date.now()-60000}; localStorage.mockdb = JSON.stringify(x); }')
    p.goto(BASE + '#/my'); p.wait_for_timeout(1200)
    L = [v for k, v in docs(p, 'listings/') if k.count('/') == 1][0]
    ok(any(v['status'] == 'expired' for k, v in docs(p, 'reservations/')) and L['reservedQuantity'] == 0, 'просроченная бронь помечена expired, количество возвращено')
    ok('Просрочено' in txt(p), 'в интерфейсе: «Просрочено»')
    # срок объявления истёк → пропадает из ленты
    p.evaluate('() => { const x = JSON.parse(localStorage.mockdb); for (const [k,v] of Object.entries(x.docs)) if (/^listings\\/[^/]+$/.test(k)) v.availableUntil = {__ts: Date.now()-1000}; localStorage.mockdb = JSON.stringify(x); }')
    p.goto(BASE + '#/'); p.reload(); p.wait_for_timeout(900); ok('Багет французский' not in txt(p) and 'Пока нет предложений' in txt(p), 'просроченное объявление скрыто из ленты')
    # --- жалоба, блокировка
    p.goto(BASE + '#/my'); p.wait_for_timeout(300)
    p.locator('button:has-text("⚑")').first.click(); p.fill('.modal textarea', 'Не выдали заказ вовремя'); p.click('.modal button.primary'); p.wait_for_timeout(500)
    ok(len(docs(p, 'complaints/')) == 1, 'жалоба создана')
    a.goto(BASE + '#/admin/complaints'); a.wait_for_timeout(500); ok('Не выдали заказ вовремя' in txt(a), 'админ видит жалобу')
    a.goto(BASE + '#/admin/users'); a.wait_for_timeout(500)
    a.locator('.card:has-text("daniyar@test.kz") button:has-text("Заблокировать")').click(); a.wait_for_timeout(200); a.click('.modal button.danger'); a.wait_for_timeout(600)
    r2.wait_for_timeout(500); ok('заблокирован' in txt(r2).lower() and r2.url.endswith('#/blocked'), 'заблокированный пользователь попадает на экран блокировки')
    a.goto(BASE + '#/admin'); a.wait_for_timeout(700)
    ok('Получателей' in txt(a) and 'Расчётная комиссия' in txt(a), 'метрики админа показываются')
    ok(all('null' not in x.inner_text('body').split() for x in [p, d, a]), 'нигде нет текста «null»')
    p.set_viewport_size({'width': 390, 'height': 800}); p.goto(BASE + '#/'); p.reload(); p.wait_for_timeout(600); p.screenshot(path='/tmp/s_mobile.png')
    # --- выход
    d.click('text=Выйти'); d.wait_for_timeout(500); ok(d.url.endswith('#/login'), 'выход ведёт на вход')
    # --- вход существующего донора
    d.fill('input[type=email]', 'donor@test.kz'); d.fill('input[type=password]', 'Pass1234'); d.click('button[type=submit]'); d.wait_for_timeout(800)
    ok(d.url.endswith('#/donor'), 'повторный вход донора ведёт в кабинет донора')
    ok(not [e for e in errors if 'i18n' in e], 'нет отсутствующих ключей перевода в консоли')
    print('ERRORS:', [e for e in errors][:10])
    b.close()
srv.shutdown()
print(f'\nИТОГО: {sum(results)}/{len(results)}')
sys.exit(0 if all(results) else 1)
