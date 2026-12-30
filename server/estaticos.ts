// La web armada (web/dist), las fotos, robots.txt, la 404 y la página para compartir avisos (/a/:id).
import type { IncomingMessage, ServerResponse } from "node:http";
import { MATERIAL_DIR, feedMaterial } from "./material.ts";
import { pipeline } from "node:stream";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { anotarError } from "./actividad.ts";
import { INDEXAR, INDEXNOW_CLAVE, WEB_DIR, sitioDe } from "./config.ts";
import { FOTOS_DIR } from "./db.ts";
import { comprimir, enviar } from "./http.ts";
import { contar, paginaAviso, paginaCategoria, paginaInicio, paginaSobre, sitemap } from "./paginas.ts";
import { marcaDeEntrada } from "../shared/texto.ts";
import { servirMini } from "./mini.ts";
import { paginaGuias } from "./guias.ts";
import { paginaListaTexto } from "./listaTexto.ts";

const TIPOS_MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff": "font/woff", ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8", ".json": "application/json", ".ico": "image/x-icon",
};
/** Lo que se comprime (las fotos ya vienen comprimidas). */
const TEXTO = new Set([".js", ".css", ".html", ".svg", ".json", ".txt"]);
/** Versiones comprimidas de cada archivo de la web: se hacen una vez (275 KB de código pasan a ~90 KB). */
const comprimidos = new Map<string, { crudo: Buffer; br?: Buffer; gzip?: Buffer }>();

/** Archivo dentro de una carpeta, sin permitir salir de ella. false si no existe. */
function servirArchivo(res: ServerResponse, raiz: string, ruta: string, cache: string): boolean {
  let limpia: string;
  try {
    limpia = decodeURIComponent(ruta);
  } catch {
    return false;
  }
  if (limpia.includes("\0")) return false;
  const destino = resolve(raiz, "." + limpia);
  if (!destino.startsWith(raiz + sep) && destino !== raiz) return false;
  if (!existsSync(destino)) return false;
  const info = statSync(destino);
  if (!info.isFile()) return false;
  const ext = extname(destino).toLowerCase();
  const cabeceras = { "Content-Type": TIPOS_MIME[ext] ?? "application/octet-stream", "Cache-Control": cache };
  if (TEXTO.has(ext) && info.size < 5_000_000) {
    const clave = `${destino}:${info.mtimeMs}`;
    const entrada = comprimidos.get(clave) ?? { crudo: readFileSync(destino) };
    comprimidos.set(clave, entrada);
    enviar(res, 200, cabeceras, entrada.crudo, (como) => (entrada[como] ??= comprimir(entrada.crudo, como)));
    return true;
  }
  res.writeHead(200, { ...cabeceras, "Content-Length": String(info.size) });
  // pipeline cierra el archivo aunque el visitante corte la bajada, y si la lectura falla no apaga el servidor.
  if (res.req?.method === "HEAD") res.end();
  else pipeline(createReadStream(destino), res, () => {});
  return true;
}

/** Todo lo que no es /api: devuelve siempre una respuesta (la 404 con diseño si no existe). */
export async function servirSitio(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const ruta = url.pathname;
  if (ruta === "/robots.txt") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(INDEXAR ? `User-agent: *\nDisallow: /api/\nSitemap: ${sitioDe(req)}/sitemap.xml\n` : "User-agent: *\nDisallow: /\n");
    return;
  }
  if (ruta === "/sitemap.xml" && INDEXAR) {
    res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" });
    res.end(sitemap(sitioDe(req)));
    return;
  }
  if (INDEXNOW_CLAVE && ruta === `/${INDEXNOW_CLAVE}.txt`) {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(INDEXNOW_CLAVE);
    return;
  }
  // Safari, WhatsApp y muchos navegadores piden estos íconos en la raíz aunque la página diga dónde están:
  // se sirven los que ya tenemos (antes daban 404 en cada visita).
  const icono = ruta === "/favicon.ico" ? "/assets/img/favicon-32.png" : /^\/apple-touch-icon(-precomposed)?(-\d+x\d+)?\.png$/.test(ruta) ? "/assets/img/apple-touch-icon.png" : "";
  if (icono && servirArchivo(res, WEB_DIR, icono, "public, max-age=86400")) return;
  if (ruta === "/avisos" || ruta === "/avisos/") { contar(req, marcaDeEntrada(url.searchParams), "avisos"); return paginaListaTexto(req, res); }
  if (ruta === "/sobre" || ruta === "/sobre/") return paginaSobre(req, res, marcaDeEntrada(url.searchParams));
  const compartir = /^\/a\/(\d{1,9})\/?$/.exec(ruta);
  if (compartir) return paginaAviso(req, res, Number(compartir[1]));
  if (paginaGuias(req, res, ruta, marcaDeEntrada(url.searchParams))) return;
  if (paginaCategoria(req, res, ruta, marcaDeEntrada(url.searchParams))) return;
  if (ruta === "/material.json" && feedMaterial(req, res, url.searchParams.get("k") ?? "", url.searchParams.get("publica") ?? "")) return;
  if (/^\/material\/\d{1,9}-(posteo|historia)\.jpg$/.test(ruta) && servirArchivo(res, MATERIAL_DIR, ruta.slice("/material".length), "public, max-age=300")) return;
  if (ruta.startsWith("/fotos/") && url.searchParams.has("og") && await servirMini(res, ruta.slice("/fotos/".length), "og")) return;
  if (ruta.startsWith("/fotos/") && url.searchParams.has("w") && await servirMini(res, ruta.slice("/fotos/".length), Number(url.searchParams.get("w")))) return;
  if (ruta.startsWith("/fotos/") && servirArchivo(res, FOTOS_DIR, ruta.slice("/fotos".length), "public, max-age=31536000, immutable")) return;
  if (ruta === "/" || ruta === "/index.html") {
    return paginaInicio(req, res);
  } else if (servirArchivo(res, WEB_DIR, ruta, ruta.startsWith("/assets/partes/") || url.searchParams.has("v") ? "public, max-age=31536000, immutable" : ruta.startsWith("/assets/") ? "public, max-age=86400" : "no-cache")) return;
  anotarError(res, "No existe esa dirección");
  const pagina = join(WEB_DIR, "404.html");
  enviar(res, 404, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }, existsSync(pagina) ? readFileSync(pagina) : Buffer.from("No encontrado"));
}
