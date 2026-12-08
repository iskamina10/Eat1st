// Проверка переводов: паритет RU/KZ и отсутствие ключей, которые используются в коде, но не заданы.
import fs from "fs"; import path from "path"; import { pathToFileURL } from "url";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const files = ["common", "auth", "receiver", "donor", "admin", "legal"];
const ru = {}, kk = {}; let fail = 0;
for (const f of files) { const m = (await import(pathToFileURL(path.join(root, "js/lang", f + ".js")))).default; Object.assign(ru, m.ru); Object.assign(kk, m.kk); }
for (const k of Object.keys(ru)) if (!(k in kk)) { console.log("нет KZ:", k); fail++; }
for (const k of Object.keys(kk)) if (!(k in ru)) { console.log("нет RU:", k); fail++; }
const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
for (const k of Object.keys(ru)) if (kk[k] && ph(ru[k]) !== ph(kk[k])) { console.log("плейсхолдеры расходятся:", k); fail++; }
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "lang" ? [] : walk(path.join(d, e.name))) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []));
const src = walk(path.join(root, "js")).map((f) => fs.readFileSync(f, "utf8")).join("\n");
const lit = new Set([...src.matchAll(/["'`]((?:[a-z]+)\.[a-z0-9_.]*[a-z0-9_])["'`]/gi)].map((m) => m[1]));
const prefixes = new Set(Object.keys(ru).map((k) => k.split(".")[0]));
const dyn = [...src.matchAll(/["']([a-z]+(?:\.[a-z_]+)*[._])["']\s*\+/g)].map((m) => m[1]);
for (const k of lit) { if (!prefixes.has(k.split(".")[0])) continue; if (/\.(js|css|json|html|jpg|png)$/.test(k)) continue; if (k in ru) continue; if (dyn.some((d) => k.startsWith(d) || d === k + ".")) continue; if (dyn.includes(k)) continue; console.log("не задан ключ:", k); fail++; }
console.log(`ключей RU=${Object.keys(ru).length} KZ=${Object.keys(kk).length}; проблем: ${fail}`);
process.exit(fail ? 1 : 0);
