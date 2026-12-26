// /guias y /guias/:guia: las guías de shared/guias.ts, armadas en el servidor con el mismo encabezado y estilo que las categorías.
// Sin la app: la lista se puede tildar igual, y assets/guias.js (un archivo chico) recuerda los tildes y arma el mensaje de WhatsApp.
import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CATEGORIAS } from "../shared/categorias.ts";
import { GUIAS_PUBLICAS, GUIAS, guiaDe, type Guia, type Lista, type Seccion } from "../shared/guias.ts";
import { WA_NUMERO } from "../shared/config.ts";
import { slug } from "../shared/texto.ts";
import { linkWA } from "../shared/whatsapp.ts";
import { WEB_DIR, sitioDe } from "./config.ts";
import * as datos from "./db.ts";
import { bloque, CABEZAL, contar, esc, mandar, MENU, migas, tarjeta, vigentes } from "./paginas.ts";

const MESES = 6;
const fecha = (iso: string): string => new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** ¿Pasó mucho desde la última revisión? La página lo dice sola: nadie tiene que acordarse. */
export const esVieja = (iso: string, hoy = new Date()): boolean => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + MESES); return hoy > d; };

/** Direcciones de los dos archivos propios, con su huella (si cambian, los celulares bajan el nuevo). */
const huellas = new Map<string, string>();
function propio(archivo: string): string {
  let h = huellas.get(archivo);
  if (!h) huellas.set(archivo, h = createHash("sha256").update(readFileSync(join(WEB_DIR, "assets", archivo))).digest("hex").slice(0, 10));
  return `/assets/${archivo}?v=${h}`;
}

/** **negrita**, [n] y [texto](dirección) → HTML. Todo lo demás se escapa. */
export function marcas(t: string): string {
  return esc(t)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+(?:\([^\s)]*\)[^\s)]*)?)\)/g, `<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>`)
    .replace(/ ?\[(\d{1,2})\]/g, `<sup><a href="#fuente-$1" aria-label="Fuente $1">$1</a></sup>`);
}

const seccion = (s: Seccion): string => {
  const li = s.items?.map((i) => `<li>${marcas(i)}</li>`).join("") ?? "";
  return `<section><h2>${esc(s.titulo)}</h2>${s.parrafos?.map((p) => `<p>${marcas(p)}</p>`).join("") ?? ""}${li ? (s.pasos ? `<ol class="g-pasos">${li}</ol>` : `<ul>${li}</ul>`) : ""}</section>`;
};

/** El mensaje completo, para quien no tiene JavaScript o todavía no tildó nada. */
export const mensajeLista = (l: Lista, url: string): string => [`*${l.mensaje}*`, ...l.grupos.map((g) => [``, `*${g.nombre}*`, ...g.items.map((i) => `▫️ ${i}`)].join("\n")), "", url].join("\n");

function lista(g: Guia, l: Lista, url: string): string {
  const n = l.grupos.reduce((t, x) => t + x.items.length, 0);
  return `<section class="g-lista" data-guia="${g.ruta}" data-mensaje="${esc(l.mensaje)}" data-url="${esc(url)}" aria-labelledby="lista-t"><div class="g-lista-h"><h2 id="lista-t">${esc(l.titulo)}</h2><p class="g-cuenta" aria-live="polite">${n} cosas</p></div>
${l.grupos.map((x) => `<fieldset><legend>${esc(x.nombre)}</legend>${x.items.map((i) => `<label><input type="checkbox" autocomplete="off"><span>${esc(i)}</span></label>`).join("")}</fieldset>`).join("")}
<p class="botones"><a class="btn btn-wa" href="https://wa.me/?text=${esc(encodeURIComponent(mensajeLista(l, url)))}" target="_blank" rel="noopener noreferrer">Mandar por WhatsApp</a><button type="button" class="btn btn-line g-borrar" hidden>Borrar los tildes</button></p></section>`;
}

/** Al pie: avisos de verdad del mismo tema. Si no hay, lo que la gente está buscando. */
function relacionados(g: Guia): string {
  const cats = CATEGORIAS.filter((c) => g.categorias.includes(c.ruta)), todos = vigentes().filter((a) => cats.some((c) => c.ok(a))), av = todos.slice(0, 3);
  const pedidos = datos.listarSeBuscan().filter((b) => b.rubro === g.publicar.rubro && g.pedidos.test(`${b.titulo} ${b.detalle}`)).slice(0, 5);
  // Cada categoría y cada pueblo que hoy tienen algo.
  const links = cats.map((c) => { const z = todos.filter(c.ok); return z.length ? `<li><a href="/${c.ruta}">${esc(c.nombre)}</a>: ${[...new Set(z.map((a) => a.pueblo))].map((p) => `<a href="/${c.ruta}/${slug(p)}">${esc(p)}</a>`).join(", ")}</li>` : ""; }).join("");
  const publicar = `<a class="btn ${av.length ? "btn-line" : "btn-main"}" href="/#publicar--${g.publicar.rubro}">${esc(g.publicar.pregunta)} Publicalo</a>`;
  const pedir = `<a class="btn ${av.length ? "btn-main" : "btn-line"}" href="/#busco">Decime qué buscás</a>`;
  if (av.length) return `<section class="g-rel"><h2>En Vidriera ahora</h2><div class="pb-grid pb-lista">${av.map((a, i) => tarjeta(a, i + 1)).join("")}</div><ul>${links}</ul><p>¿No está lo que buscás? Dejá tu pedido y te aviso por WhatsApp cuando aparezca.</p><p class="botones">${pedir}${publicar}</p></section>`;
  const nada = g.categorias.includes("alquileres") ? "Hoy no hay alquileres publicados." : "Hoy no hay avisos de esto.";
  return `<section class="g-rel"><h2>${pedidos.length ? "Se busca en la zona" : "En Vidriera ahora"}</h2><p>${nada}${pedidos.length ? " Esto es lo que está buscando la gente:" : ""}</p>${pedidos.length ? `<ul class="g-pedidos">${pedidos.map((b) => `<li><b>${esc(b.titulo)}</b>${b.detalle ? `<span>${esc(b.detalle)}</span>` : ""}</li>`).join("")}</ul><p><a href="/#se-buscan">Ver todos los pedidos</a></p>` : ""}<p>Si también estás buscando, dejá tu pedido y te aviso por WhatsApp cuando aparezca.</p><p class="botones">${publicar}${pedir}</p></section>`;
}

const PIE = `<p class="g-pie"><a href="/guias">Todas las guías</a> · <a href="/avisos">Todos los avisos</a> · <a href="/">Ir a la portada</a></p>`;
const cabeza = (): string => `<link rel="stylesheet" href="${propio("guias.css")}">`;
const items = (l: readonly Guia[]): string => `<ul class="g-indice">${l.map((g) => `<li><a href="/guias/${g.ruta}"><b>${esc(g.titulo)}</b><span>${esc(g.corta)}</span></a></li>`).join("")}</ul>`;

function indice(res: ServerResponse, sitio: string): void {
  mandar(res, sitio, {
    titulo: "Guías para comprar, vender y alquilar | Vidriera Chabás", canonica: `${sitio}/guias`, sinApp: true, indexar: GUIAS_PUBLICAS, cache: "public, max-age=300",
    desc: "Guías cortas con fuentes oficiales: transferir un auto en Santa Fe, qué mirar antes de alquilar, qué papeles pedir al comprar una moto o un auto usado.",
    cabeza: cabeza() + bloque("application/ld+json", "", migas(sitio, [["Inicio", "/"], ["Guías", "/guias"]])),
    cuerpo: `<div>${CABEZAL}${MENU}</header><main id="contenido" class="portada-b pagina-cat guia"><div class="wrap"><nav class="crumbs" aria-label="Estás en"><a href="/">Inicio</a> › <span>Guías</span></nav>
<h1>Guías para no llevarte sorpresas</h1><p>Cortas, para leer antes de comprar, vender o alquilar. Los datos legales y los trámites llevan el link a su fuente oficial.</p>${items(GUIAS)}<p class="g-pie"><a href="/avisos">Todos los avisos</a> · <a href="/">Ir a la portada</a></p></div></main></div>`,
  });
}

/** Devuelve false si la ruta no es una guía (sigue el camino normal: 404). */
export function paginaGuias(req: IncomingMessage, res: ServerResponse, ruta: string, de = "", hoy = new Date()): boolean {
  const m = /^\/guias(?:\/([a-z-]+))?(\/?)$/.exec(ruta), g = m?.[1] ? guiaDe(m[1]) : undefined;
  if (!m || (m[1] && !g)) return false;
  if (m[2]) { res.writeHead(301, { Location: ruta.slice(0, -1) }); res.end(); return true; }
  const sitio = sitioDe(req);
  contar(req, de, sitio);
  if (!g) { indice(res, sitio); return true; }
  const url = `${sitio}/guias/${g.ruta}`;
  const autor = { "@type": "Organization", name: "Vidriera Chabás", url: `${sitio}/` };
  mandar(res, sitio, {
    titulo: `${g.seo}`, desc: g.desc, canonica: url, sinApp: true, indexar: GUIAS_PUBLICAS, cache: "public, max-age=300",
    cabeza: `${cabeza()}${g.lista ? `<script defer src="${propio("guias.js")}"></script>` : ""}`
      + bloque("application/ld+json", "", migas(sitio, [["Inicio", "/"], ["Guías", "/guias"], [g.titulo, `/guias/${g.ruta}`]]))
      + bloque("application/ld+json", "", { "@context": "https://schema.org", "@type": "Article", headline: g.titulo, description: g.desc, inLanguage: "es-AR", dateModified: g.revisada, mainEntityOfPage: url, image: `${sitio}/assets/img/og-vidriera-chabas.png`, author: autor, publisher: autor, citation: g.fuentes.map((f) => f.url) }),
    cuerpo: `<div>${CABEZAL}${MENU}</header><main id="contenido" class="portada-b pagina-cat guia"><div class="wrap"><nav class="crumbs" aria-label="Estás en"><a href="/">Inicio</a> › <a href="/guias">Guías</a> › <span>${esc(g.titulo)}</span></nav>
<article class="g-texto"><h1>${esc(g.titulo)}</h1>
<p class="small">Por <a href="/#como-funciona">Vidriera Chabás</a>. Fuentes controladas el <time datetime="${g.revisada}">${fecha(g.revisada)}</time> <a class="g-pasar" href="https://wa.me/?text=${encodeURIComponent(`${g.titulo}\n${url}`)}" target="_blank" rel="noopener noreferrer">Pasar por WhatsApp</a></p>
${esVieja(g.revisada, hoy) ? `<p class="g-vieja"><b>Esta guía tiene más de ${MESES} meses.</b> Las reglas pueden haber cambiado: confirmá en los links de abajo.</p>` : ""}
<p class="g-clave">${marcas(g.clave)}</p>
${g.lista ? lista(g, g.lista, url) : ""}
${g.secciones.map(seccion).join("\n")}
<section class="g-fuentes"><h2>Fuentes</h2><ol>${g.fuentes.map((f, i) => `<li id="fuente-${i + 1}"><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.nombre)}</a><span>${esc(f.que)}</span></li>`).join("")}</ol>
<p class="small">Esto es información general, no asesoramiento legal. Cada caso tiene lo suyo: antes de firmar o pagar, consultá en el organismo o con un profesional. ¿Viste algo que cambió? <a href="${esc(linkWA(WA_NUMERO, `Hola Felipe! En la guía «${g.titulo}» hay algo para corregir: `))}" target="_blank" rel="noopener noreferrer">Avisame</a> y lo corrijo.</p></section></article>
${relacionados(g)}
<section><h2>Seguí con</h2>${items(g.siguientes.map(guiaDe).filter((x): x is Guia => !!x))}</section>${PIE}</div></main></div>`,
  });
  return true;
}
