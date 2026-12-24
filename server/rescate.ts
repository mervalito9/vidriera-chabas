// Volver a la copia del servidor cuando la base se rompió y el sitio ni siquiera arranca (y por eso no hay panel).
// Se pide desde Railway con una variable:  RESTAURAR_COPIA=ultima   o   RESTAURAR_COPIA=2026-12-20 (la de ese día).
// Corre antes de abrir la base (primer import de index.ts). Se hace UNA vez por cada valor: aunque la variable quede puesta,
// los próximos arranques no vuelven a tocar nada. La base que había no se borra: queda en respaldos/reemplazada.
import { copyFileSync, existsSync, mkdirSync, openSync, closeSync, fsyncSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

function sana(ruta: string): boolean {
  try {
    const d = new DatabaseSync(ruta, { readOnly: true });
    try { return (d.prepare("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check === "ok" && !!d.prepare("SELECT 1 FROM sqlite_master WHERE name = 'avisos'").get(); } finally { d.close(); }
  } catch { return false; }
}

/** Devuelve lo que hizo, en palabras ("" si no había nada que hacer). */
export function rescatar(carpeta: string, pedido: string): string {
  const dir = join(carpeta, "respaldos"), marca = join(dir, "rescate-hecho.txt");
  const base = join(carpeta, "vidriera.db"), nueva = `${base}.nueva`;
  // Se cortó justo en el cambio: la copia ya estaba entera en el disco, falta ponerle el nombre.
  if (existsSync(marca) && existsSync(nueva) && !existsSync(base)) { renameSync(nueva, base); return "Terminé un rescate que se había cortado."; }
  if (!pedido || (existsSync(marca) && readFileSync(marca, "utf8") === pedido)) return "";
  const dia = /^\d{4}-\d{2}-\d{2}/.exec(pedido)?.[0].replaceAll("-", "");
  if (!dia && !pedido.startsWith("ultima")) return `RESTAURAR_COPIA=${pedido}: no lo entiendo. Poné «ultima» o una fecha como 2026-12-20. No toqué nada.`;
  const copias = (existsSync(dir) ? readdirSync(dir) : []).filter((f) => /^base-\d{8}-\d{6}\.db$/.test(f) && (!dia || f.startsWith(`base-${dia}`))).sort().reverse();
  const elegida = copias.find((f) => sana(join(dir, f)));
  if (!elegida) return `RESTAURAR_COPIA=${pedido}: no hay ninguna copia sana para eso. No toqué nada.`;
  const vieja = join(dir, "reemplazada");
  copyFileSync(join(dir, elegida), nueva);
  const f = openSync(nueva, "r+");
  try { fsyncSync(f); } finally { closeSync(f); }
  // La marca va antes del cambio: si no se pudiera escribir, repetiría el rescate en cada arranque y se perdería lo nuevo.
  writeFileSync(marca, pedido);
  rmSync(vieja, { recursive: true, force: true });
  mkdirSync(vieja, { recursive: true });
  for (const x of ["-wal", "-shm", ""]) if (existsSync(base + x)) renameSync(base + x, join(vieja, `vidriera.db${x}`));
  renameSync(nueva, base);
  return `Volví a la copia ${elegida}. La base que estaba quedó en respaldos/reemplazada.`;
}

if (process.env.RESTAURAR_COPIA) {
  try {
    const r = rescatar(process.env.DATA_DIR ?? join(process.cwd(), "datos"), process.env.RESTAURAR_COPIA.trim());
    if (r) console.warn(new Date().toISOString(), "RESCATE:", r);
  } catch (err) { console.error(new Date().toISOString(), "RESCATE: no se pudo:", err); }
}
