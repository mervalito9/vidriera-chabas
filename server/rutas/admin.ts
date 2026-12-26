// API del panel (/api/admin/…): entrar, avisos, búsquedas, estadísticas, actividad y copia de seguridad.
// Todo, salvo entrar y preguntar por la sesión, exige la sesión de Felipe.
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { LIMITES } from "../../shared/config.ts";
import { recortar, soloDigitos } from "../../shared/texto.ts";
import type { Estado } from "../../shared/tipos.ts";
import { validarAviso, validarBusquedaPublica } from "../../shared/validar.ts";
import * as actividad from "../actividad.ts";
import { claveCorrecta, cerrarSesion, esAdmin, exigirAdmin, iniciarSesion } from "../auth.ts";
import { MAX_CON_FOTOS, MAX_JSON } from "../config.ts";
import * as datos from "../db.ts";
import { FOTOS_DIR } from "../db.ts";
import * as estad from "../estad.ts";
import { ErrorHttp, crearLimitador, json, leerJson } from "../http.ts";
import { borrarFotos, guardarFotos } from "../imagenes.ts";
import { ASISTENTE_ACTIVO, mejorarEnSegundoPlano } from "../mejoras.ts";
import { armarZip } from "../zip.ts";
import { estadoMaterial, guardarMaterial, limpiarMaterial } from "../material.ts";
import { idDe, type Pedido, type Rutas } from "./comun.ts";
import { rutasRespaldo } from "./respaldo.ts";
import { conDeshacer, deshacer } from "../deshacer.ts";
import { CLAVE_GESTION, anotarGestion, listarGestiones } from "../gestiones.ts";

const limiteLogin = crearLimitador(8, 15 * 60_000);
const ESTADOS: Estado[] = ["pendiente", "publicado", "rechazado", "vendido"];
const ahora = () => new Date().toISOString();

export const rutasAdmin: Rutas = async (p) => {
  if (p.recurso !== "admin") return false;
  const { req, res, metodo, ip, a1 } = p;

  if (a1 === "login" && metodo === "POST") {
    limiteLogin(ip);
    const cuerpo = (await leerJson(req, MAX_JSON)) as { clave?: unknown };
    if (typeof cuerpo.clave !== "string" || !claveCorrecta(cuerpo.clave.slice(0, 200))) {
      console.warn(ahora(), "PANEL: contraseña incorrecta desde", ip);
      actividad.contarLoginMal();
      throw new ErrorHttp(401, "Contraseña incorrecta.");
    }
    console.log(ahora(), "PANEL: entrada correcta desde", ip);
    iniciarSesion(res);
    json(res, 200, { ok: true });
    return true;
  }
  if (a1 === "logout" && metodo === "POST") {
    cerrarSesion(req, res);
    json(res, 200, { ok: true });
    return true;
  }
  if (a1 === "sesion" && metodo === "GET") {
    json(res, 200, { ok: esAdmin(req) });
    return true;
  }

  exigirAdmin(req);
  // Material para anuncios: el panel sube solo las imágenes "Para redes" de cada aviso (ver server/material.ts).
  if (a1 === "material" && !p.a2 && metodo === "GET") {
    limpiarMaterial();
    json(res, 200, estadoMaterial());
    return true;
  }
  if (a1 === "material" && p.a2 && metodo === "POST") {
    guardarMaterial(idDe(p.a2), (await leerJson(req, 5_000_000)) as Record<string, unknown>);
    json(res, 200, { ok: true });
    return true;
  }
  if (a1 === "actividad" && !p.a2 && metodo === "GET") {
    const periodo = p.url.searchParams.get("periodo");
    json(res, 200, actividad.resumen(periodo === "7d" || periodo === "30d" ? periodo : "24h"));
    return true;
  }
  if (a1 === "estadisticas" && !p.a2 && metodo === "GET") {
    const dias = Number(p.url.searchParams.get("dias"));
    json(res, 200, estad.resumen([7, 30, 90].includes(dias) ? dias : 30));
    return true;
  }
  if (a1 === "copia" || a1 === "respaldo") return rutasRespaldo(p);
  if (a1 === "avisos") return avisos(p);
  // «Para hacer hoy»: lo ya hecho o dejado para después. «Deshacer»: vuelve atrás los últimos cambios del panel.
  if (a1 === "gestiones" && !p.a2 && metodo === "GET") {
    json(res, 200, listarGestiones());
    return true;
  }
  if ((a1 === "gestiones" || a1 === "deshacer") && !p.a2 && metodo === "POST") {
    const c = (await leerJson(req, MAX_JSON)) as { claves?: unknown; accion?: unknown };
    const claves = Array.isArray(c.claves) ? [...new Set(c.claves.filter((x): x is string => typeof x === "string"))].slice(0, 100) : [];
    if (a1 === "deshacer") {
      if (!claves.length) throw new ErrorHttp(400, "Pedido inválido.");
      deshacer(claves);
      json(res, 200, { ok: true });
      return true;
    }
    const accion = c.accion;
    if (!claves.length || !claves.every((k) => CLAVE_GESTION.test(k)) || (accion !== "mandado" && accion !== "luego" && accion !== "nunca")) throw new ErrorHttp(400, "Pedido inválido.");
    json(res, 200, { ok: true, deshacer: conDeshacer(claves.map((clave) => ({ tabla: "gestiones", clave: { clave } })), () => anotarGestion(claves, accion)).deshacer });
    return true;
  }
  // «Avisarles a los que buscan»: propone; el mensaje lo manda Felipe desde su WhatsApp.
  if (a1 === "por-avisar" && !p.a2 && metodo === "GET") {
    json(res, 200, datos.pedidosPorAvisar());
    return true;
  }
  if (a1 === "por-avisar" && p.a2 && metodo === "POST") {
    const c = (await leerJson(req, MAX_JSON)) as { avisos?: unknown; accion?: unknown };
    const ids = Array.isArray(c.avisos) ? c.avisos.filter((x): x is number => Number.isSafeInteger(x) && (x as number) > 0).slice(0, 20) : [];
    if (!ids.length || (c.accion !== "avisado" && c.accion !== "descartado")) throw new ErrorHttp(400, "Pedido inválido.");
    const id = idDe(p.a2), accion = c.accion;
    const h = conDeshacer(ids.map((aviso_id) => ({ tabla: "pedidos_avisos", clave: { busqueda_id: id, aviso_id } })), () => datos.marcarPedidoAviso(id, ids, accion));
    if (!h.resultado) throw new ErrorHttp(404, "Ese pedido o ese aviso ya no está.");
    json(res, 200, { ok: true, deshacer: h.deshacer });
    return true;
  }
  if (a1 === "busquedas") {
    if (!p.a2 && metodo === "GET") {
      json(res, 200, datos.listarBusquedas());
      return true;
    }
    if (!p.a2 && metodo === "POST") {
      const r = validarBusquedaPublica(await leerJson(p.req, MAX_JSON));
      if (!r.ok) throw new ErrorHttp(422, "Revisá los datos marcados.", r.errores);
      json(res, 201, { id: datos.crearBusquedaPublica(r.valor) });
      return true;
    }
    if (p.a2 && metodo === "PATCH") {
      const c = (await leerJson(p.req, MAX_JSON)) as Record<string, unknown>;
      const id = idDe(p.a2);
      const { resultado: r, deshacer } = conDeshacer([{ tabla: "busquedas", clave: { id } }], () => datos.cambiarBusqueda(id, {
        publica: typeof c.publica === "boolean" ? c.publica : undefined,
        titulo: typeof c.titulo === "string" ? recortar(c.titulo, 60) : undefined,
        detalle: typeof c.detalle === "string" ? recortar(c.detalle, 80) : undefined,
        directo: typeof c.directo === "boolean" ? c.directo : undefined,
        conPermiso: c.conPermiso === true,
      }));
      if (r === "no-esta") throw new ErrorHttp(404, "Esa búsqueda ya no está.");
      if (r === "sin-permiso") throw new ErrorHttp(409, "Esta persona no aceptó que su búsqueda se muestre en el sitio.");
      json(res, 200, { ok: true, deshacer });
      return true;
    }
    if (p.a2 && metodo === "DELETE") {
      const id = idDe(p.a2);
      const { deshacer } = conDeshacer([{ tabla: "busquedas", clave: { id } }, ...datos.avisadosDe(id).map((aviso_id) => ({ tabla: "pedidos_avisos" as const, clave: { busqueda_id: id, aviso_id } }))], () => datos.borrarBusqueda(id));
      json(res, 200, { ok: true, deshacer });
      return true;
    }
  }
  return false;
};

async function avisos(p: Pedido): Promise<boolean> {
  const { req, res, url, metodo, a2, resto } = p;
  if (!a2 && metodo === "GET") {
    const e = url.searchParams.get("estado") ?? "";
    json(res, 200, datos.listarAdmin(ESTADOS.includes(e as Estado) ? (e as Estado) : ""));
    return true;
  }
  if (!a2 && metodo === "POST") {
    const r = validarAviso(await leerJson(req, MAX_CON_FOTOS), { exigirFotos: false });
    if (!r.ok) throw new ErrorHttp(422, "Revisá los datos marcados.", r.errores);
    // ?estado=pendiente lo usa "Cargar varios": entran como pendientes para revisarlos uno por uno.
    const estado = url.searchParams.get("estado") === "pendiente" ? "pendiente" : "publicado";
    const id = datos.crearAviso(r.valor, guardarFotos(r.valor.fotos), { estado });
    json(res, 201, datos.obtenerAdmin(id));
    return true;
  }
  const id = idDe(a2);
  if (resto[3] === "fotos.zip" && metodo === "GET") return fotosEnZip(p, id);
  if (resto[3] === "mejora" && resto.length === 4) return mejora(p, id);
  if (resto.length > 3) return false;
  if (metodo === "PATCH") {
    const c = (await leerJson(req, MAX_JSON)) as Record<string, unknown>;
    // Un aviso al que la limpieza (limpieza.ts) le sacó los datos no puede volver a salir: nadie podría contactar.
    if ((c.renovar === true || c.estado === "publicado") && datos.obtenerAdmin(id)?.telefono === "") throw new ErrorHttp(409, "Este aviso no tiene WhatsApp. Cargáselo con Editar antes de publicarlo.");
    const { resultado: aviso, deshacer } = conDeshacer([{ tabla: "avisos", clave: { id } }], () => datos.actualizarAviso(id, {
      estado: ESTADOS.includes(c.estado as Estado) ? (c.estado as Estado) : undefined,
      renovar: c.renovar === true,
      reservado: typeof c.reservado === "boolean" ? c.reservado : undefined,
      destacado: typeof c.destacado === "boolean" ? c.destacado : undefined,
      titulo: typeof c.titulo === "string" && recortar(c.titulo, LIMITES.titulo).length >= 4 ? recortar(c.titulo, LIMITES.titulo) : undefined,
      descripcion: typeof c.descripcion === "string" ? recortar(c.descripcion, LIMITES.descripcion) : undefined,
      precio: "precio" in c ? (soloDigitos(c.precio) ? Number(soloDigitos(c.precio).slice(0, 12)) : null) : undefined,
      moneda: c.moneda === "ARS" || c.moneda === "USD" ? c.moneda : undefined,
      anunciante: typeof c.anunciante === "string" ? recortar(c.anunciante, LIMITES.anunciante) : undefined,
      quien: c.quien === "dueno" || c.quien === "inmobiliaria" || c.quien === "agencia" ? c.quien : undefined,
    }));
    if (!aviso) throw new ErrorHttp(404, "No encontrado.");
    // El precio lleva su propio historial: ese cambio no se deshace desde acá.
    json(res, 200, "precio" in c || "moneda" in c ? aviso : { ...aviso, deshacer });
    return true;
  }
  if (metodo === "PUT") return editarCompleto(p, id);
  if (metodo === "DELETE") {
    borrarFotos(datos.borrarAviso(id));
    limpiarMaterial(); // también las imágenes armadas para redes
    json(res, 200, { ok: true });
    return true;
  }
  return false;
}

/**
 * Asistente de avisos: POST = ordenarlo (de nuevo), PATCH {estado: "usada" | "descartada"} = lo que hizo Felipe con la propuesta.
 * GET = cómo está (para refrescar mientras trabaja).
 */
async function mejora({ req, res, metodo }: Pedido, id: number): Promise<true> {
  const a = datos.obtenerAdmin(id);
  if (!a) throw new ErrorHttp(404, "No encontrado.");
  if (metodo === "GET") {
    json(res, 200, { activo: ASISTENTE_ACTIVO, mejora: a.mejora });
    return true;
  }
  if (metodo === "POST") {
    if (!ASISTENTE_ACTIVO) throw new ErrorHttp(409, "El asistente está apagado: falta cargar OPENROUTER_API_KEY en Railway.");
    datos.guardarMejora(id, { estado: "trabajando", propuesta: null, error: "", fecha: new Date().toISOString() });
    mejorarEnSegundoPlano(id, true);
    json(res, 202, { ok: true });
    return true;
  }
  if (metodo === "PATCH") {
    const c = (await leerJson(req, MAX_JSON)) as Record<string, unknown>;
    if (!a.mejora || (c.estado !== "usada" && c.estado !== "descartada")) throw new ErrorHttp(400, "Pedido inválido.");
    datos.guardarMejora(id, { ...a.mejora, estado: c.estado });
    json(res, 200, { ok: true });
    return true;
  }
  throw new ErrorHttp(405, "Método no permitido.");
}

/** Todas las fotos del aviso juntas, en el orden del aviso (1 = tapa). */
function fotosEnZip({ res }: Pedido, id: number): true {
  const archivos = datos.archivosDe(id).flatMap((archivo, i) => {
    const ruta = join(FOTOS_DIR, archivo);
    return existsSync(ruta) ? [{ nombre: `aviso-${id}-foto-${i + 1}${extname(archivo).toLowerCase()}`, datos: readFileSync(ruta) as Buffer }] : [];
  });
  if (!archivos.length) throw new ErrorHttp(404, "Este aviso no tiene fotos.");
  const zip = armarZip(archivos);
  res.writeHead(200, { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="aviso-${id}-fotos.zip"`, "Content-Length": zip.length, "Cache-Control": "no-store" });
  res.end(zip);
  return true;
}

/** Edición completa: todos los datos y las fotos (las que ya estaban + las nuevas), en el orden que mandó el panel. */
async function editarCompleto({ req, res }: Pedido, id: number): Promise<true> {
  const r = validarAviso(await leerJson(req, MAX_CON_FOTOS), { exigirFotos: false });
  if (!r.ok) throw new ErrorHttp(422, "Revisá los datos marcados.", r.errores);
  if (!datos.obtenerAdmin(id)) throw new ErrorHttp(404, "No encontrado.");
  const propias = datos.archivosDe(id);
  const nuevas: string[] = [];
  const plan: ({ archivo: string } | { nueva: number })[] = [];
  for (const f of r.valor.fotos) {
    const ya = /^\/fotos\/([A-Za-z0-9._-]+)$/.exec(f);
    if (ya?.[1]) {
      if (!propias.includes(ya[1])) throw new ErrorHttp(400, "Una de las fotos no es de este aviso.", [{ campo: "fotos", msg: "Volvé a cargar las fotos." }]);
      plan.push({ archivo: ya[1] });
    } else {
      plan.push({ nueva: nuevas.length });
      nuevas.push(f);
    }
  }
  const guardadas = guardarFotos(nuevas);
  const final = plan.map((x) => ("archivo" in x ? x.archivo : (guardadas[x.nueva] ?? "")));
  let resultado: ReturnType<typeof datos.editarAviso>;
  try {
    resultado = datos.editarAviso(id, r.valor, final);
  } catch (err) {
    borrarFotos(guardadas);
    throw err;
  }
  if (!resultado) {
    borrarFotos(guardadas);
    throw new ErrorHttp(404, "No encontrado.");
  }
  borrarFotos(resultado.quitadas);
  json(res, 200, resultado.aviso);
  return true;
}
