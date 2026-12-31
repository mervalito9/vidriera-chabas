// Cliente del backend. Si no hay servidor (por ejemplo, en la vista previa de Claude),
// pasa solo a "modo vista previa" con los avisos de ejemplo y publica por WhatsApp.
import { BUSQUEDAS_INICIALES } from "../../shared/busquedasIniciales.ts";
import { MEJORAS } from "./pruebas.ts";
import { zonaActual, zonaElegida } from "./zona.ts";
import { anioTemporada } from "../../shared/vacaciones.ts";
import { DIAS_VIGENCIA } from "../../shared/config.ts";
import type { Demanda } from "../../shared/demanda.ts";
import { EJEMPLOS } from "../../shared/ejemplos.ts";
import { DOLAR_VISTA_PREVIA, filtrarAvisos } from "../../shared/filtrar.ts";
import type { AvisoAdmin, AvisoPublico, Busqueda, BusquedaPublica, ErrorCampo, Estado, Filtros, ListaAvisos, NuevaBusqueda, NuevoAviso, RubroId, ResumenActividad, ResumenEstadisticas, SeBusca, Mejora, PedidoPorAvisar, EstadoCopias, PlanLimpieza, EstadoRevision, Revision, RespuestaPublicacion, EstadoPublicacion, EntregaLink, ComoSePublica, AccionDueno, MiAviso, PanelDuenos } from "../../shared/tipos.ts";

export class ErrorApi extends Error {
  readonly status: number;
  readonly campos: ErrorCampo[];
  constructor(status: number, mensaje: string, campos: ErrorCampo[] = []) {
    super(mensaje);
    this.status = status;
    this.campos = campos;
  }
}

/** Se lanza cuando no hay backend: la página ofrece mandar los datos por WhatsApp. */
export class SinServidor extends Error { constructor() { super("El sitio no respondió. Probá de nuevo en un momento."); } }

async function pedir<T>(metodo: string, ruta: string, cuerpo?: unknown, extra: Record<string, string> = {}): Promise<T> {
  let res: Response;
  const rapido = metodo === "GET" || ruta.includes("/contacto");
  const llamar = () => fetch(`/api/${ruta}`, {
      method: metodo,
      // Con señal muy mala no queda esperando para siempre (publicar no: sube fotos y puede tardar).
      ...(rapido && "timeout" in AbortSignal ? { signal: AbortSignal.timeout(20_000) } : {}),
      credentials: "same-origin",
      headers: cuerpo === undefined ? { "x-vidriera": "1", ...extra } : { "x-vidriera": "1", "content-type": "application/json", ...extra },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  try {
    // Con mala señal se pierde un pedido cada tanto: los de lectura se intentan una vez más antes de dar error.
    res = await llamar().catch(async (e: unknown) => {
      if (metodo !== "GET") throw e;
      await new Promise((ok) => setTimeout(ok, 1200));
      return llamar();
    });
  } catch {
    throw new ErrorApi(0, "No hay conexión. Revisá internet y probá de nuevo.");
  }
  const tipo = res.headers.get("content-type") ?? "";
  if (!tipo.includes("application/json")) throw new SinServidor();
  const datos = (await res.json()) as { error?: string; campos?: ErrorCampo[] };
  if (!res.ok) throw new ErrorApi(res.status, datos.error ?? "Algo salió mal.", datos.campos ?? []);
  return datos as T;
}

// ---------- ¿hay servidor? ----------
/** true solo en la versión "vista previa" (npm run build -- --vista-previa): no intenta hablar con el backend. */
declare const __VISTA_PREVIA__: boolean;
/** El sitio publicado siempre tiene servidor. Antes se le preguntaba al abrir y, si justo se cortaba la señal, quedaba
 * mostrando los avisos de ejemplo toda la visita. Si no contesta, cada pantalla dice que no hay conexión. */
export const conServidor = (): Promise<boolean> => Promise.resolve(!(__VISTA_PREVIA__ || window.location.protocol === "file:"));

// ---------- datos de la vista previa ----------
let demo: AvisoPublico[] | null = null;
function avisosDemo(): AvisoPublico[] {
  demo ??= EJEMPLOS.map((e, i) => {
    const publicado = new Date(Date.now() - e.dias * 864e5);
    return {
      id: i + 1, rubro: e.rubro, tipo: e.tipo, operacion: e.operacion, titulo: e.titulo, precio: e.precio, moneda: e.moneda,
      pueblo: e.pueblo, zona: e.zona ?? "", descripcion: e.descripcion ?? "", datos: e.datos ?? [], permuta: !!e.permuta, financia: !!e.financia,
      fotos: [`assets/img/${e.foto}`], anunciante: "", quien: "dueno" as const, publica: "", ejemplo: true, reservado: false, destacado: false, publicadoEn: publicado.toISOString(),
      venceEn: new Date(publicado.getTime() + DIAS_VIGENCIA * 864e5).toISOString(), precioAnterior: null,
      condiciones: e.condiciones ?? null, lat: e.lat ?? null, lng: e.lng ?? null, foco: null, calendario: null,
    };
  });
  // Casas de vacaciones de muestra (solo en la vista previa), con calendario.
  const y = anioTemporada() + 1, x = anioTemporada();
  const vac: [string, string, string, number, string, string[], [string, string][]][] = [
    ["Casa", "Casa en Villa Gesell a 3 cuadras del mar", "Villa Gesell", 120000, "ejemplo-vacaciones.svg", ["Dueños de Chabás", "Precio por noche", "Para 6 personas", "3 dormitorios", "2 baños", "Mínimo 5 noches", "A 3 cuadras del centro o el agua", "Parrilla", "Wi-Fi", "Cochera"], [[`${x}-12-20`, `${y}-01-02`], [`${y}-01-16`, `${y}-01-31`], [`${y}-02-08`, `${y}-02-14`]]],
    ["Cabaña", "Cabaña en Carlos Paz con pileta y vista al lago", "Villa Carlos Paz", 650000, "ejemplo-cabana.svg", ["Dueños de Casilda", "Precio por semana", "Para 4 personas", "2 dormitorios", "Mínimo 7 noches", "Pileta", "Aire acondicionado", "Acepta mascotas"], [[`${y}-01-01`, `${y}-01-15`], [`${y}-02-01`, `${y}-02-07`]]],
    ["Departamento", "Departamento en Mar del Plata frente al mar", "Mar del Plata", 900000, "ejemplo-departamento.svg", ["Dueños de Chabás", "Precio por quincena", "Para 3 personas", "1 dormitorio", "Wi-Fi", "Ropa de cama"], [[`${x}-12-01`, `${x}-12-31`], [`${y}-01-01`, `${y}-01-15`]]],
    ["Casa", "Casa quinta en Federación cerca de las termas", "Federación", 85000, "ejemplo-casa.svg", ["Dueños de Firmat", "Precio por noche", "Para 8 personas", "4 dormitorios", "Pileta", "Parrilla", "Acepta mascotas"], [[`${y}-01-10`, `${y}-01-25`]]],
  ];
  vac.forEach(([tipo, titulo, pueblo, precio, foto, datos, ocupado], i) => {
    const publicado = new Date(Date.now() - (i + 1) * 864e5);
    demo!.push({
      id: 900 + i, rubro: "vacaciones", tipo, operacion: "alquiler", titulo, precio, moneda: "ARS", pueblo, zona: "", descripcion: "Ejemplo de la vista previa: así se vería una casa de vacaciones de alguien de la zona.",
      datos, permuta: false, financia: false, fotos: [`assets/img/${foto}`], anunciante: "", quien: "dueno", publica: "", ejemplo: true, reservado: false, destacado: false,
      publicadoEn: publicado.toISOString(), venceEn: new Date(publicado.getTime() + DIAS_VIGENCIA * 864e5).toISOString(), precioAnterior: null,
      condiciones: null, lat: null, lng: null, foco: null, calendario: { ocupado: ocupado, actualizado: new Date(Date.now() - 2 * 864e5).toISOString() },
    });
  });
  demo!.sort((a, b) => b.publicadoEn.localeCompare(a.publicadoEn));
  return demo!;
}

const aQuery = (f: Partial<Filtros>, limite: number, desde: number): string => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v === true) q.set(k, "1");
    else if (typeof v === "string" && v) q.set(k, v);
  }
  q.set("limite", String(limite));
  q.set("desde", String(desde));
  return q.toString();
};

const FILTROS_VACIOS: Filtros = { rubro: "", pueblo: "", q: "", tipo: "", op: "", max: "", moneda: "USD", permuta: false, financia: false, orden: "" };

/** Avisos que ya llegaron en algún listado: al tocar una tarjeta, la ficha se muestra al instante con estos datos
 * mientras se piden los actualizados. */
const conocidos = new Map<number, AvisoPublico>();
export const avisoConocido = (id: number): AvisoPublico | null => conocidos.get(id) ?? null;

/** Lo que el servidor ya mandó adentro de la página (server/paginas.ts): el primer listado o el aviso, sin pedirlos de nuevo. */
const datosWeb = (() => {
  try { return JSON.parse(document.getElementById("datos-web")?.textContent || "{}") as { lista?: ListaAvisos; aviso?: AvisoPublico }; } catch { return {}; }
})();
let avisoDeEntrada: AvisoPublico | null = datosWeb.aviso ?? null;
if (datosWeb.aviso) conocidos.set(datosWeb.aviso.id, datosWeb.aviso);
for (const a of datosWeb.lista?.avisos ?? []) conocidos.set(a.id, a);

/** Listados pedidos hace menos de 1 minuto: al volver atrás aparecen al instante, sin "cargando". */
const listadosRecientes = new Map<string, { hora: number; pedido: Promise<ListaAvisos> }>();
const VIGENCIA_LISTADO = 60_000;
if (datosWeb.lista) listadosRecientes.set(`avisos?${aQuery({}, 60, 0)}`, { hora: Date.now(), pedido: Promise.resolve(datosWeb.lista) });
/** Para dibujar la portada en el primer intento, sin pasar por «cargando». */
export const listaDeEntrada = (): ListaAvisos | null => {
  const g = listadosRecientes.get(`avisos?${aQuery({}, 60, 0)}`);
  return datosWeb.lista && zonaActual() === "chabas" && g && Date.now() - g.hora < VIGENCIA_LISTADO ? datosWeb.lista : null;
};

export async function listarAvisos(f: Partial<Filtros>, limite: number, desde = 0): Promise<ListaAvisos> {
  // La zona de quien mira viaja en cada pedido; Chabás es lo que el servidor da si no se le dice nada.
  const zona = f.zona ?? zonaActual();
  f = { ...f, zona: zona === "rosario" ? zona : undefined };
  if (await conServidor()) {
    const consulta = `avisos?${aQuery(f, limite, desde)}${MEJORAS && f.q ? "&b2=1" : ""}`;
    const guardado = listadosRecientes.get(consulta);
    if (guardado && Date.now() - guardado.hora < VIGENCIA_LISTADO) return guardado.pedido;
    const pedido = pedir<ListaAvisos>("GET", consulta).then((l) => {
      for (const a of l.avisos) conocidos.set(a.id, a);
      return l;
    });
    listadosRecientes.set(consulta, { hora: Date.now(), pedido });
    pedido.catch(() => listadosRecientes.delete(consulta));
    if (listadosRecientes.size > 40) listadosRecientes.delete(listadosRecientes.keys().next().value ?? "");
    return pedido;
  }
  const res = filtrarAvisos(avisosDemo(), { ...FILTROS_VACIOS, ...f, buscar2: MEJORAS });
  return { avisos: res.slice(desde, desde + limite), total: res.length, soloEjemplos: true, conteo: { usados: 0, inmuebles: 0, vehiculos: 0, agro: 0, vacaciones: 0 }, dolar: DOLAR_VISTA_PREVIA };
}

/** Todos los avisos que coinciden, pedidos de a 60 (hasta `max`). Para contar y filtrar sobre todo lo que hay. */
export async function listarTodos(f: Partial<Filtros>, max = 300): Promise<ListaAvisos> {
  const primera = await listarAvisos(f, 60);
  const pedidos: Promise<ListaAvisos>[] = [];
  for (let desde = 60; desde < Math.min(primera.total, max); desde += 60) pedidos.push(listarAvisos(f, 60, desde));
  const vistos = new Set<number>();
  const avisos = [primera, ...(await Promise.all(pedidos))].flatMap((l) => l.avisos).filter((a) => !vistos.has(a.id) && vistos.add(a.id));
  return { ...primera, avisos };
}

export async function obtenerAviso(id: number): Promise<AvisoPublico | null> {
  if (avisoDeEntrada?.id === id) { const a = avisoDeEntrada; avisoDeEntrada = null; return a; }
  if (await conServidor()) {
    try {
      return await pedir<AvisoPublico>("GET", `avisos/${id}`);
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 404) return null;
      throw e;
    }
  }
  return avisosDemo().find((a) => a.id === id) ?? null;
}

/** Un aviso que ya no está: qué era, para mostrar parecidos. */
export interface QueEra { rubro: RubroId; tipo: string; operacion: "venta" | "alquiler"; vendido: boolean; titulo?: string; precio?: number | null; moneda?: "USD" | "ARS" }
export async function queEra(id: number): Promise<QueEra | null> {
  if (!(await conServidor())) return null;
  return (await pedir<{ era: QueEra | null }>("GET", `avisos/${id}/era`)).era;
}

/** Pide al backend el link de WhatsApp del dueño (el teléfono nunca viene en la lista). */
export const linkContacto = (id: number, pregunta = "", de = "") => pedir<{ url: string }>("POST", `avisos/${id}/contacto${de ? `?de=${encodeURIComponent(de)}` : ""}`, { p: pregunta, z: zonaElegida() || undefined });

export async function publicar(a: NuevoAviso, equipo = ""): Promise<RespuestaPublicacion> {
  if (!(await conServidor())) throw new SinServidor();
  return pedir("POST", "publicaciones", { ...a, equipo });
}

/** Cómo va un aviso recién mandado (con el token que dio el servidor al recibirlo). */
export const estadoPublicacion = (seguimiento: string) => pedir<EstadoPublicacion>("GET", `publicaciones/${encodeURIComponent(seguimiento)}`);
/** El link privado del dueño, cuando ya salió. El servidor lo entrega una sola vez. */
export const pedirLinkDueno = (seguimiento: string) => pedir<EntregaLink>("POST", `publicaciones/${encodeURIComponent(seguimiento)}/link`);
/** «Sí, ya lo mandé»: para que Felipe lo busque en su WhatsApp. */
export const yaMandeElMensaje = (seguimiento: string) => pedir<{ ok: true }>("POST", `publicaciones/${encodeURIComponent(seguimiento)}/mande`);
export const comoSePublica = async (): Promise<ComoSePublica> => (await conServidor()) ? pedir<ComoSePublica>("GET", "publicaciones") : { automatica: false };

export async function guardarBusqueda(b: NuevaBusqueda): Promise<{ id: number }> {
  if (!(await conServidor())) throw new SinServidor();
  return pedir("POST", "busquedas", b);
}

/** Las búsquedas que Felipe eligió mostrar (sin datos de contacto). Sin servidor: las de Instagram. */
/** Los pedidos de «Se busca», guardados 1 minuto: al volver a la portada están al instante y no corren la lista. */
let seBuscanReciente: { hora: number; pedido: Promise<SeBusca[]> } | null = null;
export async function seBuscan(): Promise<SeBusca[]> {
  if (await conServidor()) {
    if (seBuscanReciente && Date.now() - seBuscanReciente.hora < VIGENCIA_LISTADO) return seBuscanReciente.pedido;
    const pedido = pedir<SeBusca[]>("GET", "se-buscan");
    seBuscanReciente = { hora: Date.now(), pedido };
    pedido.catch(() => { seBuscanReciente = null; });
    return pedido;
  }
  const hace = (d: number) => new Date(Date.now() - d * 864e5).toISOString();
  return BUSQUEDAS_INICIALES.map((b, i) => ({ ...b, cuantas: 1, desde: hace(i + 1) }));
}

/** Cuántas personas buscan cada cosa. Si no se puede saber, {} (no se muestra nada). */
export async function pedirDemanda(): Promise<Demanda> {
  return (await conServidor()) ? pedir<Demanda>("GET", "demanda").catch(() => ({})) : {};
}

// ---------- el dueño, con su link privado ----------
/** La llave va en una cabecera: nunca en la dirección (quedaría en los registros). */
export const mio = {
  ver: (llave: string) => pedir<MiAviso>("GET", "mio", undefined, { "x-llave": llave }),
  cambiar: (llave: string, accion: AccionDueno, valor?: unknown, confirmo = false) => pedir<MiAviso>("POST", "mio", { accion, valor, confirmo }, { "x-llave": llave }),
};

// ---------- panel ----------
export const admin = {
  entrar: (clave: string) => pedir<{ ok: boolean }>("POST", "admin/login", { clave }),
  salir: () => pedir<{ ok: boolean }>("POST", "admin/logout", {}),
  sesion: () => pedir<{ ok: boolean }>("GET", "admin/sesion"),
  avisos: (estado: Estado | "") => pedir<AvisoAdmin[]>("GET", `admin/avisos?estado=${estado}`),
  crear: (a: NuevoAviso, pendiente = false) => pedir<AvisoAdmin>("POST", pendiente ? "admin/avisos?estado=pendiente" : "admin/avisos", a),
  editar: (id: number, a: NuevoAviso) => pedir<AvisoAdmin>("PUT", `admin/avisos/${id}`, a),
  cambiar: (id: number, c: Record<string, unknown>) => pedir<AvisoAdmin>("PATCH", `admin/avisos/${id}`, c),
  mejora: (id: number) => pedir<{ activo: boolean; mejora: Mejora | null }>("GET", `admin/avisos/${id}/mejora`),
  mejorar: (id: number) => pedir<{ ok: boolean }>("POST", `admin/avisos/${id}/mejora`),
  marcarMejora: (id: number, estado: "usada" | "descartada") => pedir<{ ok: boolean }>("PATCH", `admin/avisos/${id}/mejora`, { estado }),
  borrar: (id: number) => pedir<{ ok: boolean }>("DELETE", `admin/avisos/${id}`),
  busquedas: () => pedir<Busqueda[]>("GET", "admin/busquedas"),
  actividad: (periodo: string) => pedir<ResumenActividad>("GET", `admin/actividad?periodo=${periodo}`),
  estadisticas: (dias: number) => pedir<ResumenEstadisticas>("GET", `admin/estadisticas?dias=${dias}`),
  crearBusquedaPublica: (b: BusquedaPublica) => pedir<{ id: number }>("POST", "admin/busquedas", b),
  cambiarBusqueda: (id: number, c: { publica?: boolean; titulo?: string; detalle?: string; directo?: boolean; conPermiso?: boolean }) => pedir<{ ok: boolean }>("PATCH", `admin/busquedas/${id}`, c),
  porAvisar: () => pedir<PedidoPorAvisar[]>("GET", "admin/por-avisar"),
  marcarAvisado: (id: number, avisos: number[], accion: "avisado" | "descartado") => pedir<{ ok: boolean }>("POST", `admin/por-avisar/${id}`, { avisos, accion }),
  duenos: () => pedir<PanelDuenos>("GET", "admin/dueno"),
  crearLinkDueno: (id: number, vence: boolean) => pedir<{ url: string; wa: string }>("POST", `admin/dueno/${id}`, { vence }),
  avisadoDueno: (id: number, accion: "avisado" | "descartado") => pedir<{ ok: boolean }>("POST", `admin/avisos/${id}/avisado`, { accion }),
  anularLinkDueno: (id: number) => pedir<{ ok: boolean }>("DELETE", `admin/dueno/${id}`),
  resolverDueno: (cambio: number, accion: "deshacer" | "listo") => pedir<{ ok: boolean }>("PATCH", `admin/dueno/${cambio}`, { accion }),
  borrarBusqueda: (id: number) => pedir<{ ok: boolean }>("DELETE", `admin/busquedas/${id}`),
  estadoRevision: () => pedir<EstadoRevision>("GET", "admin/revision"),
  revision: (id: number) => pedir<{ revision: Revision | null }>("GET", `admin/avisos/${id}/revision`),
  /** ¿El número es de quien lo mandó? `telefono`: el que se veía al tocar. */
  numero: (id: number, accion: "coincide" | "no" | "recordado", telefono?: string) => pedir<AvisoAdmin>("POST", `admin/avisos/${id}/numero`, { accion, telefono }),
  revisarDeNuevo: (id: number) => pedir<{ revision: Revision | null }>("POST", `admin/avisos/${id}/revision`),
  copias: () => pedir<EstadoCopias>("GET", "admin/respaldo"),
  copiar: () => pedir<EstadoCopias>("POST", "admin/respaldo", {}),
  simularLimpieza: (r: string, t: string, p: string) => pedir<PlanLimpieza>("GET", `admin/respaldo/limpieza?rechazados=${r}&terminados=${t}&pedidos=${p}`),
  restaurarCopia: () => pedir<{ avisos: number; pedidos: number; fotos: number; fotosQueFaltan: number }>("POST", "admin/respaldo/restaurar", {}),
};

/** Sube una copia de a 2 MB: con mala señal se reintenta solo el pedazo que falló. */
export async function subirCopia(f: File, avance: (parte: number) => void): Promise<void> {
  const PEDAZO = 2 * 1024 * 1024;
  for (let desde = 0; desde < f.size; desde += PEDAZO) {
    for (let vez = 1; ; vez++) {
      const res = await fetch(`/api/admin/respaldo/subir?desde=${desde}&total=${f.size}`, { method: "POST", credentials: "same-origin", headers: { "x-vidriera": "1", "content-type": "application/octet-stream" }, body: f.slice(desde, desde + PEDAZO) }).catch(() => null);
      if (res?.ok) break;
      const error = res ? ((await res.json().catch(() => ({}))) as { error?: string }).error : undefined;
      if (vez >= 4 || (res && res.status < 500 && res.status !== 429)) throw new ErrorApi(res?.status ?? 0, error ?? "Se cortó la subida. Revisá internet y probá de nuevo.");
      await new Promise((ok) => setTimeout(ok, vez * 2000));
    }
    avance(Math.min(1, (desde + PEDAZO) / f.size));
  }
}
