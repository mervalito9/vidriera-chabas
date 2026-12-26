// Lo que ven Google, WhatsApp y el celular antes de que cargue el JavaScript: el mismo index.html de la web, ya con el
// contenido adentro (título, texto, foto, datos estructurados). Después React lo toma y sigue todo como siempre.
// Es la misma respuesta para todos (personas y robots): no hay una página "para Google" distinta.
import type { IncomingMessage, ServerResponse } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CATEGORIAS, categoriaDeAviso, tituloAviso, type Categoria } from "../shared/categorias.ts";
import { PUEBLOS, RUBROS, USADOS_PUBLICO } from "../shared/config.ts";
import { GUIAS } from "../shared/guias.ts";
import { fmtNum, limpiarMarca, slug } from "../shared/texto.ts";
import type { AvisoPublico, ListaAvisos } from "../shared/tipos.ts";
import { datosVisibles, sufijoPrecio } from "../shared/vacaciones.ts";
import { WEB_DIR, sitioDe } from "./config.ts";
import * as datos from "./db.ts";
import { esAdmin } from "./auth.ts";
import { esRobot, registrarPagina } from "./estad.ts";
import { enviar } from "./http.ts";

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
/** JSON dentro de un <script>: sin "<" no se puede cerrar la etiqueta desde un título. */
const jsonSeguro = (x: unknown): string => JSON.stringify(x).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ");
const bloque = (tipo: string, id: string, x: unknown): string => `<script type="${tipo}"${id ? ` id="${id}"` : ""}>${jsonSeguro(x)}</script>`;
const cortar = (s: string, n: number): string => { const t = s.replace(/\s+/g, " ").trim(); return t.length <= n ? t : `${t.slice(0, n - 1).replace(/\s+\S*$/, "")}…`; };
const mini = (f: string, w: number): string => (f.startsWith("/fotos/") ? `${f}?w=${w}` : f);
const SIN_FILTROS = { rubro: "", pueblo: "", q: "", tipo: "", op: "", max: "", moneda: "USD", permuta: false, financia: false, orden: "" } as const;
const lista = (limite: number): ListaAvisos => datos.listarPublicos({ ...SIN_FILTROS }, limite, 0);
const vigentes = (): AvisoPublico[] => { const l = lista(5000); return l.soloEjemplos ? [] : l.avisos; };

export function precioTexto(a: AvisoPublico): string {
  if (a.precio === null || a.precio <= 0) return "Consultar precio";
  return `${a.moneda === "ARS" ? "$" : "USD"} ${fmtNum(a.precio)}`;
}

let base: { mtime: number; html: string } | null = null;
/** index.html con las direcciones desde la raíz (la página puede estar en /a/12). */
function indice(): string {
  const f = join(WEB_DIR, "index.html"), mtime = statSync(f).mtimeMs;
  if (base?.mtime !== mtime) base = { mtime, html: readFileSync(f, "utf8").replace(/(href|src)="assets\//g, '$1="/assets/') };
  return base.html;
}

interface Pagina { titulo: string; desc: string; canonica: string; imagen?: string; cabeza?: string; cuerpo: string; indexar?: boolean; estado?: number; cache?: string; datosWeb?: unknown; /** Página que no necesita la app (categorías): sin JavaScript, solo HTML y estilos. */ sinApp?: boolean }
function mandar(res: ServerResponse, sitio: string, p: Pagina): void {
  const imagen = p.imagen ?? `${sitio}/assets/img/og-vidriera-chabas.png`;
  const cabeza = [
    p.indexar === false ? `<meta name="robots" content="noindex,follow">` : "",
    `<meta name="twitter:card" content="summary_large_image">`, p.cabeza ?? "",
    p.datosWeb ? bloque("application/json", "datos-web", p.datosWeb) : "",
  ].join("");
  const poner = (h: string, re: RegExp, v: string): string => h.replace(re, () => v);
  let h = indice();
  h = poner(h, /<title>[^<]*<\/title>/, `<title>${esc(p.titulo)}</title>`);
  h = poner(h, /<link rel="canonical"[^>]*>/, p.estado && p.estado >= 400 ? "" : `<link rel="canonical" href="${esc(p.canonica)}">`);
  h = poner(h, /<meta name="description"[^>]*>/, `<meta name="description" content="${esc(p.desc)}">`);
  h = poner(h, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(p.titulo)}"><meta property="og:url" content="${esc(p.canonica)}">`);
  h = poner(h, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(p.desc)}">`);
  h = poner(h, /<meta property="og:image"[^>]*>/, `<meta property="og:image" content="${esc(imagen)}">`);
  if (p.imagen) h = h.replace(/<meta property="og:image:(width|height)"[^>]*>\n?/g, "");
  h = poner(h, /<link rel="stylesheet"/, `${cabeza}<link rel="stylesheet"`);
  h = poner(h, /<div id="root"><\/div>/, `<div id="root">${p.cuerpo}</div>`);
  if (p.sinApp) h = h.replace(/<script type="module"[^>]*><\/script>\n?|<link rel="modulepreload"[^>]*>\n?|<noscript>.*?<\/noscript>\n?/g, "");
  // Las clases que antes agregaba el JavaScript van puestas de entrada: así la página no "salta" al cargar.
  h = poner(h, /<html lang="es-AR">/, `<html lang="es-AR" class="mejoras portada-nueva portada-feed con-portada-b">`);
  enviar(res, p.estado ?? 200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": p.cache ?? "no-cache" }, Buffer.from(h));
}

const CABEZAL = `<header class="top"><div class="wrap"><a class="logo" href="/"><img alt="Vidriera Chabás, ir al inicio" width="188" height="40" src="/assets/img/logo-horizontal-claro.svg"><span class="firma">por Felipe Sancho</span></a><nav class="nav" aria-label="Principal"><a href="/#inmuebles">Inmuebles</a><a href="/#vehiculos">Vehículos</a><a href="/#vacaciones">Vacaciones</a><a href="/#se-buscan">Se busca</a><a href="/#como-funciona">Cómo funciona</a></nav><span class="spacer"></span><a class="btn btn-main" href="/#publicar">Publicar gratis</a>`;
const MENU = `<a class="menu-btn" href="/avisos" aria-label="Menú"><span class="menu-rayas" aria-hidden="true"><span></span><span></span><span></span></span><span class="menu-etq">Menú</span></a></div>`;
const SUBNAV = `<nav class="subnav wrap" aria-label="Accesos rápidos"><a href="/">Inicio</a><a href="/#buscar">Buscar</a><a href="/#se-buscan">Se busca</a><a href="/#publicar">Publicar gratis</a></nav>`;

// ---------- Datos estructurados ----------
const migas = (sitio: string, pasos: [string, string][]) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: pasos.map(([name, ruta], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${sitio}${ruta}` })) });

function datosAviso(a: AvisoPublico, sitio: string): object | null {
  const url = `${sitio}/a/${a.id}`;
  const image = a.fotos.slice(0, 6).map((f) => sitio + f);
  const donde = { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: a.pueblo, ...(a.rubro === "vacaciones" ? {} : { addressRegion: "Santa Fe" }), addressCountry: "AR" } };
  // Sin precio no hay oferta válida para Google: mejor no declarar nada que declarar mal.
  const offers = a.precio ? { "@type": "Offer", url, price: a.precio, priceCurrency: a.moneda, availability: `https://schema.org/${a.reservado ? "LimitedAvailability" : "InStock"}`, priceValidUntil: a.venceEn.slice(0, 10), availableAtOrFrom: donde } : null;
  const comun = { name: a.titulo, description: cortar(a.descripcion || `${a.tipo} en ${a.pueblo}`, 500), url, ...(image.length ? { image } : {}) };
  if (a.rubro === "vehiculos" || a.rubro === "agro") {
    if (!offers) return null;
    const todo = [a.titulo, ...a.datos].join(" · ");
    const anio = /\b(19[4-9]\d|20[0-4]\d)\b/.exec(todo)?.[0];
    const km = /(\d{1,3}(?:\.\d{3})+|\d+)\s?km\b/i.exec(todo)?.[1]?.replace(/\./g, "");
    const tipo = slug(a.tipo) === "moto" ? "Motorcycle" : a.rubro === "vehiculos" ? "Car" : "Vehicle";
    return { "@context": "https://schema.org", "@type": ["Product", tipo], ...comun, sku: String(a.id), itemCondition: "https://schema.org/UsedCondition", ...(anio ? { vehicleModelDate: anio } : {}), ...(km ? { mileageFromOdometer: { "@type": "QuantitativeValue", value: Number(km), unitCode: "KMT" } } : {}), offers: { ...offers, itemCondition: "https://schema.org/UsedCondition" } };
  }
  return { "@context": "https://schema.org", "@type": "RealEstateListing", ...comun, datePosted: a.publicadoEn.slice(0, 10), contentLocation: donde, ...(offers ? { offers: { ...offers, businessFunction: a.operacion === "alquiler" ? "http://purl.org/goodrelations/v1#LeaseOut" : "http://purl.org/goodrelations/v1#Sell" } } : {}) };
}

// ---------- /a/:id ----------
/** `liviana`: sin la foto (la pone React después), para no competirle a la foto grande y al JavaScript. */
function tarjetaMini(a: AvisoPublico, liviana = false): string {
  return `<a class="pb-feria-item" href="/a/${a.id}">${liviana ? `<div class="sin-foto"></div>` : a.fotos[0] ? `<img src="${esc(mini(a.fotos[0], 400))}" alt="" width="120" height="120" loading="lazy" decoding="async">` : `<div class="sin-foto">Sin foto</div>`}<b>${esc(precioTexto(a))}</b><span>${esc(a.titulo)}</span></a>`;
}

export function paginaAviso(req: IncomingMessage, res: ServerResponse, id: number): void {
  const sitio = sitioDe(req), a = datos.obtenerPublico(id);
  if (!a) return avisoQueNoEsta(res, sitio, id);
  const cat = categoriaDeAviso(a);
  const suf = sufijoPrecio(a), op = a.rubro === "vacaciones" ? "Alquiler temporario" : a.operacion === "alquiler" ? "Alquiler" : "Venta";
  // El pueblo y el precio en el título: es lo que la gente escribe y lo que hace tocar el resultado.
  const titulo = tituloAviso(a, precioTexto(a));
  const desc = cortar([`${op} · ${a.tipo} en ${a.pueblo}`, `${precioTexto(a)}${suf ? ` ${suf}` : ""}`, ...datosVisibles(a).slice(0, 4), a.permuta && "acepta permuta", a.financia && "financia", a.descripcion].filter(Boolean).join(" · "), 158);
  const foto = a.fotos[0], url = `${sitio}/a/${a.id}`;
  const pasos: [string, string][] = [["Inicio", "/"], ...(cat ? [[cat.nombre, `/${cat.ruta}`], [`${cat.nombre} en ${a.pueblo}`, `/${cat.ruta}/${slug(a.pueblo)}`]] as [string, string][] : []), [a.titulo, `/a/${a.id}`]];
  const ld = datosAviso(a, sitio);
  const parecidos = cat ? vigentes().filter((x) => x.id !== a.id && cat.ok(x)).slice(0, 6) : [];
  mandar(res, sitio, {
    titulo, desc, canonica: url, indexar: !a.ejemplo && (a.rubro !== "usados" || USADOS_PUBLICO), imagen: foto ? `${sitio}${foto}` : undefined, datosWeb: { aviso: a },
    cabeza: `${foto ? `<link rel="preload" as="image" fetchpriority="high" href="${esc(mini(foto, 800))}" imagesrcset="${esc(mini(foto, 800))} 800w, ${esc(mini(foto, 1200))} 1200w" imagesizes="(max-width: 640px) 260px, 640px">` : ""}${ld ? bloque("application/ld+json", "", ld) : ""}${bloque("application/ld+json", "", migas(sitio, pasos))}`,
    cuerpo: `<div>${CABEZAL}${MENU}${SUBNAV}</header><main id="contenido"><div class="wrap volver-row"><a class="volver" href="/">← Volver</a></div><div><div class="wrap">
<nav class="crumbs" aria-label="Estás en"><a href="/">Inicio</a> › ${cat ? `<a href="/${cat.ruta}/${slug(a.pueblo)}">${esc(cat.nombre)} en ${esc(a.pueblo)}</a>` : esc(RUBROS[a.rubro].nombre)} › <span>${esc(a.tipo)}</span></nav>
<div class="aviso-grid"><div class="galeria"><div class="foto-main">${foto ? `<div class="foto-abrir"><img sizes="(max-width: 640px) 260px, 640px" fetchpriority="high" alt="Foto 1 de ${a.fotos.length}: ${esc(a.titulo)}" srcset="${esc(mini(foto, 800))} 800w, ${esc(mini(foto, 1200))} 1200w" src="${esc(mini(foto, 800))}"${a.foco ? ` data-foco="${a.foco.x},${a.foco.y}"` : ""}></div>${a.fotos.length > 1 ? `<span class="foto-num">1 / ${a.fotos.length}</span>` : ""}` : `<div class="sin-foto">Sin foto</div>`}</div>
${a.fotos.length > 1 ? `<div class="thumbs">${a.fotos.map((_, i) => `<button type="button" aria-label="Ver foto ${i + 1}" aria-current="${i === 0}"><span class="thumb-vacia"></span></button>`).join("")}</div>` : ""}</div>
<div class="aviso-info"><p class="meta"><span class="lugar">${esc(a.pueblo)}</span> · ${esc([a.tipo, a.operacion === "alquiler" ? "Alquiler" : "Venta", a.zona].filter(Boolean).join(" · "))}</p><h1>${esc(a.titulo)}</h1>
<p class="price big">${esc(precioTexto(a))}${suf ? `<span> ${esc(suf)}</span>` : ""}</p><p class="compartir-arriba"><a href="https://wa.me/?text=${encodeURIComponent(`${a.titulo} ${url}?de=wa`)}">↗ Mandáselo a alguien que busca</a></p>
<div class="contacto"><button type="button" class="btn btn-wa">Consultar por WhatsApp</button><p class="small">Hablás directo con quien publicó. Vidriera Chabás no cobra comisión ni participa de la operación.</p></div>
${a.publica ? `<p class="publica"><span class="publica-ini" aria-hidden="true">${esc(a.publica.charAt(0).toUpperCase())}</span><span>Publica <b>${esc(a.publica)}</b></span></p>` : ""}
<ul class="datos">${datosVisibles(a).map((d) => `<li>${esc(d)}</li>`).join("")}${a.permuta ? "<li>Acepta permuta</li>" : ""}${a.financia ? "<li>Financia</li>" : ""}</ul>${a.descripcion ? `<p class="desc">${esc(a.descripcion)}</p>` : ""}
${parecidos.length ? `<section class="parecidos"><h2>Parecidos</h2><div class="pb-feria-tira">${parecidos.map((x) => tarjetaMini(x, true)).join("")}</div></section>` : ""}</div></div></div></div></main></div>`,
  });
}

/** Existió y ya no está → 410 (Google lo saca rápido). Nunca existió o está sin aprobar → 404 (no se cuenta que hay algo pendiente). */
function avisoQueNoEsta(res: ServerResponse, sitio: string, id: number): void {
  const estuvo = datos.estuvoPublicado(id);
  const otros = vigentes().slice(0, 6);
  mandar(res, sitio, {
    estado: estuvo ? 410 : 404, indexar: false, titulo: "Este aviso ya no está · Vidriera Chabás", desc: "Puede que se haya vendido o vencido. Mirá los otros avisos de Chabás y la zona.", canonica: `${sitio}/`,
    datosWeb: { sinAviso: id },
    cuerpo: `<div>${CABEZAL}${MENU}${SUBNAV}</header><main id="contenido"><div class="wrap"><div class="prose"><h1>Este aviso ya no está.</h1><p>Puede que se haya vendido, que lo hayan bajado o que haya vencido.</p><p class="botones"><a class="btn btn-main" href="/avisos">Ver todos los avisos</a></p></div><div class="pb-feria-tira">${otros.map((x) => tarjetaMini(x)).join("")}</div></div></main></div>`,
  });
}

// ---------- /autos-usados, /autos-usados/chabas ----------
/** Estas páginas no llevan JavaScript: la visita se cuenta acá (una por persona y día, sin robots). */
function contar(req: IncomingMessage, de: string, sitio: string): void {
  try {
    if (req.method !== "GET" || esRobot(req) || esAdmin(req)) return;
    registrarPagina(req, { pagina: "categoria", entrada: true, avisoId: null, de: limpiarMarca(de), ref: String(req.headers.referer ?? "").slice(0, 300), propio: new URL(sitio).hostname.replace(/^www\./, "") });
  } catch { /* contar nunca frena una página */ }
}
const pueblosCon = (av: AvisoPublico[]): string[] => [...new Set([...PUEBLOS, ...av.map((a) => a.pueblo)])];
const enTexto = (n: number, c: Categoria): string => `${n} ${n === 1 ? c.uno : c.varios}`;
const ultimo = (av: AvisoPublico[]): string => av.map((a) => a.publicadoEn).sort().at(-1) ?? "";

function rango(av: AvisoPublico[]): string {
  const por = (m: string) => av.filter((a) => a.moneda === m && a.precio).map((a) => a.precio!).sort((x, y) => x - y);
  return (["ARS", "USD"] as const).map((m) => { const p = por(m), s = m === "ARS" ? "$" : "USD"; return p.length > 1 ? `de ${s}\u00a0${fmtNum(p[0]!)} a ${s}\u00a0${fmtNum(p.at(-1)!)}` : p.length ? `${s}\u00a0${fmtNum(p[0]!)}` : ""; }).filter(Boolean).join(" y ");
}

function tarjeta(a: AvisoPublico, i: number): string {
  const f = a.fotos[0], suf = sufijoPrecio(a);
  return `<div class="pb-card"><a class="pb-card-link" href="/a/${a.id}"><div class="pb-ph">${f ? `<img src="${esc(mini(f, 800))}" srcset="${esc(mini(f, 400))} 400w, ${esc(mini(f, 800))} 800w" sizes="(max-width: 640px) 100vw, 320px" alt="${esc(`${a.titulo} en ${a.pueblo}`)}" width="640" height="420"${i ? ` loading="lazy"` : ` fetchpriority="high"`} decoding="async">` : `<div class="sin-foto">Sin foto</div>`}</div>
<div class="pb-body"><p class="pb-precio">${esc(precioTexto(a))}${suf ? `<span> ${esc(suf)}</span>` : ""}</p><h3 class="pb-tit">${esc(a.titulo)}</h3><p class="pb-clave">${esc(datosVisibles(a).slice(0, 3).join(" · ") || a.tipo)}</p><p class="pb-lugar">${esc(a.pueblo)}</p></div></a></div>`;
}

/** Devuelve false si la ruta no es una categoría (sigue el camino normal: 404). */
export function paginaCategoria(req: IncomingMessage, res: ServerResponse, ruta: string, de = ""): boolean {
  const m = /^\/([a-z-]+)(?:\/([a-z0-9-]+))?\/?$/.exec(ruta);
  const c = m && CATEGORIAS.find((x) => x.ruta === m[1]);
  if (!m || !c) return false;
  const sitio = sitioDe(req), todos = vigentes(), pueblo = m[2] ? pueblosCon(todos).find((p) => slug(p) === m[2]) : "";
  if (pueblo === undefined) return false;
  if (ruta.endsWith("/")) { res.writeHead(301, { Location: ruta.slice(0, -1) }); res.end(); return true; }
  contar(req, de, sitio);
  const zona = todos.filter(c.ok), acá = pueblo ? zona.filter((a) => a.pueblo === pueblo) : zona, cerca = pueblo ? zona.filter((a) => a.pueblo !== pueblo) : [];
  const lugar = pueblo || "Chabás y la zona", h1 = `${c.nombre} en ${lugar}`;
  const canonica = `${sitio}/${c.ruta}${pueblo ? `/${slug(pueblo)}` : ""}`;
  const r = rango(acá);
  const intro = acá.length
    ? `Hay <b>${enTexto(acá.length, c)}</b> en ${esc(lugar)}${r ? `, ${esc(r)}` : ""}. Hablás directo con quien publica por WhatsApp: Vidriera Chabás no cobra comisión.`
    : `Hoy no hay ${esc(c.varios)} en ${esc(lugar)}.${cerca.length ? ` Sí hay ${enTexto(cerca.length, c)} en pueblos cercanos.` : ""} Dejá dicho qué buscás y te aviso por WhatsApp cuando aparezca.`;
  const otrosPueblos = pueblosCon(zona).filter((p) => p !== pueblo && zona.some((a) => a.pueblo === p));
  const otrasCats = CATEGORIAS.filter((x) => x !== c && todos.some((a) => x.ok(a) && (!pueblo || a.pueblo === pueblo)));
  mandar(res, sitio, {
    titulo: `${h1}${acá.length > 1 ? ` · ${acá.length} avisos` : ""} | Vidriera Chabás`,
    desc: cortar(acá.length ? `${enTexto(acá.length, c)} en ${lugar}${r ? `, ${r}` : ""}: ${acá.slice(0, 3).map((a) => a.titulo).join(", ")}. Trato directo, sin comisión.` : `Todavía no hay ${c.varios} en ${lugar}. Dejá tu pedido y te aviso por WhatsApp.`, 158),
    canonica, sinApp: true, indexar: acá.length > 0, cache: "public, max-age=300", imagen: acá[0]?.fotos[0] ? sitio + acá[0].fotos[0] : undefined,
    cabeza: bloque("application/ld+json", "", migas(sitio, [["Inicio", "/"], [c.nombre, `/${c.ruta}`], ...(pueblo ? [[`En ${pueblo}`, `/${c.ruta}/${slug(pueblo)}`]] as [string, string][] : [])]))
      + (acá.length ? bloque("application/ld+json", "", { "@context": "https://schema.org", "@type": "ItemList", name: h1, numberOfItems: acá.length, itemListElement: acá.map((a, i) => ({ "@type": "ListItem", position: i + 1, url: `${sitio}/a/${a.id}` })) }) : ""),
    cuerpo: `<div>${CABEZAL}${MENU}</header><main id="contenido" class="portada-b pagina-cat"><div class="wrap"><nav class="crumbs" aria-label="Estás en"><a href="/">Inicio</a> › ${pueblo ? `<a href="/${c.ruta}">${esc(c.nombre)}</a> › <span>${esc(pueblo)}</span>` : `<span>${esc(c.nombre)}</span>`}</nav>
<h1>${esc(h1)}</h1><p>${intro}</p>${acá.length ? "" : `<p class="botones"><a class="btn btn-main" href="/#busco">Avisame cuando aparezca</a></p>`}
<div class="pb-grid pb-lista">${acá.map(tarjeta).join("")}</div>
${cerca.length ? `<h2>${esc(c.nombre)} cerca de ${esc(pueblo ?? "")}</h2><div class="pb-grid pb-lista">${cerca.slice(0, 12).map((a, i) => tarjeta(a, i + 1)).join("")}</div>` : ""}
<p class="botones"><a class="btn btn-main" href="/#publicar--${c.rubro}">${esc(c.tenes)} Publicalo gratis</a></p>
${otrosPueblos.length ? `<h2>${esc(c.nombre)} por pueblo</h2><ul>${otrosPueblos.map((p) => `<li><a href="/${c.ruta}/${slug(p)}">${esc(c.nombre)} en ${esc(p)}</a> (${zona.filter((a) => a.pueblo === p).length})</li>`).join("")}</ul>` : ""}
${otrasCats.length ? `<h2>Más en ${esc(lugar)}</h2><ul>${otrasCats.map((x) => `<li><a href="/${x.ruta}${pueblo ? `/${slug(pueblo)}` : ""}">${esc(x.nombre)} en ${esc(lugar)}</a></li>`).join("")}</ul>` : ""}
<p><a href="/avisos">Todos los avisos</a> · <a href="/">Ir a la portada</a></p></div></main></div>`,
  });
  return true;
}

// ---------- / ----------
/** La portada con los avisos ya adentro (se ahorra dos idas y vueltas) y links que Google puede seguir. */
export function paginaInicio(req: IncomingMessage, res: ServerResponse): void {
  const sitio = sitioDe(req), l = lista(60);
  let h = indice();
  const todos = l.soloEjemplos ? [] : vigentes();
  const links = CATEGORIAS.flatMap((c) => { const z = todos.filter(c.ok); return z.length ? [`<li><a href="/${c.ruta}">${esc(c.nombre)}</a></li>`, ...[...new Set(z.map((a) => a.pueblo))].map((p) => `<li><a href="/${c.ruta}/${slug(p)}">${esc(c.nombre)} en ${esc(p)}</a></li>`)] : []; });
  h = h.replace(/<link rel="stylesheet"/, () => `${bloque("application/json", "datos-web", { lista: l })}${bloque("application/ld+json", "", { "@context": "https://schema.org", "@type": "WebSite", name: "Vidriera Chabás", url: `${sitio}/` })}<link rel="stylesheet"`)
    .replace('<html lang="es-AR">', '<html lang="es-AR" class="mejoras portada-nueva portada-feed con-portada-b">')
    .replace('<div id="root"></div>', () => `<div id="root"><div>${CABEZAL}${MENU}</header><main id="contenido"></main><footer><div class="wrap"><nav aria-label="Avisos por categoría y pueblo"><ul>${links.join("")}<li><a href="/avisos">Todos los avisos</a></li></ul></nav></div></footer></div></div>`);
  enviar(res, 200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }, Buffer.from(h));
}

// ---------- sitemap ----------
export function sitemap(sitio: string): string {
  const todos = vigentes();
  const cambio = datos.fechasDeCambio();
  const u = (ruta: string, fecha: string) => `<url><loc>${esc(sitio + ruta)}</loc>${fecha ? `<lastmod>${fecha}</lastmod>` : ""}</url>`;
  const cats = CATEGORIAS.flatMap((c) => {
    const z = todos.filter(c.ok);
    if (!z.length) return [];
    return [u(`/${c.ruta}`, ultimo(z)), ...[...new Set(z.map((a) => a.pueblo))].map((p) => u(`/${c.ruta}/${slug(p)}`, ultimo(z.filter((a) => a.pueblo === p))))];
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[u("/", ultimo(todos)), u("/avisos", ultimo(todos)), u("/guias", ""), ...GUIAS.map((g) => u(`/guias/${g.ruta}`, g.revisada)), ...cats, ...todos.map((a) => u(`/a/${a.id}`, cambio.get(a.id) ?? a.publicadoEn))].join("\n")}\n</urlset>\n`;
}

// Lo que comparte server/guias.ts
export { bloque, CABEZAL, contar, esc, mandar, MENU, migas, tarjeta, vigentes };
