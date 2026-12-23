// Material para anuncios, para que un bot (o una persona) arme las campañas sin entrar al panel:
//  - GET /material.json?k=<clave>: todos los avisos publicados con su link medido (?de=an<n>), los textos y las
//    imágenes "Para redes" (posteo 1080×1440 e historia 1080×1920) ya armadas.
//  - GET /material/<n>-posteo.jpg y /material/<n>-historia.jpg: esas imágenes.
// Las imágenes se arman en el navegador (canvas), así que las sube el panel de Felipe solo, en segundo plano
// (ver web/src/panel/prepararMaterial.ts): POST /api/admin/material/<n>, con sesión. Nada público puede subir.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { CLAVE_MATERIAL } from "../shared/config.ts";
import { firmaRedes } from "../shared/firmaRedes.ts";
import type { AvisoPublico } from "../shared/tipos.ts";
import { sitioDe } from "./config.ts";
import * as datos from "./db.ts";
import { DATA_DIR } from "./db.ts";
import { ErrorHttp, json } from "./http.ts";

export const MATERIAL_DIR = join(DATA_DIR, "material");
const MAX_IMAGEN = 1_800_000;
const JPEG = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/;

interface Guardado { firma: string; textoPosteo: string; textoHistoria: string; textoAnuncio?: string; armado: string }

const leerGuardado = (id: number): Guardado | null => {
  try { return JSON.parse(readFileSync(join(MATERIAL_DIR, `${id}.json`), "utf8")) as Guardado; } catch { return null; }
};

/** Los avisos que se pueden promocionar: publicados y vigentes, sin la Feria de usados. */
function avisosParaAnuncios(): AvisoPublico[] {
  return datos.listarPublicos({ rubro: "", pueblo: "", q: "", tipo: "", op: "", max: "", moneda: "ARS", permuta: false, financia: false, orden: "" }, 300, 0).avisos;
}

/** Para el panel: los avisos a promocionar y la firma de las imágenes que ya tiene guardadas cada uno. */
export function estadoMaterial(): { avisos: AvisoPublico[]; firmas: Record<number, string> } {
  const avisos = avisosParaAnuncios();
  const firmas: Record<number, string> = {};
  for (const a of avisos) { const g = leerGuardado(a.id); if (g) firmas[a.id] = g.firma; }
  return { avisos, firmas };
}

const imagen = (dataUrl: unknown): Buffer => {
  const m = typeof dataUrl === "string" ? JPEG.exec(dataUrl) : null;
  const b = m ? Buffer.from(m[1]!, "base64") : null;
  // Tiene que ser un JPEG de verdad y de tamaño razonable.
  if (!b || b.length < 2_000 || b.length > MAX_IMAGEN || b[0] !== 0xff || b[1] !== 0xd8) throw new ErrorHttp(400, "Imagen inválida.");
  return b;
};

/** El panel sube las dos imágenes y los textos de un aviso. */
export function guardarMaterial(id: number, cuerpo: Record<string, unknown>): void {
  const a = datos.obtenerPublico(id);
  if (!a) throw new ErrorHttp(404, "Ese aviso no está publicado.");
  const posteo = imagen(cuerpo.posteo);
  const historia = imagen(cuerpo.historia);
  const texto = (x: unknown) => (typeof x === "string" ? x.slice(0, 1200) : "");
  mkdirSync(MATERIAL_DIR, { recursive: true });
  writeFileSync(join(MATERIAL_DIR, `${id}-posteo.jpg`), posteo);
  writeFileSync(join(MATERIAL_DIR, `${id}-historia.jpg`), historia);
  const g: Guardado = { firma: firmaRedes(a), textoPosteo: texto(cuerpo.textoPosteo), textoHistoria: texto(cuerpo.textoHistoria), textoAnuncio: texto(cuerpo.textoAnuncio), armado: new Date().toISOString() };
  writeFileSync(join(MATERIAL_DIR, `${id}.json`), JSON.stringify(g));
}

/** Borra el material de avisos que ya no están publicados (vendidos, vencidos, borrados). */
export function limpiarMaterial(): void {
  if (!existsSync(MATERIAL_DIR)) return;
  const vivos = new Set(avisosParaAnuncios().map((a) => String(a.id)));
  for (const f of readdirSync(MATERIAL_DIR)) {
    const id = /^(\d+)[-.]/.exec(f)?.[1];
    if (id && !vivos.has(id)) rmSync(join(MATERIAL_DIR, f), { force: true });
  }
}

/** GET /material.json?k=…: lo que necesita quien arma los anuncios, en un solo pedido. */
/** Para comparar nombres sin importar mayúsculas, tildes ni espacios: "Di Giovanni" = "DIGIOVANNI". */
const plano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** ¿El aviso es de ese negocio o persona? Mira quién publica y, por las dudas, el título y la descripción. */
export const esDe = (a: AvisoPublico, quien: string): boolean => {
  const q = plano(quien);
  return !q || [a.publica, a.anunciante, a.titulo, a.descripcion].some((x) => plano(x ?? "").includes(q));
};

/** Devuelve false si la clave no es la correcta (y sigue como una dirección que no existe).
 *  Con &publica=<nombre> trae solo los avisos de ese negocio (ej. &publica=di giovanni). */
export function feedMaterial(req: IncomingMessage, res: ServerResponse, clave: string, publica = ""): boolean {
  if (clave !== CLAVE_MATERIAL) return false;
  const sitio = sitioDe(req);
  const avisos = avisosParaAnuncios().filter((a) => esDe(a, publica.slice(0, 60))).map((a) => {
    const g = leerGuardado(a.id);
    const alDia = !!g && g.firma === firmaRedes(a);
    const v = g ? `?v=${g.firma}` : "";
    return {
      id: a.id,
      titulo: a.titulo,
      rubro: a.rubro,
      tipo: a.tipo,
      operacion: a.operacion,
      precio: a.precio,
      moneda: a.moneda,
      pueblo: a.pueblo,
      reservado: a.reservado,
      fotos: a.fotos.length,
      publica: a.publica,
      publicado: a.publicadoEn,
      // El link que va en el anuncio: abre la ficha y queda medido como «Anuncio <n>».
      link: `${sitio}/a/${a.id}?de=an${a.id}`,
      imagenPosteo: alDia ? `${sitio}/material/${a.id}-posteo.jpg${v}` : null,
      imagenHistoria: alDia ? `${sitio}/material/${a.id}-historia.jpg${v}` : null,
      // Para el anuncio pago (lleva su propio botón). textoPosteo es para publicar gratis en Instagram.
      textoAnuncio: alDia ? g.textoAnuncio || null : null,
      textoPosteo: alDia ? g.textoPosteo : null,
      textoHistoria: alDia ? g.textoHistoria : null,
    };
  });
  json(res, 200, {
    sitio,
    generado: new Date().toISOString(),
    ...(publica ? { filtro: `Solo avisos de: ${publica.slice(0, 60)}` } : {}),
    reglas: "Usar solo imagenPosteo/imagenHistoria (nunca capturas ni fotos sueltas). Cada anuncio lleva a UN aviso con su link. Si imagenPosteo es null, ese aviso todavía no tiene imágenes: no se promociona. En anuncios pagos usar textoAnuncio (textoPosteo es para publicaciones comunes). No promocionar avisos con reservado = true.",
    avisos,
  });
  return true;
}
