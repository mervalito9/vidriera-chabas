// Fotos a medida: /fotos/x.jpg?w=400 devuelve una versión WebP chica, hecha una sola vez y guardada en DATA_DIR/mini.
// /fotos/x.jpg?og=1 es la de compartir (og:image).
// Si no se puede (falta sharp, foto rota), se sirve la original: nunca deja a nadie sin foto.
import { createReadStream, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { ServerResponse } from "node:http";
import { pipeline } from "node:stream";
import { DATA_DIR, FOTOS_DIR, fotosPublicadas } from "./db.ts";

export const ANCHOS = [200, 400, 800, 1200];
const MINI_DIR = join(DATA_DIR, "mini");
mkdirSync(MINI_DIR, { recursive: true });

type Sharp = (typeof import("sharp"))["default"];
let sharp: Sharp | null | undefined;
export async function cargarSharp(): Promise<Sharp | null> {
  if (sharp !== undefined) return sharp;
  try {
    sharp = (await import("sharp")).default;
    sharp.concurrency(1);
    sharp.cache(false);
  } catch { sharp = null; console.warn("Sin sharp: las fotos se sirven enteras."); }
  return sharp;
}

// De a dos a la vez: el servidor es chico y las fotos entran en memoria.
let enCurso = 0;
const fila: (() => void)[] = [];
async function turno<T>(f: () => Promise<T>): Promise<T> {
  if (enCurso >= 2) await new Promise<void>((r) => fila.push(r));
  enCurso++;
  try { return await f(); } finally { enCurso--; fila.shift()?.(); }
}
const haciendo = new Map<string, Promise<boolean>>();

async function hacer(origen: string, destino: string, ancho: number): Promise<boolean> {
  const s = await cargarSharp();
  if (!s) return false;
  return turno(async () => {
    try {
      const tmp = `${destino}.${process.pid}.tmp`;
      // Se lee entera antes: si el archivo cambiara mientras sharp lo mira directo del disco, el sistema apaga el servidor.
      await s(await readFile(origen), { limitInputPixels: 40_000_000 }).rotate().resize({ width: ancho, withoutEnlargement: true }).webp({ quality: 74 }).toFile(tmp);
      renameSync(tmp, destino);
      return true;
    } catch { return false; }
  });
}

/** La foto que muestra WhatsApp al pegar el link: JPEG (con WebP a veces no muestra nada) y liviana, para que cargue con poca señal. */
const PESO_COMPARTIR = 280_000;
async function hacerCompartir(origen: string, destino: string): Promise<boolean> {
  const s = await cargarSharp();
  if (!s) return false;
  return turno(async () => {
    try {
      const b = await readFile(origen);
      for (const [lado, quality] of [[1200, 76], [1200, 60], [900, 60], [700, 50]] as const) {
        const j = await s(b, { limitInputPixels: 40_000_000 }).rotate().flatten({ background: "#fff" }).resize(lado, lado, { fit: "inside", withoutEnlargement: true }).jpeg({ quality }).toBuffer();
        if (j.length > PESO_COMPARTIR && lado > 700) continue;
        const tmp = `${destino}.${process.pid}.tmp`;
        writeFileSync(tmp, j);
        renameSync(tmp, destino);
        return true;
      }
      return false;
    } catch { return false; }
  });
}

/** La versión chica de una foto (la hace si todavía no está). null si no se puede. */
async function asegurar(archivo: string, ancho: number | "og"): Promise<string | null> {
  const origen = join(FOTOS_DIR, archivo);
  if (!existsSync(origen)) return null;
  const destino = join(MINI_DIR, ancho === "og" ? `${archivo}.og.jpg` : `${archivo}.${ancho}.webp`);
  if (!existsSync(destino)) {
    let p = haciendo.get(destino);
    if (!p) { p = (ancho === "og" ? hacerCompartir(origen, destino) : hacer(origen, destino, ancho)).finally(() => haciendo.delete(destino)); haciendo.set(destino, p); }
    if (!(await p)) return null;
  }
  return destino;
}

/** Al arrancar, deja hechas de a una las que más se piden (tapas y miniaturas), así el primer visitante no espera. */
export async function prepararMinis(): Promise<void> {
  if (!(await cargarSharp())) return;
  for (const f of fotosPublicadas()) {
    for (const ancho of f.tapa ? [...ANCHOS, "og" as const] : [200]) {
      if (existsSync(join(MINI_DIR, ancho === "og" ? `${f.archivo}.og.jpg` : `${f.archivo}.${ancho}.webp`))) continue;
      await asegurar(f.archivo, ancho);
      await new Promise((ok) => setTimeout(ok, 60)); // le deja lugar a los pedidos de la gente
    }
  }
}

/** Atiende /fotos/<archivo>?w=<ancho>. false = que la sirva el camino de siempre (la original). */
export async function servirMini(res: ServerResponse, archivo: string, ancho: number | "og"): Promise<boolean> {
  if ((ancho !== "og" && !ANCHOS.includes(ancho)) || !/^[A-Za-z0-9_-]+\.(jpe?g|png|webp)$/i.test(archivo)) return false;
  const destino = await asegurar(archivo, ancho);
  if (!destino) return false;
  res.writeHead(200, { "Content-Type": ancho === "og" ? "image/jpeg" : "image/webp", "Cache-Control": "public, max-age=31536000, immutable", "Content-Length": String(statSync(destino).size) });
  if (res.req?.method === "HEAD") res.end(); else pipeline(createReadStream(destino), res, () => {});
  return true;
}

/** Al borrar una foto, se borran también sus versiones chicas. */
export function borrarMinis(nombres: string[]): void {
  for (const n of nombres) for (const a of [...ANCHOS.map((x) => `${x}.webp`), "og.jpg"]) rmSync(join(MINI_DIR, `${basename(n)}.${a}`), { force: true });
}
