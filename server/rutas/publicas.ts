// API pública: listar y ver avisos, pedir el contacto, publicar y dejar una búsqueda.
import { createHash } from "node:crypto";
import { readFileSync, statfsSync } from "node:fs";
import { join } from "node:path";
import { validarAviso, validarBusqueda } from "../../shared/validar.ts";
import { PREGUNTAS, type Pregunta } from "../../shared/preguntas.ts";
import { fmtNum, limpiarMarca } from "../../shared/texto.ts";
import type { AvisoPublico } from "../../shared/tipos.ts";
import { linkWA } from "../../shared/whatsapp.ts";
import * as auto from "../autopublicar.ts";
import { esAdmin } from "../auth.ts";
import { MAX_CON_FOTOS, MAX_JSON, MAX_PENDIENTES, MAX_SUBIDAS_A_LA_VEZ, MIN_LIBRE_BYTES, WEB_DIR, sitioDe } from "../config.ts";
import * as datos from "../db.ts";
import { FOTOS_DIR } from "../db.ts";
import * as estad from "../estad.ts";
import { ErrorHttp, crearLimitador, json, leerJson } from "../http.ts";
import { guardarFotos } from "../imagenes.ts";
import "../mejoras.ts"; // conecta lo que pasa al confirmar el número
import { notificar } from "../notificar.ts";
import { ZONAS, esZona } from "../../shared/zonas.ts";
import { filtrosDe, idDe, type Rutas } from "./comun.ts";

const limiteContacto = crearLimitador(30, 10 * 60_000);
const limitePublicar = crearLimitador(20, 60 * 60_000); // una agencia puede cargar varios seguidos
const limiteSeguimiento = crearLimitador(1500, 10 * 60_000); // varios vecinos pueden salir por la misma IP del celular
const limiteBusqueda = crearLimitador(10, 60 * 60_000);

/** El mensaje que le llega al vendedor: qué aviso es (con precio y link, por si tiene varios) y una pregunta concreta. */
function mensajeContacto(titulo: string, a: AvisoPublico | null, clave: string, link: string, zona?: unknown): string {
  const precio = a?.precio ? ` (${a.moneda === "ARS" ? "$" : "USD"} ${fmtNum(a.precio)})` : "";
  const pregunta = (Object.hasOwn(PREGUNTAS, clave) && PREGUNTAS[clave as Pregunta][1]) || (a?.reservado ? "Vi que está reservado: si se cae, ¿me avisás?" : "¿Sigue disponible?");
  return `Hola! Vi tu aviso «${titulo}»${precio} en Vidriera Chabás. ${pregunta}${esZona(zona) ? ` ${ZONAS[zona].soy}` : ""}\n${link}`;
}

let subidasEnCurso = 0;
/** Avisos recibidos en la última hora, por contenido (huella): para no duplicar un reintento. */
const recibidos = new Map<string, { id: number; hora: number }>();
function hayLugar(): boolean {
  try {
    const s = statfsSync(FOTOS_DIR);
    return s.bavail * s.bsize > MIN_LIBRE_BYTES;
  } catch {
    return true;
  }
}

/** La versión de la web que se está sirviendo (la marca ?v= de app.js en index.html). La web la compara con la suya. */
let versionWeb: string | null = null;
function laVersionWeb(): string {
  if (versionWeb === null) {
    try { versionWeb = /app\.js\?v=([\w-]+)/.exec(readFileSync(join(WEB_DIR, "index.html"), "utf8"))?.[1] ?? ""; } catch { versionWeb = ""; }
  }
  return versionWeb;
}

export const rutasPublicas: Rutas = async ({ req, res, url, metodo, ip, recurso, a1, a2 }) => {
  if (recurso === "salud" && metodo === "GET") {
    res.setHeader("Cache-Control", "no-store");
    json(res, 200, { ok: true, version: laVersionWeb() });
    return true;
  }

  if (recurso === "avisos") {
    if (!a1 && metodo === "GET") {
      const limite = Math.min(Math.max(Number(url.searchParams.get("limite")) || 12, 1), 60);
      const desde = Math.max(Number(url.searchParams.get("desde")) || 0, 0);
      json(res, 200, datos.listarPublicos(filtrosDe(url.searchParams), limite, desde));
      return true;
    }
    const id = idDe(a1);
    if (!a2 && metodo === "GET") {
      const aviso = datos.obtenerPublico(id); // la visita la cuenta /api/m (una por persona y día)
      if (!aviso) throw new ErrorHttp(404, "Este aviso ya no está.");
      json(res, 200, aviso);
      return true;
    }
    if (a2 === "era" && metodo === "GET") {
      json(res, 200, { era: datos.queEra(id) });
      return true;
    }
    if (a2 === "contacto" && metodo === "POST") {
      limiteContacto(ip);
      const c = datos.telefonoParaContacto(id);
      if (!c) throw new ErrorHttp(404, "Este aviso no se puede contactar.");
      // Contar no puede frenar la consulta: si la base falla, el visitante igual recibe el WhatsApp.
      try { if (!esAdmin(req) && !estad.esRobot(req) && estad.registrarContacto(req, id, limpiarMarca((url.searchParams.get("de") ?? "").slice(0, 60)))) datos.sumarContacto(id); } catch (e) { console.error("contar contacto:", e instanceof Error ? e.message : e); }
      const cuerpo = (await leerJson(req, 200).catch(() => null)) as { p?: unknown; z?: unknown } | null;
      json(res, 200, { url: linkWA(c.telefono, mensajeContacto(c.titulo, datos.obtenerPublico(id), typeof cuerpo?.p === "string" ? cuerpo.p : "", `${sitioDe(req)}/a/${id}`, cuerpo?.z)) });
      return true;
    }
  }

  if (recurso === "publicaciones" && metodo === "POST" && !a1) {
    limitePublicar(ip);
    if (datos.contarPendientes() >= MAX_PENDIENTES || !hayLugar()) throw new ErrorHttp(503, "Ahora no podemos recibir avisos. Mandalo por WhatsApp y lo cargamos nosotros.");
    if (subidasEnCurso >= MAX_SUBIDAS_A_LA_VEZ) throw new ErrorHttp(503, "Hay mucha gente publicando. Probá de nuevo en un minuto.");
    subidasEnCurso++;
    try {
      const cuerpo = await leerJson(req, MAX_CON_FOTOS);
      const r = validarAviso(cuerpo, { exigirFotos: true });
      if (!r.ok) throw new ErrorHttp(422, "Revisá los datos marcados.", r.errores);
      // Si se cortó la señal justo al enviar, la persona toca otra vez: el mismo aviso no se carga dos veces.
      const huella = createHash("sha256").update(JSON.stringify(r.valor)).digest("hex");
      const repetido = recibidos.get(huella);
      if (repetido && Date.now() - repetido.hora < 60 * 60_000) { json(res, 201, { id: repetido.id, ...auto.respuestaDe(repetido.id, sitioDe(req)) }); return true; }
      const archivos = guardarFotos(r.valor.fotos);
      // Quién publica lo dice la persona (dueño, inmobiliaria o agencia); Felipe lo ve y lo corrige al revisar.
      const id = datos.crearAviso({ ...r.valor, anunciante: r.valor.quien === "inmobiliaria" || r.valor.quien === "agencia" ? r.valor.anunciante : "", quien: r.valor.quien || "dueno" }, archivos, { estado: "pendiente", verificacion: auto.nuevaVerificacion((cuerpo as { equipo?: unknown } | null)?.equipo, r.valor.telefono) });
      recibidos.set(huella, { id, hora: Date.now() });
      if (recibidos.size > 200) recibidos.delete(recibidos.keys().next().value ?? "");
      // Sin el número confirmado no se revisa ni le llega nada a Felipe. Si este celular ya lo confirmó, sigue de largo.
      auto.reconocer(id);
      json(res, 201, { id, ...auto.respuestaDe(id, sitioDe(req)) });
      try { if (!esAdmin(req)) estad.registrarEnvio(); } catch { /* contar nunca frena un aviso */ }
      return true;
    } finally {
      subidasEnCurso--;
    }
  }

  if (recurso === "publicaciones" && metodo === "GET" && !a1) { json(res, 200, { automatica: auto.automatico() }); return true; }
  // Por POST: se entrega una sola vez, y un GET se puede repetir solo.
  if (recurso === "publicaciones" && metodo === "POST" && a1 && a2 === "link") {
    limiteSeguimiento(ip);
    const r = /^[\w-]{22,64}$/.test(a1) ? auto.entregarLinkDueno(a1, sitioDe(req)) : null;
    if (!r) throw new ErrorHttp(404, "No encontrado.");
    json(res, 200, r);
    return true;
  }

  if (recurso === "publicaciones" && metodo === "POST" && a1 && a2 === "mande") {
    limiteSeguimiento(ip);
    if (!/^[\w-]{22,64}$/.test(a1) || !auto.dijoQueMando(a1)) throw new ErrorHttp(404, "No encontrado.");
    json(res, 200, { ok: true });
    return true;
  }

  // Quien mandó un aviso mira en qué está (la pantalla final pregunta cada pocos segundos).
  if (recurso === "publicaciones" && metodo === "GET" && a1 && !a2) {
    limiteSeguimiento(ip);
    const e = /^[\w-]{22,64}$/.test(a1) ? auto.estadoDe(a1, sitioDe(req)) : null;
    if (!e) throw new ErrorHttp(404, "No encontrado.");
    json(res, 200, e); // json() ya manda no-store
    return true;
  }

  if (recurso === "se-buscan" && metodo === "GET" && !a1) {
    json(res, 200, datos.listarSeBuscan());
    return true;
  }

  if (recurso === "demanda" && metodo === "GET" && !a1) {
    json(res, 200, datos.demanda());
    return true;
  }

  if (recurso === "busquedas" && metodo === "POST" && !a1) {
    limiteBusqueda(ip);
    const r = validarBusqueda(await leerJson(req, MAX_JSON));
    if (!r.ok) throw new ErrorHttp(422, "Revisá los datos marcados.", r.errores);
    const id = datos.crearBusqueda(r.valor);
    json(res, 201, { id });
    notificar.busquedaNueva(r.valor, sitioDe(req), id);
    return true;
  }
  return false;
};
