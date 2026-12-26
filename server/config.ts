// Configuración del servidor: variables de entorno y topes. Todo lo que se puede ajustar sin tocar código.
import type { IncomingMessage } from "node:http";
import { join, resolve } from "node:path";
import { LIMITES } from "../shared/config.ts";

export const PUERTO = Number(process.env.PORT ?? 3000);
export const WEB_DIR = resolve(process.env.WEB_DIR ?? join(process.cwd(), "web", "dist"));
export const SITE_URL = (process.env.SITE_URL ?? "").replace(/\/$/, "");
/** NOINDEX=0 recién al lanzar: mientras tanto, Google no indexa el sitio. */
export const INDEXAR = process.env.NOINDEX === "0";

/** Código de verificación de Google Search Console / Bing. Acepta el código solo o la etiqueta <meta> entera, como la da cada uno. */
const codigo = (v = ""): string => { const c = (/content=["']([^"']+)["']/i.exec(v)?.[1] ?? v).trim(); return /^[\w=+/.-]{8,120}$/.test(c) ? c : ""; };
export const GOOGLE_VERIFICACION = codigo(process.env.GOOGLE_VERIFICACION);
export const BING_VERIFICACION = codigo(process.env.BING_VERIFICACION);
/** IndexNow (indexnow.ts): sin una clave válida, apagado. */
export const INDEXNOW_CLAVE = /^[a-zA-Z0-9-]{8,128}$/.test(process.env.INDEXNOW_CLAVE ?? "") ? process.env.INDEXNOW_CLAVE! : "";

/** Pesos por dólar fijos, si se quieren poner a mano (variable DOLAR_REFERENCIA). Sin ella, se usa la cotización oficial (dolar.ts). */
export const DOLAR_FIJO = Math.round(Number(process.env.DOLAR_REFERENCIA)) || 0;

/** Tamaños máximos de lo que se recibe. */
export const MAX_JSON = 1_000_000;
// Hasta 50 fotos por aviso. El celular las achica antes de subirlas (unos 300 KB cada una), así que un aviso con
// 50 fotos pesa ~20 MB. El tope por pedido queda en 40 MB para que nadie pueda llenar la memoria del servidor.
export const MAX_CON_FOTOS = Math.min(LIMITES.fotos * Math.ceil(LIMITES.fotoBytes * 1.4) + MAX_JSON, 40_000_000);

/** Topes para que nadie pueda llenar el disco o la memoria mandando avisos falsos. */
export const MAX_PENDIENTES = 100;
export const MIN_LIBRE_BYTES = 100 * 1024 * 1024; // el volumen de prueba de Railway es de 0,5 GB
export const MAX_SUBIDAS_A_LA_VEZ = 3;

/** Copias de seguridad (respaldo.ts): espacio máximo para las del servidor, y a los cuántos días sin copia avisa. */
const entero = (v: string | undefined, si: number): number => { const n = Math.round(Number(v)); return n > 0 ? n : si; };
export const RESPALDO_MAX_BYTES = entero(process.env.RESPALDO_MAX_MB, 60) * 1024 * 1024;
export const ALERTA_COPIA_DIAS = entero(process.env.RESPALDO_ALERTA_DIAS, 2);
export const ALERTA_AFUERA_DIAS = entero(process.env.RESPALDO_AFUERA_DIAS, 14);

/** Dirección pública del sitio. Si falta SITE_URL, la arma con el pedido (WhatsApp necesita links completos). */
export function sitioDe(req: IncomingMessage): string {
  if (SITE_URL) return SITE_URL;
  const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "");
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return "";
  const proto = String(req.headers["x-forwarded-proto"] ?? "").split(",")[0]?.trim() || (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return `${proto === "http" ? "http" : "https"}://${host}`;
}
