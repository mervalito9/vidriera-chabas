// Datos viejos (Ley 25.326: no guardar datos personales más de lo necesario) y archivos sueltos.
//
// APAGADA por defecto. En el panel solo se ve el simulacro: qué borraría con cada plazo. Para prenderla hacen falta
// LIMPIEZA=si y el plazo de cada cosa en Railway (LIMPIEZA_RECHAZADOS_DIAS, LIMPIEZA_TERMINADOS_DIAS, LIMPIEZA_PEDIDOS_DIAS):
// los plazos los decide Felipe, acá no hay ninguno puesto. Lo que no tiene plazo no se toca.
// Prendida, corre una vez por día, después de una copia buena, y con un tope por día.
//
//  - Avisos rechazados: se borran enteros.
//  - Vendidos y vencidos: queda la ficha (título, precio, historial) y se borran nombre, WhatsApp, descripción, ubicación y fotos.
//  - Pedidos de «Se busca»: se borran enteros. Los que cargó Felipe no tienen datos de nadie: no se tocan.
//  - Los pendientes nunca se tocan.
// Lo borrado sigue hasta unas 4 semanas en las copias del servidor, y en las que se hayan bajado.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { diasDeVigencia } from "../shared/config.ts";
import type { PlanLimpieza, PlazosLimpieza } from "../shared/tipos.ts";
import { DATA_DIR, db } from "./db.ts";
import { borrarFotos } from "./imagenes.ts";
import { limpiarMaterial } from "./material.ts";

const DIA = 864e5;
const TOPE_POR_DIA = 20;
/** Un plazo de verdad: 30 días o más. Cualquier otra cosa (vacío, 0, un error de tipeo) = no tocar. */
export const plazo = (v: unknown): number | null => { const n = Number(v); return Number.isInteger(n) && n >= 30 ? n : null; };

type Fila = { id: number; titulo: string; fecha: string };

/** Qué borraría hoy con esos plazos. No cambia nada. */
export function planear(d: DatabaseSync, p: PlazosLimpieza, ahora = Date.now()): PlanLimpieza {
  const corte = (dias: number) => new Date(ahora - dias * DIA).toISOString();
  const rechazados = p.rechazados === null ? [] : d.prepare("SELECT id, titulo, actualizado_en AS fecha FROM avisos WHERE ejemplo = 0 AND estado = 'rechazado' AND actualizado_en < ? ORDER BY fecha").all(corte(p.rechazados)) as Fila[];
  const terminados = p.terminados === null ? [] : (d.prepare(`SELECT id, titulo, rubro, estado, actualizado_en, publicado_en FROM avisos a WHERE ejemplo = 0 AND estado IN ('vendido','publicado') AND publicado_en IS NOT NULL
      AND (nombre <> '' OR telefono <> '' OR descripcion <> '' OR EXISTS (SELECT 1 FROM fotos WHERE aviso_id = a.id)) ORDER BY id`).all() as (Fila & { rubro: string; estado: string; actualizado_en: string; publicado_en: string })[])
    .flatMap((a) => {
      // Desde que terminó: el vencimiento, o el último cambio si fue después.
      const vence = Date.parse(a.publicado_en) + diasDeVigencia(a.rubro) * DIA, fin = Math.max(Date.parse(a.actualizado_en), a.estado === "publicado" ? vence : 0);
      return fin < ahora - p.terminados! * DIA ? [{ id: a.id, titulo: a.titulo, fecha: new Date(fin).toISOString() }] : [];
    });
  const pedidos = p.pedidos === null ? [] : d.prepare("SELECT id, que AS titulo, MAX(creado_en, COALESCE(publica_desde, '')) AS fecha FROM busquedas WHERE telefono <> '' AND MAX(creado_en, COALESCE(publica_desde, '')) < ? ORDER BY fecha").all(corte(p.pedidos)) as Fila[];
  const limpio = (l: Fila[]) => l.map((x) => ({ id: Number(x.id), titulo: String(x.titulo).slice(0, 80), fecha: String(x.fecha) }));
  return { rechazados: limpio(rechazados), terminados: limpio(terminados), pedidos: limpio(pedidos) };
}

/** Borra lo del plan (hasta el tope). Devuelve los archivos de fotos que ya no usa nadie, para sacarlos del disco. */
export function aplicar(d: DatabaseSync, plan: PlanLimpieza, tope = TOPE_POR_DIA): { hechos: number; fotos: string[] } {
  const cola = [...plan.rechazados.map((x) => ["r", x.id] as const), ...plan.terminados.map((x) => ["t", x.id] as const), ...plan.pedidos.map((x) => ["p", x.id] as const)].slice(0, tope);
  const fotos: string[] = [];
  d.exec("BEGIN IMMEDIATE");
  try {
    for (const [que, id] of cola) {
      if (que === "p") { d.prepare("DELETE FROM busquedas WHERE id = ?").run(id); continue; }
      fotos.push(...(d.prepare("SELECT archivo FROM fotos WHERE aviso_id = ?").all(id) as { archivo: string }[]).map((f) => f.archivo));
      if (que === "r") { d.prepare("DELETE FROM avisos WHERE id = ?").run(id); continue; }
      d.prepare("DELETE FROM fotos WHERE aviso_id = ?").run(id);
      d.prepare("DELETE FROM confirmaciones_wa WHERE aviso = ?").run(id);
      d.prepare("DELETE FROM verificaciones WHERE aviso = ?").run(id);
      d.prepare("DELETE FROM revisiones WHERE aviso = ?").run(id);
      d.prepare("UPDATE avisar_dueno SET mensaje = '', detalle = '' WHERE aviso = ?").run(id);
      d.prepare("UPDATE autopub_decisiones SET original = '' WHERE aviso = ?").run(id);
      d.prepare("UPDATE avisos SET nombre = '', telefono = '', descripcion = '', zona = '', mejora = '', lat = NULL, lng = NULL WHERE id = ?").run(id);
    }
    d.exec("COMMIT");
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }
  return { hechos: cola.length, fotos };
}

/** La pasada diaria. "" si está apagada o no había nada. La llama respaldo.ts justo después de una copia buena. */
export function limpiezaDelDia(): string {
  if (process.env.LIMPIEZA !== "si") return "";
  const plan = planear(db, { rechazados: plazo(process.env.LIMPIEZA_RECHAZADOS_DIAS), terminados: plazo(process.env.LIMPIEZA_TERMINADOS_DIAS), pedidos: plazo(process.env.LIMPIEZA_PEDIDOS_DIAS) });
  const { hechos, fotos } = aplicar(db, plan);
  if (!hechos) return "";
  borrarFotos(fotos);
  limpiarMaterial();
  return `🧹 Limpieza de datos viejos: ${hechos} ${hechos === 1 ? "registro" : "registros"} y ${fotos.length} fotos.`;
}

/** Archivos que ningún aviso usa, y fotos que un aviso usa y no están. Solo informa: no borra nada. Lo de las últimas 24 h no cuenta. */
export function sueltos(d: DatabaseSync, carpeta = DATA_DIR, ahora = Date.now()): { cantidad: number; bytes: number; nombres: string[]; faltan: number[] } {
  const listar = (sub: string) => { try { return readdirSync(join(carpeta, sub)); } catch { return []; } };
  const filas = d.prepare("SELECT aviso_id, archivo FROM fotos").all() as { aviso_id: number; archivo: string }[];
  const usadas = new Set(filas.map((f) => f.archivo)), enDisco = new Set(listar("fotos"));
  const r = { cantidad: 0, bytes: 0, nombres: [] as string[], faltan: [...new Set(filas.filter((f) => !enDisco.has(f.archivo)).map((f) => Number(f.aviso_id)))] };
  for (const [sub, f, dueno] of [...[...enDisco].map((f) => ["fotos", f, f]), ...listar("mini").map((f) => ["mini", f, f.replace(/\.\d+\.webp.*$/, "")])] as [string, string, string][]) {
    if (usadas.has(dueno)) continue;
    try {
      const s = statSync(join(carpeta, sub, f));
      if (!s.isFile() || ahora - s.mtimeMs < DIA) continue;
      r.cantidad++; r.bytes += s.size; r.nombres.push(`${sub}/${f}`);
    } catch { /* se fue justo */ }
  }
  return r;
}
