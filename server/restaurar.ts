// Volver a poner una copia: el .zip que se baja del panel (base y fotos) o una base sola (.db) de DATA_DIR/respaldos.
//
// No se cambia el archivo de la base: se copian las filas adentro de la que está abierta, todo en una sola operación.
// Así no hace falta reiniciar, sirven copias hechas con versiones viejas del sitio (las columnas nuevas quedan con su
// valor por defecto) y, si algo falla a mitad de camino, la base queda exactamente como estaba.
// Primero las fotos (con su nombre definitivo recién cuando están enteras) y al final los datos: si se corta, se repite.
import { copyFileSync, existsSync, mkdirSync, openSync, readSync, closeSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { contarTodo, verificarBase } from "./respaldo.ts";
import { abrirZip } from "./zipFlujo.ts";

/** No vuelven: las sesiones del panel (hay que entrar de nuevo) y la clave del día de las estadísticas. */
const SIN_COPIAR = new Set(["sesiones", "estad_sal"]);
const FOTO = /^(?!__MACOSX\/)(?:.*\/)?fotos\/([A-Za-z0-9_-]+\.(?:jpe?g|png|webp|svg))$/i;
const BASE = /^(?!__MACOSX\/)(?:.*\/)?vidriera\.db$/;

export interface Restaurado { avisos: number; pedidos: number; fotos: number; fotosQueFaltan: string[] }

const c = (n: string): string => `"${n.replace(/"/g, '""')}"`;

/** Reemplaza todas las filas de la base por las de la copia (ya controlada). Todo o nada. */
export function ponerDatos(db: DatabaseSync, copia: string): void {
  db.prepare("ATTACH ? AS copia").run(copia);
  db.exec("PRAGMA foreign_keys = OFF"); // si no, vaciar los avisos borraría en cadena
  try {
    db.exec("BEGIN IMMEDIATE");
    try {
      const tablas = db.prepare("SELECT name, sql FROM copia.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string; sql: string }[];
      const columnas = (donde: string, t: string) => (db.prepare(`PRAGMA ${donde}.table_info(${c(t)})`).all() as { name: string }[]).map((x) => x.name);
      for (const { name: t, sql } of tablas) {
        if (SIN_COPIAR.has(t)) continue;
        // Una tabla que esta versión todavía no creó (se crean al usarse) se arma igual que en la copia.
        if (!columnas("main", t).length) db.exec(sql);
        const estas = columnas("main", t), comunes = columnas("copia", t).filter((x) => estas.includes(x)).map(c).join(", ");
        db.exec(`DELETE FROM main.${c(t)}; INSERT INTO main.${c(t)} (${comunes}) SELECT ${comunes} FROM copia.${c(t)}`);
        const cuantas = (donde: string) => Number((db.prepare(`SELECT COUNT(*) AS n FROM ${donde}.${c(t)}`).get() as { n: number }).n);
        if (cuantas("main") !== cuantas("copia")) throw new Error(`No coinciden las filas de ${t}.`);
      }
      // La numeración sigue donde iba: el número de un aviso borrado no se vuelve a usar.
      if (db.prepare("SELECT 1 FROM copia.sqlite_master WHERE name = 'sqlite_sequence'").get()) {
        db.exec("UPDATE main.sqlite_sequence SET seq = MAX(seq, COALESCE((SELECT s.seq FROM copia.sqlite_sequence s WHERE s.name = main.sqlite_sequence.name), 0))");
        db.exec("INSERT INTO main.sqlite_sequence (name, seq) SELECT name, seq FROM copia.sqlite_sequence s WHERE s.name IN (SELECT name FROM main.sqlite_master) AND s.name NOT IN (SELECT name FROM main.sqlite_sequence)");
      }
      const rotas = (donde: string) => db.prepare(`PRAGMA ${donde}.foreign_key_check`).all().length;
      if (rotas("main") > rotas("copia")) throw new Error("Quedaron datos sueltos.");
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  } finally {
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("DETACH copia");
  }
}

/** Restaura `archivo` en la base abierta y en `carpeta` (DATA_DIR). Con `soloRevisar`, controla todo y no cambia nada. */
export async function restaurar(archivo: string, o: { db: DatabaseSync; carpeta: string; soloRevisar?: boolean }): Promise<Restaurado> {
  const tmp = join(o.carpeta, "respaldos", "extraida.tmp"), dirFotos = join(o.carpeta, "fotos");
  mkdirSync(join(o.carpeta, "respaldos"), { recursive: true });
  const primeros = Buffer.alloc(16), f = openSync(archivo, "r");
  try { readSync(f, primeros, 0, 16, 0); } finally { closeSync(f); }
  const zip = primeros.toString("latin1", 0, 2) === "PK" ? await abrirZip(archivo) : null;
  if (!zip && !primeros.toString("latin1").startsWith("SQLite format 3")) throw new Error("Ese archivo no es una copia de Vidriera.");
  try {
    let fotos = 0;
    if (zip) {
      const base = zip.entradas.find((e) => BASE.test(e.nombre));
      if (!base) throw new Error("Ese .zip no es una copia de Vidriera: no tiene la base adentro.");
      const nuevas = zip.entradas.flatMap((e) => { const n = FOTO.exec(e.nombre)?.[1]; return n ? [{ e, n }] : []; });
      const s = statfsSync(o.carpeta), falta = [base, ...nuevas.map((x) => x.e)].reduce((a, e) => a + e.bytes, 0) + base.bytes * 2;
      if (s.bavail * s.bsize < falta) throw new Error(`No hay lugar en el disco: hacen falta ${Math.ceil(falta / 1048576)} MB.`);
      await zip.extraer(base, tmp);
      verificarBase(tmp);
      for (const { e, n } of nuevas) {
        const destino = join(dirFotos, n);
        await zip.extraer(e, `${tmp}.foto`); // siempre se controla, aunque ya esté
        if (o.soloRevisar || (existsSync(destino) && statSync(destino).size === e.bytes)) continue;
        renameSync(`${tmp}.foto`, destino);
      }
      fotos = nuevas.length;
    } else {
      copyFileSync(archivo, tmp);
      verificarBase(tmp);
    }
    const conteos = verificarBase(tmp);
    if (!o.soloRevisar) {
      ponerDatos(o.db, tmp);
      writeFileSync(join(o.carpeta, "busquedas-iniciales.ok"), new Date().toISOString()); // que no se sumen los pedidos del primer día
    }
    const d = new DatabaseSync(tmp, { readOnly: true });
    const usadas = (d.prepare("SELECT archivo FROM fotos WHERE aviso_id IN (SELECT id FROM avisos WHERE ejemplo = 0)").all() as { archivo: string }[]).map((x) => x.archivo);
    d.close();
    const enZip = new Set(zip?.entradas.map((e) => FOTO.exec(e.nombre)?.[1]));
    return { avisos: conteos.avisosReales ?? 0, pedidos: conteos.busquedas ?? 0, fotos, fotosQueFaltan: usadas.filter((n) => !existsSync(join(dirFotos, n)) && !enZip.has(n)) };
  } finally {
    await zip?.cerrar();
    for (const x of ["", ".foto", "-wal", "-shm", "-journal"]) rmSync(tmp + x, { force: true });
  }
}

/** ¿Está vacía? Solo tiene los avisos de ejemplo. */
export const estaVacia = (db: DatabaseSync): boolean => (contarTodo(db).avisosReales ?? 0) === 0;
