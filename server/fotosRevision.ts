// Lo que se puede saber de una foto sin IA: si está repetida (aunque la hayan achicado, recortado apenas o guardado con otra
// calidad), si es muy chica, oscura o está movida. Sin sharp no se puede: quien llama lo cuenta como «no se pudo».
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FOTOS_DIR, db } from "./db.ts";
import type { FotoParaClaude } from "./mejorar.ts";
import { cargarSharp } from "./mini.ts";

/** Se puede imitar en las pruebas (null = no está sharp). */
export const herramientas = { sharp: cargarSharp };
/** Las del formulario ya llegan achicadas. Una enorme abierta entera ocupa cientos de MB: esa queda como «no se pudo». */
const LIMITE = { limitInputPixels: 25_000_000 };
// Una foto por vez entre el que ordena y el que revisa, que andan a la par: el servidor es chico.
let ultima: Promise<unknown> = Promise.resolve();
const deAUna = <T>(f: () => Promise<T>): Promise<T> => { const r = ultima.then(f, f); ultima = r.catch(() => {}); return r; };

/** PNG o WebP con varios cuadros: el segundo puede mostrar cualquier cosa. */
export function animada(archivo: string): boolean {
  if (/\.jpg$/.test(archivo)) return false;
  try { const b = readFileSync(join(FOTOS_DIR, archivo)); return b.includes("acTL") || b.includes("ANIM"); } catch { return true; }
}

// ---------- Repetidas ----------
// Se guarda la foto en 48×48 grises. Para comparar dos se busca una adentro de la otra: por si una está un poco recortada.
const LADO = 48, N = 20, IGUALES = 0.965;
const RECORTES = [1, 0.95, 0.9, 0.85, 0.8];

const huella = (archivo: string): Promise<string> => deAUna(() => sacarHuella(archivo));
async function sacarHuella(archivo: string): Promise<string> {
  let b: Buffer;
  try { b = await readFile(join(FOTOS_DIR, archivo)); } catch { return ""; }
  const s = await herramientas.sharp();
  if (s) try {
    const px = await s(b, LIMITE).rotate().flatten({ background: "#fff" }).greyscale().resize(LADO, LADO, { fit: "fill" }).raw().toBuffer();
    // Una foto casi lisa se parece a cualquier otra lisa: de esa solo se compara el archivo.
    if (desvio(px) >= 12) return `g:${px.toString("base64")}`;
  } catch { /* no se pudo leer: queda la del archivo */ }
  return `${s ? "x" : "s"}:${createHash("sha256").update(b).digest("hex")}`;
}
function desvio(px: Uint8Array): number {
  let s = 0, c = 0;
  for (const v of px) { s += v; c += v * v; }
  return Math.sqrt(Math.max(0, c / px.length - (s / px.length) ** 2));
}
/** Calcula las que faltan (y las que se guardaron cuando no estaba sharp) y olvida las de fotos borradas. */
export async function huellasQueFaltan(): Promise<void> {
  db.exec("DELETE FROM foto_huellas WHERE archivo NOT IN (SELECT archivo FROM fotos)");
  const sinSharp = !(await herramientas.sharp());
  const faltan = db.prepare(`SELECT DISTINCT archivo FROM fotos WHERE archivo NOT IN (SELECT archivo FROM foto_huellas WHERE huella LIKE 'g:%' OR huella LIKE 'x:%' ${sinSharp ? "OR huella LIKE 's:%'" : ""}) AND aviso_id IN (SELECT id FROM avisos WHERE ejemplo = 0)`).all();
  for (const f of faltan) {
    const h = await huella(String(f.archivo));
    if (h) db.prepare("INSERT INTO foto_huellas (archivo, huella) VALUES (?, ?) ON CONFLICT (archivo) DO UPDATE SET huella = excluded.huella").run(String(f.archivo), h);
  }
}

/** Una ventana de la foto, muestreada en N×N y normalizada (media 0, largo 1): el brillo y el contraste no cuentan. */
function ventana(px: Uint8Array, x0: number, y0: number, an: number, al: number, n = N): Float32Array {
  const v = new Float32Array(n * n);
  let media = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = Math.min(LADO - 1.001, Math.max(0, (x0 + ((i + 0.5) / n) * an) * LADO - 0.5)), y = Math.min(LADO - 1.001, Math.max(0, (y0 + ((j + 0.5) / n) * al) * LADO - 0.5));
    const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, o = yi * LADO + xi;
    const q = (px[o]! * (1 - fx) + px[o + 1]! * fx) * (1 - fy) + (px[o + LADO]! * (1 - fx) + px[o + LADO + 1]! * fx) * fy;
    v[j * n + i] = q; media += q;
  }
  media /= n * n;
  let largo = 0;
  for (let k = 0; k < v.length; k++) { v[k]! -= media; largo += v[k]! ** 2; }
  largo = Math.sqrt(largo) || 1;
  for (let k = 0; k < v.length; k++) v[k]! /= largo;
  return v;
}
const punto = (a: Float32Array, b: Float32Array): number => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!; return s; };

interface Lista { crudo: string; px: Uint8Array | null; gruesa: Float32Array | null; media: Float32Array | null; fina: Float32Array | null }
const preparar = (h: string): Lista => {
  if (!h.startsWith("g:")) return { crudo: h, px: null, gruesa: null, media: null, fina: null };
  const px = new Uint8Array(Buffer.from(h.slice(2), "base64"));
  return px.length === LADO * LADO ? { crudo: h, px, gruesa: ventana(px, 0, 0, 1, 1, 6), media: ventana(px, 0, 0, 1, 1, 10), fina: ventana(px, 0, 0, 1, 1) } : { crudo: h, px: null, gruesa: null, media: null, fina: null };
};
/** Qué tanto se parecen (1 = la misma), buscando la segunda adentro de la primera: primero a lo grueso, después afinando alrededor. */
function dentroDe(grande: Uint8Array, b: Lista): number {
  let mejor = -1, x = 0, y = 0, an = 1, al = 1;
  for (const w of RECORTES) for (const h of RECORTES) {
    // No es «recortada apenas» si se perdió más de un cuarto.
    if (w * h < 0.74) continue;
    for (const i of w === 1 ? [0] : [0, 0.5, 1]) for (const j of h === 1 ? [0] : [0, 0.5, 1]) {
      const p = punto(ventana(grande, i * (1 - w), j * (1 - h), w, h, 10), b.media!);
      if (p > mejor) { mejor = p; x = i * (1 - w); y = j * (1 - h); an = w; al = h; }
    }
  }
  if (mejor < 0.8) return mejor;
  mejor = punto(ventana(grande, x, y, an, al), b.fina!);
  for (let paso = 0.02; paso >= 0.005; paso /= 2) for (let vuelta = 0; vuelta < 4 && mejor < 0.99; vuelta++) {
    let cambio = false;
    for (const [dx, dy, dw, dh] of [[1, 0, 0, 0], [-1, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 1], [0, 0, 0, -1]] as const) {
      const nx = Math.max(0, x + dx * paso), ny = Math.max(0, y + dy * paso), nw = Math.min(1 - nx, an + dw * paso), nh = Math.min(1 - ny, al + dh * paso);
      if (nw * nh < 0.72) continue;
      const p = punto(ventana(grande, nx, ny, nw, nh), b.fina!);
      if (p > mejor + 1e-4) { mejor = p; x = nx; y = ny; an = nw; al = nh; cambio = true; }
    }
    if (!cambio) break;
  }
  return mejor;
}
export function parecido(a: Lista, b: Lista): number {
  if (a.crudo === b.crudo) return 1;
  if (!a.px || !b.px || punto(a.gruesa!, b.gruesa!) < 0.35) return 0;
  const directo = punto(a.fina!, b.fina!);
  return directo >= IGUALES || directo < 0.2 ? directo : Math.max(directo, dentroDe(a.px, b), dentroDe(b.px, a));
}
/** Deja atender a la gente cada pocos milisegundos de cuentas. */
let ultimoRespiro = 0;
const respiro = async () => { if (performance.now() - ultimoRespiro > 8) { await new Promise<void>((r) => setImmediate(r)); ultimoRespiro = performance.now(); } };
const huellaDe = (archivo: string): Lista | null => { const h = db.prepare("SELECT huella FROM foto_huellas WHERE archivo = ?").get(archivo)?.huella; return h ? preparar(String(h)) : null; };

export interface Repetidas { dentro: [string, string][]; afuera: { archivo: string; aviso: number }[] }
/** Fotos repetidas adentro del aviso y fotos que ya están en otro. Deja respirar al servidor entre una y otra. */
export async function repetidas(id: number, archivos: string[]): Promise<Repetidas> {
  await huellasQueFaltan();
  const mias = archivos.flatMap((archivo) => { const h = huellaDe(archivo); return h ? [{ archivo, h }] : []; });
  const r: Repetidas = { dentro: [], afuera: [] };
  for (let i = 0; i < mias.length; i++) {
    for (let j = 0; j < i; j++) if (parecido(mias[j]!.h, mias[i]!.h) >= IGUALES) { r.dentro.push([mias[j]!.archivo, mias[i]!.archivo]); break; } else await respiro();
  }
  const vistas = new Set<string>();
  // De a una fila: con cientos de avisos, no hace falta tenerlas todas en memoria.
  const otras = db.prepare("SELECT f.aviso_id AS aviso, f.archivo FROM fotos f JOIN avisos a ON a.id = f.aviso_id WHERE a.ejemplo = 0 AND f.aviso_id <> ? ORDER BY f.aviso_id DESC").all(id);
  for (const o of otras) {
    const h = huellaDe(String(o.archivo));
    if (h) for (const m of mias) {
      if (!vistas.has(m.archivo) && parecido(m.h, h) >= IGUALES) { vistas.add(m.archivo); r.afuera.push({ archivo: m.archivo, aviso: Number(o.aviso) }); }
      await respiro();
    }
  }
  return r;
}

// ---------- Calidad ----------
export interface Calidad { chica: boolean; oscura: boolean; movida: boolean }
/** null = no se pudo leer. Los límites son flojos a propósito: solo marca lo que se nota a simple vista. */
export const calidad = (archivo: string): Promise<Calidad | null> => deAUna(() => medir(archivo));
async function medir(archivo: string): Promise<Calidad | null> {
  const s = await herramientas.sharp();
  if (!s) return null;
  try {
    const b = await readFile(join(FOTOS_DIR, archivo));
    const m = await s(b, LIMITE).metadata(), mayor = Math.max(m.width ?? 0, m.height ?? 0);
    const { data: px, info } = await s(b, LIMITE).rotate().flatten({ background: "#fff" }).greyscale().resize(480, 480, { fit: "inside", withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
    const w = info.width, h = info.height;
    let luz = 0, suma = 0, cuadrados = 0, n = 0;
    for (const v of px) luz += v;
    luz /= px.length;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const o = y * w + x, l = 4 * px[o]! - px[o - 1]! - px[o + 1]! - px[o - w]! - px[o + w]!;
      suma += l; cuadrados += l * l; n++;
    }
    const nitidez = n ? cuadrados / n - (suma / n) ** 2 : 0;
    // Una pared lisa no tiene bordes y no está movida: solo cuenta si la foto tiene contraste.
    return { chica: mayor < 500, oscura: luz < 40, movida: mayor >= 500 && luz >= 40 && desvio(px) > 20 && nitidez < 12 };
  } catch { return null; }
}

// ---------- Para la IA ----------
/** Achicada para mandarla a la IA (cuesta menos y alcanza). Sin sharp va la original, si no pesa demasiado. null = no se pudo leer. */
export async function paraIA(archivo: string, lado: number): Promise<FotoParaClaude | null> {
  try {
    const b = await readFile(join(FOTOS_DIR, archivo));
    const chica = await achicar(b, lado);
    if (chica) return { media_type: "image/jpeg", data: chica.toString("base64") };
    const tipo = ({ jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const)[archivo.split(".").pop() as "jpg"];
    return !(await herramientas.sharp()) && tipo && b.length < 4_500_000 ? { media_type: tipo, data: b.toString("base64") } : null;
  } catch { return null; }
}
export const achicar = (b: Buffer, lado: number): Promise<Buffer | null> => deAUna(() => hacerChica(b, lado));
async function hacerChica(b: Buffer, lado: number): Promise<Buffer | null> {
  const s = await herramientas.sharp();
  if (!s) return null;
  try { return await s(b, LIMITE).rotate().flatten({ background: "#fff" }).resize(lado, lado, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 76 }).toBuffer(); } catch { return null; }
}
export const prepararHuella = preparar;
