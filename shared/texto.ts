/** Deja solo dígitos. */
export const soloDigitos = (s: unknown): string => String(s ?? "").replace(/\D+/g, "");

/** Saca caracteres de control y recorta a un largo máximo. */
export const recortar = (s: unknown, max: number): string =>
  String(s ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);

/** "Galpón o local" -> "galpon-o-local" */
export const slug = (s: string): string =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** La marca de origen de un link (?de=…) tal como se cuenta: "anVolkswagen-Vento" -> "anvolkswagenvento". */
export const limpiarMarca = (s: string): string => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "").slice(0, 26);

/** Los asistentes de IA marcan sus links con utm_source (ChatGPT: «chatgpt.com»). Solo se aceptan esos: los demás utm no dicen nada nuevo. */
const UTM_IA = /^(chatgpt|openai|perplexity|gemini|copilot|claude)(\.com|\.ai)?$/i;
/** De dónde viene según la dirección: ?de=… o, si no hay, el utm_source de un asistente. */
export const marcaDeEntrada = (q: URLSearchParams): string => { const u = q.get("utm_source") ?? ""; return q.get("de") || (UTM_IA.test(u) ? u : ""); };

const TEL = /(?<![\d.])(?:\+?54[\s-]?)?(?:9[\s-]?)?0?(?:11|2[2-9]\d{1,2}|3[3-8]\d{1,2})[\s-]?(?:15[\s-]?)?\d{2,4}[\s-]?\d{4}(?![\d.])/g;
const digitosTel = (t: string) => { const n = t.replace(/\D/g, "").length; return n >= 10 && n <= 13; };
/** ¿Hay un teléfono escrito en el texto? (no confunde precios ni kilómetros) */
export const tieneTelefono = (s: string): boolean => (s.match(TEL) ?? []).some(digitosTel);
/** Saca los teléfonos de un texto que se va a mostrar en público. */
export const sinTelefono = (s: string): string => s.replace(TEL, (t) => (digitosTel(t) ? "" : t)).replace(/\s{2,}/g, " ").trim();

/** 68000 -> "68.000" */
export const fmtNum = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export const fmtFecha = (d: Date): string =>
  `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;

export const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
