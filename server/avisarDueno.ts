// Avisarle a quien mandó un aviso que ya está publicado.
//
//  (a) Siempre: queda anotado «falta avisarle» (tabla `avisar_dueno`, la llena un disparador al publicarse) y Felipe lo manda con un
//      toque desde Telegram o el panel. El mensaje ya va escrito.
//  (b) Solo con AVISAR_PUBLICADO=1 y las variables de WhatsApp: sale por la API oficial, con una plantilla aprobada por Meta.
//
// Una fila por aviso, para siempre: ocultarlo y volver a publicarlo no avisa dos veces. Solo los que entraron por el formulario
// público. El mensaje automático espera dos minutos, por si Felipe se arrepiente y lo oculta. Solo se reintenta cuando Meta dijo que no
// lo tomó por exceso de envíos; si no se sabe si salió, no se repite: queda para Felipe y se lo cuenta.
import { linkParaCompartir, PLANTILLA_PUBLICADO, primerNombre } from "../shared/avisoPublicado.ts";
import type { AvisoAdmin } from "../shared/tipos.ts";
import { linkWA, numeroWA, telefonoArgentino } from "../shared/whatsapp.ts";
import { mensajePublicado } from "../shared/avisoPublicado.ts";
import { SITE_URL } from "./config.ts";
import { faltanParaMandar, mandarPlantilla, type EstadoEntrega } from "./confirmacionWA.ts";
import * as datos from "./db.ts";
import { db } from "./db.ts";
import { notificar, type Boton, type Notificador } from "./notificar.ts";

const ESPERA_MS = 2 * 60_000, DIA = 864e5, INTENTOS = 3;
/** Por teléfono y por día: más que eso, Felipe decide. */
const POR_TELEFONO = 3;
const pedido = process.env.AVISAR_PUBLICADO === "1", plantilla = process.env.WA_PLANTILLA_PUBLICADO?.trim() ?? "";
const faltan = [...faltanParaMandar, ...(plantilla ? [] : ["WA_PLANTILLA_PUBLICADO"]), ...(/^https:/.test(SITE_URL) ? [] : ["SITE_URL con https"])];

/** Lo de afuera, para poder imitarlo en las pruebas. */
export const entorno: { activo: boolean; ahora: () => number; enviar: typeof fetch; notificar: Pick<Notificador, "decision"> } = { activo: pedido && !faltan.length, ahora: Date.now, enviar: (...x) => fetch(...x), notificar };

type Fila = Record<string, unknown>;
const fila = (id: number): Fila | undefined => db.prepare("SELECT * FROM avisar_dueno WHERE aviso = ?").get(id) as Fila | undefined;

/** ¿Lo va a mandar el sitio? Mientras tanto no se le pide a Felipe. */
function saleSolo(id: number): boolean {
  const f = entorno.activo ? fila(id) : undefined;
  return !!f && (f.estado === "enviando" || (f.estado === "falta" && !f.detalle && Number(f.creado) > entorno.ahora() - DIA));
}
datos.alDueno.saleSolo = saleSolo;

/** Felipe ya le escribió, o decidió que no hace falta. */
export function marcar(id: number, estado: "avisado" | "descartado"): boolean {
  return db.prepare("INSERT INTO avisar_dueno (aviso, estado, creado, hecho) SELECT id, ?, ?, ? FROM avisos WHERE id = ? ON CONFLICT (aviso) DO UPDATE SET estado = excluded.estado, hecho = excluded.hecho, detalle = '' WHERE estado <> 'enviado'")
    .run(estado, entorno.ahora(), entorno.ahora(), id).changes > 0 || fila(id)?.estado === "enviado";
}

/** Lo que va debajo de «Publicado» en Telegram: qué falta hacer con el dueño, y los botones para hacerlo. */
export function despuesDePublicar(id: number): { texto: string; botones: Boton[] } {
  const a = datos.obtenerAdmin(id), f = fila(id), nombre = primerNombre(a?.nombre ?? "") || "quien lo mandó";
  if (!a || a.estado !== "publicado" || !a.telefono || !SITE_URL) return { texto: "", botones: [] };
  if (f?.estado === "avisado" || f?.estado === "enviado") return { texto: `A ${nombre} ya le avisamos.`, botones: [] };
  if (f?.estado === "descartado") return { texto: "", botones: [] };
  const privado: Boton[] = [{ text: "Pasarle su link privado", callback_data: `aviso:link:${id}` }];
  if (saleSolo(id)) return { texto: `En un par de minutos le mando el WhatsApp a ${nombre}. Si no sale, te aviso.`, botones: privado };
  return { texto: `Falta avisarle a ${nombre}: el mensaje ya está escrito.`, botones: botonesAvisar(a).concat(privado) };
}
function botonesAvisar(a: AvisoAdmin): Boton[] {
  const wa = linkWA(a.telefono, mensajePublicado(a, SITE_URL));
  return wa ? [{ text: `Avisarle a ${primerNombre(a.nombre) || "quien lo mandó"}`.slice(0, 40), url: wa }, { text: "Ya le avisé", callback_data: `aviso:avisado:${a.id}` }] : [];
}

// ---------- El envío automático ----------
/** Por qué este no puede salir solo («» = puede). */
function motivo(a: AvisoAdmin): string {
  const mando = String(db.prepare("SELECT telefono FROM verificaciones WHERE aviso = ?").get(a.id)?.telefono ?? ""), tel = numeroWA(a.telefono);
  if (!mando || mando !== tel) return "el teléfono no es el que puso en el formulario";
  if (!telefonoArgentino(a.telefono)) return "el número no parece argentino";
  if (!primerNombre(a.nombre)) return "no tiene nombre";
  const hoy = db.prepare("SELECT a.telefono FROM avisar_dueno d JOIN avisos a ON a.id = d.aviso WHERE d.estado = 'enviado' AND d.hecho > ?").all(entorno.ahora() - DIA).filter((x) => numeroWA(String(x.telefono)) === tel).length;
  return hoy >= POR_TELEFONO ? `hoy ya le mandé ${hoy} mensajes` : "";
}
const pasarAFelipe = (id: number, detalle: string) => db.prepare("UPDATE avisar_dueno SET estado = 'falta', detalle = ?, contado = 0 WHERE aviso = ? AND estado IN ('falta', 'enviando', 'enviado')").run(detalle.slice(0, 160), id);

let andando = false;
/** Manda los que ya cumplieron la espera y le cuenta a Felipe los que no salieron. */
export async function pasada(): Promise<void> {
  if (!entorno.activo || andando) return;
  andando = true;
  try {
    const t = entorno.ahora();
    for (const f of db.prepare("SELECT aviso, intentos FROM avisar_dueno WHERE estado = 'falta' AND detalle = '' AND creado > ? AND creado <= ? AND proximo <= ? ORDER BY creado").all(t - DIA, t - ESPERA_MS, t)) {
      const id = Number(f.aviso), a = datos.obtenerAdmin(id);
      if (!a || a.estado !== "publicado" || !datos.obtenerPublico(id)) continue; // oculto o en pausa: no se le manda un link que no abre
      const no = motivo(a);
      if (no) { pasarAFelipe(id, no); continue; }
      // Se anota antes de mandar: si el servidor se apaga en el medio, no se repite.
      if (!db.prepare("UPDATE avisar_dueno SET estado = 'enviando', intentos = intentos + 1 WHERE aviso = ? AND estado = 'falta'").run(id).changes) continue;
      const limpio = (s: string) => s.replace(/\s+/g, " ").trim();
      const r = await mandarPlantilla(entorno.enviar, numeroWA(a.telefono), plantilla, [{ type: "body", parameters: [primerNombre(a.nombre), limpio(a.titulo), linkParaCompartir(SITE_URL, id)].map((text) => ({ type: "text", text })) }]);
      if (r.id) db.prepare("UPDATE avisar_dueno SET estado = 'enviado', hecho = ?, mensaje = ? WHERE aviso = ? AND estado = 'enviando'").run(entorno.ahora(), r.id, id);
      else if (r.reintentar && Number(f.intentos) + 1 < INTENTOS) db.prepare("UPDATE avisar_dueno SET estado = 'falta', proximo = ? WHERE aviso = ? AND estado = 'enviando'").run(entorno.ahora() + 5 * 60_000 * (Number(f.intentos) + 1), id);
      else if (fila(id)?.estado === "enviando") pasarAFelipe(id, r.motivo);
    }
    for (const f of db.prepare("SELECT aviso, detalle FROM avisar_dueno WHERE estado = 'falta' AND detalle <> '' AND contado = 0").all()) {
      const a = datos.obtenerAdmin(Number(f.aviso));
      const listo = !a || a.estado !== "publicado" || !a.telefono || (await entorno.notificar.decision(`No le pude avisar a ${primerNombre(a.nombre) || "quien lo mandó"} que salió el n.° ${a.id}, «${a.titulo}»: ${String(f.detalle)}.\nMandáselo vos con el botón.`, botonesAvisar(a)));
      if (!listo) return; // Telegram caído: en la próxima pasada
      db.prepare("UPDATE avisar_dueno SET contado = 1 WHERE aviso = ?").run(Number(f.aviso));
    }
  } catch (err) {
    console.error(new Date().toISOString(), "avisar al dueño:", err instanceof Error ? err.message : "error");
  } finally {
    andando = false;
  }
}

/** Lo que cuenta Meta después de aceptar el mensaje: si no se entregó, le toca a Felipe. */
export function entregas(l: EstadoEntrega[]): void {
  for (const e of l) if (e.status === "failed") {
    const f = db.prepare("SELECT aviso FROM avisar_dueno WHERE mensaje = ? AND estado = 'enviado'").get(e.id);
    if (f) pasarAFelipe(Number(f.aviso), "WhatsApp no se lo pudo entregar");
  }
}

export function iniciarAvisarDueno(): void {
  if (pedido && faltan.length) console.warn(`AVISAR_PUBLICADO está prendido, pero falta ${faltan.join(", ")}: el aviso al dueño sigue a mano.`);
  if (!entorno.activo) return;
  console.log(`Aviso de publicación por WhatsApp activo. La plantilla «${plantilla}» tiene que decir:\n${PLANTILLA_PUBLICADO}`);
  for (const f of db.prepare("SELECT aviso FROM avisar_dueno WHERE estado = 'enviando'").all()) pasarAFelipe(Number(f.aviso), "se cortó mientras salía y puede que le haya llegado");
  const p = () => void pasada();
  p();
  setInterval(p, 30_000).unref();
}
