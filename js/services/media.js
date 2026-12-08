// Фото. На тарифе Spark Firebase Storage недоступен, поэтому снимок сжимается в браузере
// и хранится в Firestore: миниатюра (320px) в документе объявления, полные кадры (до 900px) в подколлекции media.
import { CONFIG } from "../config.js";
import { fileToJpeg } from "../util.js";

export async function prepareImages(files) {
  if (CONFIG.USE_STORAGE) throw new Error("Storage-режим не реализован: см. docs/SETUP.md, раздел «Переход на Blaze»");
  const fulls = [];
  for (const f of files) {
    let max = CONFIG.IMG.full, q = 0.72, d = await fileToJpeg(f, { max, quality: q });
    while (d.length > 240000 && max > 400) { max = Math.round(max * 0.85); q = Math.max(0.5, q - 0.05); d = await fileToJpeg(f, { max, quality: q }); }
    fulls.push(d);
  }
  const thumb = await fileToJpeg(files[0], { max: CONFIG.IMG.thumb, quality: 0.6 });
  return { fulls, thumb };
}
// Заготовка под Blaze: загрузка в Firebase Storage и сохранение imageUrls вместо base64.
export async function uploadToStorage() { throw new Error("Firebase Storage недоступен на тарифе Spark"); }
