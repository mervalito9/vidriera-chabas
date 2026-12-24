// Vuelve a poner una copia de seguridad (el .zip del panel, o un base-….db de DATA_DIR/respaldos). Paso a paso en scripts/RESTAURAR.md.
//   node scripts/restaurar.ts copia.zip --revisar          la controla entera y dice qué trae; no cambia nada
//   node scripts/restaurar.ts copia.zip --en carpeta       la pone en esa carpeta de datos (o en DATA_DIR)
//   … --reemplazar                                         aunque ya haya avisos (antes guarda una copia de lo que hay)
// Con el sitio apagado, o sobre una carpeta nueva.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const args = process.argv.slice(2), en = args.indexOf("--en");
const destino = en >= 0 ? args.splice(en, 2)[1] : process.env.DATA_DIR;
const revisar = args.includes("--revisar"), archivo = args.find((a) => !a.startsWith("--"));
const terminar = (texto: string): never => { console.error(texto); process.exit(1); };
if (!archivo || !existsSync(archivo)) terminar("Decime qué copia: node scripts/restaurar.ts copia.zip --en carpeta-de-datos");
if (!revisar && !destino) terminar("Falta la carpeta de datos: agregá --en carpeta (en Railway es /datos).");

const provisoria = revisar ? mkdtempSync(join(tmpdir(), "vidriera-revisar-")) : "";
process.env.DATA_DIR = resolve(provisoria || destino!);
try {
  const { db } = await import("../server/db.ts"); // crea la base si no está
  const { estaVacia, restaurar } = await import("../server/restaurar.ts");
  if (!revisar && !estaVacia(db)) {
    if (!args.includes("--reemplazar")) terminar("Esa carpeta ya tiene avisos y no toqué nada. Si de verdad querés pisarlos, agregá --reemplazar.");
    const { respaldo } = await import("../server/respaldo.ts");
    console.log(`Antes guardé lo que había en respaldos/${respaldo().hacer().archivo}`);
  }
  const r = await restaurar(resolve(archivo!), { db, carpeta: process.env.DATA_DIR, soloRevisar: revisar });
  console.log(`${revisar ? "La copia está sana. Trae" : "Listo. Quedaron"}: ${r.avisos} avisos, ${r.pedidos} pedidos y ${r.fotos} fotos.`);
  if (r.fotosQueFaltan.length) console.log(`Ojo: ${r.fotosQueFaltan.length} fotos de avisos no están en la copia${revisar ? "" : " ni en la carpeta"}.`);
  db.close();
} catch (err) {
  console.error(`No se pudo: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
} finally {
  if (provisoria) rmSync(provisoria, { recursive: true, force: true });
}
