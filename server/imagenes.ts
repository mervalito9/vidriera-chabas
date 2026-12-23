// Guarda las fotos que llegan como data URL. Se controla el tipo real por los primeros bytes,
// no por lo que dice el navegador, y se guardan con un nombre al azar.
import { randomBytes } from "node:crypto";
import { writeFileSync, rmSync } from "node:fs";
import { join, basename } from "node:path";
import { LIMITES } from "../shared/config.ts";
import { FOTOS_DIR } from "./db.ts";
import { ErrorHttp } from "./http.ts";
import { borrarMinis } from "./mini.ts";

function tipoReal(b: Buffer): "jpg" | "png" | "webp" | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

/** Para qué lado va la foto según su Exif (1 a 8; 1 = derecha). */
function orientacion(exif: Buffer): number {
  try {
    if (exif.toString("latin1", 4, 10) !== "Exif\0\0") return 1;
    const t = exif.subarray(10), le = t.toString("latin1", 0, 2) === "II";
    const u16 = (o: number) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), u32 = (o: number) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
    const ifd = u32(4), n = u16(ifd);
    for (let k = 0; k < n; k++) { const o = ifd + 2 + k * 12; if (u16(o) === 0x0112) { const v = u16(o + 8); return v >= 1 && v <= 8 ? v : 1; } }
  } catch { /* Exif roto: se toma como derecha */ }
  return 1;
}
/** Un Exif nuevo que solo dice para qué lado va la foto. */
const soloOrientacion = (v: number): Buffer => Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from("Exif\0\0", "latin1"), 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, v, 0, 0, 0, 0, 0, 0]);

/** JPEG sin metadatos (Exif con el GPS, XMP, comentarios). Deja el color (APP2), para qué lado va y la imagen. null si está roto. */
export function sinMetadatosJpeg(b: Buffer): Buffer | null {
  const partes: Buffer[] = [b.subarray(0, 2)];
  let i = 2, lado = 1;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const m = b[i + 1]!;
    if (m === 0xda) { if (lado > 1) partes.splice(1, 0, soloOrientacion(lado)); partes.push(b.subarray(i)); return Buffer.concat(partes); }
    const largo = 2 + b.readUInt16BE(i + 2);
    if (largo < 4 || i + largo > b.length) return null;
    const descartar = m === 0xfe || (m >= 0xe1 && m <= 0xef && m !== 0xe2 && m !== 0xee);
    if (m === 0xe1 && lado === 1) lado = orientacion(b.subarray(i, i + largo));
    if (!descartar) partes.push(b.subarray(i, i + largo));
    i += largo;
  }
  return null;
}

/** Guarda las fotos y devuelve los nombres de archivo. Si una falla, borra las ya guardadas. */
export function guardarFotos(dataUrls: string[]): string[] {
  const guardadas: string[] = [];
  try {
    for (const url of dataUrls.slice(0, LIMITES.fotos)) {
      const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(url);
      if (!m || !m[2]) throw new ErrorHttp(400, "Una de las fotos no es válida.", [{ campo: "fotos", msg: "Usá fotos JPG, PNG o WebP." }]);
      let b: Buffer = Buffer.from(m[2], "base64");
      if (b.length > LIMITES.fotoBytes) throw new ErrorHttp(413, "Una de las fotos es demasiado pesada.", [{ campo: "fotos", msg: "Una foto es demasiado pesada." }]);
      const ext = tipoReal(b);
      if (!ext) throw new ErrorHttp(400, "Una de las fotos no es válida.", [{ campo: "fotos", msg: "Usá fotos JPG, PNG o WebP." }]);
      if (ext === "jpg") {
        const limpia = sinMetadatosJpeg(b);
        if (!limpia) throw new ErrorHttp(400, "Una de las fotos no es válida.", [{ campo: "fotos", msg: "Una foto está dañada." }]);
        b = limpia;
      }
      const nombre = `${randomBytes(12).toString("hex")}.${ext}`;
      writeFileSync(join(FOTOS_DIR, nombre), b, { flag: "wx" });
      guardadas.push(nombre);
    }
    return guardadas;
  } catch (err) {
    borrarFotos(guardadas);
    throw err;
  }
}

export function borrarFotos(nombres: string[]): void {
  for (const n of nombres) rmSync(join(FOTOS_DIR, basename(n)), { force: true });
  borrarMinis(nombres);
}
