// .zip para copias grandes: se escribe y se lee de a pedazos, sin cargar nunca todo en memoria.
// (Para cosas chicas, como las fotos de un aviso, está zip.ts.) Sin comprimir: las fotos ya vienen comprimidas, y así
// se sabe el peso exacto antes de empezar y el celular puede mostrar cuánto falta.
import { open, type FileHandle } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { crc32, createInflateRaw } from "node:zlib";

export interface Entrada { nombre: string; bytes: number; ruta?: string; datos?: Buffer }

const TOPE = 0xffff_ffff; // sin Zip64: hasta 4 GB y 65.535 archivos (el volumen es de 0,5 GB)
const PEDAZO = 256 * 1024;

/** Lo que va a pesar el .zip, exacto. */
export function pesoZip(entradas: Entrada[]): number {
  const total = entradas.reduce((a, e) => a + 30 + 46 + 2 * Buffer.byteLength(e.nombre) + e.bytes, 22);
  if (total >= TOPE || entradas.length >= 65_535) throw new Error("La copia es demasiado grande para un solo .zip.");
  return total;
}

async function* pedazos(f: FileHandle, desde: number, cuantos: number): AsyncGenerator<Buffer> {
  for (let i = 0; i < cuantos;) {
    const b = Buffer.allocUnsafe(Math.min(PEDAZO, cuantos - i));
    const { bytesRead } = await f.read(b, 0, b.length, desde + i);
    if (!bytesRead) throw new Error("El archivo es más corto de lo esperado.");
    i += bytesRead;
    yield b.subarray(0, bytesRead);
  }
}

/** El .zip, de a pedazos. Si un archivo cambió de tamaño o desapareció, corta con error: nunca entrega una copia a medias como buena. */
export async function* zipFlujo(entradas: Entrada[], fecha = new Date()): AsyncGenerator<Buffer> {
  const hora = (fecha.getHours() << 11) | (fecha.getMinutes() << 5) | (fecha.getSeconds() >> 1);
  const dia = ((fecha.getFullYear() - 1980) << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate();
  const central: Buffer[] = [];
  let offset = 0;
  for (const e of entradas) {
    const n = Buffer.from(e.nombre, "utf8");
    const f = e.ruta ? await open(e.ruta, "r") : null;
    try {
      if (f && (await f.stat()).size !== e.bytes) throw new Error(`${e.nombre} cambió mientras se armaba la copia.`);
      let crc = 0;
      if (f) for await (const b of pedazos(f, 0, e.bytes)) crc = crc32(b, crc);
      else crc = crc32(e.datos!);
      // Lo que comparten el encabezado de cada archivo y el índice del final.
      const comun = Buffer.alloc(26);
      comun.writeUInt16LE(20, 0); comun.writeUInt16LE(0x0800, 2); comun.writeUInt16LE(hora, 6); comun.writeUInt16LE(dia, 8);
      comun.writeUInt32LE(crc, 10); comun.writeUInt32LE(e.bytes, 14); comun.writeUInt32LE(e.bytes, 18); comun.writeUInt16LE(n.length, 22);
      yield Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), comun, n]);
      if (f) yield* pedazos(f, 0, e.bytes);
      else yield e.datos!;
      const resto = Buffer.alloc(14);
      resto.writeUInt32LE(offset, 10);
      central.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), comun, resto, n);
      offset += 30 + n.length + e.bytes;
    } finally {
      await f?.close();
    }
  }
  const indice = Buffer.concat(central);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(entradas.length, 8); fin.writeUInt16LE(entradas.length, 10);
  fin.writeUInt32LE(indice.length, 12); fin.writeUInt32LE(offset, 16);
  yield Buffer.concat([indice, fin]);
}

export interface EnZip { nombre: string; bytes: number; metodo: number; comprimido: number; crc: number; offset: number }

/** Abre un .zip del disco. Acepta también los que el celular o la compu volvieron a comprimir. */
export async function abrirZip(ruta: string): Promise<{ entradas: EnZip[]; extraer: (e: EnZip, destino: string) => Promise<void>; cerrar: () => Promise<void> }> {
  const f = await open(ruta, "r");
  try {
    const { size } = await f.stat();
    const cola = Buffer.alloc(Math.min(size, 65_557));
    await f.read(cola, 0, cola.length, size - cola.length);
    const p = cola.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
    if (p < 0 || p + 22 > cola.length) throw new Error("El archivo .zip está incompleto: la bajada o la subida se cortó.");
    const cantidad = cola.readUInt16LE(p + 10), largo = cola.readUInt32LE(p + 12), desde = cola.readUInt32LE(p + 16);
    if (desde + largo > size || cantidad === 65_535) throw new Error("El archivo .zip está incompleto o dañado.");
    const indice = Buffer.alloc(largo);
    await f.read(indice, 0, largo, desde);
    const entradas: EnZip[] = [];
    for (let i = 0, k = 0; k < cantidad; k++) {
      if (i + 46 > largo || indice.readUInt32LE(i) !== 0x02014b50) throw new Error("El archivo .zip está dañado.");
      const n = indice.readUInt16LE(i + 28);
      entradas.push({ nombre: indice.toString("utf8", i + 46, i + 46 + n), metodo: indice.readUInt16LE(i + 10), crc: indice.readUInt32LE(i + 16), comprimido: indice.readUInt32LE(i + 20), bytes: indice.readUInt32LE(i + 24), offset: indice.readUInt32LE(i + 42) });
      i += 46 + n + indice.readUInt16LE(i + 30) + indice.readUInt16LE(i + 32);
    }
    const extraer = async (e: EnZip, destino: string): Promise<void> => {
      const h = Buffer.alloc(30);
      await f.read(h, 0, 30, e.offset);
      if (h.readUInt32LE(0) !== 0x04034b50 || (e.metodo !== 0 && e.metodo !== 8)) throw new Error(`No se puede leer ${e.nombre} de la copia.`);
      let crc = 0, bytes = 0;
      const control = new Transform({ transform(b: Buffer, _, sigue) {
        crc = crc32(b, crc); bytes += b.length;
        sigue(bytes > e.bytes ? new Error(`${e.nombre} está dañado en la copia.`) : null, b);
      } });
      const origen = Readable.from(pedazos(f, e.offset + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), e.comprimido));
      const salida = createWriteStream(destino, { flags: "w" });
      await (e.metodo === 8 ? pipeline(origen, createInflateRaw(), control, salida) : pipeline(origen, control, salida));
      if (bytes !== e.bytes || crc !== e.crc) throw new Error(`${e.nombre} está dañado en la copia.`);
    };
    return { entradas, extraer, cerrar: () => f.close() };
  } catch (err) {
    await f.close();
    throw err;
  }
}
