// Tope diario de llamadas a la IA (ordenar y revisar avisos), para que nadie pueda gastar el crédito mandando avisos en cantidad.
// Se guarda en la base: un reinicio no lo pone en cero. Eran 40 avisos por día con una llamada cada uno; ahora cada aviso usa tres.
import { db } from "./db.ts";

export const TOPE_IA = Math.max(1, Math.round(Number(process.env.IA_TOPE_LLAMADAS)) || 120);
const hoy = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10); // hora argentina
export function gastadas(): number {
  const [dia, n] = String(db.prepare("SELECT valor FROM ajustes WHERE clave = 'ia_llamadas'").get()?.valor ?? "").split(":");
  return dia === hoy() ? Number(n) : 0;
}
/** Anota una llamada. false = se llegó al tope y no hay que hacerla (salvo `igual`: la pidió Felipe o es un reintento). */
export function gastar(igual = false): boolean {
  const n = gastadas();
  if (n >= TOPE_IA && !igual) return false;
  db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('ia_llamadas', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").run(`${hoy()}:${n + 1}`);
  return true;
}
