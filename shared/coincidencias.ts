// ¿Qué avisos publicados le sirven a cada persona que dejó un pedido («Avisame cuando aparezca»)?
// No usa IA ni manda nada: propone, con los motivos y las dudas a la vista, y Felipe decide a quién escribirle.
// Ante la duda, baja el nivel y la muestra («No dice cuántos dormitorios»), en vez de esconder el aviso o darlo por bueno.
import { PUEBLOS } from "./config.ts";
import { enPesos } from "./filtrar.ts";
import { fmtNum, slug } from "./texto.ts";
import type { AvisoPublico, Operacion, RubroId } from "./tipos.ts";

/** Un pedido se tiene en cuenta 90 días: después la persona casi seguro ya resolvió. */
export const DIAS_PEDIDO = 90;
/** Se avisa aunque se pase un poco del presupuesto (los precios se conversan), y se dice cuánto. */
const TOLERANCIA = 0.1;

export interface PedidoTexto { rubro: string; que: string; titulo?: string; detalle?: string; presupuesto: string }

export interface Criterio {
  rubro: RubroId | "";
  tipos: string[];
  op: Operacion | "";
  tope: number | null;
  moneda: "USD" | "ARS";
  /** Escribió un presupuesto pero no se entiende si son pesos o dólares. */
  topeDudoso: string;
  dormitorios: number | null;
  desdeAnio: number | null;
  pueblos: string[];
  marcas: string[];
  extras: string[];
  /** Escribió «casa» y no «departamento» (o al revés): el otro se propone con la duda a la vista. */
  prefiere: "" | "Casa" | "Departamento";
}

export interface Coincidencia<T> { aviso: T; nivel: "alto" | "medio"; motivos: string[]; dudas: string[] }

// Marcas y modelos que más se nombran en la zona. Si el pedido dice uno, el aviso tiene que ser de ese.
const MARCAS = new Set(("peugeot renault ford fiat chevrolet volkswagen vw toyota honda citroen nissan jeep suzuki yamaha bajaj benelli gilera motomel zanella corven guerrero keller kawasaki ktm dodge ram hyundai kia mercedes bmw audi chery iveco scania " +
  "john deere massey pauny valtra").split(" "));
const MODELOS = new Set(("gol trend voyage vento bora polo golf fox suran amarok saveiro virtus nivus taos tcross up hilux corolla etios yaris sw4 ranger fiesta focus ecosport ka mondeo territory maverick escort falcon f100 kangoo clio sandero logan duster stepway megane captur kwid oroch symbol " +
  "palio siena punto uno cronos argo strada toro mobi fiorino corsa classic onix prisma cruze agile aveo spin tracker s10 celta montana astra meriva 206 207 208 307 308 408 504 505 partner berlingo c3 c4 frontier kicks versa tiida sentra renegade compass civic fit hrv crv " +
  "smash wave tornado xr titan cg rouser trk tnt blitz ybr fz twister navi biz").split(" "));
const EXTRAS = ["patio", "cochera", "pileta", "garage", "mascotas", "esquina", "gnc", "diesel", "4x4", "automatica", "cajas"];
const NUMEROS: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5 };

const palabras = (s: string): string[] => slug(s).split("-").filter(Boolean);
const dice = (texto: string, p: string): boolean => new RegExp(`(^|-)${p}(s|es)?(-|$)`).test(texto);

/** "hasta $ 400.000 por mes", "8 millones", "400 mil", "USD 20.000", "10 palos" → número y moneda. */
export function leerPresupuesto(texto: string): { tope: number | null; moneda: "USD" | "ARS"; dudoso: string } {
  const t = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const nada = { tope: null, moneda: "ARS" as const, dudoso: "" };
  // Una cifra vale como plata si trae signo, moneda o "mil/millones", o si es larga; "2 dormitorios" o "2015" no.
  const re = /(u\$s|us\$|usd|dolares|\$)?\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(millones|millon|palos|palo|mill|mil|lucas|m\b|k\b)?\s*(u\$s|usd|dolares|pesos)?/g;
  let mejor: { n: number; usd: boolean; claro: boolean } | null = null;
  for (const m of t.matchAll(re)) {
    const [, antes = "", cifra = "", escala = "", despues = ""] = m;
    let n = /[.,]\d{3}/.test(cifra) ? Number(cifra.replace(/[.,]/g, "")) : Number(cifra.replace(",", "."));
    if (/^(mill|palo|m$)/.test(escala)) n *= 1e6;
    else if (/^(mil|lucas|k)/.test(escala)) n *= 1e3;
    const usd = /u\$s|us\$|usd|dolar/.test(antes + despues);
    const claro = !!(antes || escala || despues);
    if (!claro && n < 10_000) continue;
    if (!mejor || n > mejor.n) mejor = { n, usd, claro };
  }
  if (!mejor) return nada;
  // "20000" a secas puede ser dólares o pesos: no se adivina.
  if (!mejor.claro && mejor.n < 200_000) return { ...nada, dudoso: texto.trim() };
  return { tope: Math.round(mejor.n), moneda: mejor.usd ? "USD" : "ARS", dudoso: "" };
}

/** Lo que pide la persona, sacado de la opción que eligió y de lo que escribió. */
export function interpretar(p: PedidoTexto): Criterio {
  const libre = [p.titulo, p.que, p.detalle].filter(Boolean).join(" · ");
  const todo = slug(`${p.rubro} ${libre}`);
  // La opción que eligió manda sobre el texto; "Otra cosa" y los rubros sueltos no dicen el tipo.
  const opcion = slug(p.rubro);
  const elegida = /casa-o-departamento|^terreno|^galpon|^auto-o-camioneta|^moto$|^maquinaria-agro-o|vacaciones/.test(opcion) ? opcion : slug(libre);
  const c: Criterio = { rubro: "", tipos: [], op: "", tope: null, moneda: "ARS", topeDudoso: "", dormitorios: null, desdeAnio: null, pueblos: [], marcas: [], extras: [], prefiere: "" };
  const en = (re: RegExp) => re.test(elegida);

  if (en(/vacacion|temporada|costa|sierras/)) c.rubro = "vacaciones";
  else if (en(/(^|-)(local|locales|galpon|galpones|comercio|oficina)(-|$)/)) { c.rubro = "inmuebles"; c.tipos = ["Galpón o local"]; }
  else if (en(/(^|-)(terreno|terrenos|lote|lotes)(-|$)/)) { c.rubro = "inmuebles"; c.tipos = ["Terreno"]; }
  else if (en(/(^|-)(casa|casas|vivienda|depto|dpto|departamento|departamentos|deptos|monoambiente)(-|$)/)) { c.rubro = "inmuebles"; c.tipos = ["Casa", "Departamento"]; }
  else if (en(/(^|-)alquiler(es)?(-|$)|(^|-)alquilar(-|$)/)) c.rubro = "inmuebles";
  else if (en(/(^|-)(moto|motos|ciclomotor|scooter)(-|$)/)) { c.rubro = "vehiculos"; c.tipos = ["Moto"]; }
  else if (en(/tractor|cosechadora|sembradora|pulverizadora|tolva|maquinaria/)) c.rubro = "agro";
  else if (en(/(^|-)(auto|autos|coche|vehiculo|vehiculos)(-|$)/)) { c.rubro = "vehiculos"; c.tipos = ["Auto", "Camioneta o utilitario"]; }
  else if (en(/(^|-)(camioneta|camionetas|pickup|chata|utilitario)(-|$)/)) { c.rubro = "vehiculos"; c.tipos = ["Camioneta o utilitario"]; }

  const ps = palabras(libre);
  c.marcas = [...new Set(ps.filter((x) => MODELOS.has(x)))];
  const soloMarca = [...new Set(ps.filter((x) => MARCAS.has(x)))];
  // "Renault Clio" busca un Clio; "Peugeot" solo, cualquier Peugeot. Una palabra como "uno" solo cuenta con la marca al lado.
  c.marcas = c.marcas.filter((m) => !["uno", "fit", "up", "ka", "punto", "wave", "cg", "polo", "bora"].includes(m) || soloMarca.length > 0 || c.rubro === "vehiculos" && m !== "uno");
  if (!c.marcas.length) c.marcas = soloMarca;
  if (c.marcas.length && !c.rubro) c.rubro = "vehiculos";

  if (c.tipos.includes("Casa")) {
    const casa = /(^|-)casas?(-|$)/.test(slug(libre)), depto = /(^|-)(deptos?|dptos?|departamentos?|monoambiente)(-|$)/.test(slug(libre));
    if (casa !== depto) c.prefiere = casa ? "Casa" : "Departamento";
  }
  if (c.rubro === "inmuebles") {
    if (/alquil|inquilin/.test(todo)) c.op = "alquiler";
    else if (/compr|venta/.test(todo) || c.tipos[0] === "Terreno") c.op = "venta";
    const d = [...slug(libre).matchAll(/(^|-)(\d|un|una|dos|tres|cuatro|cinco)(?:-o-(\d|un|una|dos|tres|cuatro))?-(dormitorio|habitacion|dorm|hab|pieza)/g)]
      .flatMap((m) => [m[2], m[3]]).filter(Boolean).map((x) => NUMEROS[x!] ?? Number(x)).filter((n) => n > 0 && n < 9);
    // "2 habitaciones, o con 1": alcanza con la menor.
    const conUna = /o-con-(1|una)(-|$)/.test(slug(libre)) ? [1] : [];
    if (d.length) c.dormitorios = Math.min(...d, ...conUna);
  }
  if (c.rubro === "vehiculos") {
    const a = /(?:modelo|desde|ano|del|de|a-partir-del?)-((?:19|20)\d{2})/.exec(slug(libre)) ?? /((?:19|20)\d{2})-(?:en-adelante|para-arriba|o-mas)/.exec(slug(libre));
    if (a) c.desdeAnio = Number(a[1]);
  }
  c.pueblos = PUEBLOS.filter((x) => dice(slug(libre), slug(x)));
  c.extras = EXTRAS.filter((x) => dice(slug(libre), x));
  // El presupuesto en su campo; si no, en lo que escribió ("Auto hasta $8 millones").
  const pr = leerPresupuesto(p.presupuesto);
  const pl = pr.tope || pr.dudoso ? pr : leerPresupuesto([p.que, p.detalle].filter(Boolean).join(" · "));
  c.tope = pl.tope; c.moneda = pl.moneda; c.topeDudoso = pl.dudoso;
  return c;
}

const dormitoriosDe = (a: Pick<AvisoPublico, "titulo" | "datos" | "descripcion">): number | null => {
  const m = /(?:^|-)(\d|un|una|dos|tres|cuatro|cinco)-(?:dormitorio|habitacion|dorm|hab)/.exec(slug([a.titulo, ...a.datos, a.descripcion].join(" ")));
  return m ? (NUMEROS[m[1]!] ?? Number(m[1])) : null;
};

/** ¿Le sirve este aviso a quien pidió eso? null = no. */
export function comparar(c: Criterio, a: AvisoPublico, dolar: number): Omit<Coincidencia<AvisoPublico>, "aviso"> | null {
  if (!c.rubro || a.rubro !== c.rubro || a.ejemplo || a.reservado) return null;
  if (c.tipos.length && !c.tipos.includes(a.tipo)) return null;
  if (c.op && a.operacion !== c.op) return null;
  const motivos: string[] = [], dudas: string[] = [];
  const texto = slug([a.titulo, a.tipo, a.descripcion, ...a.datos, a.zona].join(" "));

  if (c.marcas.length) {
    const va = c.marcas.filter((m) => dice(slug(`${a.titulo} ${a.datos.join(" ")}`), m));
    if (!va.length) return null;
    motivos.push(va.map((x) => (x.length <= 3 ? x.toUpperCase() : x[0]!.toUpperCase() + x.slice(1))).join(" "));
  } else motivos.push(c.op === "alquiler" ? `${a.tipo} en alquiler` : a.tipo);

  if (c.prefiere && a.tipo !== c.prefiere) dudas.push(`Pidió ${c.prefiere.toLowerCase()}`);

  if (c.tope !== null) {
    const precio = enPesos(a, dolar), tope = c.moneda === "USD" ? c.tope * dolar : c.tope;
    if (precio === null) dudas.push("Sin precio publicado");
    else if (precio <= tope) motivos.push("Entra en el presupuesto");
    else if (precio <= tope * (1 + TOLERANCIA)) dudas.push(`Se pasa un ${Math.max(1, Math.round((precio / tope - 1) * 100))}%`);
    else return null;
  } else if (c.topeDudoso) dudas.push(`Presupuesto «${c.topeDudoso}»: ¿pesos o dólares?`);
  if (c.dormitorios !== null) {
    const d = dormitoriosDe(a);
    if (d === null) dudas.push("No dice cuántos dormitorios");
    else if (d < c.dormitorios) return null;
    else motivos.push(`${d} ${d === 1 ? "dormitorio" : "dormitorios"}`);
  }
  if (c.desdeAnio !== null) {
    const y = /\b(19[5-9]\d|20[0-4]\d)\b/.exec([a.titulo, ...a.datos].join(" "));
    if (!y) dudas.push("No dice el año");
    else if (Number(y[0]) < c.desdeAnio) return null;
    else motivos.push(y[0]);
  }
  if (c.pueblos.length) { if (c.pueblos.includes(a.pueblo)) motivos.push(`En ${a.pueblo}`); else dudas.push(`Está en ${a.pueblo}`); }
  for (const x of c.extras) { if (dice(texto, x)) motivos.push(`Con ${x}`); else dudas.push(`No menciona ${x}`); }
  // Un pedido que solo dice "alquileres" o "terrenos" trae cualquier cosa: nunca es una coincidencia fuerte.
  const preciso = c.marcas.length > 0 || c.tope !== null || c.dormitorios !== null || c.extras.length > 0 || c.pueblos.length > 0 || c.desdeAnio !== null;
  return { nivel: preciso && dudas.length === 0 ? "alto" : "medio", motivos, dudas };
}

/** Los avisos que le sirven a un pedido: primero los que cumplen todo y, a igualdad, los más nuevos. */
export function avisosPara<T extends AvisoPublico>(p: PedidoTexto, avisos: T[], dolar: number, max = 4): Coincidencia<T>[] {
  const c = interpretar(p);
  return avisos
    .flatMap((aviso) => { const r = comparar(c, aviso, dolar); return r ? [{ aviso, ...r }] : []; })
    .sort((x, y) => (x.nivel === y.nivel ? 0 : x.nivel === "alto" ? -1 : 1) || x.dudas.length - y.dudas.length || Date.parse(y.aviso.publicadoEn) - Date.parse(x.aviso.publicadoEn))
    .slice(0, max);
}

/** El WhatsApp para una persona, con uno o más avisos. */
export function mensajeParaQuienBusca(nombre: string, busca: string, avisos: Pick<AvisoPublico, "id" | "titulo" | "precio" | "moneda" | "operacion" | "rubro" | "pueblo">[], sitio: string): string {
  const linea = (a: (typeof avisos)[number]) => {
    const precio = a.precio ? `${a.moneda === "USD" ? "USD" : "$"} ${fmtNum(a.precio)}${a.operacion === "alquiler" && a.rubro === "inmuebles" ? " por mes" : ""}` : "precio a consultar";
    return `• ${a.titulo} · ${precio} · ${a.pueblo}\n${sitio}/a/${a.id}?de=pedido`;
  };
  return [
    `Hola ${nombre}! Soy Felipe, de Vidriera Chabás. Me habías dejado anotado que buscabas: ${busca}.`,
    "", avisos.length === 1 ? "Mirá si te sirve este aviso:" : "Mirá si te sirve alguno de estos:", "",
    avisos.map(linea).join("\n\n"), "",
    "Desde el aviso le escribís directo a quien publica. Si ya no buscás, decime y te saco de la lista.",
  ].join("\n");
}
