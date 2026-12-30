// «Confirmá que sos vos»: el aviso recién mandado se recuerda en este celular, para retomar si se cierra la pestaña o si
// WhatsApp se cargó encima. No se guarda el teléfono entero (solo cómo termina) y se borra solo a los 7 días.
// Aparte queda un código al azar que, una vez confirmado el número, evita pedir el mensaje de nuevo por 90 días (server/autopublicar.ts).
import type { EstadoPublicacion, RespuestaPublicacion } from "../../shared/tipos.ts";

export type VerificarAviso = NonNullable<RespuestaPublicacion["verificar"]>;
const CLAVE = "vidriera-seguimiento";
const DIAS = 7;
export interface Seguimiento {
  id: number;
  titulo: string;
  /** Últimos 4 números del WhatsApp que puso en el aviso. */
  fin: string;
  seguimiento: string;
  verificar: VerificarAviso;
  hora: number;
  estado: EstadoPublicacion["estado"];
  /** Dijo que ya mandó el mensaje (solo cuando el sitio no puede saberlo solo). */
  mando?: boolean;
  /** Cuándo tocó el botón de WhatsApp: si la página arranca de nuevo enseguida, es que volvió de ahí. */
  salio?: number;
  /** El link privado del dueño, ya entregado: el servidor no lo repite. */
  link?: string;
  /** Ya se pidió ese link: si no hay respuesta y después no viene, se perdió en el camino. */
  pidio?: boolean;
}

/** ¿Lo que contestó el servidor alcanza para mostrar la confirmación? Si no, se ve la pantalla de siempre. */
export function armarSeguimiento(r: { id: number; seguimiento?: string; verificar?: VerificarAviso | null; confirmado?: boolean }, titulo: string, telefono: string): Seguimiento | null {
  const v = r.verificar;
  if (!v || !r.seguimiento || !v.codigo || !/^https:\/\/wa\.me\/\d+\?text=./.test(v.link)) return null;
  return { id: r.id, titulo, fin: telefono.replace(/\D/g, "").slice(-4), seguimiento: r.seguimiento, verificar: { codigo: v.codigo, link: v.link, automatico: v.automatico === true }, hora: Date.now(), estado: r.confirmado ? "revisando" : "esperando" };
}

const EQUIPO = "vidriera-equipo";
/** El código al azar de este celular. "" si no se puede guardar: entonces se pide el mensaje siempre. */
export function equipo(): string {
  try {
    const ya = localStorage.getItem(EQUIPO) ?? "";
    if (/^[0-9a-f]{32}$/.test(ya)) return ya;
    const n = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(EQUIPO, n);
    return localStorage.getItem(EQUIPO) === n ? n : "";
  } catch { return ""; }
}

export const esLinkDueno = (x: unknown): x is string => typeof x === "string" && /^https?:\/\/[^/\s]+\/#mi-aviso--[0-9a-f]{48}$/.test(x);
export function guardarSeguimiento(s: Seguimiento): void { try { localStorage.setItem(CLAVE, JSON.stringify(s)); } catch { /* sin almacenamiento */ } }
export function borrarSeguimiento(): void { try { localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ } }
export function leerSeguimiento(): Seguimiento | null {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as Seguimiento | null;
    if (!s) return null;
    const bien = Date.now() - s.hora < DIAS * 864e5 && s.hora <= Date.now() + 60_000 && typeof s.titulo === "string" ? armarSeguimiento(s, s.titulo, String(s.fin)) : null;
    if (!bien) { borrarSeguimiento(); return null; }
    return { ...bien, hora: s.hora, estado: s.estado, mando: s.mando, salio: s.salio, pidio: s.pidio, ...(esLinkDueno(s.link) ? { link: s.link } : {}) };
  } catch { return null; }
}
/** Vuelta de WhatsApp con la página arrancada de nuevo: se retoma una sola vez, y solo si pasó hace poco. */
export function vuelveDeWhatsApp(): Seguimiento | null {
  const s = leerSeguimiento();
  if (!s?.salio) return null;
  const { salio, ...resto } = s;
  guardarSeguimiento(resto);
  return Date.now() - salio < 10 * 60_000 ? s : null;
}
/** Lo que se ofrece retomar en la portada: solo si le falta mandar el mensaje. */
export const faltaConfirmar = (s: Seguimiento | null): boolean => !!s && s.estado === "esperando" && !s.mando;

/** Cuánto esperar antes de la próxima consulta, cada vez más espaciado. null = no se pregunta más sola (unos 5 minutos). */
const ESPERAS = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 60, 60];
export const proximaConsulta = (hechas: number): number | null => (ESPERAS[hechas] ?? 0) * 1000 || null;

/** El link al aviso publicado, solo si es de este sitio. */
export const rutaPublicada = (link: string | undefined, id: number): string => (link && /^\/a\/\d{1,9}$/.test(link) ? link : `/a/${id}`);
