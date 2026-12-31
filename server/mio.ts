// El link privado del dueño: /#mi-aviso--<llave>. Sin cuenta ni clave, maneja SU aviso y nada más.
//
//  - La llave son 192 bits al azar. En la base queda solo su huella (sha-256): con una copia de la base no se entra.
//  - Una por aviso: crear otra anula la anterior. También se anula sola si cambia el WhatsApp del aviso o se borra el aviso.
//  - Va después del «#» (el navegador no se la manda a ningún servidor) y a la API viaja en una cabecera, no en la dirección.
//  - Cada cambio queda en mio_cambios con lo de antes y lo de ahora, para avisarle a Felipe y poder deshacerlo.
import { createHash, randomBytes } from "node:crypto";
import { diasDeVigencia } from "../shared/config.ts";
import { fmtNum } from "../shared/texto.ts";
import type { AccionDueno, AvisoAdmin, CambioDueno, MiAviso, PanelDuenos } from "../shared/tipos.ts";
import { SITE_URL } from "./config.ts";
import { db, obtenerAdmin } from "./db.ts";
import { hoy } from "./estad.ts";
import { dolar } from "./dolar.ts";
import { motivoDePrecio } from "./filtroAuto.ts";
import { ErrorHttp } from "./http.ts";

export const TOPE_PRECIOS = 3; // cambios de precio por día
export const TOPE_PEDIDOS = 3;
const TOPE_CAMBIOS = 15; // de todo junto: que nadie llene el Telegram de Felipe
export const DIAS_PARA_RENOVAR = 7;
const PRECIO_MAX = 999_999_999_999;
const DIA = 864e5;

// Sin clave foránea a propósito: al restaurar una copia vieja (sin estas tablas) quedarían filas sueltas y se cortaría.
// Los disparadores hacen la limpieza en todos los casos (borrar, restaurar, limpieza de datos viejos, cambio de teléfono).
db.exec(`
CREATE TABLE IF NOT EXISTS mio_links (
  aviso_id INTEGER PRIMARY KEY,
  huella   TEXT NOT NULL UNIQUE,
  creado   TEXT NOT NULL,
  usado    TEXT
);
CREATE TABLE IF NOT EXISTS mio_cambios (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  aviso_id INTEGER NOT NULL,
  accion   TEXT NOT NULL,
  antes    TEXT NOT NULL,
  ahora    TEXT NOT NULL,
  fecha    TEXT NOT NULL,
  resuelto TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS mio_cambios_aviso ON mio_cambios (aviso_id, fecha);
CREATE TRIGGER IF NOT EXISTS mio_borrado AFTER DELETE ON avisos BEGIN
  DELETE FROM mio_links WHERE aviso_id = OLD.id;
  DELETE FROM mio_cambios WHERE aviso_id = OLD.id;
END;
CREATE TRIGGER IF NOT EXISTS mio_telefono AFTER UPDATE OF telefono ON avisos WHEN OLD.telefono <> NEW.telefono BEGIN
  DELETE FROM mio_links WHERE aviso_id = NEW.id;
  DELETE FROM mio_cambios WHERE aviso_id = NEW.id AND NEW.telefono = '';
END;
`);

type Fila = Record<string, unknown>;
type Columnas = Partial<Record<"estado" | "reservado" | "pausado" | "publicado_en" | "precio" | "alcance", string | number | null>>;
const ahoraIso = () => new Date().toISOString();
const huella = (llave: string): string => createHash("sha256").update(`mio|${llave}`).digest("hex");
const crudo = (id: number): Fila => db.prepare("SELECT * FROM avisos WHERE id = ?").get(id) as Fila;

function enTransaccion<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
}

/**
 * Crea el link privado de un aviso y devuelve la dirección completa. Es la única vez que se puede leer: después queda solo la huella.
 * Si el aviso ya tenía uno, el anterior deja de andar.
 */
export function crearLinkDueno(avisoId: number, sitio = SITE_URL): string {
  const a = obtenerAdmin(avisoId);
  if (!a || a.ejemplo) throw new ErrorHttp(404, "No encontrado.");
  if (!a.telefono) throw new ErrorHttp(409, "Este aviso no tiene WhatsApp: no hay a quién pasarle el link.");
  // En hexadecimal: el router corta la dirección en «--».
  const llave = randomBytes(24).toString("hex");
  db.prepare("INSERT INTO mio_links (aviso_id, huella, creado) VALUES (?,?,?) ON CONFLICT (aviso_id) DO UPDATE SET huella = excluded.huella, creado = excluded.creado, usado = NULL").run(avisoId, huella(llave), ahoraIso());
  db.prepare("UPDATE verificaciones SET link_dueno = 1 WHERE aviso = ?").run(avisoId); // desde ahora, otro solo lo hace Felipe
  return `${sitio}/#mi-aviso--${llave}`;
}

/** ¿Ya se le hizo un link alguna vez? (Aunque Felipe lo haya anulado: no se crea otro solo.) */
export const tuvoLink = (avisoId: number): boolean => !!db.prepare("SELECT 1 FROM mio_links WHERE aviso_id = ? UNION SELECT 1 FROM verificaciones WHERE aviso = ? AND link_dueno = 1").get(avisoId, avisoId);
export const anularLinkDueno = (avisoId: number): boolean => db.prepare("DELETE FROM mio_links WHERE aviso_id = ?").run(avisoId).changes > 0;

/** De quién es la llave. null si no sirve (mal escrita, anulada, de un aviso rechazado o que el contacto desconoció): no se dice por qué. */
export function avisoDeLlave(llave: unknown): number | null {
  if (typeof llave !== "string" || !/^[0-9a-f]{48}$/.test(llave)) return null;
  const f = db.prepare("SELECT aviso_id FROM mio_links WHERE huella = ?").get(huella(llave)) as Fila | undefined;
  const a = f ? obtenerAdmin(Number(f.aviso_id)) : null;
  if (!a || a.estado === "rechazado" || a.confirmacionWA === "desconocido por el contacto") return null;
  db.prepare("UPDATE mio_links SET usado = ? WHERE aviso_id = ?").run(ahoraIso(), a.id);
  return a.id;
}

const hechosHoy = (id: number, accion?: AccionDueno): number =>
  Number((db.prepare(`SELECT COUNT(*) AS n FROM mio_cambios WHERE aviso_id = ? AND fecha > ?${accion ? " AND accion = ?" : ""}`).get(id, new Date(Date.now() - DIA).toISOString(), ...(accion ? [accion] : [])) as Fila).n);

/** El «vendido» que se puede desandar: solo si fue lo último que pasó con el estado y lo marcó el dueño. */
function vendidoPorDueno(a: AvisoAdmin): Columnas | null {
  if (a.estado !== "vendido") return null;
  const f = db.prepare("SELECT accion, antes, ahora, resuelto FROM mio_cambios WHERE aviso_id = ? AND accion IN ('vendido','volver') ORDER BY id DESC LIMIT 1").get(a.id) as Fila | undefined;
  if (!f || f.accion !== "vendido" || f.resuelto === "deshecho") return null;
  // Si Felipe lo volvió a publicar y lo cerró él, la fecha de publicación ya no es la misma.
  const antes = JSON.parse(String(f.antes)) as Columnas & { desde?: string };
  return antes.desde === crudo(a.id).publicado_en ? { estado: antes.estado ?? null, reservado: antes.reservado ?? 0, pausado: antes.pausado ?? 0 } : null;
}

const venceMs = (id: number, rubro: string): number => Date.parse(String(crudo(id).publicado_en)) + diasDeVigencia(rubro) * DIA;

/** Lo que ve el dueño: lista cerrada de campos (nada de nombre, teléfono, ubicación ni notas internas). */
export function verMiAviso(id: number): MiAviso {
  const a = obtenerAdmin(id);
  if (!a) throw new ErrorHttp(404, "No encontrado.");
  const publicado = a.estado === "publicado";
  const vence = publicado ? venceMs(id, a.rubro) : 0;
  const desde = hoy(new Date(Date.now() - 6 * DIA));
  const semana = (que: "v" | "c") => Number((db.prepare("SELECT COALESCE(SUM(valor), 0) AS n FROM estad WHERE clave = ? AND fecha >= ?").get(`a:${id}:${que}`, desde) as Fila).n);
  return {
    id, titulo: a.titulo, rubro: a.rubro, operacion: a.operacion, foto: a.fotos[0] ?? "", precio: a.precio, moneda: a.moneda,
    estado: publicado ? "publicado" : a.estado === "vendido" ? "vendido" : "revision",
    reservado: a.reservado, pausado: a.pausado === true, vencido: publicado && vence <= Date.now(),
    pueblo: a.pueblo, alcance: a.alcance ?? "zona",
    venceEn: publicado ? new Date(vence).toISOString() : null,
    puedeRenovar: publicado && vence - Date.now() <= DIAS_PARA_RENOVAR * DIA,
    puedeVolver: vendidoPorDueno(a) !== null,
    vistas: a.vistas, contactos: a.contactos, semana: { vistas: semana("v"), contactos: semana("c") },
    precios: (db.prepare("SELECT precio, moneda, fecha FROM precios WHERE aviso_id = ? ORDER BY fecha DESC, id DESC LIMIT 6").all(id) as Fila[])
      .map((p) => ({ precio: p.precio === null ? null : Number(p.precio), moneda: p.moneda === "ARS" ? "ARS" as const : "USD" as const, fecha: String(p.fecha) })),
    quedanPrecios: Math.max(0, TOPE_PRECIOS - hechosHoy(id, "precio")), quedanPedidos: Math.max(0, TOPE_PEDIDOS - hechosHoy(id, "pedido")),
    pedidos: (db.prepare("SELECT ahora, fecha FROM mio_cambios WHERE aviso_id = ? AND accion = 'pedido' AND resuelto = '' ORDER BY id DESC LIMIT 5").all(id) as Fila[])
      .map((p) => ({ texto: String((JSON.parse(String(p.ahora)) as { texto?: string }).texto ?? ""), fecha: String(p.fecha) })),
  };
}

const plata = (n: number | string | null | undefined, moneda: string): string => (n ? `${moneda === "ARS" ? "$" : "USD"} ${fmtNum(Number(n))}` : "a consultar");

/** El precio nuevo en el historial. Si el dueño lo había subido hace poco y ahora lo baja, esa subida no cuenta: si no,
 * subir y bajar inventaría un «Bajó de precio». */
function anotarPrecio(id: number, nuevo: number, moneda: string): void {
  const ult = () => db.prepare("SELECT id, precio, moneda, fecha FROM precios WHERE aviso_id = ? ORDER BY fecha DESC, id DESC LIMIT 2").all(id) as Fila[];
  for (let [x, y] = ult(); x && y && x.moneda === moneda && y.moneda === moneda && x.precio !== null && y.precio !== null
    && nuevo < Number(x.precio) && Number(x.precio) > Number(y.precio) && Date.parse(String(x.fecha)) > Date.now() - 30 * DIA; [x, y] = ult()) {
    db.prepare("DELETE FROM precios WHERE id = ?").run(Number(x.id));
  }
  db.prepare("INSERT INTO precios (aviso_id, precio, moneda, fecha) VALUES (?,?,?,?)").run(id, nuevo, moneda, ahoraIso());
}

function poner(id: number, c: Columnas): void {
  const k = Object.keys(c) as (keyof Columnas)[]; // nombres fijos de Columnas, nunca del pedido
  db.prepare(`UPDATE avisos SET ${k.map((x) => `${x} = ?`).join(", ")}, actualizado_en = ? WHERE id = ?`).run(...k.map((x) => c[x] ?? null), ahoraIso(), id);
}

/** Un aviso que salió solo no lo miró nadie: el precio no puede irse lejos del que pasó el control (publicar algo normal y
 * convertirlo en gancho). Se compara con el de antes de los cambios que Felipe todavía no dio por vistos, así no sirve ir de a poco. */
function precioParaFelipe(a: AvisoAdmin, n: number): boolean {
  if (!db.prepare("SELECT 1 FROM autopub_decisiones WHERE aviso = ? AND decision = 'publicado'").get(a.id)) return false;
  const f = db.prepare("SELECT antes FROM mio_cambios WHERE aviso_id = ? AND accion = 'precio' AND resuelto = '' ORDER BY id LIMIT 1").get(a.id) as Fila | undefined;
  const base = f ? (JSON.parse(String(f.antes)) as Columnas).precio : a.precio;
  return !base || n < Number(base) * 0.7 || n > Number(base) * 1.5 || motivoDePrecio({ ...a, precio: n }, dolar()) !== "";
}

const VE: Record<string, string> = { zona: "solo su zona", todas: "las dos zonas" };

/** Aplica un cambio del dueño. Devuelve el texto para avisarle a Felipe, o null si no cambió nada (tocó dos veces). */
export function cambiarMio(id: number, c: { accion?: unknown; valor?: unknown; confirmo?: unknown }): string | null {
  const a = obtenerAdmin(id);
  if (!a) throw new ErrorHttp(404, "No encontrado.");
  const f = crudo(id);
  const accion = c.accion as AccionDueno;
  if (accion !== "pedido" && accion !== "volver" && a.estado !== "publicado") {
    if (accion === "vendido" && a.estado === "vendido") return null;
    throw new ErrorHttp(409, "Tu aviso no está publicado ahora. Escribile a Felipe.");
  }
  if (hechosHoy(id) >= TOPE_CAMBIOS) throw new ErrorHttp(429, "Ya hiciste muchos cambios hoy. Probá mañana o escribile a Felipe.");
  let antes: Columnas & { desde?: string } = {}, ahora: Columnas & { texto?: string } = {};
  let titulo = "", dice: [string, string] = ["", ""];

  if (accion === "precio") {
    const n = c.valor;
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n <= 0 || n > PRECIO_MAX) throw new ErrorHttp(422, "Escribí el precio en números, sin centavos.");
    if (n === a.precio) return null;
    if (hechosHoy(id, "precio") >= TOPE_PRECIOS) throw new ErrorHttp(429, `Podés cambiar el precio hasta ${TOPE_PRECIOS} veces por día. Probá mañana o escribile a Felipe.`);
    if (precioParaFelipe(a, n)) throw new ErrorHttp(409, "Es mucha diferencia con el precio que tenía. Pedíselo a Felipe y lo cambia él.");
    if (a.precio && (n < a.precio / 2 || n > a.precio * 2) && c.confirmo !== true) throw new ErrorHttp(422, "Es mucha diferencia con el precio de ahora. Fijate que no falte ni sobre un cero.", [{ campo: "precio", msg: "confirmar" }]);
    antes = { precio: a.precio }; ahora = { precio: n };
    titulo = a.precio === null ? "puso precio" : n < a.precio ? "bajó el precio" : "subió el precio";
    dice = [plata(a.precio, a.moneda), plata(n, a.moneda)];
  } else if (accion === "reservado" || accion === "pausado") {
    if (typeof c.valor !== "boolean") throw new ErrorHttp(400, "Pedido inválido.");
    if ((Number(f[accion]) === 1) === c.valor) return null;
    antes = { [accion]: c.valor ? 0 : 1 }; ahora = { [accion]: c.valor ? 1 : 0 };
    titulo = accion === "reservado" ? (c.valor ? "lo marcó reservado" : "le sacó «Reservado»") : c.valor ? "lo pausó" : "le sacó la pausa";
    dice = accion === "reservado" ? ["disponible", "reservado"] : ["a la vista", "en pausa (no se ve)"];
    if (!c.valor) dice.reverse();
  } else if (accion === "alcance") {
    if (c.valor !== "zona" && c.valor !== "todas") throw new ErrorHttp(400, "Pedido inválido.");
    if (a.rubro === "vacaciones") throw new ErrorHttp(409, "Los de vacaciones ya se ven en las dos zonas.");
    if (c.valor === a.alcance) return null;
    antes = { alcance: a.alcance ?? "zona" }; ahora = { alcance: c.valor };
    titulo = "cambió quién lo ve"; dice = [VE[antes.alcance as string]!, VE[c.valor]!];
  } else if (accion === "vendido") {
    antes = { estado: "publicado", reservado: Number(f.reservado), pausado: Number(f.pausado), desde: String(f.publicado_en) };
    ahora = { estado: "vendido", reservado: 0, pausado: 0 };
    titulo = a.operacion === "alquiler" ? "ya lo alquiló" : "ya lo vendió";
    dice = ["publicado", a.operacion === "alquiler" ? "alquilado" : "vendido"];
  } else if (accion === "volver") {
    const era = vendidoPorDueno(a);
    if (!era) throw new ErrorHttp(409, "Este aviso no se puede volver a publicar desde acá. Escribile a Felipe.");
    antes = { estado: "vendido", reservado: 0, pausado: 0 }; ahora = era;
    titulo = "lo volvió a publicar"; dice = [a.operacion === "alquiler" ? "alquilado" : "vendido", "publicado"];
  } else if (accion === "renovar") {
    const vence = venceMs(id, a.rubro);
    if (vence - Date.now() > DIAS_PARA_RENOVAR * DIA) {
      if (Date.now() - Date.parse(String(f.publicado_en)) < DIA) return null; // tocó dos veces
      throw new ErrorHttp(409, `Todavía no hace falta: se renueva en los últimos ${DIAS_PARA_RENOVAR} días.`);
    }
    const nueva = ahoraIso(), dia = (ms: number) => new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "numeric", month: "numeric" }).format(ms);
    antes = { publicado_en: String(f.publicado_en) }; ahora = { publicado_en: nueva };
    titulo = "lo renovó"; dice = [`vence el ${dia(vence)}`, `vence el ${dia(Date.parse(nueva) + diasDeVigencia(a.rubro) * DIA)}`];
  } else if (accion === "pedido") {
    const texto = typeof c.valor === "string" ? c.valor.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\n{3,}/g, "\n\n").trim() : "";
    if (texto.length < 5) throw new ErrorHttp(422, "Contale a Felipe qué hay que cambiar.");
    if (texto.length > 600) throw new ErrorHttp(422, "Es muy largo: hasta 600 letras.");
    if (hechosHoy(id, "pedido") >= TOPE_PEDIDOS) throw new ErrorHttp(429, "Ya mandaste varios pedidos hoy. Escribile a Felipe por WhatsApp.");
    ahora = { texto };
  } else throw new ErrorHttp(400, "Pedido inválido.");

  enTransaccion(() => {
    if (accion === "renovar") db.prepare("UPDATE avisos SET primera_publicacion = COALESCE(primera_publicacion, publicado_en) WHERE id = ?").run(id);
    if (accion !== "pedido") poner(id, ahora);
    if (accion === "precio") anotarPrecio(id, ahora.precio as number, a.moneda);
    db.prepare("INSERT INTO mio_cambios (aviso_id, accion, antes, ahora, fecha) VALUES (?,?,?,?,?)").run(id, accion, JSON.stringify(antes), JSON.stringify(ahora), ahoraIso());
  });
  return accion === "pedido"
    ? `✏️ Un dueño te pide un cambio\n\n«${a.titulo}» (aviso n.° ${id})\n\nEscribió: ${ahora.texto}\n\nNo se cambió nada.`
    : `👤 El dueño ${titulo}\n\n«${a.titulo}» (aviso n.° ${id})\nAntes: ${dice[0]}\nAhora: ${dice[1]}`;
}

const TEXTO: Record<string, (c: Columnas & { texto?: string }, moneda: string) => string> = {
  precio: (c, m) => plata(c.precio, m),
  reservado: (c) => (c.reservado ? "reservado" : "disponible"),
  pausado: (c) => (c.pausado ? "en pausa" : "a la vista"),
  vendido: (c) => String(c.estado),
  volver: (c) => String(c.estado),
  renovar: (c) => (c.publicado_en ? `publicado el ${new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "numeric", month: "numeric" }).format(Date.parse(String(c.publicado_en)))}` : ""),
  alcance: (c) => VE[String(c.alcance)] ?? "",
  pedido: (c) => c.texto ?? "",
};

/** Para el panel: qué avisos tienen link y qué hicieron los dueños (pedidos sin resolver y cambios de los últimos 14 días). */
export function panelDuenos(): PanelDuenos {
  const links: PanelDuenos["links"] = {};
  for (const l of db.prepare("SELECT aviso_id, creado, usado FROM mio_links").all() as Fila[]) links[Number(l.aviso_id)] = { creado: String(l.creado), usado: l.usado === null ? null : String(l.usado) };
  const filas = db.prepare(`SELECT c.*, a.titulo, a.moneda FROM mio_cambios c JOIN avisos a ON a.id = c.aviso_id
    WHERE (c.accion = 'pedido' AND c.resuelto = '') OR (c.accion <> 'pedido' AND c.resuelto <> 'listo' AND c.fecha > ?) ORDER BY c.accion = 'pedido' DESC, c.id DESC LIMIT 60`).all(new Date(Date.now() - 14 * DIA).toISOString()) as Fila[];
  const cambios = filas.map((c): CambioDueno => {
    const accion = String(c.accion) as AccionDueno, texto = (x: unknown) => TEXTO[accion]?.(JSON.parse(String(x)) as Columnas, String(c.moneda)) ?? "";
    return { id: Number(c.id), avisoId: Number(c.aviso_id), titulo: String(c.titulo), accion, antes: accion === "pedido" ? "" : texto(c.antes), ahora: texto(c.ahora), fecha: String(c.fecha), deshecho: c.resuelto === "deshecho", pendiente: accion === "pedido" };
  });
  return { links, cambios };
}

/** Felipe da por visto un cambio o por hecho un pedido. */
export function marcarListo(cambio: number): void {
  if (!db.prepare("UPDATE mio_cambios SET resuelto = 'listo' WHERE id = ? AND resuelto = ''").run(cambio).changes) throw new ErrorHttp(404, "Ese cambio ya no está.");
}

/** Vuelve atrás un cambio del dueño. Solo si lo que cambió sigue como él lo dejó: si no, pisaría algo más nuevo. */
export function deshacerCambio(cambio: number): void {
  const c = db.prepare("SELECT * FROM mio_cambios WHERE id = ? AND resuelto = '' AND accion <> 'pedido'").get(cambio) as Fila | undefined;
  if (!c) throw new ErrorHttp(404, "Ese cambio ya no está o ya se deshizo.");
  const id = Number(c.aviso_id), f = crudo(id);
  const { desde: _, ...antes } = JSON.parse(String(c.antes)) as Columnas & { desde?: string };
  const ahora = JSON.parse(String(c.ahora)) as Columnas;
  if (!f || (Object.keys(ahora) as (keyof Columnas)[]).some((k) => f[k] !== ahora[k])) throw new ErrorHttp(409, "Después de esto hubo otro cambio. Deshacé primero el más nuevo, o corregilo con Editar.");
  if (antes.estado === "publicado" && !f.telefono) throw new ErrorHttp(409, "Este aviso no tiene WhatsApp. Cargáselo con Editar antes de publicarlo.");
  enTransaccion(() => {
    poner(id, antes);
    if (c.accion === "precio") {
      // Sale del historial, no se suma otro cambio: si no, volver de una suba diría «Bajó de precio».
      const ult = () => db.prepare("SELECT id, precio FROM precios WHERE aviso_id = ? ORDER BY fecha DESC, id DESC LIMIT 1").get(id) as Fila | undefined;
      const u = ult();
      if (u && u.precio === ahora.precio) db.prepare("DELETE FROM precios WHERE id = ?").run(Number(u.id));
      if (ult()?.precio !== antes.precio) db.prepare("INSERT INTO precios (aviso_id, precio, moneda, fecha) VALUES (?,?,?,?)").run(id, antes.precio ?? null, String(f.moneda), ahoraIso());
    }
    db.prepare("UPDATE mio_cambios SET resuelto = 'deshecho' WHERE id = ?").run(cambio);
  });
}
