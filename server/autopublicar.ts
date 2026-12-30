// APAGADA desde el 30/12/2026: Felipe quiere dar siempre el último OK. Hoy de acá se usan la confirmación del número (obligatoria para
// lo que llega por el formulario: sin ella el aviso no se revisa ni le llega a Felipe), los botones de Telegram y los antecedentes del
// teléfono; la revisión que ve Felipe está en revision.ts. Lo demás queda por si algún día se quiere, y solo se prende con la
// variable AUTOPUBLICAR=1 en el servidor (el panel no puede). Aun así, sale solo lo que la revisión dio en verde.
//
// Autopublicación: quien manda un aviso confirma por WhatsApp que es suyo y, si no hay ninguna duda, sale solo.
//
// Cómo funciona: el formulario deja el aviso pendiente con un código de un solo uso (tabla `verificaciones`). La persona manda
// ese código al WhatsApp del sitio; el webhook (confirmacionWA.ts) lo recibe y el número que lo manda tiene que ser el del
// aviso. Con eso y con lo que contestó la IA (mejorar.ts, la misma llamada de siempre) se decide UNA vez por aviso.
// Todo lo que haga dudar lo deja pendiente, con el motivo. Nunca rechaza ni borra. Modos: apagado, prueba, encendido.
//
// Carreras: la decisión es una sola transacción sin esperas en el medio, y arranca releyendo el aviso. Lo que quede a mitad por un
// reinicio lo retoma la pasada de cada 30 segundos, que también reintenta los Telegram que no salieron.
import { createHash, randomBytes, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { RUBROS, USADOS_PUBLICO, WA_NUMERO } from "../shared/config.ts";
import type { Autopublicar, AvisoAdmin, DecisionAuto, EstadoPublicacion, ModoAuto, RespuestaPublicacion } from "../shared/tipos.ts";
import { principales } from "../shared/revision.ts";
import { slug } from "../shared/texto.ts";
import { linkWA, numeroWA } from "../shared/whatsapp.ts";
import { mensajePrivado, primerNombre } from "../shared/avisoPublicado.ts";
import { despuesDePublicar, marcar } from "./avisarDueno.ts";
import { SITE_URL } from "./config.ts";
import { waRecepcion, type MensajeWA } from "./confirmacionWA.ts";
import * as datos from "./db.ts";
import { FOTOS_DIR, db } from "./db.ts";
import { dolar } from "./dolar.ts";
import { motivoDePrecio, motivosDeIA, motivosDeTexto, textoDe, textoSeguro, tituloParecido } from "./filtroAuto.ts";
import { animada } from "./fotosRevision.ts";
import { FOTOS_PARA_IA } from "./mejorar.ts";
import { crearLinkDueno, tuvoLink } from "./mio.ts";
import { notificar, textoPrecio, type Boton, type Notificador } from "./notificar.ts";

/** A los 7 días sin confirmar sale de la vista de Felipe. El código sigue sirviendo: si confirma después, vuelve. */
const VENCE_MS = 7 * 864e5;
/** Cuánto vale haber confirmado un número desde un celular. */
const CONFIADO_MS = 90 * 864e5;
/** Cuánto se espera a la IA desde que la persona confirmó. Después, queda para Felipe. */
const ESPERA_IA_MS = 15 * 60_000;
const POR_TELEFONO = 2;
const TOPE_DIA = 10;
const MODOS: ModoAuto[] = ["apagado", "prueba", "encendido"];

/** Lo de afuera, junto, para poder imitarlo en las pruebas. `iaActiva` la pone mejoras.ts.
 * `alConfirmar`: pone el aviso a ordenar y a revisar (lo pone mejoras.ts). `waListo`: el sitio recibe los mensajes solo; hace falta el número que atiende Meta. */
export const entorno: { permitido: boolean; iaActiva: boolean; waListo: boolean; ahora: () => number; notificar: Pick<Notificador, "decision">; alConfirmar: (id: number) => void } = { permitido: process.env.AUTOPUBLICAR === "1", iaActiva: false, waListo: waRecepcion && !!numeroWA(process.env.WA_VERIFICAR_NUMERO ?? ""), ahora: Date.now, notificar, alConfirmar: () => {} };
let arranque = entorno.ahora();

// ---------- Modo y tope ----------
const ajuste = (clave: string): string => String(db.prepare("SELECT valor FROM ajustes WHERE clave = ?").get(clave)?.valor ?? "");
const ponerAjuste = (clave: string, valor: string) => db.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").run(clave, valor);
export const modo = (): ModoAuto => (entorno.permitido ? (MODOS.find((m) => m === ajuste("autopublicar")) ?? "encendido") : "apagado");
const topeDia = (): number => Number(ajuste("autopublicar_tope")) || TOPE_DIA;
/** ¿Puede salir un aviso sin que Felipe lo mire? */
export const automatico = (): boolean => modo() === "encendido" && entorno.waListo;

/** Cambia el modo. No hay ninguna ruta que lo llame: sin AUTOPUBLICAR=1 no tiene efecto. false si no es válido. */
export function configurar(c: { modo?: unknown; topeDia?: unknown }): boolean {
  const m = MODOS.find((x) => x === c.modo), t = c.topeDia === undefined ? topeDia() : c.topeDia;
  if (!m || typeof t !== "number" || !Number.isInteger(t) || t < 1 || t > 50) return false;
  ponerAjuste("autopublicar", m);
  ponerAjuste("autopublicar_tope", String(t));
  // Apagarlo corta también lo que estaba en camino: si se prende otro día, no salen avisos viejos de golpe.
  if (m === "apagado") db.prepare("UPDATE verificaciones SET decidido = ? WHERE verificado IS NOT NULL AND decidido IS NULL").run(entorno.ahora());
  return true;
}

/** Cuántos salieron solos hoy (hora argentina). En prueba cuentan los que hubieran salido, para que el tope se comporte igual. */
function hoy(): number {
  const dia = new Date(entorno.ahora() - 3 * 36e5).toISOString().slice(0, 10);
  return Number(db.prepare("SELECT COUNT(*) AS n FROM autopub_decisiones WHERE decision <> 'a mano' AND cuando >= ?").get(`${dia}T03:00:00.000Z`)?.n);
}
export function estadoPanel(): Autopublicar {
  const filas = db.prepare("SELECT aviso, titulo, cuando, decision, motivos FROM autopub_decisiones ORDER BY id DESC LIMIT 20").all();
  return { modo: modo(), topeDia: topeDia(), whatsappListo: entorno.waListo, hoy: hoy(), ultimas: filas.map((f) => ({ id: Number(f.aviso), titulo: String(f.titulo), cuando: String(f.cuando), decision: f.decision as DecisionAuto["decision"], motivos: JSON.parse(String(f.motivos)) as string[] })) };
}

// ---------- Del formulario ----------
const LETRAS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sin las que se confunden (I, L, O, 0, 1)
/** `equipo`: el código al azar que guarda ese celular. En la base queda solo la huella, atada al número. */
export const nuevaVerificacion = (equipo: unknown = "", telefono = ""): { seguimiento: string; codigo: string; vence: number; equipo: string } => ({
  seguimiento: randomBytes(16).toString("hex"),
  codigo: `VC-${Array.from({ length: 6 }, () => LETRAS[randomInt(LETRAS.length)]).join("")}`,
  vence: entorno.ahora() + VENCE_MS,
  equipo: typeof equipo === "string" && /^[0-9a-f]{32}$/.test(equipo) && numeroWA(telefono) ? createHash("sha256").update(`${equipo}|${numeroWA(telefono)}`).digest("hex") : "",
});

/** El mensaje que manda la persona. Si le llega a Felipe, lleva el link que le abre ese aviso en el panel (sin sesión no muestra nada). */
function verificarDe(codigo: string, titulo: string, sitio: string): { codigo: string; link: string; automatico: boolean } {
  const texto = `Hola! Confirmo mi aviso «${titulo}» en Vidriera Chabás. Código: ${codigo}`;
  return entorno.waListo ? { codigo, link: linkWA(process.env.WA_VERIFICAR_NUMERO ?? "", texto), automatico: true }
    : { codigo, link: linkWA(WA_NUMERO, sitio ? `${texto}\n${sitio}/#confirmar--${codigo}` : texto), automatico: false };
}

/** Lo que se le contesta al formulario (y al mismo aviso mandado dos veces: recibe el mismo código). */
export function respuestaDe(id: number, sitio = SITE_URL): Pick<RespuestaPublicacion, "seguimiento" | "verificar" | "confirmado"> {
  const f = db.prepare("SELECT v.seguimiento, v.codigo, v.verificado, a.titulo FROM verificaciones v JOIN avisos a ON a.id = v.aviso WHERE v.aviso = ?").get(id);
  const codigo = String(f?.codigo ?? "");
  return { seguimiento: String(f?.seguimiento ?? randomBytes(16).toString("hex")), verificar: codigo ? verificarDe(codigo, String(f?.titulo), sitio) : null, confirmado: !!f?.verificado };
}

/** En qué está un aviso, para quien lo mandó. Del teléfono, solo cómo termina; sin los motivos de la revisión. */
export function estadoDe(seguimiento: string, sitio = SITE_URL): EstadoPublicacion | null {
  const f = db.prepare("SELECT v.*, a.estado, a.titulo, a.telefono AS tel, a.publicado_en FROM verificaciones v JOIN avisos a ON a.id = v.aviso WHERE v.seguimiento = ?").get(seguimiento);
  if (!f) return null;
  const id = Number(f.aviso), codigo = String(f.codigo), r = { id, titulo: String(f.titulo), fin: numeroWA(String(f.tel)).slice(-4), verificar: codigo ? verificarDe(codigo, String(f.titulo), sitio) : null };
  if (f.estado === "publicado") return { ...r, estado: "publicado", ...(datos.obtenerPublico(id) ? { link: `/a/${id}` } : {}) };
  if (f.estado !== "pendiente" || !codigo || f.publicado_en) return { ...r, estado: "a_mano" };
  if (!f.verificado) return { ...r, estado: "esperando", ...(f.nota ? { otroNumero: true } : {}) };
  return { ...r, estado: f.decidido && modo() !== "apagado" ? "a_mano" : "revisando" };
}

// ---------- Confirmar el número ----------
/** Deja confirmado el aviso, y los otros que ese mismo celular mandó con ese mismo número. Va adentro de una transacción. */
function confirmar(id: number, reconocido = false): number[] {
  const t = entorno.ahora(), f = db.prepare("SELECT v.*, a.telefono AS tel FROM verificaciones v JOIN avisos a ON a.id = v.aviso WHERE v.aviso = ? AND v.codigo <> '' AND v.verificado IS NULL").get(id);
  if (!f) return [];
  const tel = numeroWA(String(f.tel)), propio = !!f.equipo && f.telefono === tel;
  const hermanos = !propio ? [] : db.prepare("SELECT v.aviso, a.telefono AS tel FROM verificaciones v JOIN avisos a ON a.id = v.aviso WHERE v.equipo = ? AND v.aviso <> ? AND v.codigo <> '' AND v.verificado IS NULL AND a.estado = 'pendiente'").all(f.equipo!, id).filter((x) => numeroWA(String(x.tel)) === tel).map((x) => Number(x.aviso));
  if (propio && !reconocido) db.prepare("INSERT INTO telefonos_confirmados (equipo, hasta) VALUES (?, ?) ON CONFLICT (equipo) DO UPDATE SET hasta = excluded.hasta").run(f.equipo!, t + CONFIADO_MS);
  const ids = [id, ...hermanos];
  for (const x of ids) {
    db.prepare("UPDATE verificaciones SET verificado = ?, telefono = ?, nota = '', decidido = CASE WHEN ? OR vence < ? THEN ? END WHERE aviso = ?").run(t, tel, modo() === "apagado" ? 1 : 0, t, t, x);
    // Si Felipe lo había mirado antes de que confirmara, el Telegram sale igual ahora.
    db.prepare("DELETE FROM revisiones WHERE aviso = ? AND estado = 'sin objeto'").run(x);
    db.prepare("UPDATE revisiones SET avisado = NULL, pedida = 0, listo = CASE WHEN listo IS NULL THEN NULL ELSE ? END WHERE aviso = ?").run(t, x);
  }
  return ids;
}
/** Recién con el número confirmado se ordena y se revisa (y se gasta en IA). */
function arrancar(ids: number[]): void {
  for (const id of ids) {
    if (datos.obtenerAdmin(id)?.estado !== "pendiente") continue; // Felipe ya lo resolvió
    entorno.alConfirmar(id);
    void revisar(id);
  }
}
function enTransaccion<T>(hacer: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try { const r = hacer(); db.exec("COMMIT"); return r; } catch (err) { db.exec("ROLLBACK"); throw err; }
}
/** Felipe miró el chat y es el mismo número. Tocar dos veces no cambia nada. Devuelve los que quedaron confirmados ahora. */
export function confirmarNumero(id: number): number[] {
  const ids = enTransaccion(() => confirmar(id));
  arrancar(ids);
  return ids;
}
/** Un aviso recién mandado desde un celular que ya confirmó ese número. false = hay que pedirle el mensaje. */
export function reconocer(id: number): boolean {
  if (!db.prepare("SELECT 1 FROM verificaciones v JOIN telefonos_confirmados t ON t.equipo = v.equipo WHERE v.aviso = ? AND v.equipo <> '' AND t.hasta > ?").get(id, entorno.ahora())) return false;
  const ids = enTransaccion(() => confirmar(id, true));
  arrancar(ids);
  return ids.length > 0;
}
/** El mensaje llegó desde otro número: queda sin confirmar, y a quien lo mandó se le dice. */
export function noCoincide(id: number): void { db.prepare("UPDATE verificaciones SET nota = 'El mensaje te llegó desde otro número', dijo = NULL WHERE aviso = ? AND verificado IS NULL").run(id); }
/** La persona dice que ya mandó el mensaje. No confirma nada: solo se le muestra a Felipe, por si se le pasó en el chat. */
export function dijoQueMando(seguimiento: string): boolean { return db.prepare("UPDATE verificaciones SET dijo = COALESCE(dijo, ?) WHERE seguimiento = ?").run(entorno.ahora(), seguimiento).changes > 0; }
export function recordado(id: number): void { db.prepare("UPDATE verificaciones SET recordado = ? WHERE aviso = ? AND verificado IS NULL").run(entorno.ahora(), id); }

/** El link privado del dueño, para quien mandó el aviso: una sola vez, ya publicado y solo si nunca tuvo uno (crear otro anularía
 * el que ya tiene, y si Felipe lo anuló no vuelve solo). Tampoco si Felipe le cambió el teléfono: puede ser de otra persona. */
export function entregarLinkDueno(seguimiento: string, sitio: string): { link: string | null } | null {
  const f = db.prepare("SELECT v.codigo, v.telefono AS mando, v.link_dueno, a.id, a.estado, a.telefono FROM verificaciones v JOIN avisos a ON a.id = v.aviso WHERE v.seguimiento = ?").get(seguimiento);
  if (!f) return null;
  const va = !f.link_dueno && f.estado === "publicado" && f.mando === numeroWA(String(f.telefono));
  return { link: va ? crearLinkDueno(Number(f.id), sitio) : null };
}

// ---------- Del WhatsApp ----------
/** Los mensajes que llegaron con un código. Meta puede repetir el mismo evento: cada mensaje cuenta una vez. */
export function recibirMensajes(mensajes: MensajeWA[]): void {
  const tocados: number[] = [];
  db.exec("BEGIN IMMEDIATE");
  try {
    const t = entorno.ahora();
    for (const m of mensajes) {
      const codigo = /\bVC-[A-Z0-9]{6}\b/i.exec(m.texto)?.[0].toUpperCase();
      if (!codigo) continue;
      if (m.id && !db.prepare("INSERT OR IGNORE INTO wa_vistos (id, cuando) VALUES (?, ?)").run(m.id, t).changes) continue;
      const f = db.prepare("SELECT v.*, a.telefono AS tel FROM verificaciones v JOIN avisos a ON a.id = v.aviso WHERE v.codigo = ?").get(codigo);
      if (!f || f.verificado) continue;
      const id = Number(f.aviso);
      // WhatsApp manda siempre el número con el código de país; sin el 54 no es un celular de acá aunque los dígitos coincidan.
      // Se compara con el teléfono que tiene ahora el aviso: Felipe pudo corregirlo.
      const de = /^54\d{10,11}$/.test(m.de) ? numeroWA(m.de) : "";
      if (!de || de !== numeroWA(String(f.tel))) {
        const nota = m.de ? `El código llegó desde otro número (termina en ${m.de.slice(-4)})` : "El código llegó sin el número de quien lo mandó";
        // Un solo aviso a Felipe por aviso (con la autopublicación apagada, ninguno: lo ve en el panel). Si después lo manda bien, sigue su camino.
        if (!f.nota && modo() !== "apagado") anotar(id, "a mano", [nota]);
        db.prepare("UPDATE verificaciones SET nota = ? WHERE aviso = ?").run(nota, id);
        continue;
      }
      if (Number(f.vence) < t && modo() !== "apagado") anotar(id, "a mano", ["Mandó el código después de los 7 días"]);
      tocados.push(...confirmar(id));
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err; // Meta lo manda de nuevo
  }
  void avisarDecisiones();
  arrancar(tocados);
}

// ---------- Decidir ----------
type Fila = Record<string, unknown>;
const fila = (id: number): Fila | undefined => db.prepare("SELECT v.*, a.actualizado_en FROM verificaciones v JOIN avisos a ON a.id = v.aviso WHERE v.aviso = ?").get(id) as Fila | undefined;
/** En prueba y sin WhatsApp configurado se decide igual, para poder probar el filtro. */
const sinVerificar = (): boolean => modo() === "prueba" && !entorno.waListo;
const toca = (f: Fila | undefined): f is Fila => !!f && modo() !== "apagado" && !!f.codigo && !f.decidido && (!!f.verificado || sinVerificar());
/** ¿Ya hay una decisión sobre este aviso? (Con la autopublicación apagada, nunca.) */
export const yaDecidido = (id: number): boolean => !!db.prepare("SELECT 1 FROM autopub_decisiones WHERE aviso = ?").get(id);
/** ¿Va a haber una decisión enseguida? Entonces el mensaje «ordené el aviso» sobra. */
export const porDecidir = (id: number): boolean => toca(fila(id));

const enCurso = new Set<number>(), otraVez = new Set<number>();
/** Revisa un aviso si ya le toca. Se puede llamar de más: decide una sola vez. */
export async function revisar(id: number): Promise<void> {
  if (enCurso.has(id)) { otraVez.add(id); return; }
  if (!toca(fila(id))) return avisarDecisiones();
  enCurso.add(id);
  try {
    decidir(id);
  } catch (err) {
    console.error(new Date().toISOString(), `autopublicar, aviso ${id}:`, err instanceof Error ? err.message : "error");
    try { cerrar(id, () => anotar(id, "a mano", ["Falló el control automático"])); } catch { /* la próxima pasada prueba de nuevo */ }
  } finally {
    enCurso.delete(id);
  }
  if (otraVez.delete(id)) return revisar(id);
  await avisarDecisiones();
}

/** Sin nada asíncrono adentro: nadie puede cambiar el aviso entre que se mira y se publica. */
function decidir(id: number): void {
  const f = fila(id), a = datos.obtenerAdmin(id);
  if (!toca(f) || !a) return;
  if (a.estado !== "pendiente") return cerrar(id, () => {}); // Felipe ya lo resolvió a mano
  const m = a.mejora, motivos: string[] = [];
  if (f.verificado && f.telefono !== numeroWA(a.telefono)) motivos.push("El teléfono del aviso cambió después de confirmar");
  if (f.version !== f.actualizado_en) motivos.push("Se editó después de mandarlo");
  if (a.confirmacionWA === "desconocido por el contacto") motivos.push("El contacto dijo que el aviso no es suyo");
  motivos.push(...motivosFijos(a));
  const r = a.revision;
  if (r?.estado === "lista" && (r.color !== "verde" || r.vieja)) motivos.push(...(r.vieja ? ["La revisión es de antes de un cambio"] : ["La revisión no dio verde", ...principales(r, a.fotos)]));
  if (!entorno.iaActiva) motivos.push("El asistente de IA está apagado");
  else if (!m || m.estado === "trabajando" || r?.estado !== "lista") {
    if (entorno.ahora() - Math.max(Number(f.verificado ?? f.creado), arranque) < ESPERA_IA_MS) return; // avisa mejoras.ts cuando termina
    motivos.push("La IA tardó demasiado"); // o la revisión no terminó
  } else if (m.estado === "lista" && m.propuesta) motivos.push(...motivosDeIA(a, m.propuesta));
  else motivos.push(m.estado === "error" ? `La IA no lo pudo revisar${m.error ? `: ${m.error.slice(0, 120)}` : ""}` : "Ya lo estabas revisando en el panel");

  cerrar(id, () => {
    if (motivos.length) return anotar(id, "a mano", motivos);
    if (modo() === "prueba") return anotar(id, "hubiera publicado", f.verificado ? [] : ["Faltaría que confirme por WhatsApp"]);
    const original = JSON.stringify({ titulo: a.titulo, descripcion: a.descripcion, datos: a.datos, fotos: datos.archivosDe(id), foco: a.foco });
    publicar(a, true);
    anotar(id, "publicado", [], original);
  });
}

/** Una sola transacción: o queda todo hecho, o nada. */
function cerrar(id: number, hacer: () => void): void {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE verificaciones SET decidido = ? WHERE aviso = ?").run(entorno.ahora(), id);
    hacer();
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
function anotar(id: number, decision: DecisionAuto["decision"], motivos: string[], original = ""): void {
  db.prepare("INSERT INTO autopub_decisiones (aviso, titulo, cuando, decision, motivos, original) SELECT id, titulo, ?, ?, ?, ? FROM avisos WHERE id = ?").run(new Date(entorno.ahora()).toISOString(), decision, JSON.stringify(motivos), original, id);
}

/** Lo mismo que «Publicar» en el panel (actualizarAviso). Con `prolijo`, antes pone el texto de la IA si pasa el control mecánico. */
function publicar(a: AvisoAdmin, prolijo: boolean): void {
  const p = a.mejora?.estado === "lista" ? a.mejora.propuesta : null;
  if (prolijo && p && textoSeguro(a, p)) {
    const archivos = datos.archivosDe(a.id), foco = p.ordenFotos[0] === 0 ? a.foco : null; // el encuadre era de la tapa anterior
    db.prepare("UPDATE avisos SET titulo = ?, descripcion = ?, datos = ?, foco = ? WHERE id = ?").run(p.titulo, p.descripcion, JSON.stringify(p.datos), foco ? JSON.stringify(foco) : "", a.id);
    if (p.ordenFotos.length === archivos.length) p.ordenFotos.forEach((de, orden) => db.prepare("UPDATE fotos SET orden = ? WHERE aviso_id = ? AND archivo = ?").run(orden, a.id, archivos[de]!));
    datos.guardarMejora(a.id, { ...a.mejora!, estado: "usada" });
  }
  datos.actualizarAviso(a.id, { estado: "publicado" });
}

/** Lo que ya se sabe del teléfono y de lo que publicó. Lo usa también la revisión. */
export function antecedentes(a: AvisoAdmin): { motivos: string[]; enUnDia: number } {
  const m: string[] = [], tel = numeroWA(a.telefono);
  const otros = (db.prepare("SELECT id, titulo, estado, telefono, anunciante, creado_en, publicado_en FROM avisos WHERE ejemplo = 0").all() as Fila[]).filter((x) => numeroWA(String(x.telefono)) === tel);
  // Pendiente con fecha de publicación = estuvo publicado y se ocultó.
  if (otros.some((x) => x.estado === "rechazado" || (x.estado === "pendiente" && x.publicado_en))) m.push("Ya le ocultaste o rechazaste un aviso a ese teléfono");
  const repetido = otros.find((x) => x.id !== a.id && x.estado !== "rechazado" && tituloParecido(String(x.titulo), a.titulo));
  if (repetido) m.push(`Parece repetido: el n.° ${repetido.id} es del mismo teléfono y tiene un título parecido`);
  if (a.rubro === "usados" && !USADOS_PUBLICO) m.push("La Feria de usados todavía no está abierta");
  // Quien da un teléfono no prueba que sea de esa inmobiliaria: la primera vez conviene mirarlo.
  if (a.anunciante && !otros.some((x) => x.id !== a.id && (x.estado === "publicado" || x.estado === "vendido") && slug(String(x.anunciante)) === slug(a.anunciante))) m.push(`Es el primer aviso a nombre de «${a.anunciante}» desde ese teléfono`);
  return { motivos: m, enUnDia: otros.filter((x) => Date.parse(String(x.creado_en)) > entorno.ahora() - 864e5).length };
}

/** Las reglas que no dependen de la IA ni de la verificación. */
function motivosFijos(a: AvisoAdmin): string[] {
  const de = antecedentes(a), m = [...de.motivos], archivos = datos.archivosDe(a.id);
  if (hoy() >= topeDia()) m.push(`Ya salieron ${topeDia()} solos hoy (es el tope)`);
  if (de.enUnDia > POR_TELEFONO) m.push(`Más de ${POR_TELEFONO} avisos de ese teléfono en 24 horas`);
  if (!archivos.length || archivos.some((f) => !existsSync(join(FOTOS_DIR, f)))) m.push("Falta alguna foto");
  if (archivos.length > FOTOS_PARA_IA) m.push(`Tiene ${archivos.length} fotos y la IA mira ${FOTOS_PARA_IA}`);
  if (archivos.some(animada)) m.push("Tiene una foto animada y la IA mira solo el primer cuadro");
  const precio = motivoDePrecio(a, dolar());
  if (precio) m.push(precio);
  return [...m, ...motivosDeTexto(textoDe(a))];
}

// ---------- Telegram ----------
/** La versión va en el botón: si el aviso cambió después del mensaje, no se publica algo que Felipe no vio. */
const version = (id: number): string => (Date.parse(String(db.prepare("SELECT actualizado_en FROM avisos WHERE id = ?").get(id)?.actualizado_en ?? "")) || 0).toString(36);
/** Con el texto ordenado, también vale solo el que vio: si la IA lo ordenó de nuevo, el botón viejo no lo publica. */
const versionTexto = (a: AvisoAdmin, v: string): string => v + (Date.parse(a.mejora?.fecha ?? "") || 0).toString(36);
export function botonesDe(id: number): Boton[] {
  const a = datos.obtenerAdmin(id);
  if (!a) return [];
  if (a.estado === "publicado") return [{ text: "Ocultar", callback_data: `aviso:ocultar:${id}` }];
  if (a.estado !== "pendiente" || datos.faltaConfirmar(id)) return []; // sin confirmar se publica solo desde el panel
  const p = a.mejora?.estado === "lista" ? a.mejora.propuesta : null, v = version(id);
  const original = (text: string) => ({ text, callback_data: `aviso:publicar:${id}:${v}` });
  return p && textoSeguro(a, p) ? [{ text: "Publicar", callback_data: `aviso:prolijo:${id}:${versionTexto(a, v)}` }, original("Publicar como lo mandó")] : [original("Publicar")];
}

/** Lo que hizo Felipe con un botón. Tocar dos veces no cambia nada. En rojo, «Publicar» pregunta primero (`si-…` es la respuesta). */
export function accionBoton(dato: string): string | { texto: string; botones: Boton[] } {
  const x = /^aviso:((?:si-)?(?:publicar|prolijo)|ocultar|avisado|link):([1-9]\d{0,14})(?::([0-9a-z]+))?$/.exec(dato);
  if (!x) return "No entendí ese botón. Entrá al panel.";
  const id = Number(x[2]), a = datos.obtenerAdmin(id), link = `${SITE_URL || ""}/a/${id}`;
  if (!a) return `El aviso n.° ${id} ya no está.`;
  if (x[1] === "ocultar") {
    // «Vendido» también: el dueño lo puede volver a publicar con su link, y Felipe lo está frenando.
    if (a.estado !== "publicado" && a.estado !== "vendido") return `El aviso n.° ${id} no está publicado.`;
    datos.actualizarAviso(id, { estado: "pendiente" });
    return `Oculté el aviso n.° ${id}. Quedó en pendientes, y los próximos de ese teléfono no salen solos.`;
  }
  if (x[1] === "avisado") return marcar(id, "avisado") ? `Anotado: a ${primerNombre(a.nombre) || "quien mandó"} ya le avisaste (n.° ${id}).` : "No lo pude anotar.";
  if (x[1] === "link") {
    if (!a.telefono || !SITE_URL) return `El aviso n.° ${id} no tiene WhatsApp. Cargáselo en el panel.`;
    // Hacer otro anula el anterior, que puede estar en uso.
    if (tuvoLink(id)) return `El dueño del n.° ${id} ya tuvo su link. Si lo perdió, hacé uno nuevo en el panel: «⋯» → «Pasarle su link al dueño».`;
    const wa = linkWA(a.telefono, mensajePrivado(a, crearLinkDueno(id)));
    return { texto: `Link privado del n.° ${id}: es solo para ${primerNombre(a.nombre) || "el dueño"}. Va en un mensaje aparte del que se comparte.`, botones: [{ text: "Mandárselo por WhatsApp", url: wa }] };
  }
  const publicado = (t: string) => { const d = despuesDePublicar(id), texto = [t, d.texto].filter(Boolean).join("\n\n"); return d.botones.length ? { texto, botones: d.botones } : texto; };
  if (a.estado === "publicado") return publicado(`El aviso n.° ${id} ya está publicado: ${link}`);
  if (a.estado !== "pendiente") return `El aviso n.° ${id} ya no está pendiente. Miralo en el panel.`;
  if (datos.faltaConfirmar(id)) return `El aviso n.° ${id} todavía no confirmó su número: desde acá no se publica. Si igual querés, hacelo en el panel, en «Sin confirmar».`;
  const que = x[1]!.replace("si-", ""), v = version(id);
  if (x[3] !== (que === "prolijo" ? versionTexto(a, v) : v)) return `El aviso n.° ${id} cambió después de este mensaje. Revisalo en el panel.`;
  if (!a.telefono) return `El aviso n.° ${id} no tiene WhatsApp. Cargáselo en el panel.`;
  if (a.revision?.estado === "lista" && a.revision.color === "rojo" && !x[1]!.startsWith("si-"))
    return { texto: `¿Publico igual el n.° ${id}, «${a.titulo}»? La revisión no lo publicaría:\n${principales(a.revision, a.fotos).map((m) => `• ${m}`).join("\n")}`, botones: [{ text: "Sí, publicarlo igual", callback_data: `aviso:si-${que}:${id}:${x[3]}` }] };
  try {
    cerrar(id, () => publicar(a, que === "prolijo"));
  } catch (err) {
    return `No pude publicar el n.° ${id}: ${err instanceof Error ? err.message : "error"}`;
  }
  return publicado(`Publicado: ${link}`);
}

export function textoDecision(a: AvisoAdmin, decision: DecisionAuto["decision"], motivos: string[], conTextoIA: boolean, sitio: string): string {
  const cabeza = { publicado: `✅ Se publicó solo el aviso n.° ${a.id}`, "hubiera publicado": `🧪 Prueba: el aviso n.° ${a.id} se hubiera publicado solo (sigue pendiente)`, "a mano": `✋ El aviso n.° ${a.id} quedó para que lo mires` }[decision];
  return [
    cabeza, "", `«${a.titulo}»`, `${RUBROS[a.rubro]?.nombre ?? a.rubro} · ${a.pueblo} · ${textoPrecio(a.precio, a.moneda)}`,
    `De: ${a.nombre} · https://wa.me/${numeroWA(a.telefono)}`,
    ...(motivos.length ? ["", ...motivos.slice(0, 8).map((m) => `• ${m}`)] : []),
    ...(conTextoIA ? ["", "Salió con el texto ordenado por la IA. El original queda guardado."] : []),
    "", decision === "publicado" ? `${sitio}/a/${a.id}` : `Panel: ${sitio}/#admin--editar-${a.id}`,
  ].join("\n");
}

let avisando = false;
/** Manda las decisiones que Felipe todavía no vio. Si Telegram falla, prueba en la próxima pasada, por un día. */
async function avisarDecisiones(): Promise<void> {
  if (avisando) return;
  avisando = true;
  try {
    for (;;) {
      const d = db.prepare("SELECT * FROM autopub_decisiones WHERE avisado = 0 AND cuando > ? ORDER BY id LIMIT 1").get(new Date(entorno.ahora() - 864e5).toISOString());
      if (!d) return;
      const a = datos.obtenerAdmin(Number(d.aviso));
      const listo = !a || (await entorno.notificar.decision(textoDecision(a, d.decision as DecisionAuto["decision"], JSON.parse(String(d.motivos)) as string[], d.decision === "publicado" && a.mejora?.estado === "usada", SITE_URL), botonesDe(a.id)));
      if (!listo) return;
      db.prepare("UPDATE autopub_decisiones SET avisado = 1 WHERE id = ?").run(Number(d.id));
    }
  } catch (err) {
    console.error(new Date().toISOString(), "autopublicar, Telegram:", err instanceof Error ? err.message : "error");
  } finally {
    avisando = false;
  }
}

/** Retoma lo que haya quedado a mitad. */
export async function pasada(): Promise<void> {
  db.prepare("DELETE FROM wa_vistos WHERE cuando < ?").run(entorno.ahora() - 10 * 864e5); // Meta reintenta hasta 7 días
  db.prepare("DELETE FROM telefonos_confirmados WHERE hasta < ?").run(entorno.ahora());
  // Confirmó y el servidor se cortó antes de ponerlo a revisar: sin esto, a Felipe no le llegaría nunca.
  for (const f of db.prepare("SELECT v.aviso FROM verificaciones v JOIN avisos a ON a.id = v.aviso WHERE v.codigo <> '' AND v.verificado IS NOT NULL AND a.estado = 'pendiente' AND a.publicado_en IS NULL AND NOT EXISTS (SELECT 1 FROM revisiones WHERE aviso = v.aviso)").all()) entorno.alConfirmar(Number(f.aviso));
  for (const f of db.prepare("SELECT aviso FROM verificaciones WHERE decidido IS NULL AND codigo <> ''").all()) await revisar(Number(f.aviso));
  await avisarDecisiones();
}
export function iniciarAutopublicar(): void {
  arranque = entorno.ahora();
  const p = () => void pasada().catch((e) => console.error("autopublicar:", e instanceof Error ? e.message : e));
  p();
  setInterval(p, 30_000).unref();
}
