// Escribe docs/hoy.json: el "termino del dia" de hoy y de los 6 dias siguientes, en version corta,
// para el widget "Hoy" del iPhone (terminos.json pesa 1,6 MB, demasiado para un widget).
// Lo corre GitHub Actions junto con el envio a Telegram (ver .github/workflows/diario.yml).
// El algoritmo de eleccion es IDENTICO al de diario.mjs y al de la web. Si cambias uno, cambia los tres.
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
const isoDe = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
function pickId(ids, iso) {
  const s = ids.slice().sort();
  const n = s.length;
  let step = Math.max(1, Math.round(n * 0.618));
  while (gcd(step, n) !== 1) step++;
  return s[(diaNum(iso) * step) % n];
}
// Corta en fin de oracion (nunca a mitad de frase si se puede evitar)
const corto = (s, max) => {
  s = String(s ?? "").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const fin = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  if (fin > max * 0.4) return cut.slice(0, fin + 1);
  return cut.replace(/\s+\S*$/, "") + "…";
};

const datos = JSON.parse(fs.readFileSync(path.join(DIR, "data", "terminos.json"), "utf8")).filter((t) => t.id && t.termino && t.definicion_simple);
if (!datos.length) { console.error("terminos.json vacio"); process.exit(1); }
const ids = datos.map((t) => t.id);
const base = (process.env.SITE_URL || "https://emaramon.github.io/glosario/").replace(/#.*$/, "");
const hoy = process.env.FECHA || hoyMadrid();

const dias = {};
for (let i = 0; i < 7; i++) {
  const fecha = isoDe(diaNum(hoy) + i);
  const t = datos.find((x) => x.id === pickId(ids, fecha));
  dias[fecha] = {
    id: t.id,
    termino: t.termino,
    area: AREAS[t.area] || t.area,
    nivel: NIVELES[t.nivel] || "Básico",
    definicion: corto(t.definicion_simple, 320),
    ejemplo: t.ejemplo ? corto(t.ejemplo, 220) : null,
    link: `${base}${base.endsWith("/") ? "" : "/"}#${t.id}`,
  };
}
fs.writeFileSync(path.join(DIR, "docs", "hoy.json"), JSON.stringify({ generado: hoy, dias }, null, 1) + "\n");
console.log(`docs/hoy.json: ${hoy} -> ${dias[hoy].id} (y 6 dias mas)`);
