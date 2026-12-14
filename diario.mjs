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
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Los runners de GitHub no tienen IPv6: con "happy eyeballs" Node corta el intento IPv4 a los 250 ms,
// prueba IPv6, falla y tira ETIMEDOUT. Sin autoselect, conecta por IPv4 con el timeout normal.
net.setDefaultAutoSelectFamily(false);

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

const EMOJI_AREA = {
  economia: "💶", derecho: "⚖️", medicina: "🩺", tecnologia: "💻", impuestos: "🧾", construccion: "🏗️", psicologia: "🧠",
  marketing: "📣", nutricion: "🥗", seguros: "🛡️", ingenieria: "⚙️", rrhh: "👥", politica: "🏛️", gastronomia: "🍳", educacion: "🎓",
};
const EMOJI_NIVEL = { basico: "🟢", "básico": "🟢", intermedio: "🟡", avanzado: "🔴" };
const PLEGAR_VARIANTES = true; // true: España y Argentina en bloque desplegable. false: abiertos

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Corta en fin de oracion (nunca a mitad de frase si se puede evitar)
const corto = (s, max) => {
  s = String(s ?? "").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const fin = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "), cut.lastIndexOf(".\n"));
  if (fin > max * 0.4) return cut.slice(0, fin + 1);
  return cut.replace(/\s+\S*$/, "") + "…";
};
const sinDif = (x) => /^sin diferencias/i.test(String(x ?? "").trim());

const archivo = path.join(DIR, "data", "terminos.json");
const datos = JSON.parse(fs.readFileSync(archivo, "utf8")).filter((t) => t.id && t.termino && t.definicion_simple);
if (!datos.length) { console.error("terminos.json vacio"); process.exit(1); }

const fecha = process.env.FECHA || hoyMadrid();
const id = pickId(datos.map((t) => t.id), fecha);
const t = datos.find((x) => x.id === id);

const base = (process.env.SITE_URL || "").replace(/#.*$/, "");
const link = base ? `${base}${base.endsWith("/") ? "" : "/"}#${t.id}` : "";

function armar(maxVar) {
  const L = [];
  const nivel = EMOJI_NIVEL[t.nivel] || "🟢";
  L.push("<b>TÉRMINO DEL DÍA</b>");
  L.push(`${EMOJI_AREA[t.area] || "📘"} ${esc(AREAS[t.area] || t.area)} · ${nivel} ${esc(NIVELES[t.nivel] || "Básico")}`);
  L.push("");
  L.push(`🔹 <b>${esc(t.termino)}</b>`);
  L.push(`<blockquote>${esc(corto(t.definicion_simple, 600))}</blockquote>`);
  if (t.ejemplo) L.push("", `💡 <b>Ejemplo:</b> ${esc(corto(t.ejemplo, 400))}`);
  if (t.error_comun) L.push("", `⚠️ <b>Error común:</b> ${esc(corto(t.error_comun, 350))}`);
  const es = t.variante_ES, ar = t.variante_AR;
  const bloque = (flag, nombre, txt) => {
    const cuerpo = `${flag} <b>${nombre}</b>\n${esc(corto(txt, maxVar))}`;
    return PLEGAR_VARIANTES ? `<blockquote expandable>${cuerpo}</blockquote>` : cuerpo;
  };
  if (sinDif(es) && sinDif(ar)) L.push("", "🇪🇸🇦🇷 <b>Sin diferencias relevantes</b> entre España y Argentina");
  else {
    if (es && !sinDif(es)) L.push("", bloque("🇪🇸", "España", es));
    if (ar && !sinDif(ar)) L.push("", bloque("🇦🇷", "Argentina", ar));
  }
  if (link) L.push("", `🔗 <a href="${esc(link)}">Abrir en el glosario</a>`);
  return L.join("\n");
}
let texto = armar(700);
for (const m of [500, 350, 220]) { if (texto.length <= 3900) break; texto = armar(m); }

console.log(`[${fecha}] ${t.id} (${datos.length} terminos)`);
if (process.env.DRY_RUN === "1") { console.log("\n" + texto); process.exit(0); }

const token = process.env.TELEGRAM_BOT_TOKEN;
const chats = (process.env.TELEGRAM_CHAT_ID || "").split(",").map((x) => x.trim()).filter(Boolean);
if (!token || !chats.length) { console.error("Faltan TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID"); process.exit(1); }

const api = process.env.TELEGRAM_API || "https://api.telegram.org";
const INTENTOS = 4;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Un intento: true si Telegram confirma; "fatal" si es un error que no se arregla reintentando (4xx menos 429)
async function enviar(chat) {
  const r = await fetch(`${api}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text: texto, parse_mode: "HTML", disable_web_page_preview: true }),
    signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok && j.ok) return true;
  const msg = `${r.status} ${j.description || ""}`.trim();
  if (r.status >= 400 && r.status < 500 && r.status !== 429) throw Object.assign(new Error(msg), { fatal: true });
  throw Object.assign(new Error(msg), { retryAfter: j.parameters?.retry_after });
}

let fallos = 0;
for (const [i, chat] of chats.entries()) {
  const nombre = `chat ${i + 1}/${chats.length}`; // no se imprime el id: el repo es publico y los logs tambien
  for (let n = 1; n <= INTENTOS; n++) {
    try {
      await enviar(chat);
      console.log(`${nombre}: enviado${n > 1 ? ` (intento ${n})` : ""}`);
      break;
    } catch (e) {
      const causa = e.cause?.code || e.cause?.errors?.[0]?.code || e.cause?.message;
      const detalle = `${e.message}${causa ? ` [${causa}]` : ""}`;
      if (e.fatal || n === INTENTOS) { fallos++; console.error(`${nombre}: ERROR ${detalle}`); break; }
      const ms = e.retryAfter ? e.retryAfter * 1000 : 5000 * 2 ** (n - 1); // 5s, 10s, 20s
      console.warn(`${nombre}: fallo intento ${n} (${detalle}), reintento en ${ms / 1000}s`);
      await espera(ms);
    }
  }
}
if (fallos) process.exit(1);
