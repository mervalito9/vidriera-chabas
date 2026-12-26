// /avisos: todos los avisos publicados en una página simple, armada en el servidor.
// La web normal se dibuja en el navegador y quien la lee sin navegador (Google, un asistente de IA) la ve vacía;
// esta página tiene todo en texto: precio, datos, pueblo, link para compartir y las fotos.
import type { IncomingMessage, ServerResponse } from "node:http";
import { CATEGORIAS } from "../shared/categorias.ts";
import { RUBROS } from "../shared/config.ts";
import { fmtNum } from "../shared/texto.ts";
import type { AvisoPublico, RubroId } from "../shared/tipos.ts";
import { datosVisibles, sufijoPrecio } from "../shared/vacaciones.ts";
import { sitioDe } from "./config.ts";
import * as datos from "./db.ts";
import { enviar } from "./http.ts";

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
const SIN_FILTROS = { rubro: "", pueblo: "", q: "", tipo: "", op: "", max: "", moneda: "ARS", permuta: false, financia: false, orden: "" } as const;
const ORDEN: RubroId[] = ["vehiculos", "inmuebles", "vacaciones", "agro"];
const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" });

function precio(a: AvisoPublico): string {
  if (a.precio === null) return "Consultar";
  return `${a.moneda === "ARS" ? "$" : "USD"} ${fmtNum(a.precio)}${sufijoPrecio(a) ? ` ${sufijoPrecio(a)}` : ""}`;
}

function ficha(a: AvisoPublico, sitio: string): string {
  const op = a.rubro === "vacaciones" ? "Alquiler temporario" : a.operacion === "alquiler" ? "Alquiler" : "Venta";
  const extras = [a.permuta && "Acepta permuta", a.financia && "Financia", a.reservado && "RESERVADO"].filter(Boolean).join(" · ");
  const desc = a.descripcion.length > 600 ? `${a.descripcion.slice(0, 600).trimEnd()}…` : a.descripcion;
  const tapa = a.fotos[0] ? `<img class="foto" src="${esc(a.fotos[0])}?w=200" alt="" loading="lazy" width="96" height="96">` : `<span class="foto"></span>`;
  return `<article>${tapa}<div>
<h3><a href="${sitio}/a/${a.id}">${esc(a.titulo)}</a></h3>
<p><span class="precio">${esc(precio(a))}</span> · ${esc(op)} · ${esc(a.tipo)} · ${esc(a.pueblo)}${a.zona ? ` (${esc(a.zona)})` : ""}${extras ? ` · ${esc(extras)}` : ""}</p>
${datosVisibles(a).length ? `<p>Datos: ${datosVisibles(a).map(esc).join(" · ")}</p>` : ""}
${desc ? `<p>${esc(desc)}</p>` : ""}
<p class="chico">${a.publica ? `Publica: ${esc(a.publica)} · ` : ""}Publicado el ${esc(fecha(a.publicadoEn))} · Aviso n.º ${a.id} · Link para compartir: <a href="${sitio}/a/${a.id}">${sitio}/a/${a.id}</a></p>
${a.fotos.length ? `<p class="chico fotos">Fotos (${a.fotos.length}): ${a.fotos.map((f, i) => `<a href="${esc(sitio + f)}">foto ${i + 1}</a>`).join(" ")}</p>` : `<p class="chico">Sin fotos.</p>`}
</div></article>`;
}

// Se arma como mucho una vez por minuto (por si alguien la pide en cantidad, el servidor no recalcula cada vez).
let guardada: { sitio: string; hecha: number; html: Buffer } | null = null;

export function paginaListaTexto(req: IncomingMessage, res: ServerResponse): void {
  const sitio = sitioDe(req);
  if (!guardada || guardada.sitio !== sitio || Date.now() - guardada.hecha > 60_000) guardada = { sitio, hecha: Date.now(), html: armar(sitio) };
  enviar(res, 200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" }, guardada.html);
}

function armar(sitio: string): Buffer {
  const lista = datos.listarPublicos({ ...SIN_FILTROS }, 1000, 0);
  const reales = lista.soloEjemplos ? [] : lista.avisos;
  const cats = CATEGORIAS.filter((c) => reales.some(c.ok));
  const seBuscan = datos.listarSeBuscan();
  const bloques = ORDEN.map((r) => {
    const de = reales.filter((a) => a.rubro === r);
    if (!de.length) return "";
    return `<section><h2>${esc(RUBROS[r].nombre)} (${de.length})</h2>\n<p class="chico">En la web: <a href="${sitio}/#${r}">${sitio}/#${r}</a></p>\n${de.map((a) => ficha(a, sitio)).join("\n")}</section>`;
  }).join("\n");
  const busquedas = seBuscan.length
    ? `<section><h2>Se busca (${seBuscan.length})</h2>\n<p class="chico">Pedidos de gente de la zona. En la web: <a href="${sitio}/#se-buscan">${sitio}/#se-buscan</a></p>\n<ul>${seBuscan.map((b) => `<li><b>${esc(b.titulo)}</b>${b.detalle ? `: ${esc(b.detalle)}` : ""}${b.cuantas > 1 ? ` (lo buscan ${b.cuantas} personas)` : ""}</li>`).join("")}</ul></section>`
    : "";
  const html = `<!DOCTYPE html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Todos los avisos de Chabás y la zona: casas, autos y motos | Vidriera Chabás</title>
<meta name="description" content="Lista completa de avisos publicados en Vidriera Chabás: casas, alquileres, autos, motos, maquinaria y alquileres de vacaciones de Chabás y la zona.">
<link rel="canonical" href="${sitio}/avisos"><link rel="icon" href="/assets/img/favicon-32.png" sizes="32x32">
<link rel="stylesheet" href="/assets/lista.css">
</head><body><main>
<header class="cab"><a href="${sitio}/"><img src="/assets/img/logo-horizontal-claro.svg" alt="Vidriera Chabás" width="160" height="34"></a><a class="btn" href="${sitio}/">Ir a la web</a></header>
<h1>Todos los avisos de Vidriera Chabás</h1>
<p>Casas, alquileres, autos, motos, maquinaria y alquileres de vacaciones de Chabás y la zona. Publicar es gratis y sin comisión; el contacto es directo con quien publica, desde cada aviso.</p>
<p class="chico">Actualizado: ${esc(fecha(new Date().toISOString()))} · ${reales.length} avisos publicados · <a href="${sitio}/#publicar">Publicar gratis</a></p>
${cats.length ? `<p>Por tipo: ${cats.map((c) => `<a href="/${c.ruta}">${esc(c.nombre)}</a>`).join(" · ")}</p>` : ""}
${reales.length ? bloques : "<p>Todavía no hay avisos publicados.</p>"}
${busquedas}
<p class="chico"><a href="/sobre">Qué es Vidriera Chabás y quién la hace</a></p>
</main></body></html>`;
  return Buffer.from(html);
}
