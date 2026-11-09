// Manda a Telegram el "termino del dia" con el link a la web.
// Lo corre GitHub Actions todos los dias (ver .github/workflows/diario.yml).
// Variables de entorno:
//   TELEGRAM_BOT_TOKEN   token del bot (BotFather)
//   TELEGRAM_CHAT_ID     tu chat id; para varios, separados por coma (ej: 123,456)
//   SITE_URL             ej: https://TUUSUARIO.github.io/glosario/
//   DRY_RUN=1            no manda nada, solo imprime el mensaje
//   SOLO_HORA=11         (opcional) solo envia si en Madrid es esa hora (para cubrir invierno y verano)
//   FECHA=2026-11-10     (opcional) simula otra fecha, formato AAAA-MM-DD
// El algoritmo de eleccion es IDENTICO al de la web (web-template.html). Si cambias uno, cambia el otro.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const AREAS = {
  economia: "Economía", derecho: "Derecho", medicina: "Medicina", tecnologia: "Tecnología", impuestos: "Impuestos",
  construccion: "Construcción", psicologia: "Psicología", marketing: "Marketing", nutricion: "Nutrición", seguros: "Seguros",
  ingenieria: "Ingeniería", rrhh: "Recursos humanos", politica: "Política", gastronomia: "Gastronomía", educacion: "Educación",
};
const NIVELES = { basico: "Básico", "básico": "Básico", intermedio: "Intermedio", avanzado: "Avanzado" };

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const hoyMadrid = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const diaNum = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Math.floor(Date.UTC(y, m - 1, d) / 86400000); };
function pickId(ids, iso) {
  const s = ids.slice().sort();
  const n = s.length;
  let step = Math.max(1, Math.round(n * 0.618));
  while (gcd(step, n) !== 1) step++;
  return s[(diaNum(iso) * step) % n];
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const corto = (s, max) => {
  s = String(s ?? "").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const punto = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  return (punto > max * 0.5 ? cut.slice(0, punto + 1) : cut.replace(/\s+\S*$/, "") + "…");
};

if (process.env.SOLO_HORA) {
  const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  if (hora !== Number(process.env.SOLO_HORA)) {
    console.log(`En Madrid son las ${hora}h, no las ${process.env.SOLO_HORA}h: no se envia (es el cron del otro horario).`);
    process.exit(0);
  }
}

const archivo = path.join(DIR, "data", "terminos.json");
const datos = JSON.parse(fs.readFileSync(archivo, "utf8")).filter((t) => t.id && t.termino && t.definicion_simple);
if (!datos.length) { console.error("terminos.json vacio"); process.exit(1); }

const fecha = process.env.FECHA || hoyMadrid();
const id = pickId(datos.map((t) => t.id), fecha);
const t = datos.find((x) => x.id === id);

const base = (process.env.SITE_URL || "").replace(/#.*$/, "");
const link = base ? `${base}${base.endsWith("/") ? "" : "/"}#${t.id}` : "";

const lineas = [];
lineas.push(`<b>Término del día</b> · ${esc(AREAS[t.area] || t.area)} · ${esc(NIVELES[t.nivel] || "Básico")}`);
lineas.push("");
lineas.push(`<b>${esc(t.termino)}</b>`);
lineas.push(esc(corto(t.definicion_simple, 500)));
if (t.ejemplo) lineas.push("", `<b>Ejemplo:</b> ${esc(corto(t.ejemplo, 350))}`);
if (t.error_comun) lineas.push("", `<b>Error común:</b> ${esc(corto(t.error_comun, 300))}`);
if (t.variante_ES && !/^sin diferencias/i.test(t.variante_ES)) lineas.push("", `<b>España:</b> ${esc(corto(t.variante_ES, 350))}`);
if (t.variante_AR && !/^sin diferencias/i.test(t.variante_AR)) lineas.push("", `<b>Argentina:</b> ${esc(corto(t.variante_AR, 350))}`);
if (link) lineas.push("", `<a href="${esc(link)}">Abrir en el glosario</a>`);
let texto = lineas.join("\n");
if (texto.length > 4000) texto = texto.slice(0, 3990) + "…";

console.log(`[${fecha}] ${t.id} (${datos.length} terminos)`);
if (process.env.DRY_RUN === "1") { console.log("\n" + texto); process.exit(0); }

const token = process.env.TELEGRAM_BOT_TOKEN;
const chats = (process.env.TELEGRAM_CHAT_ID || "").split(",").map((x) => x.trim()).filter(Boolean);
if (!token || !chats.length) { console.error("Faltan TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID"); process.exit(1); }

const api = process.env.TELEGRAM_API || "https://api.telegram.org";
let fallos = 0;
for (const chat of chats) {
  const r = await fetch(`${api}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text: texto, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) { fallos++; console.error(`chat ${chat}: ERROR ${r.status} ${j.description || ""}`); }
  else console.log(`chat ${chat}: enviado`);
}
if (fallos) process.exit(1);
