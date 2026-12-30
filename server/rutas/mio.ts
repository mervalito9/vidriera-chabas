// El link privado del dueño (/api/mio, con la llave en la cabecera x-llave) y su parte en el panel (/api/admin/dueno).
import { linkWA } from "../../shared/whatsapp.ts";
import { exigirAdmin } from "../auth.ts";
import { sitioDe } from "../config.ts";
import { obtenerAdmin } from "../db.ts";
import { ErrorHttp, crearLimitador, json, leerJson } from "../http.ts";
import { anularLinkDueno, avisoDeLlave, cambiarMio, crearLinkDueno, deshacerCambio, marcarListo, mensajePublicado, panelDuenos, verMiAviso } from "../mio.ts";
import { notificar } from "../notificar.ts";
import { idDe, type Rutas } from "./comun.ts";

const MAX = 4_000;
const limitePedidos = crearLimitador(120, 10 * 60_000);
const limiteFallos = crearLimitador(20, 15 * 60_000);

export const rutasMio: Rutas = async (p) => {
  const { req, res, metodo, ip, recurso, a1, a2 } = p;

  if (recurso === "mio" && !a1) {
    limitePedidos(ip);
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    const id = avisoDeLlave(req.headers["x-llave"]);
    if (id === null) {
      limiteFallos(ip);
      throw new ErrorHttp(404, "Este link ya no anda. Pedile uno nuevo a Felipe.");
    }
    if (metodo === "GET") { json(res, 200, verMiAviso(id)); return true; }
    if (metodo === "POST") {
      const c = (await leerJson(req, MAX)) as Record<string, unknown>;
      // Mientras llegaba el pedido la llave pudo anularse: se mira de nuevo justo antes de cambiar.
      if (avisoDeLlave(req.headers["x-llave"]) !== id) throw new ErrorHttp(404, "Este link ya no anda. Pedile uno nuevo a Felipe.");
      const texto = cambiarMio(id, c);
      json(res, 200, verMiAviso(id));
      if (texto) notificar.cambioDueno(`${texto}\n${c.accion === "pedido" ? "Editalo" : "Si no va, deshacelo"} en ${sitioDe(req) || "el sitio"}/#admin`);
      return true;
    }
    throw new ErrorHttp(405, "Método no permitido.");
  }

  if (recurso !== "admin" || a1 !== "dueno") return false;
  exigirAdmin(req);
  if (!a2 && metodo === "GET") { json(res, 200, panelDuenos()); return true; }
  if (!a2) return false;
  const id = idDe(a2);
  if (metodo === "POST") {
    const { vence, nuevo } = (await leerJson(req, MAX)) as { vence?: unknown; nuevo?: unknown };
    const url = crearLinkDueno(id, sitioDe(req));
    const a = obtenerAdmin(id)!;
    const nombre = a.nombre.trim().split(/\s+/)[0] ?? "";
    const sigue = a.operacion === "alquiler" ? "sigue en alquiler" : "sigue en venta";
    const mensaje = nuevo === true ? mensajePublicado(a, `${sitioDe(req)}/a/${id}`, url) : `Hola${nombre ? ` ${nombre}` : ""}! Soy Felipe, de Vidriera Chabás. ${vence === true
      ? `Tu aviso «${a.titulo}» está por vencer. Si ${sigue}, renovalo desde este link. Si no, marcalo ahí mismo:`
      : `Con este link manejás vos tu aviso «${a.titulo}»: ves cuántos lo miraron, cambiás el precio o lo marcás ${a.operacion === "alquiler" ? "alquilado" : "vendido"}.`}\n${url}\nEs solo tuyo: no lo reenvíes, porque quien lo tenga puede cambiar el aviso.`;
    json(res, 201, { url, wa: linkWA(a.telefono, mensaje) });
    return true;
  }
  if (metodo === "DELETE") { anularLinkDueno(id); json(res, 200, { ok: true }); return true; }
  if (metodo === "PATCH") {
    const { accion } = (await leerJson(req, MAX)) as { accion?: unknown };
    if (accion === "deshacer") deshacerCambio(id);
    else if (accion === "listo") marcarListo(id);
    else throw new ErrorHttp(400, "Pedido inválido.");
    json(res, 200, { ok: true });
    return true;
  }
  return false;
};
