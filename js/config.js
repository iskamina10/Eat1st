// Настройки приложения. Всё, что включается/выключается вручную после настройки Firebase Console, — здесь.
export const CONFIG = {
  // Расчётная комиссия платформы (5% от стоимости завершённой продажи). Деньги платформа сейчас НЕ списывает.
  COMMISSION_RATE: 0.05,

  // Кнопки входа показываются только когда провайдер включён в Firebase Console (см. docs/SETUP.md).
  PROVIDERS: { google: false, apple: false },

  // Firebase Storage требует тариф Blaze. На Spark фото сжимаются и хранятся в Firestore.
  // Когда перейдёте на Blaze: включите true и реализуйте uploadToStorage в js/services/media.js.
  USE_STORAGE: false,

  CITY: { lat: 49.8047, lng: 73.1094, zoom: 12 },
  BOUNDS: { minLat: 49.0, maxLat: 51.0, minLng: 72.0, maxLng: 74.5 },

  CATEGORIES: ['bread', 'pastries', 'cakes', 'desserts', 'other'],
  BUSINESS_TYPES: ['bakery', 'cafe', 'confect', 'shop'],
  // Максимальный срок реализации от момента изготовления (часы). Платформенное правило, не медицинская норма.
  SAFE_HOURS: { bread: 24, pastries: 18, cakes: 12, desserts: 12, other: 12 },
  HOLD_OPTIONS: [30, 60, 120],      // сколько минут бронь ждёт получателя
  MAX_PER_ORDER: 5,
  QUEUE_PRIORITY_MIN: 15,           // окно приоритета первого в очереди
  CANCEL_MIN_BEFORE: 15,            // отмена брони не позднее чем за N минут до конца окна выдачи
  IMG: { thumb: 320, full: 900 }
};
