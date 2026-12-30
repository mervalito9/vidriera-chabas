// Estadísticas propias, sin cookies ni servicios externos.
// - Cada visitante se reconoce SOLO durante el día, con un código hecho de (sal del día + IP + navegador).
//   La sal cambia cada día y se borra, así que no se puede seguir a nadie de un día para otro.
// - Se guardan solo totales por día (tabla estad). Los códigos del día (estad_vis) se borran al día siguiente.
// - No cuenta robots ni a Felipe mientras tenga el panel abierto.
import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { db } from "./db.ts";
import { ipDe } from "./http.ts";
import { slug } from "../shared/texto.ts";
import type { ResumenEstadisticas } from "../shared/tipos.ts";

db.exec(`
CREATE TABLE IF NOT EXISTS estad (
  fecha  TEXT NOT NULL,
  clave  TEXT NOT NULL,
  valor  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (fecha, clave)
);
CREATE TABLE IF NOT EXISTS estad_vis (
  fecha  TEXT NOT NULL,
  marca  TEXT NOT NULL,
  PRIMARY KEY (fecha, marca)
);
CREATE TABLE IF NOT EXISTS estad_sal (
  fecha  TEXT PRIMARY KEY,
  sal    TEXT NOT NULL
);
-- Para sumar lo de un aviso sin recorrer todo (con 2.000 avisos, Estadísticas frenaba el sitio 2 segundos).
CREATE INDEX IF NOT EXISTS estad_clave ON estad (clave, fecha);
`);

const ZONA = "America/Argentina/Buenos_Aires";
const fmtFecha = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });
/** Fecha de Argentina, "2026-11-18". */
export const hoy = (d = new Date()): string => fmtFecha.format(d);

const ROBOT = /(?<!cu)bot|crawl|spider|slurp|facebookexternalhit|headless|lighthouse|curl|wget|python|node-fetch|axios|monitor|uptime|claude|gpt|anthropic|externalads|externalagent|landingcheck|[a-z]-agent|compatible;/i;
export const esRobot = (req: IncomingMessage): boolean => {
  const ua = req.headers["user-agent"] ?? "";
  return !ua || ROBOT.test(ua);
};

let salActual: { fecha: string; sal: string } | null = null;
function sal(fecha: string): string {
  if (salActual?.fecha === fecha) return salActual.sal;
  const f = db.prepare("SELECT sal FROM estad_sal WHERE fecha = ?").get(fecha) as { sal: string } | undefined;
  const s = f?.sal ?? randomBytes(16).toString("hex");
  if (!f) {
    db.prepare("INSERT OR IGNORE INTO estad_sal (fecha, sal) VALUES (?, ?)").run(fecha, s);
    // Lo de días anteriores ya no sirve: se borra (así no queda forma de reconocer a nadie).
    db.prepare("DELETE FROM estad_sal WHERE fecha < ?").run(fecha);
    db.prepare("DELETE FROM estad_vis WHERE fecha < ?").run(fecha);
  }
  salActual = { fecha, sal: s };
  return s;
}

/** Código anónimo de quien pide, válido solo por hoy. */
export const idVisitante = (req: IncomingMessage): string => visitante(req, hoy());

function visitante(req: IncomingMessage, fecha: string): string {
  return createHash("sha256").update(`${sal(fecha)}|${ipDe(req)}|${req.headers["user-agent"] ?? ""}`).digest("hex").slice(0, 20);
}

const entroPorPortada = (fecha: string, v: string): boolean =>
  db.prepare("SELECT 1 FROM estad_vis WHERE fecha = ? AND marca = ?").get(fecha, `${v}:ep`) !== undefined;

/** true si es la primera vez hoy que pasa `marca` (visitante, visitante+aviso, etc.). */
function primeraVez(fecha: string, marca: string): boolean {
  return db.prepare("INSERT OR IGNORE INTO estad_vis (fecha, marca) VALUES (?, ?)").run(fecha, marca).changes === 1;
}

const sumarSt = db.prepare("INSERT INTO estad (fecha, clave, valor) VALUES (?, ?, 1) ON CONFLICT (fecha, clave) DO UPDATE SET valor = valor + 1");
const sumar = (fecha: string, ...claves: string[]) => { for (const c of claves) sumarSt.run(fecha, c.slice(0, 80)); };

const ORIGENES: Record<string, string> = { wa: "WhatsApp", ig: "Instagram", fb: "Facebook", redes: "Redes (tarjeta)", qr: "Cartel / QR", tg: "Telegram", estado: "Estado de WhatsApp", canal: "Canal de WhatsApp", grupo: "Grupos de Facebook", radio: "Radio", pedido: "Pedido avisado", dueno: "Compartido por el dueño",
  // utm_source de los asistentes, ya sin puntos (limpiarMarca)
  chatgpt: "ChatGPT", chatgptcom: "ChatGPT", openai: "ChatGPT", openaicom: "ChatGPT", perplexity: "Perplexity", perplexityai: "Perplexity", gemini: "Gemini", copilot: "Copilot", claude: "Claude", claudeai: "Claude" };
/** Buscadores y asistentes por la página anterior. Los asistentes van antes: gemini.google.com y copilot.microsoft.com no son el buscador. */
const HOSTS: [RegExp, string][] = [
  [/(^|\.)chatgpt\.com$|(^|\.)openai\.com$|^com\.openai\.chatgpt$/, "ChatGPT"],
  [/(^|\.)perplexity\.ai$|^ai\.perplexity\./, "Perplexity"],
  [/^gemini\.google\.com$|^com\.google\.android\.apps\.bard$/, "Gemini"],
  [/^copilot\.(microsoft\.com|com)$|^com\.microsoft\.copilot$/, "Copilot"],
  [/(^|\.)claude\.ai$|^com\.anthropic\.claude$/, "Claude"],
  [/^mail\.google\.com$|^com\.google\.android\.gm$/, "Otros sitios"],
  [/(^|\.)google\.[a-z.]+$|^com\.google\.android\./, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
];
/** De dónde vino: primero la marca del link (?de=wa), si no, la página anterior. */
export function origenDe(de: string, ref: string, propio: string): string {
  if (Object.hasOwn(ORIGENES, de)) return ORIGENES[de]!;
  // Cada anuncio pago lleva su marca: ?de=an + una palabra (ej. ?de=anamarok → «Anuncio amarok»).
  if (/^an[a-z0-9]{1,24}$/.test(de)) return `Anuncio ${de.slice(2)}`;
  if (!ref) return "Directo";
  let host = "";
  try { host = new URL(ref).hostname.replace(/^www\./, ""); } catch { return "Directo"; }
  if (!host || host === propio || host.endsWith(".railway.app")) return "Directo";
  if (/whatsapp|wa\.me|(^|\.)wl\.co$/.test(host)) return "WhatsApp";
  if (/instagram/.test(host)) return "Instagram";
  if (/facebook|fb\.|messenger/.test(host)) return "Facebook";
  const conocido = HOSTS.find(([re]) => re.test(host));
  if (conocido) return conocido[1];
  if (/^t\.co$|twitter|x\.com/.test(host)) return "X (Twitter)";
  if (/duckduckgo|yahoo|ecosia|search\.brave/.test(host)) return "Otros buscadores";
  return "Otros sitios";
}

interface InfoAviso { id: number; rubro: string; pueblo: string }
const infoAviso = (id: number): InfoAviso | null =>
  (db.prepare("SELECT id, rubro, pueblo FROM avisos WHERE id = ? AND ejemplo = 0").get(id) as InfoAviso | undefined) ?? null;

const ultimoOrigen = (fecha: string, v: string): string =>
  (db.prepare("SELECT marca FROM estad_vis WHERE fecha = ? AND marca LIKE ?").get(fecha, `${v}:o=%`) as { marca: string } | undefined)?.marca.split(":o=")[1] ?? "";
function anotarOrigen(fecha: string, v: string, origen: string): void {
  db.prepare("DELETE FROM estad_vis WHERE fecha = ? AND marca LIKE ?").run(fecha, `${v}:o=%`);
  primeraVez(fecha, `${v}:o=${origen}`);
}

/** Una página vista. Devuelve si contó una visita nueva a un aviso (para el contador del aviso). */
export function registrarPagina(req: IncomingMessage, d: { pagina?: string; entrada?: boolean; avisoId: number | null; de: string; ref: string; propio: string }): void {
  const fecha = hoy();
  const v = visitante(req, fecha);
  // ¿Pasan de la portada? Cuenta a quien entró por la portada y, de esos, a quien después abrió otra pantalla (una vez por persona y día).
  if (d.pagina === "inicio" && d.entrada && primeraVez(fecha, `${v}:ep`)) sumar(fecha, "portada:entran");
  if (d.pagina && d.pagina !== "inicio" && !d.entrada && entroPorPortada(fecha, v) && primeraVez(fecha, `${v}:sig`)) sumar(fecha, "portada:siguen");
  if (primeraVez(fecha, v)) {
    const origen = origenDe(d.de, d.ref, d.propio);
    sumar(fecha, "personas");
    if (!d.entrada) { sumar(fecha, `de:${origen}`); anotarOrigen(fecha, v, origen); }
  }
  // Cada llegada cuenta para su fuente (una vez por persona, fuente y día): quien entró directo a la mañana y a la tarde
  // tocó un anuncio suma en las dos. La consulta va para la última fuente con nombre.
  if (d.entrada) {
    const origen = origenDe(d.de, d.ref, d.propio);
    // «Directo» solo si todavía no se sabe de dónde vino (recargar la página no es una llegada nueva).
    if (origen !== "Directo" || !ultimoOrigen(fecha, v)) {
      if (primeraVez(fecha, `${v}:l${origen}`)) sumar(fecha, `de:${origen}`);
      anotarOrigen(fecha, v, origen);
    }
  }
  sumar(fecha, "paginas");
  if (d.avisoId) {
    const a = infoAviso(d.avisoId);
    if (a && primeraVez(fecha, `${v}:a${a.id}`)) {
      sumar(fecha, "vistas", `a:${a.id}:v`, `r:${a.rubro}:v`, `p:${a.pueblo}:v`);
      db.prepare("UPDATE avisos SET vistas = vistas + 1 WHERE id = ?").run(a.id);
    }
  }
}

const ACCIONES_NOTIF = new Set(["ve", "abre", "pill", "tarjeta", "tarde", "nuevos", "bajo", "busquedas", "publicar", "wa"]);

/** La campanita de novedades: quién la vio con número, quién la abrió y qué tocó adentro. Una vez por persona, acción y día. */
export function registrarNotif(req: IncomingMessage, accion: string): void {
  if (!ACCIONES_NOTIF.has(accion)) return;
  const fecha = hoy();
  if (primeraVez(fecha, `${visitante(req, fecha)}:n${accion}`)) sumar(fecha, `notif:${accion}`);
}

/** Lo que se mide en la portada. "a:" o "b:" adelante dice qué versión de portada veía la persona. */
const EVENTO = /^[ab]:(ve|buscar|sebusca|pedido|form-publicar|form:(datos|fotos|precio|vos|revisar|wa)|cat:[a-z]{2,12}|publicar:(portada|menu|barra)|aviso:(1|2|3mas)|p1:\d{1,7}|scroll:100|menu:[a-z-]{2,24})$/;
export const esEventoValido = (e: string): boolean => EVENTO.test(e);

/** Un toque o una acción en la portada. Una vez por persona, evento y día (así se lee como "cuántas personas"). */
export function registrarEvento(req: IncomingMessage, e: string): void {
  if (!EVENTO.test(e)) return;
  const fecha = hoy();
  const v = visitante(req, fecha);
  if (primeraVez(fecha, `${v}:e${e}`)) sumar(fecha, `ev:${e}`);
  // Además, una sola vez por persona aunque toque tres avisos o tres botones: «cuántas personas tocaron algún aviso».
  const grupo = GRUPOS_EV[e.slice(2).split(":")[0]!];
  if (grupo && primeraVez(fecha, `${v}:g${grupo}`)) sumar(fecha, `per:${grupo}`);
}
const GRUPOS_EV: Record<string, string> = { ve: "ve", aviso: "aviso", publicar: "publicar", cat: "cat", buscar: "buscar", sebusca: "sebusca", pedido: "sebusca", scroll: "final", "form-publicar": "form" };

/** Un vecino mandó su aviso desde el formulario (no cuenta los que cargan Felipe o el bot). */
export const registrarEnvio = (): void => sumar(hoy(), "per:envio");

/** Un clic en "Consultar por WhatsApp". Una vez por persona, aviso y día. Devuelve si contó. */
export function registrarContacto(req: IncomingMessage, avisoId: number, de = ""): boolean {
  const fecha = hoy();
  const a = infoAviso(avisoId);
  if (!a || !primeraVez(fecha, `${visitante(req, fecha)}:c${a.id}`)) return false;
  sumar(fecha, "contactos", `a:${a.id}:c`, `r:${a.rubro}:c`, `p:${a.pueblo}:c`);
  // Primero la marca del link con que entró (la manda la página); si no hay, la última fuente anotada hoy.
  const marcado = de ? origenDe(de, "", "") : "Directo";
  sumar(fecha, `cde:${marcado !== "Directo" ? marcado : ultimoOrigen(fecha, visitante(req, fecha)) || "Directo"}`);
  return true;
}

/** Lo que alguien buscó y cuántos resultados encontró. */
export function registrarBusqueda(req: IncomingMessage, q: string, resultados: number): void {
  const texto = slug(q).replace(/-/g, " ").trim().slice(0, 40);
  if (texto.length < 3 || /\d{6,}/.test(texto.replace(/\s/g, ""))) return; // nada de teléfonos ni restos de tipeo
  const fecha = hoy();
  if (!primeraVez(fecha, `${visitante(req, fecha)}:b${texto}`)) return;
  sumar(fecha, `b:${texto}`);
  if (resultados === 0) sumar(fecha, `b0:${texto}`);
}

// ---------- Salud del sitio (informe de métricas del 05/12/2026) ----------
// Métrica principal: de los avisos que ya cumplieron 7 días publicados (en los últimos 60), cuántos recibieron al menos
// un contacto por WhatsApp en esos 7 días. La explican: contactos cada 100 aperturas, días hasta el primer contacto,
// avisos sin contactos (con muchas aperturas: hay que mejorarlos; con pocas: no se ven), contactos por fuente,
// el embudo de publicar y los pedidos de Se busca que siguen esperando.
const sumarDiasISO = (f: string, n: number): string => hoy(new Date(Date.parse(`${f}T12:00:00-03:00`) + n * 864e5));
const mediana = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b), m = o.length >> 1;
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
};

export function salud(): ResumenEstadisticas["salud"] {
  const hoyF = hoy();
  const lim = hoy(new Date(Date.now() - 60 * 864e5));
  const avisos = db.prepare("SELECT id, titulo, estado, COALESCE(primera_publicacion, publicado_en) AS publicado_en FROM avisos WHERE ejemplo = 0 AND publicado_en IS NOT NULL AND COALESCE(primera_publicacion, publicado_en) >= ?")
    .all(`${lim}T00:00:00Z`) as { id: number; titulo: string; estado: string; publicado_en: string }[];
  const contar = (id: number, desde: string, hasta: string, suf: string) =>
    (db.prepare("SELECT COALESCE(SUM(valor),0) AS n FROM estad WHERE clave = ? AND fecha >= ? AND fecha <= ?").get(`a:${id}:${suf}`, desde, hasta) as { n: number }).n;
  const diasHasta = (id: number, desde: string): number | null => {
    const f = db.prepare("SELECT MIN(fecha) AS f FROM estad WHERE clave = ? AND fecha >= ?").get(`a:${id}:c`, desde) as { f: string | null };
    return f.f ? Math.round((Date.parse(`${f.f}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 864e5) : null;
  };
  const cumplidos = avisos.map((a) => ({ ...a, dia: hoy(new Date(a.publicado_en)) })).filter((a) => sumarDiasISO(a.dia, 7) <= hoyF);
  const conDatos = cumplidos.map((a) => {
    const fin = sumarDiasISO(a.dia, 6);
    return { id: a.id, titulo: a.titulo, estado: a.estado, contactos7: contar(a.id, a.dia, fin, "c"), aperturas7: contar(a.id, a.dia, fin, "v"), primer: diasHasta(a.id, a.dia) };
  });
  const conContacto = conDatos.filter((a) => a.contactos7 > 0).length;
  const sinContacto = conDatos.filter((a) => a.contactos7 === 0 && a.estado === "publicado")
    .sort((a, b) => b.aperturas7 - a.aperturas7).slice(0, 5)
    .map((a) => ({ id: a.id, titulo: a.titulo, aperturas7: a.aperturas7, problema: a.aperturas7 >= 30 ? "mejorar el aviso" as const : "se ve poco" as const }));

  const desde30 = hoy(new Date(Date.now() - 29 * 864e5));
  const filas = db.prepare("SELECT clave, SUM(valor) AS n FROM estad WHERE fecha >= ? AND (clave IN ('vistas','contactos') OR clave LIKE 'de:%' OR clave LIKE 'cde:%' OR clave IN ('per:form','per:envio')) GROUP BY clave")
    .all(desde30) as { clave: string; n: number }[];
  const v = (c: string) => filas.filter((f) => f.clave === c).reduce((s, f) => s + f.n, 0);
  const fuentes = filas.filter((f) => f.clave.startsWith("de:")).map((f) => ({ fuente: f.clave.slice(3), visitas: f.n, contactos: v(`cde:${f.clave.slice(3)}`) }))
    .sort((a, b) => b.visitas - a.visitas);
  const enviados = db.prepare("SELECT creado_en, publicado_en FROM avisos WHERE ejemplo = 0 AND creado_en >= ?").all(`${desde30}T00:00:00Z`) as { creado_en: string; publicado_en: string | null }[];
  const horas = enviados.filter((a) => a.publicado_en).map((a) => (Date.parse(a.publicado_en!) - Date.parse(a.creado_en)) / 36e5).filter((h) => h >= 0);
  const pedidos = db.prepare("SELECT COUNT(*) AS n FROM busquedas WHERE creado_en >= ?").get(`${desde30}T00:00:00Z`) as { n: number };
  const esperando = db.prepare("SELECT COUNT(*) AS n FROM busquedas WHERE publica_desde IS NOT NULL AND publica_desde <= ?").get(new Date(Date.now() - 7 * 864e5).toISOString()) as { n: number };

  return {
    avisosEvaluados: conDatos.length,
    conContactoEn7Dias: conContacto,
    diasHastaPrimerContacto: mediana(conDatos.map((a) => a.primer).filter((d): d is number => d !== null)),
    sinContacto,
    contactosCada100Aperturas: v("vistas") ? Math.round((v("contactos") / v("vistas")) * 1000) / 10 : null,
    fuentes,
    publicar: { abrieronElFormulario: v("per:form"), enviados: v("per:envio"), aprobados: horas.length, horasHastaAprobar: mediana(horas) },
    seBusca: { pedidosNuevos: pedidos.n, publicadosHaceMasDe7Dias: esperando.n },
  };
}

// ---------- Resumen para el panel ----------


export function resumen(dias: number): ResumenEstadisticas {
  const hasta = new Date();
  const fechas: string[] = [];
  for (let i = dias - 1; i >= 0; i--) fechas.push(hoy(new Date(hasta.getTime() - i * 864e5)));
  const desde = fechas[0]!;
  const antDesde = hoy(new Date(hasta.getTime() - (dias * 2 - 1) * 864e5));
  const filas = db.prepare("SELECT fecha, clave, valor FROM estad WHERE fecha >= ?").all(antDesde) as { fecha: string; clave: string; valor: number }[];
  const actual = filas.filter((f) => f.fecha >= desde);
  const previo = filas.filter((f) => f.fecha < desde);

  const por = (lista: typeof filas, clave: string) => lista.filter((f) => f.clave === clave).reduce((s, f) => s + f.valor, 0);
  const agrupar = (prefijo: string, sufijo = "") => {
    const m = new Map<string, number>();
    for (const f of actual) if (f.clave.startsWith(prefijo) && f.clave.endsWith(sufijo)) {
      const k = f.clave.slice(prefijo.length, sufijo ? -sufijo.length : undefined);
      m.set(k, (m.get(k) ?? 0) + f.valor);
    }
    return m;
  };
  const top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);

  const serie = fechas.map((fecha) => {
    const del = actual.filter((f) => f.fecha === fecha);
    return { fecha, personas: por(del, "personas"), vistas: por(del, "vistas"), contactos: por(del, "contactos") };
  });

  const vAv = agrupar("a:", ":v"), cAv = agrupar("a:", ":c");
  const ids = [...new Set([...vAv.keys(), ...cAv.keys()])].map(Number).filter(Number.isFinite);
  const titulos = new Map<number, { titulo: string; estado: string }>();
  for (const id of ids) {
    const f = db.prepare("SELECT titulo, estado FROM avisos WHERE id = ?").get(id) as { titulo: string; estado: string } | undefined;
    if (f) titulos.set(id, f);
  }
  const avisos = ids.filter((id) => titulos.has(id))
    .map((id) => ({ id, titulo: titulos.get(id)!.titulo, estado: titulos.get(id)!.estado, vistas: vAv.get(String(id)) ?? 0, contactos: cAv.get(String(id)) ?? 0 }))
    .sort((a, b) => b.contactos - a.contactos || b.vistas - a.vistas).slice(0, 15);

  const cruzar = (pref: string) => {
    const v = agrupar(pref, ":v"), c = agrupar(pref, ":c");
    return [...new Set([...v.keys(), ...c.keys()])].map((nombre) => ({ nombre, vistas: v.get(nombre) ?? 0, contactos: c.get(nombre) ?? 0 })).sort((a, b) => b.vistas - a.vistas);
  };

  const primera = db.prepare("SELECT MIN(fecha) AS f FROM estad WHERE clave = 'personas'").get() as { f: string | null };
  // Solo se compara si el período anterior se midió completo (con 35 días de datos, «30 días» daba +400% sin que cambiara nada).
  const hayPrevio = !!primera.f && primera.f <= antDesde && previo.some((f) => f.clave === "personas");
  const estados = Object.fromEntries((db.prepare("SELECT estado, COUNT(*) AS n FROM avisos WHERE ejemplo = 0 GROUP BY estado").all() as { estado: string; n: number }[]).map((f) => [f.estado, f.n]));

  return {
    dias,
    serie,
    total: { personas: por(actual, "personas"), vistas: por(actual, "vistas"), contactos: por(actual, "contactos"), paginas: por(actual, "paginas") },
    anterior: hayPrevio ? { personas: por(previo, "personas"), vistas: por(previo, "vistas"), contactos: por(previo, "contactos") } : null,
    avisos,
    origenes: top(agrupar("de:"), 10).map(([nombre, n]) => ({ nombre, n })),
    busquedas: top(agrupar("b:"), 15).map(([texto, n]) => ({ texto, n })),
    sinResultados: top(agrupar("b0:"), 15).map(([texto, n]) => ({ texto, n })),
    rubros: cruzar("r:"),
    pueblos: cruzar("p:"),
    avisosEstado: estados,
    portada: { entran: por(actual, "portada:entran"), siguen: por(actual, "portada:siguen") },
    novedades: { ven: por(actual, "notif:ve"), abren: por(actual, "notif:abre"), toques: [...ACCIONES_NOTIF].filter((a) => a !== "ve" && a !== "abre").map((a) => ({ que: a, n: por(actual, `notif:${a}`) })).filter((x) => x.n > 0) },
    salud: salud(),
    porPersona: Object.fromEntries(agrupar("per:")),
    eventos: [...agrupar("ev:")].map(([clave, n]) => ({ clave, n })).sort((a, b) => a.clave.localeCompare(b.clave)),
    desde: primera.f,
  };
}
