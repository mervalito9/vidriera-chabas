// Lo que el agente de Telegram puede hacer en el sitio, conectado a la base y a la carpeta de fotos.
// No borra ni rechaza avisos: eso queda en el panel.
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { DIAS_SE_BUSCAN, LIMITES } from "../../shared/config.ts";
import type { AvisoAdmin, NuevoAviso } from "../../shared/tipos.ts";
import { validarAviso } from "../../shared/validar.ts";
import * as datos from "../db.ts";
import { FOTOS_DIR } from "../db.ts";
import { botonesDe } from "../autopublicar.ts";
import { notificar } from "../notificar.ts";
import { borrarFotos, sinMetadatosJpeg } from "../imagenes.ts";
import { leerFotos } from "../mejorar.ts";
import type { AccesoSitio, CambiosAviso } from "./agente.ts";
import { fotoDelSitio } from "./datosSitio.ts";
import { marcarRango } from "../../shared/vacaciones.ts";

const sinTildes = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Copia las fotos del bot a la carpeta del sitio con nombres nuevos. */
function copiarAlSitio(rutas: string[]): string[] {
  const copiadas: string[] = [];
  try {
    for (const r of rutas) {
      const nombre = `${randomBytes(12).toString("hex")}${extname(r).toLowerCase() || ".jpg"}`;
      // Una foto mandada como archivo trae la ubicación de la casa: se saca antes de que quede a la vista.
      const b = readFileSync(r);
      writeFileSync(join(FOTOS_DIR, nombre), (/\.jpe?g$/.test(nombre) && sinMetadatosJpeg(b)) || b, { flag: "wx" });
      copiadas.push(nombre);
    }
    return copiadas;
  } catch (err) {
    borrarFotos(copiadas);
    throw err;
  }
}

function aNuevo(a: AvisoAdmin): NuevoAviso {
  return {
    rubro: a.rubro, tipo: a.tipo, operacion: a.operacion, titulo: a.titulo, precio: a.precio, moneda: a.moneda, pueblo: a.pueblo,
    anunciante: a.anunciante, quien: a.quien, zona: a.zona, descripcion: a.descripcion, datos: a.datos, permuta: a.permuta,
    financia: a.financia, nombre: a.nombre, telefono: a.telefono, fotos: a.fotos, condiciones: a.condiciones, lat: a.lat, lng: a.lng, foco: a.foco, calendario: a.calendario,
  };
}

function resumen(a: AvisoAdmin, sitio: string) {
  return {
    id: a.id, estado: a.estado, titulo: a.titulo, rubro: a.rubro, tipo: a.tipo, operacion: a.operacion, pueblo: a.pueblo,
    precio: a.precio === null ? "sin precio" : `${a.moneda} ${a.precio}`, fotos: a.fotos.length, reservado: a.reservado || undefined,
    publicadoEn: a.publicadoEn || undefined, link: `${sitio}/a/${a.id}`,
  };
}

export function crearAccesoSitio(urlSitio: string): AccesoSitio {
  return {
    publicar(aviso, rutas) {
      const archivos = copiarAlSitio(rutas.slice(0, LIMITES.fotos));
      try {
        return datos.crearAviso(aviso, archivos, { estado: "publicado" });
      } catch (err) {
        borrarFotos(archivos);
        throw err;
      }
    },

    buscar(texto, estado) {
      const palabras = sinTildes(texto).split(/\s+/).filter((p) => p.length > 1);
      const todos = datos.listarAdmin("").filter((a) => !a.ejemplo && (!estado || a.estado === estado));
      const hallados = palabras.length
        ? todos.filter((a) => {
            const t = sinTildes(`${a.id} ${a.titulo} ${a.tipo} ${a.rubro} ${a.pueblo} ${a.zona} ${a.descripcion} ${a.datos.join(" ")} ${a.nombre}`);
            return palabras.some((p) => t.includes(p));
          })
        : todos;
      return { total: hallados.length, avisos: hallados.slice(0, 15).map((a) => resumen(a, urlSitio)) };
    },

    ver(id) {
      const a = datos.obtenerAdmin(id);
      if (!a || a.ejemplo) return { error: `No existe el aviso n.º ${id}` };
      return {
        ...resumen(a, urlSitio), zona: a.zona, descripcion: a.descripcion, datos: a.datos, permuta: a.permuta, financia: a.financia,
        nombre: a.nombre, telefono: a.telefono, vistas: a.vistas, contactos: a.contactos, llego: a.creadoEn, venceEn: a.venceEn,
      };
    },

    editar(id, c: CambiosAviso) {
      const a = datos.obtenerAdmin(id);
      if (!a || a.ejemplo) return `error: no existe el aviso n.º ${id}`;
      const { reservado, estado, ocupar, liberar, ...campos } = c;
      if ((ocupar?.length || liberar?.length) && a.rubro !== "vacaciones") return "error: el calendario es solo para avisos de vacaciones";
      let calendario = a.calendario;
      for (const r of ocupar ?? []) calendario = marcarRango(calendario, r.desde, r.hasta, true);
      for (const r of liberar ?? []) calendario = marcarRango(calendario, r.desde, r.hasta, false);
      if (ocupar?.length || liberar?.length) (campos as Record<string, unknown>).calendario = calendario;
      const hayCampos = Object.keys(campos).length > 0;
      if (hayCampos) {
        const r = validarAviso({ ...aNuevo(a), ...campos }, { exigirFotos: false });
        if (!r.ok) return `error: ${r.errores.map((x) => x.msg).join("; ")}`;
        datos.editarAviso(id, r.valor, datos.archivosDe(id));
      }
      // Lo que manda la gente lo lee este asistente, y un texto tramposo podría pedirle que lo publique: la primera vez lo publica Felipe, con un botón.
      const conBoton = estado === "publicado" && (a.estado === "pendiente" || a.estado === "rechazado") && !datos.fuePublicado(id);
      const estadoNuevo = conBoton ? undefined : estado;
      if (reservado !== undefined || estadoNuevo !== undefined) datos.actualizarAviso(id, { reservado, estado: estadoNuevo });
      const nuevo = datos.obtenerAdmin(id);
      if (conBoton) {
        if (a.estado === "pendiente" && datos.faltaConfirmar(id)) return "falta: NO está publicado, quien lo mandó todavía no confirmó su número. Desde acá no se puede: Felipe lo tiene en el panel, en «Sin confirmar». Decíselo.";
        if (a.estado === "pendiente") void notificar.decision(`Para publicar el n.° ${id}, «${nuevo?.titulo ?? a.titulo}», tocá el botón.`, botonesDe(id));
        return a.estado === "rechazado" ? "falta: está rechazado. Para publicarlo, Felipe tiene que hacerlo desde el panel." : "falta: NO está publicado. Los avisos que manda la gente salen solo si Felipe toca el botón «Publicar», que ya le mandé en otro mensaje. Decíselo.";
      }
      return `ok: ${JSON.stringify(nuevo ? resumen(nuevo, urlSitio) : { id })}`;
    },

    agregarFotos(id, rutas, alPrincipio) {
      const a = datos.obtenerAdmin(id);
      if (!a || a.ejemplo) return `error: no existe el aviso n.º ${id}`;
      const viejas = datos.archivosDe(id);
      const lugar = LIMITES.fotos - viejas.length;
      if (lugar <= 0) return `error: el aviso ya tiene ${viejas.length} fotos (máximo ${LIMITES.fotos})`;
      const nuevas = copiarAlSitio(rutas.slice(0, lugar));
      try {
        datos.editarAviso(id, aNuevo(a), alPrincipio ? [...nuevas, ...viejas] : [...viejas, ...nuevas]);
      } catch (err) {
        borrarFotos(nuevas);
        throw err;
      }
      const sobran = rutas.length - nuevas.length;
      return `ok: el aviso n.º ${id} ahora tiene ${viejas.length + nuevas.length} fotos${sobran > 0 ? ` (${sobran} no entraron por el máximo de ${LIMITES.fotos})` : ""}. ${urlSitio}/a/${id}`;
    },

    fotosDe(id) {
      const a = datos.obtenerAdmin(id);
      if (!a || a.ejemplo) return { error: `No existe el aviso n.º ${id}` };
      const archivos = datos.archivosDe(id);
      const leidas = leerFotos(FOTOS_DIR, archivos.slice(0, 12));
      const fotos = leidas.flatMap((f) => (f ? [`data:${f.media_type};base64,${f.data}`] : []));
      return fotos.length ? { fotos, total: archivos.length } : { error: "Ese aviso no tiene fotos que se puedan leer." };
    },

    ordenarFotos(id, orden) {
      const a = datos.obtenerAdmin(id);
      if (!a || a.ejemplo) return `error: no existe el aviso n.º ${id}`;
      const archivos = datos.archivosDe(id);
      const validas = [...new Set(orden.filter((n) => n >= 1 && n <= archivos.length))];
      if (!validas.length) return `error: el aviso tiene ${archivos.length} fotos; mandá números entre 1 y ${archivos.length}`;
      const primeras = validas.map((n) => archivos[n - 1] as string);
      const final = [...primeras, ...archivos.filter((f) => !primeras.includes(f))];
      datos.editarAviso(id, aNuevo(a), final);
      return `ok: fotos del aviso n.º ${id} reordenadas (${final.length} en total). ${urlSitio}/a/${id}`;
    },

    estadisticas: fotoDelSitio,

    busquedas() {
      const hoy = Date.now();
      return datos.listarBusquedas().slice(0, 40).map((b) => {
        const visibleHasta = b.publicaDesde ? Date.parse(b.publicaDesde) + DIAS_SE_BUSCAN * 864e5 : 0;
        return {
          id: b.id, rubro: b.rubro, queBusca: b.titulo || b.que, detalle: b.detalle || undefined, presupuesto: b.presupuesto || undefined,
          dioPermiso: b.permiso, seMuestraEnElSitio: visibleHasta > hoy, llego: b.creadoEn,
          estado: visibleHasta > hoy ? "se muestra" : b.publicaDesde ? "se mostró y venció" : b.permiso ? "espera tu OK (dio permiso)" : "espera: no dio permiso todavía",
        };
      });
    },
    publicarBusqueda(id, c) {
      const b = datos.listarBusquedas().find((x) => x.id === id);
      if (!b) return `error: no existe el pedido n.º ${id}`;
      if (!b.permiso && !c.conPermiso) return `error: el pedido n.º ${id} no tiene permiso para mostrarse. Preguntale a la persona y, si dice que sí, publicalo con conPermiso=true.`;
      const titulo = (c.titulo ?? (b.titulo || b.que)).replace(/\s+/g, " ").trim().slice(0, 60);
      const detalle = (c.detalle ?? (b.detalle || (b.presupuesto ? `Hasta ${b.presupuesto.replace(/^hasta\s*/i, "")}` : ""))).replace(/\s+/g, " ").trim().slice(0, 80);
      const r = datos.cambiarBusqueda(id, { publica: true, titulo, detalle, conPermiso: c.conPermiso === true });
      return r === "ok" ? `ok: el pedido n.º ${id} ya se muestra en Se busca por ${DIAS_SE_BUSCAN} días: «${titulo}${detalle ? ` · ${detalle}` : ""}». ${urlSitio}/#se-buscan` : `error: no se pudo (${r})`;
    },
    ocultarBusqueda(id) {
      const r = datos.cambiarBusqueda(id, { publica: false });
      return r === "ok" ? `ok: el pedido n.º ${id} ya no se muestra (sigue guardado).` : `error: no existe el pedido n.º ${id}`;
    },
  };
}
