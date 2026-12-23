import { sufijoPrecio } from "../../shared/vacaciones.ts";
import type { AvisoPublico } from "../../shared/tipos.ts";
import { fmtNum } from "../../shared/texto.ts";

export function precioTexto(a: Pick<AvisoPublico, "precio" | "moneda">): string {
  if (a.precio === null || a.precio <= 0) return "Consultar precio";
  return `${a.moneda === "ARS" ? "$" : "USD"} ${fmtNum(a.precio)}`;
}

/** Lo que va después del precio: "por mes" en alquileres, "por noche"/"por semana"… en vacaciones, "" en ventas. */
export const sufijo = (a: Pick<AvisoPublico, "rubro" | "operacion" | "precio" | "datos">): string => sufijoPrecio(a);
/** @deprecated usar sufijo(): queda para el panel (redes). */
export const porMes = (a: Pick<AvisoPublico, "rubro" | "operacion" | "precio" | "datos">): boolean => sufijoPrecio(a) !== "";

/** Solo se muestran fotos propias del sitio (nunca de otras páginas). */
export function fotoSegura(ruta: string): string {
  return /^\/?(fotos|assets\/img)\/[A-Za-z0-9_\-]+\.(jpe?g|png|webp|svg)$/i.test(ruta) ? ruta : "";
}

/** "Hoy", "Ayer", "Hace 5 días", "Hace 3 semanas", "Hace 2 meses". */
/** Días de calendario entre una fecha y ahora: lo de ayer a la noche es «ayer», aunque hayan pasado 10 horas. */
export function diasDeCalendario(iso: string, ahora = Date.now()): number {
  const dia = (t: number) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  return Math.round((dia(ahora) - dia(Date.parse(iso))) / 864e5);
}

export function hace(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const dias = diasDeCalendario(iso);
  if (dias <= 0) return "Hoy";
  if (dias === 1) return "Ayer";
  if (dias < 14) return `Hace ${dias} días`;
  if (dias < 60) return `Hace ${Math.floor(dias / 7)} semanas`;
  return `Hace ${Math.floor(dias / 30)} meses`;
}

/** Versión chica de una foto del sitio (la hace el servidor, ver server/mini.ts). */
export const mini = (ruta: string, ancho: 200 | 400 | 800 | 1200): string => (/^\/fotos\//.test(ruta) ? `${ruta}?w=${ancho}` : ruta);
/** src + srcSet de una foto de tarjeta. Tope de 800 px: en el celular se ve igual y pesa la quinta parte. */
export const fotoTarjeta = (ruta: string): { src: string; srcSet?: string; sizes?: string } =>
  /^\/fotos\//.test(ruta) ? { src: mini(ruta, 800), srcSet: `${mini(ruta, 400)} 400w, ${mini(ruta, 800)} 800w`, sizes: "(max-width: 640px) 100vw, 320px" } : { src: ruta };
