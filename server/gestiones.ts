// Lo que Felipe ya hizo desde «Para hacer hoy» (le escribió a alguien, lo dejó para después), para no proponerlo dos veces
// aunque entre desde otro teléfono. Solo guarda la clave de la tarea ("falta:12") y la fecha: ningún dato personal.
import type { Gestion } from "../shared/tipos.ts";
import { db } from "./db.ts";

db.exec(`CREATE TABLE IF NOT EXISTS gestiones (
  clave   TEXT PRIMARY KEY,
  accion  TEXT NOT NULL CHECK (accion IN ('mandado','luego','nunca')),
  veces   INTEGER NOT NULL DEFAULT 0,
  fecha   TEXT NOT NULL
)`);

export const CLAVE_GESTION = /^[a-z]{3,12}:[a-z0-9-]{1,40}$/;

export function listarGestiones(): Gestion[] {
  return (db.prepare("SELECT clave, accion, veces, fecha FROM gestiones").all() as Record<string, unknown>[])
    .map((f) => ({ clave: String(f.clave), accion: String(f.accion) as Gestion["accion"], veces: Number(f.veces), fecha: String(f.fecha) }));
}

export function anotarGestion(claves: string[], accion: Gestion["accion"]): void {
  const fecha = new Date().toISOString();
  db.prepare("DELETE FROM gestiones WHERE accion <> 'nunca' AND fecha < ?").run(new Date(Date.now() - 365 * 864e5).toISOString());
  const hace45 = new Date(Date.now() - 45 * 864e5).toISOString(); // pasado ese tiempo se empieza a contar de nuevo
  const st = db.prepare(`INSERT INTO gestiones (clave, accion, veces, fecha) VALUES (?,?,?,?)
    ON CONFLICT (clave) DO UPDATE SET accion = excluded.accion, veces = CASE WHEN gestiones.fecha < ? THEN 0 ELSE gestiones.veces END + excluded.veces, fecha = excluded.fecha`);
  for (const k of claves) st.run(k, accion, accion === "mandado" ? 1 : 0, fecha, hace45);
}
