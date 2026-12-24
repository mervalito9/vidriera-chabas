// Copias de seguridad de la base. Todos los días se guarda una en DATA_DIR/respaldos, controlada antes de darla por buena.
//
//  - Con el sitio andando: VACUUM INTO saca una foto fija de la base aunque alguien esté publicando en ese momento.
//    Además no arrastra lo ya borrado (una copia común del archivo todavía tendría adentro los teléfonos eliminados).
//  - Se escribe con nombre provisorio y recién se le pone el definitivo cuando pasó los controles (integrity_check,
//    cantidad de filas de cada tabla) y quedó en el disco. Si se corta la luz en el medio, no queda una copia trucha.
//  - Rotación: la última de cada uno de los 7 días más nuevos y de las 4 semanas más nuevas.
//  - Estas copias están en el MISMO disco: sirven si se borra algo o se rompe la base, no si se pierde el volumen. Para eso
//    está la copia afuera: la que se baja desde el panel.
//  - Las fotos no se copian acá (ocuparían el doble): van en la bajada completa.
import { createHash } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { horaDe } from "./actividad.ts";
import { crearTelegram } from "./bot/telegram.ts";
import { ALERTA_AFUERA_DIAS, ALERTA_COPIA_DIAS, MIN_LIBRE_BYTES, RESPALDO_MAX_BYTES } from "./config.ts";
import { DATA_DIR, db } from "./db.ts";
import { limpiezaDelDia } from "./limpieza.ts";
import { tokenDe } from "./notificar.ts";

const DIA = 864e5;
const NOMBRE = /^base-\d{8}-\d{6}\.db$/;
const RESERVA = 10 * 1024 * 1024; // lo que tiene que sobrar en el disco después de copiar

export interface Copia { archivo: string; fecha: string; bytes: number; sha256: string; conteos: Record<string, number> }
export interface EstadoRespaldo {
  copias: Copia[];
  error?: { fecha: string; mensaje: string } | undefined;
  /** Última vez que una copia salió del servidor, y última vez que salió con las fotos. */
  afuera?: string; afueraConFotos?: string;
  /** Cuándo se mandó cada alarma por Telegram, para no repetirla todos los días. */
  avisado?: Record<string, string>;
}

const mensajeDe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Cuántas filas tiene cada tabla, y cuántos avisos son de verdad (sin los de ejemplo). */
export function contarTodo(d: DatabaseSync): Record<string, number> {
  const n = (sql: string) => Number((d.prepare(sql).get() as { n: number }).n);
  const r: Record<string, number> = {};
  for (const { name } of d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]) r[name] = n(`SELECT COUNT(*) AS n FROM "${name.replace(/"/g, '""')}"`);
  if ("avisos" in r) r.avisosReales = n("SELECT COUNT(*) AS n FROM avisos WHERE ejemplo = 0");
  return r;
}

/** Abre una copia sin tocarla y la controla entera. Devuelve los conteos o lanza el motivo. */
export function verificarBase(ruta: string): Record<string, number> {
  const d = new DatabaseSync(ruta, { readOnly: true });
  try {
    const filas = d.prepare("PRAGMA integrity_check").all() as { integrity_check: string }[];
    if (filas.length !== 1 || filas[0]?.integrity_check !== "ok") throw new Error(`La base está dañada: ${filas[0]?.integrity_check ?? "sin respuesta"}`);
    const c = contarTodo(d);
    for (const t of ["avisos", "fotos", "busquedas"]) if (!(t in c)) throw new Error("No es una base de Vidriera.");
    return c;
  } finally {
    d.close();
  }
}

export function huella(ruta: string): string {
  const h = createHash("sha256"), b = Buffer.alloc(1 << 20), f = openSync(ruta, "r");
  try { for (let n; (n = readSync(f, b, 0, b.length, null)) > 0;) h.update(b.subarray(0, n)); } finally { closeSync(f); }
  return h.digest("hex");
}

/** Se asegura de que esté escrito en el disco de verdad y no solo en memoria. */
export function asentar(ruta: string): void {
  const f = openSync(ruta, "r");
  try { fsyncSync(f); } finally { closeSync(f); }
}

/** Copia la base a `destino` y la controla. Si algo no cierra, borra lo escrito y lanza el motivo. */
export function copiarYVerificar(origen: DatabaseSync, destino: string): { conteos: Record<string, number>; bytes: number } {
  try {
    const antes = contarTodo(origen);
    origen.prepare("VACUUM INTO ?").run(destino);
    const despues = contarTodo(origen);
    asentar(destino);
    const conteos = verificarBase(destino);
    // Si otro proceso escribió justo en el medio, vale cualquier número entre el de antes y el de después.
    for (const t of new Set([...Object.keys(antes), ...Object.keys(conteos)])) {
      const a = antes[t] ?? 0, z = despues[t] ?? 0, c = conteos[t] ?? -1;
      if (c < Math.min(a, z) || c > Math.max(a, z)) throw new Error(`La copia no coincide: ${t} tiene ${c} filas y la base ${z}.`);
    }
    return { conteos, bytes: statSync(destino).size };
  } catch (err) {
    for (const x of ["", "-journal", "-wal", "-shm"]) rmSync(destino + x, { force: true });
    throw err;
  }
}

/** Qué copias se quedan: la última de cada uno de los 7 días y de las 4 semanas más nuevas, dentro del tope de espacio (nunca menos de 2). */
export function aConservar(copias: Copia[], maxBytes: number, dias = 7, semanas = 4): Copia[] {
  const orden = [...copias].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const porDia = new Set<string>(), porSemana = new Set<number>(), quedan: Copia[] = [];
  for (const c of orden) {
    const dia = horaDe(new Date(c.fecha)).slice(0, 10), semana = Math.floor((Date.parse(dia) / DIA + 3) / 7);
    const sirve = (!porDia.has(dia) && porDia.size < dias) || (!porSemana.has(semana) && porSemana.size < semanas);
    if (!sirve) continue;
    porDia.add(dia); porSemana.add(semana); quedan.push(c);
  }
  let total = 0;
  return quedan.filter((c, i) => (total += c.bytes) <= maxBytes || i < 2);
}

export interface Opciones { db: DatabaseSync; dir: string; ahora?: () => number; libre?: () => number; maxBytes?: number; minLibre?: number }

export function crearRespaldo(o: Opciones) {
  const ahora = o.ahora ?? Date.now;
  const libre = o.libre ?? (() => { const s = statfsSync(o.dir); return s.bavail * s.bsize; });
  const maxBytes = o.maxBytes ?? RESPALDO_MAX_BYTES, minLibre = o.minLibre ?? MIN_LIBRE_BYTES;
  const rutaEstado = join(o.dir, "estado.json");
  const iso = () => new Date(ahora()).toISOString();
  mkdirSync(o.dir, { recursive: true });

  const estado: EstadoRespaldo = (() => {
    try { const e = JSON.parse(readFileSync(rutaEstado, "utf8")) as EstadoRespaldo; return Array.isArray(e.copias) ? e : { copias: [] }; } catch { return { copias: [] }; }
  })();

  function guardar(): void {
    try {
      writeFileSync(`${rutaEstado}.tmp`, JSON.stringify(estado));
      renameSync(`${rutaEstado}.tmp`, rutaEstado);
    } catch (err) { console.error(iso(), "respaldo: no se pudo guardar el estado:", mensajeDe(err)); }
  }

  /** Pone de acuerdo la lista con lo que hay en el disco. Una copia que no está en la lista se controla antes de sumarla. */
  function reconciliar(): void {
    for (const f of readdirSync(o.dir)) {
      if (/^(base|bajada|subida|extraida).*\.tmp/.test(f)) rmSync(join(o.dir, f), { force: true }); // quedó de un corte
      if (!NOMBRE.test(f) || estado.copias.some((c) => c.archivo === f)) continue;
      const ruta = join(o.dir, f);
      try {
        const conteos = verificarBase(ruta), i = statSync(ruta);
        estado.copias.push({ archivo: f, fecha: i.mtime.toISOString(), bytes: i.size, sha256: huella(ruta), conteos });
      } catch (err) { console.warn(iso(), "respaldo:", f, "no sirve:", mensajeDe(err)); }
    }
    estado.copias = buenas();
    guardar();
  }

  /** Las copias controladas que siguen en el disco con el tamaño que tenían; la más nueva primero. */
  function buenas(): Copia[] {
    return estado.copias.filter((c) => { try { return statSync(join(o.dir, c.archivo)).size === c.bytes; } catch { return false; } }).sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  function rotar(max: number): void {
    const quedan = aConservar(buenas(), max);
    for (const c of estado.copias) if (!quedan.includes(c)) rmSync(join(o.dir, c.archivo), { force: true });
    estado.copias = quedan;
  }

  /** Hace una copia ahora. Si no se puede, deja anotado por qué y lanza el error. Las copias anteriores no se tocan. */
  function hacer(): Copia {
    try {
      const p = o.db.prepare("PRAGMA page_count").get() as { page_count: number }, t = o.db.prepare("PRAGMA page_size").get() as { page_size: number };
      const falta = p.page_count * t.page_size + RESERVA;
      if (libre() < falta) rotar(0); // sin lugar: se quedan solo las dos más nuevas
      if (libre() < falta) throw new Error("No hay lugar en el disco para la copia.");
      let cuando = ahora();
      const nombre = () => `base-${new Date(cuando).toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}.db`;
      while (existsSync(join(o.dir, nombre()))) cuando += 1000;
      const archivo = nombre(), tmp = join(o.dir, `${archivo}.tmp`);
      rmSync(tmp, { force: true });
      const { conteos, bytes } = copiarYVerificar(o.db, tmp);
      const sha256 = huella(tmp);
      renameSync(tmp, join(o.dir, archivo));
      try { asentar(o.dir); } catch { /* algunos discos no dejan asentar una carpeta */ }
      const copia: Copia = { archivo, fecha: new Date(cuando).toISOString(), bytes, sha256, conteos };
      estado.copias.push(copia);
      delete estado.error;
      rotar(maxBytes);
      // Las copias nunca pueden dejar al sitio sin lugar para recibir avisos nuevos.
      if (libre() < minLibre) rotar(0);
      guardar();
      return copia;
    } catch (err) {
      estado.error = { fecha: iso(), mensaje: mensajeDe(err) };
      guardar();
      throw err;
    }
  }

  /** ¿Toca la copia del día? Desde las 4 de la mañana (hora argentina), una por día. Si no hay ninguna, ya. */
  function toca(): boolean {
    const ultima = buenas()[0];
    if (!ultima) return true;
    const h = horaDe(new Date(ahora()));
    return horaDe(new Date(ultima.fecha)).slice(0, 10) !== h.slice(0, 10) && Number(h.slice(11)) >= 4;
  }

  /** Lo que está mal, en palabras. Vacío = todo bien. */
  function alarmas(): { tipo: "copia" | "caida" | "afuera"; texto: string }[] {
    const r: ReturnType<typeof alarmas> = [];
    const dias = (f: string) => Math.floor((ahora() - Date.parse(f)) / DIA);
    const [ultima, previa] = buenas();
    const motivo = estado.error ? ` Motivo: ${estado.error.mensaje}` : "";
    if (!ultima) { if (estado.error) r.push({ tipo: "copia", texto: `Todavía no hay ninguna copia de seguridad.${motivo}` }); }
    else if (dias(ultima.fecha) >= ALERTA_COPIA_DIAS) r.push({ tipo: "copia", texto: `Hace ${dias(ultima.fecha)} días que no sale una copia de seguridad buena.${motivo}` });
    else if (estado.error && /dañada|malformed|not a database|corrupt/i.test(estado.error.mensaje)) r.push({ tipo: "copia", texto: `La base puede estar dañada. No borres nada y pedí ayuda.${motivo}` });
    const hoy = ultima?.conteos.avisosReales ?? 0, ayer = previa?.conteos.avisosReales ?? 0;
    if (ayer >= 10 && hoy < ayer / 2) r.push({ tipo: "caida", texto: `En la copia anterior había ${ayer} avisos y ahora hay ${hoy}. Si no los borraste vos, la copia anterior está guardada.` });
    if (hoy > 0) {
      if (!estado.afuera) r.push({ tipo: "afuera", texto: "Todavía no bajaste ninguna copia. Si se rompe el servidor, se pierde todo." });
      else if (dias(estado.afuera) >= ALERTA_AFUERA_DIAS) r.push({ tipo: "afuera", texto: `Hace ${dias(estado.afuera)} días que no sacás una copia afuera del servidor.` });
      else if (!estado.afueraConFotos) r.push({ tipo: "afuera", texto: "Tenés afuera los datos, pero nunca bajaste las fotos." });
    }
    return r;
  }

  function salio(conFotos: boolean): void {
    estado.afuera = iso();
    if (conFotos) estado.afueraConFotos = estado.afuera;
    guardar();
  }

  reconciliar();
  return { dir: o.dir, estado, buenas, hacer, toca, alarmas, salio, guardar, ruta: (c: Copia) => join(o.dir, c.archivo), libre };
}

export type Respaldo = ReturnType<typeof crearRespaldo>;

let unico: Respaldo | null = null;
/** El del sitio. Se arma la primera vez que se usa. */
export const respaldo = (): Respaldo => (unico ??= crearRespaldo({ db, dir: join(DATA_DIR, "respaldos") }));

/** Qué alarmas toca mandar por Telegram ahora: de día, y cada una como mucho cada 3 días (la de «afuera», una por semana). */
export function porAvisar(r: Respaldo, ahora = Date.now()): string[] {
  const hora = Number(horaDe(new Date(ahora)).slice(11));
  if (hora < 9 || hora > 20) return [];
  const avisado = (r.estado.avisado ??= {});
  const tocan = r.alarmas().filter((a) => ahora - Date.parse(avisado[a.tipo] ?? "1970-01-01T00:00:00Z") >= (a.tipo === "afuera" ? 7 : 3) * DIA);
  for (const a of tocan) avisado[a.tipo] = new Date(ahora).toISOString();
  if (tocan.length) r.guardar();
  return tocan.map((a) => a.texto);
}

/** A Felipe, por el mismo bot que le avisa de las publicaciones. Sin bot configurado, solo queda en el panel. */
function avisarme(texto: string): void {
  const token = tokenDe(process.env.TELEGRAM_BOT_TOKEN ?? ""), chat = Number((process.env.TELEGRAM_USER_ID ?? "").split(",")[0]);
  if (!token || !(chat > 0)) return;
  crearTelegram(token).sendMessage(chat, texto).catch((e: unknown) => console.error(new Date().toISOString(), "respaldo por Telegram:", mensajeDe(e)));
}

/** La ronda: copia del día, limpieza si está prendida, y alarmas. */
export function rondaRespaldo(): void {
  const r = respaldo(), log = (...x: unknown[]) => console.log(new Date().toISOString(), "respaldo:", ...x);
  try {
    if (r.toca()) {
      try {
        const c = r.hacer();
        log(`copia ${c.archivo}, ${Math.round(c.bytes / 1024)} KB, ${c.conteos.avisosReales ?? 0} avisos`);
        const borrado = limpiezaDelDia(); // apagada salvo que Felipe la prenda; siempre después de una copia buena
        if (borrado) { log(borrado); avisarme(borrado); }
      } catch (err) { console.error(new Date().toISOString(), "respaldo: falló la copia o la limpieza:", mensajeDe(err)); }
    }
    const avisos = porAvisar(r);
    if (avisos.length) avisarme(`⚠️ Copias de seguridad\n\n${avisos.join("\n\n")}\n\nPanel → Más → Copias de seguridad`);
  } catch (err) {
    console.error(new Date().toISOString(), "respaldo:", mensajeDe(err));
  }
}

export function iniciarRespaldo(): void {
  if (process.env.NODE_ENV === "test") return;
  setTimeout(() => rondaRespaldo(), 90_000).unref(); // primero que el sitio termine de arrancar
  setInterval(() => rondaRespaldo(), 30 * 60_000).unref();
}
