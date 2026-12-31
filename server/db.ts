// Base de datos: SQLite incorporado en Node 24 (node:sqlite). Un solo archivo, sin servidor aparte.
import { createHash } from "node:crypto";
import { prepararConfirmaciones, encolarConfirmacion } from "./confirmacionWA.ts";
import { buscarEn, textoBuscable } from "../shared/buscar.ts";
import { slug, sinTelefono } from "../shared/texto.ts";
import { numeroWA } from "../shared/whatsapp.ts";
import { ErrorHttp } from "./http.ts";
import { liberarRubro } from "./migraciones.ts";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { limpiarCondiciones, type CondicionesAlquiler } from "../shared/alquiler.ts";
import { DIAS_SE_BUSCAN, DIAS_VIGENCIA, DIAS_VIGENCIA_USADOS, OTRO_PUEBLO, PUEBLOS, RUBROS, diasDeVigencia } from "../shared/config.ts";
import type { PasoRevision, Revision, AvisoAdmin, AvisoPublico, Busqueda, BusquedaPublica, Estado, Filtros, Foco, ListaAvisos, NuevaBusqueda, NuevoAviso, Quien, RubroId, SeBusca, Mejora, PedidoPorAvisar } from "../shared/tipos.ts";
import { colorDe } from "../shared/revision.ts";
import { limpiarCalendario, type Calendario } from "../shared/vacaciones.ts";
import { DIAS_PEDIDO, avisosPara } from "../shared/coincidencias.ts";
import { contarDemanda, type Demanda } from "../shared/demanda.ts";
import { enPesos as aPesos } from "../shared/filtrar.ts";
import { propiosPrimero, seVeEn, zonaDePueblo } from "../shared/zonas.ts";
import { dolar } from "./dolar.ts";

export const DATA_DIR = process.env.DATA_DIR ?? join(process.cwd(), "datos");
export const FOTOS_DIR = join(DATA_DIR, "fotos");
mkdirSync(FOTOS_DIR, { recursive: true });

export const db = new DatabaseSync(join(DATA_DIR, "vidriera.db"));
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");

db.exec(`
CREATE TABLE IF NOT EXISTS avisos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  estado          TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','publicado','rechazado','vendido')),
  rubro           TEXT NOT NULL,
  tipo            TEXT NOT NULL,
  operacion       TEXT NOT NULL CHECK (operacion IN ('venta','alquiler')),
  titulo          TEXT NOT NULL,
  precio          INTEGER,
  moneda          TEXT NOT NULL CHECK (moneda IN ('USD','ARS')),
  pueblo          TEXT NOT NULL DEFAULT 'Chabás',
  zona            TEXT NOT NULL DEFAULT '',
  descripcion     TEXT NOT NULL DEFAULT '',
  datos           TEXT NOT NULL DEFAULT '[]',
  permuta         INTEGER NOT NULL DEFAULT 0,
  financia        INTEGER NOT NULL DEFAULT 0,
  nombre          TEXT NOT NULL DEFAULT '',
  telefono        TEXT NOT NULL DEFAULT '',
  ejemplo         INTEGER NOT NULL DEFAULT 0,
  vistas          INTEGER NOT NULL DEFAULT 0,
  contactos       INTEGER NOT NULL DEFAULT 0,
  creado_en       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  publicado_en    TEXT,
  actualizado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS avisos_estado ON avisos (estado, publicado_en);
CREATE INDEX IF NOT EXISTS avisos_rubro ON avisos (rubro, tipo);

CREATE TABLE IF NOT EXISTS fotos (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  aviso_id  INTEGER NOT NULL REFERENCES avisos(id) ON DELETE CASCADE,
  archivo   TEXT NOT NULL,
  orden     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS fotos_aviso ON fotos (aviso_id, orden);

-- Historial de precios: cada vez que cambia el precio de un aviso queda registrado.
CREATE TABLE IF NOT EXISTS precios (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  aviso_id  INTEGER NOT NULL REFERENCES avisos(id) ON DELETE CASCADE,
  precio    INTEGER,
  moneda    TEXT NOT NULL,
  fecha     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS precios_aviso ON precios (aviso_id, fecha);

CREATE TABLE IF NOT EXISTS busquedas (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  rubro        TEXT NOT NULL,
  que          TEXT NOT NULL,
  presupuesto  TEXT NOT NULL DEFAULT '',
  nombre       TEXT NOT NULL,
  telefono     TEXT NOT NULL,
  creado_en    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS sesiones (
  token_hash  TEXT PRIMARY KEY,
  expira      TEXT NOT NULL
);
`);

// Columnas agregadas después de crear la base: se suman solas si faltan.
// Preparado para cuentas de usuario: por ahora nadie inicia sesión, pero cada aviso ya puede quedar atado a uno.
db.exec(`CREATE TABLE IF NOT EXISTS usuarios (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT NOT NULL,
  telefono   TEXT NOT NULL DEFAULT '',
  creado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
)`);
for (const [col, def] of [
  ["pueblo", "TEXT NOT NULL DEFAULT 'Chabás'"],
  ["reservado", "INTEGER NOT NULL DEFAULT 0"],
  ["destacado", "INTEGER NOT NULL DEFAULT 0"],
  ["anunciante", "TEXT NOT NULL DEFAULT ''"],
  ["condiciones", "TEXT NOT NULL DEFAULT ''"],
  ["foco", "TEXT NOT NULL DEFAULT ''"],
  ["calendario", "TEXT NOT NULL DEFAULT ''"],
  ["quien", "TEXT NOT NULL DEFAULT ''"],
  ["lat", "REAL"],
  ["lng", "REAL"],
  ["usuario_id", "INTEGER REFERENCES usuarios(id) ON DELETE SET NULL"],
  ["mejora", "TEXT NOT NULL DEFAULT ''"],
  ["pausado", "INTEGER NOT NULL DEFAULT 0"], // lo pausó el dueño desde su link privado (mio.ts): publicado, pero no se ve
  ["alcance", "TEXT NOT NULL DEFAULT 'zona'"], // «zona» o «todas»: quién lo ve en las listas (shared/zonas.ts)
  ["primera_publicacion", "TEXT"], // no cambia al renovar: para medir los primeros 7 días de cada aviso
] as const) {
  const hay = (db.prepare("PRAGMA table_info(avisos)").all() as { name: string }[]).some((c) => c.name === col);
  if (!hay) db.exec(`ALTER TABLE avisos ADD COLUMN ${col} ${def}`);
}
db.exec("CREATE INDEX IF NOT EXISTS avisos_pueblo ON avisos (pueblo);");
// Bases creadas antes del 28/11/2026 tenían un CHECK que solo aceptaba tres rubros: se saca una sola vez
// (con respaldo previo en DATA_DIR) para poder sumar Vacaciones. Ver server/migraciones.ts.
if (liberarRubro(db, join(DATA_DIR, "respaldo-antes-de-vacaciones.db"))) console.log(new Date().toISOString(), "base: se migró la tabla avisos (rubros libres). Respaldo en respaldo-antes-de-vacaciones.db");
// «Se buscan»: las búsquedas que Felipe elige mostrar en el sitio (sin nombre ni teléfono).
for (const [col, def] of [
  ["publica_desde", "TEXT"],
  ["titulo", "TEXT NOT NULL DEFAULT ''"],
  ["detalle", "TEXT NOT NULL DEFAULT ''"],
  ["directo", "INTEGER NOT NULL DEFAULT 0"],
  ["permiso", "INTEGER NOT NULL DEFAULT 0"],
  ["pendiente_telegram", "INTEGER NOT NULL DEFAULT 0"],
] as const) {
  const hay = (db.prepare("PRAGMA table_info(busquedas)").all() as { name: string }[]).some((c) => c.name === col);
  if (!hay) db.exec(`ALTER TABLE busquedas ADD COLUMN ${col} ${def}`);
}

prepararConfirmaciones(db);

// Autopublicación (autopublicar.ts). Fechas en milisegundos, salvo `cuando`.
db.exec(`
CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS verificaciones (
  aviso        INTEGER PRIMARY KEY REFERENCES avisos(id) ON DELETE CASCADE,
  seguimiento  TEXT NOT NULL UNIQUE,
  codigo       TEXT NOT NULL,              -- '' = se mandó con la autopublicación apagada
  telefono     TEXT NOT NULL,              -- 549…, el que tiene que mandar el código
  version      TEXT NOT NULL,              -- actualizado_en al mandarlo: si cambia, alguien lo tocó
  creado       INTEGER NOT NULL,
  vence        INTEGER NOT NULL,
  verificado   INTEGER,
  decidido     INTEGER,
  link_dueno   INTEGER NOT NULL DEFAULT 0, -- 1 = el aviso ya tuvo un link de dueño (mio.ts): no se entrega otro solo
  nota         TEXT NOT NULL DEFAULT ''    -- por qué no sirvió un código que llegó
);
CREATE UNIQUE INDEX IF NOT EXISTS verificaciones_codigo ON verificaciones (codigo) WHERE codigo <> '';
CREATE TABLE IF NOT EXISTS autopub_decisiones (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  aviso     INTEGER NOT NULL REFERENCES avisos(id) ON DELETE CASCADE,
  titulo    TEXT NOT NULL,
  cuando    TEXT NOT NULL,
  decision  TEXT NOT NULL,
  motivos   TEXT NOT NULL DEFAULT '[]',
  original  TEXT NOT NULL DEFAULT '',      -- como lo mandó el vecino, si salió solo
  avisado   INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS wa_vistos (id TEXT PRIMARY KEY, cuando INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS foto_huellas (archivo TEXT PRIMARY KEY, huella TEXT NOT NULL);
-- Revisión de cada aviso del formulario (revision.ts). Fechas en milisegundos.
CREATE TABLE IF NOT EXISTS revisiones (
  aviso     INTEGER PRIMARY KEY REFERENCES avisos(id) ON DELETE CASCADE,
  estado    TEXT NOT NULL,                 -- 'en curso' | 'lista' | 'sin objeto' (Felipe lo resolvió antes)
  contenido TEXT NOT NULL,                 -- huella de lo que se revisó: si cambia, la revisión es vieja
  pasos     TEXT NOT NULL DEFAULT '{}',    -- lo que ya terminó, para no repetirlo si se corta
  intentos  TEXT NOT NULL DEFAULT '{}',
  creado    INTEGER NOT NULL,
  proximo   INTEGER NOT NULL DEFAULT 0,
  pedida    INTEGER NOT NULL DEFAULT 0,    -- 1 = la pidió Felipe con «Revisar de nuevo»
  listo     INTEGER,
  avisado   INTEGER                        -- cuándo salió el Telegram: uno solo por aviso
);
-- Avisarle a quien lo mandó que ya está publicado (avisarDueno.ts). Una fila por aviso, y no se vuelve a crear: se avisa una vez.
-- Sin clave foránea, como mio_links: así se puede restaurar una copia vieja.
CREATE TABLE IF NOT EXISTS avisar_dueno (
  aviso     INTEGER PRIMARY KEY,
  estado    TEXT NOT NULL,                 -- 'falta' | 'enviando' | 'enviado' (la API) | 'avisado' (Felipe) | 'descartado'
  creado    INTEGER NOT NULL,              -- cuándo se publicó por primera vez
  hecho     INTEGER,
  intentos  INTEGER NOT NULL DEFAULT 0,
  proximo   INTEGER NOT NULL DEFAULT 0,
  mensaje   TEXT NOT NULL DEFAULT '',      -- el id que da WhatsApp, para saber si se entregó
  detalle   TEXT NOT NULL DEFAULT '',      -- por qué no salió solo
  contado   INTEGER NOT NULL DEFAULT 0     -- 1 = Felipe ya sabe que no salió
);
-- Con un disparador vale para todos los caminos por los que Felipe publica. Solo los del formulario público (tienen «verificaciones»).
CREATE TRIGGER IF NOT EXISTS avisar_publicado AFTER UPDATE OF estado ON avisos
WHEN NEW.estado = 'publicado' AND OLD.estado IN ('pendiente', 'rechazado') AND NEW.ejemplo = 0 AND NEW.telefono <> '' AND EXISTS (SELECT 1 FROM verificaciones WHERE aviso = NEW.id) BEGIN
  INSERT OR IGNORE INTO avisar_dueno (aviso, estado, creado) VALUES (NEW.id, 'falta', CAST(strftime('%s','now') AS INTEGER) * 1000);
END;
CREATE TRIGGER IF NOT EXISTS avisar_borrado AFTER DELETE ON avisos BEGIN DELETE FROM avisar_dueno WHERE aviso = OLD.id; END;
`);

for (const [col, def] of [["equipo", "TEXT NOT NULL DEFAULT ''"], ["recordado", "INTEGER"], ["dijo", "INTEGER"]] as const) // equipo: huella del celular y el número (autopublicar.ts)
  if (!(db.prepare("PRAGMA table_info(verificaciones)").all() as { name: string }[]).some((c) => c.name === col)) db.exec(`ALTER TABLE verificaciones ADD COLUMN ${col} ${def}`);
db.exec("CREATE TABLE IF NOT EXISTS telefonos_confirmados (equipo TEXT PRIMARY KEY, hasta INTEGER NOT NULL)");

type Fila = Record<string, unknown>;
const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const num = (v: unknown): number => Number(v ?? 0);

// Los usados vencen antes que el resto (ver DIAS_VIGENCIA_USADOS).
const VIGENTE = `estado = 'publicado' AND pausado = 0 AND publicado_en >= strftime('%Y-%m-%dT%H:%M:%fZ','now', CASE WHEN rubro = 'usados' THEN '-${DIAS_VIGENCIA_USADOS} days' ELSE '-${DIAS_VIGENCIA} days' END)`;

function fotosDe(id: number): string[] {
  return db.prepare("SELECT archivo FROM fotos WHERE aviso_id = ? ORDER BY orden, id").all(id).map((f) => `/fotos/${str((f as Fila).archivo)}`);
}

/** Registra un cambio de precio. Si el aviso todavía no se publicó es una corrección, no una rebaja: reemplaza al anterior. */
function anotarPrecio(id: number, pendiente: boolean, precio: number | null, moneda: string): void {
  if (pendiente) db.prepare("DELETE FROM precios WHERE aviso_id = ?").run(id);
  db.prepare("INSERT INTO precios (aviso_id, precio, moneda) VALUES (?,?,?)").run(id, precio, moneda);
}

/** El precio de antes, para «Bajó de precio». Solo en la misma moneda, y no si bajó más de la mitad (es un cero de más corregido). */
function precioAnterior(id: number, actual: number | null, moneda: string): number | null {
  const filas = db.prepare("SELECT precio, moneda FROM precios WHERE aviso_id = ? ORDER BY fecha DESC, id DESC LIMIT 2").all(id) as Fila[];
  const previo = filas[1];
  if (!previo || previo.precio === null || actual === null) return null;
  const p = num(previo.precio);
  return p !== actual && str(previo.moneda) === moneda && actual >= p / 2 ? p : null;
}

const quienDe = (q: string): Quien => (q === "dueno" || q === "inmobiliaria" || q === "agencia" ? q : "");
/** "Publica: …": el negocio si lo hay; si es el dueño, su nombre (solo el primero, por privacidad). */
function nombrePublico(quien: string, anunciante: string, nombre: string): string {
  if (anunciante && quien !== "dueno") return anunciante;
  return quien === "dueno" ? (nombre.trim().split(/\s+/)[0] ?? "") : anunciante;
}

function leerFoco(texto: string): Foco | null {
  const [x, y] = texto.split(",").map(Number);
  return texto && Number.isFinite(x) && Number.isFinite(y) ? { x: Math.min(100, Math.max(0, x as number)), y: Math.min(100, Math.max(0, y as number)) } : null;
}
const textoFoco = (f: Foco | null | undefined): string => (f ? `${f.x},${f.y}` : "");
function leerCalendario(texto: string): Calendario | null {
  if (!texto) return null;
  try {
    return limpiarCalendario(JSON.parse(texto)) ?? null;
  } catch {
    return null;
  }
}
const textoCalendario = (c: Calendario | null | undefined): string => (c ? JSON.stringify(c) : "");

/** Las condiciones de un alquiler se guardan como JSON; si algo no cierra, se ignora. */
function leerCondiciones(texto: string): CondicionesAlquiler | null {
  if (!texto) return null;
  try {
    return limpiarCondiciones(JSON.parse(texto));
  } catch {
    return null;
  }
}

function aPublico(f: Fila): AvisoPublico {
  const id = num(f.id);
  const precio = f.precio === null ? null : num(f.precio);
  const publicado = str(f.publicado_en) || str(f.creado_en);
  const vence = new Date(Date.parse(publicado) + diasDeVigencia(str(f.rubro)) * 864e5).toISOString();
  let datos: string[] = [];
  try {
    const d: unknown = JSON.parse(str(f.datos) || "[]");
    if (Array.isArray(d)) datos = d.map(String);
  } catch {
    datos = [];
  }
  return {
    id,
    rubro: str(f.rubro) as RubroId,
    tipo: str(f.tipo),
    operacion: f.operacion === "alquiler" ? "alquiler" : "venta",
    titulo: str(f.titulo),
    precio,
    moneda: f.moneda === "ARS" ? "ARS" : "USD",
    pueblo: str(f.pueblo),
    alcance: f.alcance === "todas" ? "todas" : "zona",
    anunciante: str(f.anunciante),
    quien: quienDe(str(f.quien)),
    publica: nombrePublico(str(f.quien), str(f.anunciante), str(f.nombre)),
    zona: str(f.zona),
    descripcion: str(f.descripcion),
    datos,
    permuta: num(f.permuta) === 1,
    financia: num(f.financia) === 1,
    fotos: fotosDe(id),
    ejemplo: num(f.ejemplo) === 1,
    reservado: num(f.reservado) === 1,
    destacado: num(f.destacado) === 1,
    // La primera vez que salió: renovarlo no lo vuelve «Nuevo».
    publicadoEn: str(f.primera_publicacion) || publicado,
    venceEn: vence,
    precioAnterior: precioAnterior(id, precio, str(f.moneda)),
    condiciones: f.operacion === "alquiler" ? leerCondiciones(str(f.condiciones)) : null,
    foco: leerFoco(str(f.foco)),
    calendario: leerCalendario(str(f.calendario)),
    lat: f.lat === null || f.lat === undefined ? null : Number(f.lat),
    lng: f.lng === null || f.lng === undefined ? null : Number(f.lng),
  };
}

function leerMejora(x: unknown): Mejora | null {
  if (typeof x !== "string" || !x) return null;
  try {
    const m = JSON.parse(x) as Mejora;
    return m && typeof m.estado === "string" ? m : null;
  } catch {
    return null;
  }
}

/** Guarda lo que propuso el asistente (o en qué anda) para un aviso. */
export function guardarMejora(id: number, m: Mejora): void {
  db.prepare("UPDATE avisos SET mejora = ? WHERE id = ?").run(JSON.stringify(m), id);
}

/** Avisos pendientes que el asistente todavía no miró (por ejemplo, si el servidor se reinició a mitad de camino). */
export function pendientesSinMejora(): number[] {
  return (db.prepare("SELECT id FROM avisos WHERE estado = 'pendiente' AND ejemplo = 0 AND (mejora = '' OR mejora LIKE '{\"estado\":\"trabajando\"%') AND id NOT IN (SELECT aviso FROM verificaciones WHERE codigo <> '' AND verificado IS NULL) ORDER BY id").all() as Fila[]).map((f) => num(f.id));
}

/** ¿Mandó el código desde el teléfono que tiene ahora el aviso? undefined = nunca se le pidió. */
function confirmoPorCodigo(id: number, telefono: string): boolean | undefined {
  const v = db.prepare("SELECT codigo, verificado, telefono FROM verificaciones WHERE aviso = ?").get(id) as Fila | undefined;
  return v?.codigo ? !!v.verificado && v.telefono === numeroWA(telefono) : undefined;
}

/** ¿Le falta confirmar que el número es suyo? Los de Felipe y los de antes de pedirlo, no. */
export const faltaConfirmar = (id: number): boolean => !!db.prepare("SELECT 1 FROM verificaciones WHERE aviso = ? AND codigo <> '' AND verificado IS NULL").get(id);
function leerConfirmacion(id: number, telefono: string): AvisoAdmin["confirmacion"] {
  const v = db.prepare("SELECT * FROM verificaciones WHERE aviso = ? AND codigo <> ''").get(id) as Fila | undefined;
  if (!v) return null;
  return {
    estado: v.verificado ? "confirmado" : num(v.vence) < Date.now() ? "vencido" : "falta", codigo: str(v.codigo), seguimiento: str(v.seguimiento), nota: str(v.nota),
    cuando: new Date(num(v.verificado ?? v.creado)).toISOString(), recordado: v.recordado ? new Date(num(v.recordado)).toISOString() : null, dijo: !v.verificado && !!v.dijo, cambio: !!v.verificado && v.telefono !== numeroWA(telefono),
  };
}

/** Huella de lo que mira la revisión. El orden de las fotos no cuenta. */
export function contenidoDe(id: number): string {
  const f = db.prepare("SELECT rubro, tipo, operacion, titulo, precio, moneda, pueblo, zona, descripcion, datos, condiciones, anunciante, nombre, telefono FROM avisos WHERE id = ?").get(id);
  return createHash("sha256").update(JSON.stringify([f, archivosDe(id).sort()])).digest("hex").slice(0, 32);
}
const ORDEN_PASOS = ["datos", "fotos", "fotosIA", "coherencia"];
function leerRevision(id: number): Revision | null {
  const r = db.prepare("SELECT estado, contenido, pasos, creado, listo FROM revisiones WHERE aviso = ? AND estado <> 'sin objeto'").get(id) as Fila | undefined;
  if (!r) return null;
  try {
    const pasos = (Object.values(JSON.parse(str(r.pasos))) as PasoRevision[]).sort((a, b) => ORDEN_PASOS.indexOf(a.clave) - ORDEN_PASOS.indexOf(b.clave));
    return { estado: r.estado as Revision["estado"], color: colorDe(pasos), pasos, cuando: new Date(num(r.listo ?? r.creado)).toISOString(), vieja: r.contenido !== contenidoDe(id) };
  } catch { return null; }
}

/** ¿El sitio le va a avisar solo? Lo pone avisarDueno.ts. */
export const alDueno: { saleSolo: (id: number) => boolean } = { saleSolo: () => false };
function leerAlDueno(id: number): AvisoAdmin["alDueno"] {
  const f = db.prepare("SELECT estado, hecho, detalle FROM avisar_dueno WHERE aviso = ?").get(id) as Fila | undefined;
  if (!f) return null;
  return { estado: alDueno.saleSolo(id) ? "saliendo" : (f.estado === "enviando" ? "falta" : f.estado) as NonNullable<AvisoAdmin["alDueno"]>["estado"], cuando: f.hecho ? new Date(num(f.hecho)).toISOString() : null, detalle: str(f.detalle) };
}
/** ¿Felipe ya lo publicó alguna vez? */
export const fuePublicado = (id: number): boolean => !!db.prepare("SELECT 1 FROM avisos WHERE id = ? AND publicado_en IS NOT NULL").get(id);

function aAdmin(f: Fila): AvisoAdmin {
  const verificado = confirmoPorCodigo(num(f.id), str(f.telefono));
  return {
    ...aPublico(f),
    estado: str(f.estado) as Estado,
    confirmacionWA: String(db.prepare("SELECT estado FROM confirmaciones_wa WHERE aviso=?").get(num(f.id))?.estado ?? "") || (verificado ? "confirmado" : ""),
    ...(verificado === undefined ? {} : { telefonoVerificado: verificado }),
    confirmacion: leerConfirmacion(num(f.id), str(f.telefono)),
    mejora: leerMejora(f.mejora),
    revision: leerRevision(num(f.id)),
    alDueno: leerAlDueno(num(f.id)),
    nombre: str(f.nombre),
    telefono: str(f.telefono),
    vistas: num(f.vistas),
    contactos: num(f.contactos),
    pausado: num(f.pausado) === 1,
    creadoEn: str(f.creado_en),
  };
}

/** Mientras no haya avisos reales vigentes se muestran los de ejemplo; con el primero real, se ocultan solos. */
function hayReales(): boolean {
  const f = db.prepare(`SELECT COUNT(*) AS n FROM avisos WHERE ${VIGENTE} AND ejemplo = 0`).get() as Fila;
  return num(f.n) > 0;
}

export function listarPublicos(filtros: Filtros, limite: number, desde: number): ListaAvisos {
  const reales = hayReales();
  const where: string[] = [VIGENTE, reales ? "ejemplo = 0" : "ejemplo = 1"];
  const args: (string | number)[] = [];
  // Los usados tienen su sección: no aparecen en la portada ni en el buscador general.
  if (filtros.rubro) { where.push("rubro = ?"); args.push(filtros.rubro); }
  else where.push("rubro <> 'usados'");
  if (filtros.pueblo === OTRO_PUEBLO) { where.push(`pueblo NOT IN (${PUEBLOS.map(() => "?").join(",")})`); args.push(...PUEBLOS); }
  else if (filtros.pueblo) { where.push("pueblo = ?"); args.push(filtros.pueblo); }
  if (filtros.tipo) { where.push("tipo = ?"); args.push(filtros.tipo); }
  if (filtros.op) { where.push("operacion = ?"); args.push(filtros.op); }
  if (filtros.permuta) where.push("permuta = 1");
  if (filtros.financia) where.push("financia = 1");
  // Precio llevado a pesos, para comparar avisos en dólares con avisos en pesos.
  const usd = dolar();
  const enPesos = `(CASE WHEN moneda = 'USD' THEN precio * ${usd} ELSE precio END)`;
  const max = Number(filtros.max);
  if (filtros.max && Number.isFinite(max) && max > 0) {
    where.push(`precio IS NOT NULL AND ${enPesos} <= ?`);
    args.push(filtros.moneda === "USD" ? max * usd : max);
  }
  const orden =
    // Primero lo que se compra; los alquileres (por mes o por noche) después: no se comparan con una venta.
    filtros.orden === "barato" ? `precio IS NULL, rubro = 'vacaciones', operacion = 'alquiler', ${enPesos} ASC`
    : filtros.orden === "caro" ? `precio IS NULL, rubro = 'vacaciones', operacion = 'alquiler', ${enPesos} DESC`
    : "destacado DESC, publicado_en DESC, id DESC";

  let filas = db.prepare(`SELECT * FROM avisos WHERE ${where.join(" AND ")} ORDER BY ${orden}`).all(...args) as Fila[];
  // La zona se mira acá y no en SQL: un pueblo escrito a mano («rosario», «perez») también cuenta.
  const zona = filtros.zona ?? "chabas", deLaZona = (f: Fila): boolean => seVeEn({ pueblo: str(f.pueblo), rubro: str(f.rubro), alcance: str(f.alcance) }, zona);
  filas = filas.filter(deLaZona);
  // Búsqueda por palabras sin tildes (se hace acá para no depender de extensiones de SQLite)
  if (filtros.buscar2) {
    // Buscador nuevo (en prueba): sinónimos, plurales, palabras vacías, venta/alquiler y categoría.
    filas = buscarEn(filas, filtros.q, (f) => textoBuscable({ titulo: str(f.titulo), tipo: str(f.tipo), descripcion: str(f.descripcion), pueblo: str(f.pueblo), zona: str(f.zona), datos: str(f.datos), operacion: str(f.operacion), rubro: str(f.rubro), moneda: str(f.moneda), permuta: num(f.permuta) === 1, financia: num(f.financia) === 1 }));
  } else {
    // Búsqueda por palabras sin tildes (se hace acá para no depender de extensiones de SQLite)
    const palabras = slug(filtros.q).split("-").filter(Boolean);
    if (palabras.length) {
      filas = filas.filter((f) => {
        const texto = slug([f.titulo, f.tipo, f.descripcion, f.pueblo, f.zona, f.datos].map(str).join(" ")).replace(/-/g, " ");
        return palabras.every((p) => texto.includes(p));
      });
    }
  }
  if (!filtros.orden) filas = propiosPrimero(filas as (Fila & { pueblo: string })[], zona);
  let deRosario = 0;
  const conteo = { inmuebles: 0, vehiculos: 0, agro: 0, vacaciones: 0, usados: 0 } as Record<RubroId, number>;
  if (reales) {
    for (const f of db.prepare(`SELECT rubro, pueblo, alcance FROM avisos WHERE ${VIGENTE} AND ejemplo = 0`).all() as Fila[]) {
      const r = str(f.rubro) as RubroId;
      if (r in RUBROS && deLaZona(f)) conteo[r]++;
      if (r !== "usados" && r !== "vacaciones" && zonaDePueblo(str(f.pueblo)) === "rosario") deRosario++;
    }
  }
  return { avisos: filas.slice(desde, desde + limite).map(aPublico), total: filas.length, soloEjemplos: !reales, conteo, dolar: usd, deRosario };
}

/** Un aviso publicado y vigente, como lo ve un visitante (sin teléfono). Las visitas se cuentan aparte (estad.ts). */
export function obtenerPublico(id: number): AvisoPublico | null {
  const f = db.prepare(`SELECT * FROM avisos WHERE id = ? AND ${VIGENTE}`).get(id) as Fila | undefined;
  return f ? aPublico(f) : null;
}

/** Las fotos de lo que está a la vista (para tener hechas las versiones chicas). */
export function fotosPublicadas(): { archivo: string; tapa: boolean }[] {
  return (db.prepare(`SELECT f.archivo, f.orden = (SELECT MIN(orden) FROM fotos WHERE aviso_id = f.aviso_id) AS tapa FROM fotos f WHERE f.aviso_id IN (SELECT id FROM avisos WHERE ${VIGENTE}) ORDER BY tapa DESC, f.aviso_id DESC`).all() as Fila[]).map((f) => ({ archivo: str(f.archivo), tapa: num(f.tapa) === 1 }));
}

/** Qué era un aviso que ya no se ve (solo rubro, tipo y si se vendió): para ofrecer parecidos a quien llega con un link viejo. */
/** El título y el precio (que ya fueron públicos) solo si se vendió: para decir qué era y ofrecer comparables. */
export function queEra(id: number): { rubro: string; tipo: string; operacion: string; vendido: boolean; titulo?: string; precio?: number | null; moneda?: string } | null {
  const f = db.prepare("SELECT rubro, tipo, operacion, estado, titulo, precio, moneda FROM avisos WHERE id = ? AND publicado_en IS NOT NULL AND ejemplo = 0").get(id) as Fila | undefined;
  return f ? { rubro: str(f.rubro), tipo: str(f.tipo), operacion: str(f.operacion), vendido: f.estado === "vendido", ...(f.estado === "vendido" ? { titulo: str(f.titulo), precio: f.precio === null ? null : num(f.precio), moneda: str(f.moneda) } : {}) } : null;
}
/** ¿Estuvo a la vista alguna vez y ya no? (vendido o vencido). Los pendientes y rechazados no se cuentan. */
export function estuvoPublicado(id: number): boolean {
  return !!db.prepare("SELECT 1 FROM avisos WHERE id = ? AND ejemplo = 0 AND publicado_en IS NOT NULL AND estado IN ('vendido','publicado')").get(id);
}
/** Última modificación de cada aviso publicado (para el sitemap). */
export function fechasDeCambio(): Map<number, string> {
  return new Map((db.prepare("SELECT id, MAX(actualizado_en, COALESCE(publicado_en,'')) AS f FROM avisos WHERE estado = 'publicado'").all() as Fila[]).map((f) => [num(f.id), str(f.f)]));
}

/** Devuelve el teléfono solo de un aviso real vigente (el contacto lo cuenta estad.ts). */
export function telefonoParaContacto(id: number): { telefono: string; titulo: string } | null {
  const f = db.prepare(`SELECT telefono, titulo, ejemplo FROM avisos WHERE id = ? AND ${VIGENTE}`).get(id) as Fila | undefined;
  if (!f || num(f.ejemplo) === 1 || !str(f.telefono)) return null;
  return { telefono: str(f.telefono), titulo: str(f.titulo) };
}

export function crearAviso(a: NuevoAviso, archivos: string[], opciones: { confirmarWA?: boolean; verificacion?: { seguimiento: string; codigo: string; vence: number; equipo: string }; estado: Estado; ejemplo?: boolean; publicadoEn?: string }): number {
  db.exec("BEGIN");
  try {
    const r = db
      .prepare(`INSERT INTO avisos (estado, rubro, tipo, operacion, titulo, precio, moneda, pueblo, anunciante, zona, descripcion, datos, permuta, financia, nombre, telefono, ejemplo, publicado_en, condiciones, lat, lng, quien, foco, calendario, alcance)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        opciones.estado, a.rubro, a.tipo, a.operacion, a.titulo, a.precio, a.moneda, a.pueblo, a.anunciante, a.zona, a.descripcion, JSON.stringify(a.datos),
        a.permuta ? 1 : 0, a.financia ? 1 : 0, a.nombre, a.telefono, opciones.ejemplo ? 1 : 0,
        opciones.estado === "publicado" ? (opciones.publicadoEn ?? new Date().toISOString()) : null,
        a.condiciones ? JSON.stringify(a.condiciones) : "", a.lat, a.lng, a.quien, textoFoco(a.foco), textoCalendario(a.calendario), a.alcance ?? "zona",
      );
    const id = Number(r.lastInsertRowid);
    if (opciones.confirmarWA) encolarConfirmacion(db,id,a.telefono);
    const v = opciones.verificacion;
    if (v) db.prepare("INSERT INTO verificaciones (aviso, seguimiento, codigo, telefono, version, creado, vence, equipo) SELECT id, ?, ?, ?, actualizado_en, ?, ?, ? FROM avisos WHERE id = ?").run(v.seguimiento, v.codigo, numeroWA(a.telefono), Date.now(), v.vence, v.equipo, id);
    archivos.forEach((archivo, i) => db.prepare("INSERT INTO fotos (aviso_id, archivo, orden) VALUES (?,?,?)").run(id, archivo, i));
    db.prepare("INSERT INTO precios (aviso_id, precio, moneda) VALUES (?,?,?)").run(id, a.precio, a.moneda);
    db.exec("COMMIT");
    return id;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function listarAdmin(estado: Estado | ""): AvisoAdmin[] {
  const filas = (estado
    ? db.prepare("SELECT * FROM avisos WHERE estado = ? ORDER BY COALESCE(publicado_en, creado_en) DESC").all(estado)
    : db.prepare("SELECT * FROM avisos ORDER BY COALESCE(publicado_en, creado_en) DESC").all()) as Fila[];
  return filas.map(aAdmin);
}

export function obtenerAdmin(id: number): AvisoAdmin | null {
  const f = db.prepare("SELECT * FROM avisos WHERE id = ?").get(id) as Fila | undefined;
  return f ? aAdmin(f) : null;
}

export interface CambiosAdmin {
  estado?: Estado;
  renovar?: boolean;
  titulo?: string;
  precio?: number | null;
  moneda?: "USD" | "ARS";
  descripcion?: string;
  reservado?: boolean;
  destacado?: boolean;
  anunciante?: string;
  quien?: Quien;
}

export function actualizarAviso(id: number, c: CambiosAdmin): AvisoAdmin | null {
  const actual = obtenerAdmin(id);
  if (!actual) return null;
  const sets: string[] = ["actualizado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')"];
  const args: (string | number | null)[] = [];
  if (c.titulo !== undefined) { sets.push("titulo = ?"); args.push(c.titulo); }
  if (c.descripcion !== undefined) { sets.push("descripcion = ?"); args.push(c.descripcion); }
  if (c.precio !== undefined) { sets.push("precio = ?"); args.push(c.precio); }
  if (c.moneda !== undefined) { sets.push("moneda = ?"); args.push(c.moneda); }
  if (c.estado === "publicado" && actual.confirmacionWA === "desconocido por el contacto") throw new ErrorHttp(409,"El contacto desconoció este aviso.");
  if (c.estado !== undefined) {
    sets.push("estado = ?", "pausado = 0");
    args.push(c.estado);
    if (c.estado === "vendido" && c.reservado === undefined) sets.push("reservado = 0");
    if (c.estado === "publicado" && actual.estado !== "publicado") sets.push("publicado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')");
  }
  if (c.renovar || c.estado === "publicado") sets.push("primera_publicacion = COALESCE(primera_publicacion, publicado_en, strftime('%Y-%m-%dT%H:%M:%fZ','now'))");
  if (c.anunciante !== undefined) { sets.push("anunciante = ?"); args.push(c.anunciante); }
  if (c.quien !== undefined) { sets.push("quien = ?"); args.push(c.quien); }
  if (c.destacado !== undefined) { sets.push("destacado = ?"); args.push(c.destacado ? 1 : 0); }
  if (c.reservado !== undefined) { sets.push("reservado = ?"); args.push(c.reservado ? 1 : 0); }
  if (c.renovar) sets.push("publicado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now')");
  db.prepare(`UPDATE avisos SET ${sets.join(", ")} WHERE id = ?`).run(...args, id);
  const precioNuevo = c.precio !== undefined ? c.precio : actual.precio;
  const monedaNueva = c.moneda ?? actual.moneda;
  if (precioNuevo !== actual.precio || monedaNueva !== actual.moneda) {
    anotarPrecio(id, actual.estado === "pendiente", precioNuevo, monedaNueva);
  }
  return obtenerAdmin(id);
}

/** Los vencidos sin confirmar no cuentan: quedan guardados, y si no, con el tiempo cerrarían el formulario. */
export function contarPendientes(): number {
  return num((db.prepare("SELECT COUNT(*) AS n FROM avisos WHERE estado = 'pendiente' AND id NOT IN (SELECT aviso FROM verificaciones WHERE codigo <> '' AND verificado IS NULL AND vence < ?)").get(Date.now()) as Fila).n);
}

/** Nombres de archivo de las fotos de un aviso (en orden). */
export function archivosDe(id: number): string[] {
  return (db.prepare("SELECT archivo FROM fotos WHERE aviso_id = ? ORDER BY orden, id").all(id) as Fila[]).map((f) => str(f.archivo));
}

/**
 * Edición completa desde el panel: cambia todos los datos y deja las fotos en el orden indicado.
 * Devuelve los archivos que ya no se usan, para borrarlos del disco.
 */
export function editarAviso(id: number, a: NuevoAviso, archivosFinal: string[]): { aviso: AvisoAdmin; quitadas: string[] } | null {
  const actual = obtenerAdmin(id);
  if (!actual) return null;
  const antes = archivosDe(id);
  db.exec("BEGIN");
  try {
    db.prepare(
      `UPDATE avisos SET rubro = ?, tipo = ?, operacion = ?, titulo = ?, precio = ?, moneda = ?, pueblo = ?, anunciante = ?, zona = ?, descripcion = ?, datos = ?,
         permuta = ?, financia = ?, nombre = ?, telefono = ?, condiciones = ?, lat = ?, lng = ?, quien = ?, foco = ?, calendario = ?, alcance = ?, actualizado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
    ).run(a.rubro, a.tipo, a.operacion, a.titulo, a.precio, a.moneda, a.pueblo, a.anunciante, a.zona, a.descripcion, JSON.stringify(a.datos), a.permuta ? 1 : 0, a.financia ? 1 : 0, a.nombre, a.telefono, a.condiciones ? JSON.stringify(a.condiciones) : "", a.lat, a.lng, a.quien, a.foco === undefined ? textoFoco(actual.foco) : textoFoco(a.foco), a.calendario === undefined ? textoCalendario(actual.calendario) : textoCalendario(a.calendario), a.alcance ?? actual.alcance ?? "zona", id);
    if (numeroWA(actual.telefono) !== numeroWA(a.telefono) && actual.confirmacionWA) {
      db.prepare("UPDATE confirmaciones_wa SET estado='contacto modificado: revisar', referencia=lower(hex(randomblob(16))), mensaje=NULL WHERE aviso=?").run(id);
    }
    if (a.precio !== actual.precio || a.moneda !== actual.moneda) {
      anotarPrecio(id, actual.estado === "pendiente", a.precio, a.moneda);
    }
    db.prepare("DELETE FROM fotos WHERE aviso_id = ?").run(id);
    archivosFinal.forEach((archivo, i) => db.prepare("INSERT INTO fotos (aviso_id, archivo, orden) VALUES (?,?,?)").run(id, archivo, i));
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  const aviso = obtenerAdmin(id);
  if (!aviso) return null;
  return { aviso, quitadas: antes.filter((f) => !archivosFinal.includes(f)) };
}

/** Borra el aviso y devuelve los nombres de archivo de sus fotos para eliminarlas del disco. */
export function borrarAviso(id: number): string[] {
  const archivos = (db.prepare("SELECT archivo FROM fotos WHERE aviso_id = ?").all(id) as Fila[]).map((f) => str(f.archivo));
  db.prepare("DELETE FROM avisos WHERE id = ?").run(id);
  return archivos;
}

export function crearBusqueda(b: NuevaBusqueda): number {
  const r = db.prepare("INSERT INTO busquedas (rubro, que, presupuesto, nombre, telefono, permiso, pendiente_telegram) VALUES (?,?,?,?,?,?,?)").run(b.rubro, b.que, b.presupuesto, b.nombre, b.telefono, b.permiso ? 1 : 0, 1);
  return Number(r.lastInsertRowid);
}

export function listarBusquedas(): Busqueda[] {
  return (db.prepare("SELECT * FROM busquedas ORDER BY creado_en DESC").all() as Fila[]).map((f) => ({
    id: num(f.id), rubro: str(f.rubro), que: str(f.que), presupuesto: str(f.presupuesto), nombre: str(f.nombre), telefono: str(f.telefono), creadoEn: str(f.creado_en),
    titulo: str(f.titulo), detalle: str(f.detalle), directo: num(f.directo) === 1, publicaDesde: f.publica_desde ? str(f.publica_desde) : null, permiso: num(f.permiso) === 1,
  }));
}

/** Una búsqueda que Felipe carga a mano para mostrarla en el sitio (no tiene nombre ni teléfono). */
export function crearBusquedaPublica(b: BusquedaPublica): number {
  const r = db.prepare("INSERT INTO busquedas (rubro, que, nombre, telefono, titulo, detalle, directo, publica_desde, permiso) VALUES (?,?,?,?,?,?,?,?,1)")
    .run(b.rubro, b.titulo, "Cargada por Felipe", "", b.titulo, b.detalle, b.directo ? 1 : 0, new Date().toISOString());
  return Number(r.lastInsertRowid);
}

/** Solo aprueba una vez, y únicamente si el pedido sigue tal como se notificó. */
export function aprobarBusquedaTelegram(id: number): string {
  const cambio = db.prepare(`UPDATE busquedas SET publica_desde=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    titulo=rubro, detalle=que || CASE WHEN presupuesto='' THEN '' ELSE ' · Presupuesto: ' || presupuesto END,
    pendiente_telegram=0, permiso=1
    WHERE id=? AND pendiente_telegram=1 AND publica_desde IS NULL`).run(id);
  return cambio.changes ? `Pedido #${id} publicado en Se busca.` : `Pedido #${id}: ya fue revisado o no está disponible para aprobar.`;
}

/** Muestra u oculta una búsqueda en el sitio, o cambia lo que dice. Mostrar de nuevo la renueva por otros 30 días. */
export function cambiarBusqueda(id: number, c: { publica?: boolean; titulo?: string; detalle?: string; directo?: boolean; conPermiso?: boolean }): "ok" | "no-esta" | "sin-permiso" {
  const antes = db.prepare("SELECT permiso FROM busquedas WHERE id = ?").get(id) as Fila | undefined;
  if (!antes) return "no-esta";
  // Felipe le preguntó por WhatsApp y le dijo que sí: queda anotado el permiso.
  if (c.conPermiso === true) { db.prepare("UPDATE busquedas SET permiso=1 WHERE id=?").run(id); antes.permiso = 1; }
  // Una búsqueda que dejó un vecino solo se muestra si aceptó que se muestre.
  if (c.publica === true && num(antes.permiso) !== 1) return "sin-permiso";
  db.prepare("UPDATE busquedas SET pendiente_telegram=0 WHERE id=?").run(id);
  if (c.publica === true) {
    db.prepare("UPDATE busquedas SET publica_desde = ?, titulo = CASE WHEN titulo = '' THEN substr(que, 1, 60) ELSE titulo END WHERE id = ?").run(new Date().toISOString(), id);
  } else if (c.publica === false) {
    db.prepare("UPDATE busquedas SET publica_desde = NULL WHERE id = ?").run(id);
  }
  if (c.titulo !== undefined) db.prepare("UPDATE busquedas SET titulo = ? WHERE id = ?").run(c.titulo, id);
  if (c.detalle !== undefined) db.prepare("UPDATE busquedas SET detalle = ? WHERE id = ?").run(c.detalle, id);
  if (c.directo !== undefined) db.prepare("UPDATE busquedas SET directo = ? WHERE id = ?").run(c.directo ? 1 : 0, id);
  return "ok";
}

/** Lo que se ve en «Se buscan»: las que Felipe eligió y todavía no vencieron; las iguales se juntan en una sola. */
export function listarSeBuscan(): SeBusca[] {
  const filas = db.prepare(
    `SELECT rubro, titulo, detalle, directo, COUNT(*) AS cuantas, MAX(publica_desde) AS desde FROM busquedas
     WHERE publica_desde IS NOT NULL AND titulo <> '' AND publica_desde >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-${DIAS_SE_BUSCAN} days')
     GROUP BY rubro, titulo, detalle, directo ORDER BY MAX(publica_desde) DESC, MAX(id) DESC`,
  ).all() as Fila[];
  return filas.map((f) => ({ rubro: str(f.rubro), titulo: sinTelefono(str(f.titulo)), detalle: sinTelefono(str(f.detalle)), directo: num(f.directo) === 1, cuantas: num(f.cuantas), desde: str(f.desde) }));
}

/** Cuántas personas buscan cada cosa, contado sobre los mismos pedidos que se ven en «Se busca». Sin datos personales. */
export function demanda(): Demanda {
  const filas = db.prepare(`SELECT rubro, titulo, detalle, telefono FROM busquedas WHERE publica_desde IS NOT NULL AND titulo <> ''
    AND publica_desde >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-${DIAS_SE_BUSCAN} days') ORDER BY publica_desde DESC, id DESC`).all() as Fila[];
  return contarDemanda(filas.map((f) => ({
    rubro: str(f.rubro), titulo: str(f.titulo), que: "", detalle: str(f.detalle), presupuesto: "", telefono: numeroWA(str(f.telefono)),
    texto: [str(f.titulo), str(f.detalle)].map(sinTelefono).filter(Boolean).join(" · "),
  })));
}

export function borrarBusqueda(id: number): void {
  db.prepare("DELETE FROM busquedas WHERE id = ?").run(id);
}

export function contarAvisos(): number {
  return num((db.prepare("SELECT COUNT(*) AS n FROM avisos").get() as Fila).n);
}

export function sumarContacto(id: number): void {
  db.prepare("UPDATE avisos SET contactos = contactos + 1 WHERE id = ?").run(id);
}

// ---------- «Avisarles a los que buscan» ----------
// Qué avisos ya se le mandaron (o se descartaron) a cada pedido, para no repetirlos. Guarda el precio de ese momento:
// si después baja, el aviso vuelve a proponerse.
db.exec(`CREATE TABLE IF NOT EXISTS pedidos_avisos (
  busqueda_id INTEGER NOT NULL REFERENCES busquedas(id) ON DELETE CASCADE,
  aviso_id    INTEGER NOT NULL REFERENCES avisos(id) ON DELETE CASCADE,
  accion      TEXT NOT NULL CHECK (accion IN ('avisado','descartado')),
  precio      INTEGER,
  moneda      TEXT NOT NULL DEFAULT 'ARS',
  fecha       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (busqueda_id, aviso_id)
)`);

export function pedidosPorAvisar(): PedidoPorAvisar[] {
  const lista = listarPublicos({ rubro: "", pueblo: "", q: "", tipo: "", op: "", max: "", moneda: "ARS", permuta: false, financia: false, orden: "" }, 1000, 0);
  if (lista.soloEjemplos) return [];
  const usd = dolar();
  const desde = Date.now() - DIAS_PEDIDO * 864e5;
  const hechos = new Map((db.prepare("SELECT * FROM pedidos_avisos").all() as Fila[]).map((f) => [`${num(f.busqueda_id)}:${num(f.aviso_id)}`, f]));
  const telefonos = new Map((db.prepare("SELECT id, telefono FROM avisos").all() as Fila[]).map((f) => [num(f.id), numeroWA(str(f.telefono))]));
  const res: PedidoPorAvisar[] = [];
  for (const b of listarBusquedas()) {
    if (Date.parse(b.publicaDesde ?? b.creadoEn) < desde) continue;
    const suyo = numeroWA(b.telefono);
    const avisos = avisosPara(b, lista.avisos, usd, 12).flatMap((c) => {
      if (suyo && telefonos.get(c.aviso.id) === suyo) return []; // es su propio aviso
      const h = hechos.get(`${b.id}:${c.aviso.id}`);
      let bajo = false;
      if (h) {
        const ahora = aPesos(c.aviso, usd), antes = h.precio === null ? null : num(h.precio) * (h.moneda === "USD" ? usd : 1);
        // Solo si bajó de verdad (2 % o más), no por el movimiento del dólar.
        if (ahora === null || antes === null || h.moneda !== c.aviso.moneda || ahora > antes * 0.98) return [];
        bajo = true;
      }
      const a = c.aviso;
      return [{ id: a.id, titulo: a.titulo, precio: a.precio, moneda: a.moneda, pueblo: a.pueblo, rubro: a.rubro, operacion: a.operacion, foto: a.fotos[0] ?? "", nivel: c.nivel, motivos: bajo ? ["Bajó de precio desde la última vez", ...c.motivos] : c.motivos, dudas: c.dudas, despues: Date.parse(a.publicadoEn) > Date.parse(b.creadoEn) }];
    }).slice(0, 4);
    if (avisos.length) res.push({ id: b.id, nombre: b.nombre, telefono: b.telefono, busca: b.que || b.titulo, presupuesto: b.presupuesto, detalle: b.detalle, creadoEn: b.creadoEn, avisos });
  }
  // Primero los que tienen algo que cumple todo; después, los más recientes.
  const alto = (p: PedidoPorAvisar) => (p.avisos.some((a) => a.nivel === "alto") ? 0 : 1);
  return res.sort((x, y) => alto(x) - alto(y) || Date.parse(y.creadoEn) - Date.parse(x.creadoEn));
}

export function marcarPedidoAviso(busqueda: number, avisos: number[], accion: "avisado" | "descartado"): number {
  let n = 0;
  const st = db.prepare(`INSERT INTO pedidos_avisos (busqueda_id, aviso_id, accion, precio, moneda)
    SELECT b.id, a.id, ?, a.precio, a.moneda FROM busquedas b, avisos a WHERE b.id = ? AND a.id = ?
    ON CONFLICT (busqueda_id, aviso_id) DO UPDATE SET accion = excluded.accion, precio = excluded.precio, moneda = excluded.moneda, fecha = strftime('%Y-%m-%dT%H:%M:%fZ','now')`);
  for (const a of avisos) n += Number(st.run(accion, busqueda, a).changes);
  return n;
}
