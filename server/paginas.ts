// Lo que ven Google, WhatsApp y el celular antes de que cargue el JavaScript: el mismo index.html de la web, ya con el
// contenido adentro (título, texto, foto, datos estructurados). Después React lo toma y sigue todo como siempre.
// Es la misma respuesta para todos (personas y robots): no hay una página "para Google" distinta.
import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CATEGORIAS, categoriaDeAviso, tituloAviso, type Categoria } from "../shared/categorias.ts";
import { DIAS_VIGENCIA, PUEBLOS, REDES, RUBROS, USADOS_PUBLICO, WA_NUMERO } from "../shared/config.ts";
import { GUIAS, GUIAS_PUBLICAS } from "../shared/guias.ts";
import { fmtNum, limpiarMarca, slug } from "../shared/texto.ts";
import type { AvisoPublico, ListaAvisos } from "../shared/tipos.ts";
import { datosVisibles, sufijoPrecio } from "../shared/vacaciones.ts";
import { linkWA } from "../shared/whatsapp.ts";
import { BING_VERIFICACION, GOOGLE_VERIFICACION, WEB_DIR, sitioDe } from "./config.ts";
import { seVeEn } from "../shared/zonas.ts";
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
  const imagen = p.imagen?.includes("/fotos/") ? `${p.imagen}?og=1` : p.imagen ?? `${sitio}/assets/img/og-vidriera-chabas.png`;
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

/** Pie de las páginas que no llevan JavaScript. */
const PIE = `<footer><div class="wrap"><div><p>Vidriera Chabás es un tablón de avisos clasificados de Chabás y la zona. No intermedia en las operaciones ni cobra comisión sobre ventas o alquileres. Cada aviso es responsabilidad de quien lo publica.</p><nav aria-label="Pie de página"><a href="/avisos">Todos los avisos</a><a href="/sobre">Quiénes somos</a><a href="/#preguntas">Preguntas frecuentes</a><a href="/#terminos">Términos</a><a href="/#privacidad">Privacidad</a></nav></div></div></footer>`;

// ---------- Datos estructurados ----------
/** Quién es Vidriera, para que Google y Bing junten el sitio con sus redes. */
const marca = (sitio: string) => ({ "@context": "https://schema.org", "@graph": [
  { "@type": "Organization", "@id": `${sitio}/#vidriera`, name: "Vidriera Chabás", url: `${sitio}/`, logo: `${sitio}/assets/img/apple-touch-icon.png`, description: "Tablón de avisos clasificados de Chabás y la zona.", founder: { "@type": "Person", name: "Felipe Sancho" }, areaServed: PUEBLOS.map((name) => ({ "@type": "City", name, address: { "@type": "PostalAddress", addressLocality: name, addressRegion: "Santa Fe", addressCountry: "AR" } })), ...(REDES.length ? { sameAs: REDES } : {}) },
  { "@type": "WebSite", "@id": `${sitio}/#sitio`, name: "Vidriera Chabás", url: `${sitio}/`, inLanguage: "es-AR", publisher: { "@id": `${sitio}/#vidriera` } },
] });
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
  // Un aviso que es solo para la otra zona no está en las páginas de categoría de Chabás: sin link a una que no existe.
  const cat = seVeEn(a, "chabas") ? categoriaDeAviso(a) : null;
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
export function contar(req: IncomingMessage, de: string, pagina = "categoria"): void {
  try {
    if (req.method !== "GET" || esRobot(req) || esAdmin(req)) return;
    registrarPagina(req, { pagina, entrada: true, avisoId: null, de: limpiarMarca(de), ref: String(req.headers.referer ?? "").slice(0, 300), propio: new URL(sitioDe(req)).hostname.replace(/^www\./, "") });
  } catch { /* contar nunca frena una página */ }
}
const pueblosCon = (av: AvisoPublico[]): string[] => [...new Set([...PUEBLOS, ...av.map((a) => a.pueblo)])];
const enTexto = (n: number, c: Categoria): string => `${n} ${n === 1 ? c.uno : c.varios}`;
/** Último cambio de verdad de una lista: el aviso más nuevo o el último que cambió (de precio, de fotos). */
const ultimo = (av: AvisoPublico[], cambio: Map<number, string>): string => av.map((a) => cambio.get(a.id) ?? a.publicadoEn).sort().at(-1) ?? "";
const fechaLarga = (iso: string): string => new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "long", timeZone: "America/Argentina/Buenos_Aires" });

/** Año del vehículo: el dato cargado; si no está, el último número del título que puede ser un año (y no el modelo: «Peugeot 2008»). */
const anioDe = (a: AvisoPublico): number => Number(a.datos.find((d) => /^(19[5-9]\d|20[0-4]\d)$/.test(d.trim())) ?? a.titulo.replace(/peugeot\s+2008/i, "").match(/\b(19[5-9]\d|20[0-4]\d)\b/g)?.at(-1) ?? 0);

/** Lo que se sabe de estos avisos, contado de los avisos mismos: cambia solo y es distinto en cada página. */
function resumenDe(av: AvisoPublico[], conPueblos: boolean): string {
  const partes: string[] = [], n = (f: (a: AvisoPublico) => boolean) => av.filter(f).length;
  const pueblos = [...new Set(av.map((a) => a.pueblo))].map((p) => [p, n((a) => a.pueblo === p)] as const).sort((a, b) => b[1] - a[1]);
  if (conPueblos && pueblos.length > 1) partes.push(`Están en ${pueblos.map(([p, c]) => `${p} (${c})`).join(", ")}.`);
  const anios = av.filter((a) => a.rubro === "vehiculos").map(anioDe).filter(Boolean).sort();
  if (anios.length > 1 && anios[0] !== anios.at(-1)) partes.push(`Van del modelo ${anios[0]} al ${anios.at(-1)}.`);
  const extras = ([[n((a) => a.permuta), "acepta permuta", "aceptan permuta"], [n((a) => a.financia), "financia", "financian"]] as const).filter(([c]) => c).map(([c, uno, varios]) => `${c} ${c === 1 ? uno : varios}`);
  if (extras.length) partes.push(`${extras.join(" y ")}.`);
  const nuevo = av.map((a) => a.publicadoEn).sort().at(-1);
  if (nuevo) partes.push(`El más nuevo se publicó el ${fechaLarga(nuevo)}.`);
  return partes.join(" ");
}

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
  contar(req, de);
  const zona = todos.filter(c.ok), acá = pueblo ? zona.filter((a) => a.pueblo === pueblo) : zona, cerca = pueblo ? zona.filter((a) => a.pueblo !== pueblo) : [];
  const lugar = pueblo || "Chabás y la zona", h1 = `${c.nombre} en ${lugar}`;
  const canonica = `${sitio}/${c.ruta}${pueblo ? `/${slug(pueblo)}` : ""}`;
  const r = rango(acá);
  const intro = acá.length
    ? `Hay <b>${enTexto(acá.length, c)}</b> en ${esc(lugar)}${r ? `, ${esc(r)}` : ""}. Hablás directo con quien publica por WhatsApp: Vidriera Chabás no cobra comisión.`
    : `Hoy no hay ${esc(c.varios)} en ${esc(lugar)}.${cerca.length ? ` Sí hay ${enTexto(cerca.length, c)} en pueblos cercanos.` : ""} Dejá dicho qué buscás y te aviso por WhatsApp cuando aparezca.`;
  const plano = (s: string) => slug(s).replace(/-/g, " ");
  const pedidos = datos.listarSeBuscan().filter((b) => b.rubro === c.rubro && c.pide.test(plano(b.titulo)) && (!pueblo || plano(`${b.titulo} ${b.detalle}`).includes(plano(pueblo)))).slice(0, 8);
  const otrosPueblos = pueblosCon(zona).filter((p) => p !== pueblo && zona.some((a) => a.pueblo === p));
  const otrasCats = CATEGORIAS.filter((x) => x !== c && todos.some((a) => x.ok(a) && (!pueblo || a.pueblo === pueblo)));
  mandar(res, sitio, {
    titulo: `${c.titulo ?? c.nombre} en ${lugar}${acá.length > 1 ? ` · ${acá.length} avisos` : ""} | Vidriera Chabás`,
    desc: cortar(acá.length ? `${enTexto(acá.length, c)} en ${lugar}${r ? `, ${r}` : ""}. Fotos, precios y contacto directo con quien publica: ${acá.slice(0, 3).map((a) => a.titulo).join(", ")}.` : `Todavía no hay ${c.varios} en ${lugar}. Dejá tu pedido y te aviso por WhatsApp.`, 158),
    canonica, sinApp: true, indexar: acá.length > 0, cache: "public, max-age=300", imagen: acá[0]?.fotos[0] ? sitio + acá[0].fotos[0] : undefined,
    cabeza: bloque("application/ld+json", "", migas(sitio, [["Inicio", "/"], [c.nombre, `/${c.ruta}`], ...(pueblo ? [[`En ${pueblo}`, `/${c.ruta}/${slug(pueblo)}`]] as [string, string][] : [])]))
      + (acá.length ? bloque("application/ld+json", "", { "@context": "https://schema.org", "@type": "ItemList", name: h1, numberOfItems: acá.length, itemListElement: acá.map((a, i) => ({ "@type": "ListItem", position: i + 1, url: `${sitio}/a/${a.id}` })) }) : ""),
    cuerpo: `<div>${CABEZAL}${MENU}</header><main id="contenido" class="portada-b pagina-cat"><div class="wrap"><nav class="crumbs" aria-label="Estás en"><a href="/">Inicio</a> › ${pueblo ? `<a href="/${c.ruta}">${esc(c.nombre)}</a> › <span>${esc(pueblo)}</span>` : `<span>${esc(c.nombre)}</span>`}</nav>
<h1>${esc(h1)}</h1><p>${intro}</p>${acá.length > 1 ? `<p>${esc(resumenDe(acá, !pueblo))}</p>` : ""}${acá.length ? "" : `<p class="botones"><a class="btn btn-main" href="/#busco">Avisame cuando aparezca</a></p>`}
<div class="pb-grid pb-lista">${acá.map(tarjeta).join("")}</div>
${cerca.length ? `<h2>${esc(c.nombre)} cerca de ${esc(pueblo ?? "")}</h2><div class="pb-grid pb-lista">${cerca.slice(0, 12).map((a, i) => tarjeta(a, i + 1)).join("")}</div>` : ""}
<h2>Antes de ${c.ruta === "alquileres" ? "alquilar" : "comprar"}</h2><p>${esc(c.consejo)}</p>
${pedidos.length ? `<h2>Lo que está buscando la gente</h2><ul>${pedidos.map((b) => `<li>${esc(b.titulo)}${b.detalle ? `: ${esc(b.detalle)}` : ""}</li>`).join("")}</ul><p><a href="/#se-buscan">Ver todos los pedidos</a></p>` : ""}
<p class="botones"><a class="btn btn-main" href="/#publicar--${c.rubro}">${esc(c.tenes)} Publicalo gratis</a></p>
${otrosPueblos.length ? `<h2>${esc(c.nombre)} por pueblo</h2><ul>${otrosPueblos.map((p) => `<li><a href="/${c.ruta}/${slug(p)}">${esc(c.nombre)} en ${esc(p)}</a> (${zona.filter((a) => a.pueblo === p).length})</li>`).join("")}</ul>` : ""}
${otrasCats.length ? `<h2>Más en ${esc(lugar)}</h2><ul>${otrasCats.map((x) => `<li><a href="/${x.ruta}${pueblo ? `/${slug(pueblo)}` : ""}">${esc(x.nombre)} en ${esc(lugar)}</a></li>`).join("")}</ul>` : ""}
<p><a href="/avisos">Todos los avisos</a> · <a href="/">Ir a la portada</a></p></div></main>${PIE}</div>`,
  });
  return true;
}

// ---------- /sobre ----------
/** Quién hace Vidriera y cómo anda. Lo que dice sale de «Cómo funciona», «Preguntas» y «Términos» (web/src): si cambia ahí, cambiarlo acá. */
export function paginaSobre(req: IncomingMessage, res: ServerResponse, de = ""): void {
  contar(req, de, "sobre");
  const sitio = sitioDe(req), av = vigentes(), cats = CATEGORIAS.filter((c) => av.some(c.ok));
  const pueblos = `${PUEBLOS.slice(0, -1).join(", ")} y ${PUEBLOS.at(-1)}`, wa = esc(linkWA(WA_NUMERO, "Hola Felipe! Te escribo por Vidriera Chabás."));
  const preguntas: [string, string][] = [
    ["¿Cuánto cuesta publicar?", "Hoy, nada. Tampoco se cobra comisión cuando vendés o alquilás."],
    ["¿Vidriera Chabás es una inmobiliaria o una concesionaria?", "No. Es un tablón de avisos: no intermedia, no tasa y no participa de la operación. Publican dueños y también inmobiliarias y agencias; en ese caso el aviso dice quién publica."],
    ["¿Revisás los avisos?", "Sí. Primero, quien publica desde el sitio tiene que confirmar por WhatsApp que el número es suyo. Después una inteligencia artificial me ayuda a revisar el texto y las fotos, pero la decisión de publicarlo la tomo yo, aviso por aviso, para frenar los falsos o repetidos. Lo que no puedo comprobar es quién es el dueño de lo que se ofrece: antes de pagar, mirá la casa o el vehículo en persona y revisá los papeles."],
    ["¿Cuánto tiempo queda publicado un aviso?", `${DIAS_VIGENCIA} días. Si no se vendió o alquiló, se renueva. Si se vendió antes, me avisás y lo bajo.`],
    ["¿Y si no encuentro lo que busco?", `Dejá un pedido en <a href="/#busco">Avisame cuando aparezca</a> y te escribo por WhatsApp cuando alguien lo publique.`],
    ["¿Se ve mi teléfono?", "No aparece escrito en la página, pero lo recibe quien toca «Consultar por WhatsApp» en tu aviso."],
  ];
  mandar(res, sitio, {
    titulo: "Qué es Vidriera Chabás y quién la hace", desc: `Tablón de avisos de casas, terrenos, alquileres, autos y motos de ${pueblos}. Lo hace Felipe Sancho, de Chabás. Sin comisión.`,
    canonica: `${sitio}/sobre`, sinApp: true, cache: "public, max-age=300",
    cabeza: bloque("application/ld+json", "", marca(sitio)) + bloque("application/ld+json", "", migas(sitio, [["Inicio", "/"], ["Quiénes somos", "/sobre"]])),
    cuerpo: `<div>${CABEZAL}${MENU}</header><main id="contenido" class="pagina-cat"><div class="wrap prose"><nav class="crumbs" aria-label="Estás en"><a href="/">Inicio</a> › <span>Quiénes somos</span></nav>
<h1>Qué es Vidriera Chabás</h1><p>Vidriera Chabás es un tablón de avisos de Chabás, en el sur de Santa Fe, y la zona. Sirve para comprar, vender o alquilar casas, terrenos, autos, camionetas, motos y maquinaria agrícola. Quien publica y quien busca hablan directo por WhatsApp.</p>
${av.length ? `<p>Hoy hay ${av.length === 1 ? "un aviso publicado" : `<b>${av.length} avisos publicados</b>`}. <a href="/avisos">Ver todos</a>.</p>` : ""}
<h2>Qué pueblos cubre</h2><p>${esc(pueblos)}. También se publican avisos de otros pueblos cercanos.</p>
${cats.length ? `<ul>${cats.map((c) => `<li><a href="/${c.ruta}">${esc(c.nombre)}</a></li>`).join("")}</ul>` : ""}
<h2>Cómo se compra o se alquila</h2><p>Abrís el aviso, mirás fotos, precio y datos, y tocás «Consultar por WhatsApp»: le escribís a quien lo publicó. Lo que arreglen es entre ustedes.</p>
<h2>Cómo se publica</h2><p>Completás un <a href="/#publicar">formulario corto con fotos</a> y me mandás un mensaje de WhatsApp, que ya va escrito, para confirmar que el número es tuyo. Sin eso el aviso no avanza. Después lo reviso y, cuando sale, te paso el link para compartirlo. Si te cuesta, <a href="${wa}" rel="noopener">mandame los datos y las fotos por WhatsApp</a>.</p>
<h2>Quién la hace</h2><p>Soy Felipe Sancho, de Chabás. La armé porque para saber qué casa se alquila o quién vende un auto había que preguntar de a uno, mirar carteles o buscar en muchos grupos. Quería que estuviera todo en un lugar y con los precios a la vista.</p>
<p><a href="${wa}" rel="noopener">Escribime por WhatsApp</a>${REDES.map((r) => ` · <a href="${esc(r)}" rel="me noopener">${/instagram/.test(r) ? "Instagram" : /facebook/.test(r) ? "Facebook" : "Redes"}</a>`).join("")}</p>
<h2>Preguntas frecuentes</h2>${preguntas.map(([p, r]) => `<h3>${esc(p)}</h3><p>${r}</p>`).join("")}</div></main>${PIE}</div>`,
  });
}

// ---------- / ----------
/** La portada con los avisos ya adentro (se ahorra dos idas y vueltas) y links que Google puede seguir. */
export function paginaInicio(req: IncomingMessage, res: ServerResponse): void {
  const sitio = sitioDe(req), l = lista(60);
  let h = indice();
  const todos = l.soloEjemplos ? [] : vigentes();
  const links = CATEGORIAS.flatMap((c) => { const z = todos.filter(c.ok); return z.length ? [`<li><a href="/${c.ruta}">${esc(c.nombre)}</a></li>`, ...[...new Set(z.map((a) => a.pueblo))].map((p) => `<li><a href="/${c.ruta}/${slug(p)}">${esc(c.nombre)} en ${esc(p)}</a></li>`)] : []; });
  // Los últimos avisos, a un toque de la portada también para quien no ejecuta JavaScript (Bing, ChatGPT).
  const nuevos = [...todos].sort((a, b) => b.publicadoEn.localeCompare(a.publicadoEn)).slice(0, 12).map((a) => `<li><a href="/a/${a.id}">${esc(tituloAviso(a, precioTexto(a)))}</a></li>`);
  const verificar = `${GOOGLE_VERIFICACION ? `<meta name="google-site-verification" content="${esc(GOOGLE_VERIFICACION)}">` : ""}${BING_VERIFICACION ? `<meta name="msvalidate.01" content="${esc(BING_VERIFICACION)}">` : ""}`;
  h = h.replace(/<link rel="stylesheet"/, () => `${verificar}${bloque("application/json", "datos-web", { lista: l })}${bloque("application/ld+json", "", marca(sitio))}<link rel="stylesheet"`)
    .replace('<html lang="es-AR">', '<html lang="es-AR" class="mejoras portada-nueva portada-feed con-portada-b">')
    .replace('<div id="root"></div>', () => `<div id="root"><div>${CABEZAL}${MENU}</header><main id="contenido"></main><footer><div class="wrap"><p>Vidriera Chabás es un tablón de avisos clasificados de Chabás y la zona. No intermedia en las operaciones ni cobra comisión sobre ventas o alquileres.</p>${nuevos.length ? `<nav aria-label="Últimos avisos"><ul>${nuevos.join("")}</ul></nav>` : ""}<nav aria-label="Avisos por categoría y pueblo"><ul>${links.join("")}<li><a href="/avisos">Todos los avisos</a></li><li><a href="/sobre">Quiénes somos</a></li></ul></nav></div></footer></div></div>`);
  enviar(res, 200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }, Buffer.from(h));
}

// ---------- sitemap ----------
/** Todas las páginas que van a los buscadores. `huella` cambia cuando cambia lo que muestra (también si se baja un aviso): la usa IndexNow. */
export function paginasPublicas(): { ruta: string; fecha: string; huella: string }[] {
  const todos = vigentes(), cambio = datos.fechasDeCambio();
  const de = (ruta: string, av: AvisoPublico[]) => ({ ruta, fecha: ultimo(av, cambio), huella: createHash("sha256").update(av.map((a) => `${a.id}:${cambio.get(a.id) ?? a.publicadoEn}`).sort().join()).digest("hex").slice(0, 16) });
  const cats = CATEGORIAS.flatMap((c) => {
    const z = todos.filter(c.ok);
    return z.length ? [de(`/${c.ruta}`, z), ...[...new Set(z.map((a) => a.pueblo))].map((p) => de(`/${c.ruta}/${slug(p)}`, z.filter((a) => a.pueblo === p)))] : [];
  });
  return [de("/", todos), de("/avisos", todos), { ruta: "/sobre", fecha: "", huella: "1" }, ...(GUIAS_PUBLICAS ? [{ ruta: "/guias", fecha: "", huella: "1" }, ...GUIAS.map((g) => ({ ruta: `/guias/${g.ruta}`, fecha: g.revisada, huella: g.revisada }))] : []), ...cats, ...todos.map((a) => de(`/a/${a.id}`, [a]))];
}

export const sitemap = (sitio: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paginasPublicas().map((p) => `<url><loc>${esc(sitio + p.ruta)}</loc>${p.fecha ? `<lastmod>${p.fecha}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`;

// Lo que comparte server/guias.ts
export { bloque, CABEZAL, esc, mandar, MENU, migas, tarjeta, vigentes };
