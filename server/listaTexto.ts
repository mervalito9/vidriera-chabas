// /avisos: todos los avisos publicados en una página simple, armada en el servidor.
// La web normal se dibuja en el navegador y quien la lee sin navegador (Google, un asistente de IA) la ve vacía;
// esta página tiene todo en texto: precio, datos, pueblo, link para compartir y las fotos.
import type { IncomingMessage, ServerResponse } from "node:http";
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
  return `<article>
<h3>${esc(a.titulo)}</h3>
<p><b>${esc(precio(a))}</b> · ${esc(op)} · ${esc(a.tipo)} · ${esc(a.pueblo)}${a.zona ? ` (${esc(a.zona)})` : ""}${extras ? ` · ${esc(extras)}` : ""}</p>
${datosVisibles(a).length ? `<p>Datos: ${datosVisibles(a).map(esc).join(" · ")}</p>` : ""}
${desc ? `<p>${esc(desc)}</p>` : ""}
<p>Publicado el ${esc(fecha(a.publicadoEn))} · Aviso n.º ${a.id} · Link para compartir: <a href="${sitio}/a/${a.id}">${sitio}/a/${a.id}</a></p>
${a.fotos.length ? `<p>Fotos (${a.fotos.length}): ${a.fotos.map((f, i) => `<a href="${esc(sitio + f)}">foto ${i + 1}</a>`).join(" ")}</p>` : "<p>Sin fotos.</p>"}
</article>`;
}

export function paginaListaTexto(req: IncomingMessage, res: ServerResponse): void {
  const sitio = sitioDe(req);
  const lista = datos.listarPublicos({ ...SIN_FILTROS }, 1000, 0);
  const reales = lista.soloEjemplos ? [] : lista.avisos;
  const seBuscan = datos.listarSeBuscan();
  const bloques = ORDEN.map((r) => {
    const de = reales.filter((a) => a.rubro === r);
    if (!de.length) return "";
    return `<section><h2>${esc(RUBROS[r].nombre)} (${de.length})</h2>\n<p>En la web: <a href="${sitio}/#${r}">${sitio}/#${r}</a></p>\n${de.map((a) => ficha(a, sitio)).join("\n")}</section>`;
  }).join("\n");
  const busquedas = seBuscan.length
    ? `<section><h2>Se busca (${seBuscan.length})</h2>\n<p>Pedidos de gente de la zona. En la web: <a href="${sitio}/#se-buscan">${sitio}/#se-buscan</a></p>\n<ul>${seBuscan.map((b) => `<li><b>${esc(b.titulo)}</b>${b.detalle ? `: ${esc(b.detalle)}` : ""}${b.cuantas > 1 ? ` (lo buscan ${b.cuantas} personas)` : ""}</li>`).join("")}</ul></section>`
    : "";
  const html = `<!DOCTYPE html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Todos los avisos · Vidriera Chabás</title>
<meta name="description" content="Lista completa de avisos publicados en Vidriera Chabás: casas, alquileres, autos, motos, maquinaria y alquileres de vacaciones de Chabás y la zona.">
<link rel="canonical" href="${sitio}/avisos"><link rel="stylesheet" href="/assets/style.css">
<style>body{background:#F2ECDF}main{max-width:780px;margin:0 auto;padding:24px 18px 60px}article{background:#FBF8F1;border-radius:16px;padding:14px 16px;margin:12px 0}h2{margin-top:32px}h3{margin:0 0 6px}p{margin:6px 0}</style>
</head><body><main class="prose">
<h1>Todos los avisos de Vidriera Chabás</h1>
<p>Casas, alquileres, autos, motos, maquinaria y alquileres de vacaciones de Chabás y la zona. Publicar es gratis y sin comisión; el contacto es directo con el dueño desde cada aviso.</p>
<p>Actualizado: ${esc(fecha(new Date().toISOString()))} · ${reales.length} avisos publicados · <a href="${sitio}/">Ir a la web</a> · <a href="${sitio}/#publicar">Publicar gratis</a></p>
${reales.length ? bloques : "<p>Todavía no hay avisos publicados.</p>"}
${busquedas}
</main></body></html>`;
  enviar(res, 200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" }, Buffer.from(html));
}
