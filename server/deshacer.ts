// Deshacer: antes de un cambio del panel se guardan las filas como estaban; «Deshacer» las vuelve a dejar igual.
// Vive en memoria 15 minutos (si el servidor se reinicia, ya no se puede deshacer). Si la fila cambió después, no la pisa.
import { randomBytes } from "node:crypto";
import type { SQLInputValue } from "node:sqlite";
import { db } from "./db.ts";
import { ErrorHttp } from "./http.ts";

type Tabla = "avisos" | "busquedas" | "pedidos_avisos" | "gestiones";
type Fila = Record<string, SQLInputValue>;
export interface Donde { tabla: Tabla; clave: Fila }

const VIDA = 15 * 60_000, TOPE = 500;
/** Se mueven solas mientras Felipe decide: ni frenan el deshacer ni vuelven para atrás. */
const SOLAS = new Set(["vistas", "contactos", "mejora", "usuario_id"]);
const pasos = new Map<string, { volver: () => void; hasta: number }>();

const cond = (c: Fila) => Object.keys(c).map((k) => `${k} = ?`).join(" AND ");
const leer = (d: Donde) => db.prepare(`SELECT * FROM ${d.tabla} WHERE ${cond(d.clave)}`).get(...Object.values(d.clave)) as Fila | undefined;
const sello = (f: Fila | undefined) => (f ? JSON.stringify(Object.entries(f).filter(([k]) => !SOLAS.has(k))) : "");

/** Corre el cambio y devuelve la clave para deshacerlo. Las filas van en orden: primero la madre, después las hijas. */
export function conDeshacer<T>(filas: Donde[], cambio: () => T): { resultado: T; deshacer: string } {
  const antes = filas.map(leer);
  const resultado = cambio();
  const despues = filas.map((f) => sello(leer(f)));
  const volver = () => {
    if (filas.some((f, i) => sello(leer(f)) !== despues[i])) throw new ErrorHttp(409, "No se puede deshacer: eso cambió después.");
    db.exec("BEGIN");
    try {
      filas.forEach((f, i) => {
        const era = antes[i], es = leer(f);
        if (!era) { if (es) db.prepare(`DELETE FROM ${f.tabla} WHERE ${cond(f.clave)}`).run(...Object.values(f.clave)); return; }
        const cols = Object.keys(era).filter((k) => !es || (!SOLAS.has(k) && es[k] !== era[k]));
        if (!cols.length) return;
        if (es) db.prepare(`UPDATE ${f.tabla} SET ${cols.map((k) => `${k} = ?`).join(", ")} WHERE ${cond(f.clave)}`).run(...cols.map((k) => era[k]!), ...Object.values(f.clave));
        else db.prepare(`INSERT INTO ${f.tabla} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(...cols.map((k) => era[k]!));
      });
      db.exec("COMMIT");
    } catch (err) { db.exec("ROLLBACK"); throw err; }
  };
  const ahora = Date.now();
  for (const [k, p] of pasos) if (p.hasta < ahora || pasos.size >= TOPE) pasos.delete(k); else break;
  const deshacer = randomBytes(12).toString("hex");
  pasos.set(deshacer, { volver, hasta: ahora + VIDA });
  return { resultado, deshacer };
}

/** Deshace uno o varios pasos (del último al primero). Cada uno sirve una sola vez. */
export function deshacer(claves: string[]): void {
  let error: unknown;
  for (const k of [...claves].reverse()) {
    const p = pasos.get(k);
    pasos.delete(k);
    try {
      if (!p || p.hasta < Date.now()) throw new ErrorHttp(409, "Ya pasó mucho tiempo para deshacer. Cambialo a mano.");
      p.volver();
    } catch (e) { error = e; }
  }
  if (error) throw error;
}
