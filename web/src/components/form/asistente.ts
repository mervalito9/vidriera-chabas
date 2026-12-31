// Lógica del formulario por pasos: qué se pregunta según lo que se publica, el título que se arma solo,
// qué falta en cada paso y el mensaje para quien prefiere mandarlo por WhatsApp. Sin pantalla: se prueba en tests/.
import { limpiarCondiciones, renglonesCondiciones } from "../../../../shared/alquiler.ts";
import { LIMITES, OTRO_PUEBLO, RUBROS } from "../../../../shared/config.ts";
import { CAMPOS_GUIADOS, leerGuiados } from "../../../../shared/datosGuiados.ts";
import type { ClaveDemanda } from "../../../../shared/demanda.ts";
import { fmtNum, soloDigitos } from "../../../../shared/texto.ts";
import type { AvisoPublico, ErrorCampo, NuevoAviso, RubroId } from "../../../../shared/tipos.ts";
import { sufijoPrecio } from "../../../../shared/vacaciones.ts";
import { validarAviso } from "../../../../shared/validar.ts";
import { formatearTelefono, telefonoArgentino } from "../../../../shared/whatsapp.ts";
import { NO_VIVIENDA, aNuevoAviso, listaDatos, monedaSugerida, puebloElegido, type ValoresForm } from "./valores.ts";

// ---------- 1. Qué es ----------
export type OpcionId = "alquilo" | "vendo" | "vehiculo" | "agro" | "vacaciones" | "usados";
export interface Opcion {
  id: OpcionId;
  texto: string;
  ayuda: string;
  rubro: RubroId;
  operacion: "venta" | "alquiler";
  /** Lo que se toca: [texto, tipo del sitio, etiqueta que se suma a los datos] */
  tipos: readonly (readonly [string, string, string?])[];
  demanda?: ClaveDemanda;
}
const iguales = (r: RubroId) => RUBROS[r].tipos.map((t) => [t, t] as const);
const LOCALES = [["Local", "Galpón o local", "Local"], ["Galpón", "Galpón o local", "Galpón"]] as const;
export const OPCIONES: readonly Opcion[] = [
  { id: "alquilo", texto: "Alquilo", ayuda: "Casa, departamento, local", rubro: "inmuebles", operacion: "alquiler", tipos: [["Casa", "Casa"], ["Departamento", "Departamento"], ...LOCALES, ["Terreno", "Terreno"]], demanda: "alquiler-vivienda" },
  { id: "vendo", texto: "Vendo una propiedad", ayuda: "Casa, terreno, local", rubro: "inmuebles", operacion: "venta", tipos: [["Casa", "Casa"], ["Departamento", "Departamento"], ["Terreno", "Terreno"], ...LOCALES], demanda: "venta-vivienda" },
  { id: "vehiculo", texto: "Vendo un vehículo", ayuda: "Auto, camioneta, moto", rubro: "vehiculos", operacion: "venta", tipos: iguales("vehiculos"), demanda: "auto" },
  { id: "agro", texto: "Vendo maquinaria", ayuda: "Tractor, herramientas", rubro: "agro", operacion: "venta", tipos: iguales("agro"), demanda: "agro" },
  { id: "vacaciones", texto: "Alquilo para vacaciones", ayuda: "En la costa, las sierras…", rubro: "vacaciones", operacion: "alquiler", tipos: iguales("vacaciones"), demanda: "vacaciones" },
  { id: "usados", texto: "Vendo algo usado", ayuda: "De la casa, herramientas…", rubro: "usados", operacion: "venta", tipos: [] },
];
export const opcionDe = (v: Pick<ValoresForm, "rubro" | "operacion">): Opcion | null => OPCIONES.find((o) => o.rubro === v.rubro && o.operacion === v.operacion) ?? null;
export const QUE_BUSCAN: Record<ClaveDemanda, string> = {
  "alquiler-vivienda": "casa o departamento para alquilar", "alquiler-local": "local o galpón para alquilar", "venta-vivienda": "casa o departamento para comprar",
  terreno: "terreno", auto: "auto o camioneta", moto: "moto", agro: "maquinaria", vacaciones: "alquiler para vacaciones",
};
/** «7 personas buscan…». Con 0 no se dice nada. */
export const fraseDemanda = (n: number, k: ClaveDemanda): string => (n > 0 ? `${n === 1 ? "1 persona busca" : `${n} personas buscan`} ${QUE_BUSCAN[k]}` : "");

/** Los datos que tienen sentido para cada tipo: los guiados (por id) y las etiquetas de un toque. */
export function fichaDe(rubro: RubroId | "", tipo: string): { campos: string[]; extras: string[] } {
  if (rubro === "inmuebles") {
    if (tipo === "Terreno") return { campos: ["m2"], extras: ["En esquina", "Con escritura", "Luz", "Agua", "Gas natural", "Cloacas"] };
    if (tipo === "Galpón o local") return { campos: ["banos", "m2"], extras: ["Local", "Galpón", "En esquina", "Con vidriera", "Portón grande", "Luz trifásica"] };
    return { campos: ["dorm", "banos", "cochera", "m2"], extras: tipo === "Departamento" ? ["Patio", "Balcón", "Gas natural", "Aire acondicionado"] : ["Patio", "Pileta", "Quincho", "Gas natural", "Aire acondicionado"] };
  }
  if (rubro === "vehiculos") {
    const papeles = ["Papeles al día", "Único dueño"];
    if (tipo === "Moto") return { campos: ["anio", "km"], extras: papeles };
    if (tipo === "Camión o acoplado") return { campos: ["anio", "km"], extras: [...papeles, "Revisión técnica al día"] };
    return { campos: ["anio", "km", "combustible", "caja"], extras: [...papeles, "Revisión técnica al día", "Aire acondicionado"] };
  }
  if (rubro === "agro") return { campos: ["Tractor", "Cosechadora", "Pulverizadora", "Otra máquina"].includes(tipo) ? ["anio", "horas"] : ["anio"], extras: [] };
  return { campos: rubro ? CAMPOS_GUIADOS[rubro].map((c) => c.id) : [], extras: [] };
}
const TODOS_LOS_EXTRAS = new Set(["Casa", "Departamento", "Terreno", "Galpón o local"].flatMap((t) => fichaDe("inmuebles", t).extras).concat(["Auto", "Moto", "Camión o acoplado"].flatMap((t) => fichaDe("vehiculos", t).extras)));

/** Al cambiar de tipo, saca lo que ya no corresponde (dormitorios de un terreno, kilómetros de una casa). Lo escrito aparte queda. */
function ajustarDatos(antes: RubroId | "", datos: string, rubro: RubroId, tipo: string): string {
  const { campos, extras } = fichaDe(rubro, tipo);
  const lista = listaDatos(datos);
  const resto = leerGuiados(antes, lista).resto.filter((d) => !TODOS_LOS_EXTRAS.has(d) || extras.includes(d));
  const guiados = antes !== rubro ? [] : lista.filter((d) => CAMPOS_GUIADOS[rubro].some((c) => campos.includes(c.id) && c.reconoce.test(d)));
  return [...guiados, ...resto].join(", ");
}

/** Lo que cambia al elegir qué se publica. `tipo` vacío: todavía no eligió el tipo. */
export function elegir(v: ValoresForm, o: Opcion, tipo = "", etiqueta = ""): Partial<ValoresForm> {
  const { rubro, operacion } = o;
  const datos = ajustarDatos(v.rubro, v.datos, rubro, tipo);
  const lugar = rubro === "vacaciones" ? { pueblo: OTRO_PUEBLO, puebloOtro: v.rubro === "vacaciones" ? v.puebloOtro : "" } : v.rubro === "vacaciones" ? { pueblo: "", puebloOtro: "" } : {};
  const lista = tipo === "Galpón o local" ? [...listaDatos(datos).filter((d) => d !== "Local" && d !== "Galpón"), etiqueta].filter(Boolean).join(", ") : datos;
  return {
    ...lugar, rubro, operacion, tipo, datos: lista, moneda: monedaSugerida(rubro, operacion, v),
    ...(operacion === "alquiler" ? { permuta: false, financia: false } : {}),
    ...(rubro === "inmuebles" ? {} : { lat: null, lng: null }),
    ...(quienes(rubro).some(([q]) => q === v.quien) ? {} : { quien: "dueno" as const, anunciante: "" }),
  };
}
export const quienes = (rubro: RubroId | ""): (readonly ["dueno" | "inmobiliaria" | "agencia", string])[] =>
  rubro === "inmuebles" || rubro === "vacaciones" ? [["dueno", "Soy el dueño"], ["inmobiliaria", "Inmobiliaria"]] : [["dueno", "Soy el dueño"], ["agencia", "Agencia"]];

// ---------- 2. El título ----------
/** ¿La persona tiene que escribir qué es? (marca y modelo). En una casa, el título se arma con lo que tocó. */
export const escribeTitulo = (rubro: RubroId | ""): boolean => rubro === "vehiculos" || rubro === "agro";
export function tituloSugerido(v: ValoresForm): string {
  const { valores } = leerGuiados(v.rubro, listaDatos(v.datos));
  const tiene = (d: string) => listaDatos(v.datos).includes(d);
  if (!v.tipo || escribeTitulo(v.rubro)) return "";
  if (v.rubro === "vacaciones") {
    const lugar = puebloElegido(v);
    return `${v.tipo}${lugar ? ` en ${lugar}` : " para vacaciones"}${valores.personas ? ` para ${valores.personas} personas` : ""}`.slice(0, LIMITES.titulo);
  }
  if (v.rubro !== "inmuebles") return "";
  const que = v.tipo === "Galpón o local" ? (tiene("Galpón") ? "Galpón" : tiene("Local") ? "Local" : v.tipo) : v.tipo;
  const m2 = valores.m2 && NO_VIVIENDA.includes(v.tipo) ? ` de ${fmtNum(Number(valores.m2))} m²` : "";
  const dorm = valores.dorm ? ` de ${valores.dorm} ${valores.dorm === "1" ? "dormitorio" : "dormitorios"}` : "";
  const con = [tiene("Patio") && "patio", tiene("Pileta") && "pileta", valores.cochera && "cochera", tiene("Quincho") && "quincho"].filter(Boolean).slice(0, 2);
  const esquina = tiene("En esquina") ? " en esquina" : "";
  const detalle = `${m2}${dorm}${con.length ? ` con ${con.join(" y ")}` : ""}${esquina}`;
  // Sin ningún dato todavía: por lo menos qué es y dónde.
  return `${que}${detalle || ` ${v.operacion === "alquiler" ? "en alquiler" : "en venta"}${puebloElegido(v) ? ` en ${puebloElegido(v)}` : ""}`}`.slice(0, LIMITES.titulo);
}
/** Los datos con el título puesto: el que escribió la persona o, si no escribió, el que se arma solo. */
export const conTitulo = (v: ValoresForm): ValoresForm => (v.titulo.trim() ? v : { ...v, titulo: tituloSugerido(v) });
/** «Gol Trend 2015»: el año escrito en el título también sirve para el dato del año. */
export const anioDelTitulo = (t: string): string => /\b(19[5-9]\d|20[0-4]\d)\b/.exec(t)?.[0] ?? "";

// ---------- 3. Los pasos ----------
export const PASOS = ["que", "datos", "fotos", "precio", "vos", "revisar"] as const;
export type Paso = (typeof PASOS)[number];
const CAMPOS: Record<Paso, string[]> = { que: ["rubro", "tipo"], datos: ["titulo", "pueblo"], fotos: ["fotos"], precio: ["precio"], vos: ["nombre", "telefono"], revisar: [] };
export const pasoDe = (campo: string): number => Math.max(0, PASOS.findIndex((p) => CAMPOS[p].includes(campo)));

export function revisar(v: ValoresForm, exigirFotos: boolean): { ok: boolean; valor: NuevoAviso; errores: ErrorCampo[] } {
  const r = validarAviso(aNuevoAviso(conTitulo(v)), { exigirFotos });
  const errores = r.errores.map((e) => (e.campo === "titulo" && escribeTitulo(v.rubro) ? { ...e, msg: "Escribí la marca y el modelo." }
    : e.campo === "pueblo" ? { ...e, msg: v.rubro === "vacaciones" ? "Escribí en qué ciudad o lugar queda." : v.pueblo === OTRO_PUEBLO ? "Escribí el nombre del pueblo." : "Tocá el pueblo donde está." } : e));
  return { ...r, errores };
}
export const faltaEn = (i: number, v: ValoresForm, exigirFotos: boolean): ErrorCampo[] => {
  const paso = PASOS[i];
  const orden = paso ? CAMPOS[paso] : []; // en el orden en que se ven en la pantalla
  return revisar(v, exigirFotos).errores.filter((e) => orden.includes(e.campo)).sort((a, b) => orden.indexOf(a.campo) - orden.indexOf(b.campo));
};
/** Hasta dónde puede saltar quien vuelve a un borrador: el primer paso al que le falta algo, o la revisión. */
export function primerPaso(v: ValoresForm, exigirFotos: boolean): number {
  const i = PASOS.findIndex((_, n) => faltaEn(n, v, exigirFotos).length > 0);
  return i < 0 ? PASOS.length - 1 : i;
}

/** Qué le sumaría al aviso (lo que más se pregunta y no está). Hasta 3, y cada una dice en qué paso se carga. */
export function sugerencias(v: ValoresForm): { texto: string; paso: number }[] {
  const { valores } = leerGuiados(v.rubro, listaDatos(v.datos));
  const s: { texto: string; paso: number }[] = [];
  const en = (p: Paso) => PASOS.indexOf(p);
  if (!soloDigitos(v.precio)) s.push({ texto: "No tiene precio: va a decir «Consultar precio»", paso: en("precio") });
  if (v.fotos.length === 1 || v.fotos.length === 2) s.push({ texto: `Tiene ${v.fotos.length === 1 ? "1 foto" : "2 fotos"}: con 4 o 5 se entiende mejor`, paso: en("fotos") });
  const vivienda = v.rubro === "inmuebles" && !NO_VIVIENDA.includes(v.tipo);
  if (vivienda && !valores.dorm) s.push({ texto: "No dice cuántos dormitorios", paso: en("datos") });
  if (vivienda && v.operacion === "alquiler") {
    if (!v.condiciones.garantias.length) s.push({ texto: "No dice qué garantía pedís", paso: en("precio") });
    if (!v.condiciones.mascotas) s.push({ texto: "No dice si aceptás mascotas", paso: en("precio") });
  }
  if (v.rubro === "vehiculos" && !valores.anio) s.push({ texto: "No dice el año", paso: en("datos") });
  if (v.rubro === "vehiculos" && !valores.km) s.push({ texto: "No dice los kilómetros", paso: en("datos") });
  return s.slice(0, 3);
}

/** Qué fotos sacar. Son las que pide quien busca; ninguna es obligatoria. */
export function guiaFotos(rubro: RubroId | "", tipo: string): string[] {
  if (rubro === "vehiculos") return tipo === "Moto" ? ["De costado, entera", "Del otro lado", "El tablero, con los km", "Las cubiertas"] : ["De frente, en diagonal", "De atrás, en diagonal", "Los asientos", "El tablero, con los km", "Algún detalle o golpe"];
  if (rubro === "agro") return ["Entera, de costado", "Del otro lado", "El motor o el mecanismo", "El reloj de horas", "Las cubiertas"];
  if (tipo === "Terreno") return ["Desde la calle", "Desde el fondo", "La cuadra"];
  if (tipo === "Galpón o local") return ["El frente", "Adentro, desde la puerta", "Adentro, desde el fondo", "El baño"];
  return ["El frente", "La cocina", "Los dormitorios", "El baño", "El patio o balcón"];
}

/** Con 6 números falta el código de área. Solo se propone donde lo sabemos. */
export function telefonoCompleto(telefono: string, pueblo: string): string {
  const d = soloDigitos(telefono).replace(/^15(?=\d{6}$)/, "");
  const area = pueblo === "Chabás" || pueblo === "Casilda" ? "3464" : pueblo === "Firmat" ? "3465" : "";
  return area && d.length === 6 && !telefonoArgentino(telefono) ? formatearTelefono(area + d) : "";
}

/** El aviso tal como va a quedar, armado con el mismo control que hace el servidor. */
export function vistaDelAviso(v: ValoresForm): AvisoPublico {
  const n = revisar(v, false).valor, ahora = new Date().toISOString();
  return { id: 0, rubro: n.rubro, tipo: n.tipo, operacion: n.operacion, titulo: n.titulo, precio: n.precio, moneda: n.moneda, pueblo: n.pueblo, zona: n.zona, descripcion: n.descripcion, datos: n.datos,
    permuta: n.permuta, financia: n.financia, fotos: n.fotos, anunciante: n.anunciante, quien: n.quien || "dueno", publica: n.quien === "dueno" || !n.quien ? (n.nombre.split(/\s+/)[0] ?? "") : n.anunciante, ejemplo: false, reservado: false, destacado: false,
    publicadoEn: ahora, venceEn: ahora, precioAnterior: null, condiciones: n.condiciones ?? null, lat: n.lat ?? null, lng: n.lng ?? null, foco: null, calendario: n.calendario ?? null };
}

/** Para quien no quiere terminar el formulario: lo que ya cargó, y lo que falta, en un mensaje para Felipe. */
export function mensajeParaFelipe(v: ValoresForm): string {
  if (!v.tipo) return "Hola Felipe! Quiero publicar algo en Vidriera Chabás. Te mando fotos y datos.";
  const n = revisar(v, false).valor, L: string[] = [];
  const falta: string[] = [];
  L.push("Hola Felipe! Quiero publicar esto en Vidriera Chabás y te lo mando por acá.", "");
  L.push(`${v.operacion === "alquiler" ? "Alquilo" : "Vendo"}: ${n.titulo || v.tipo.toLowerCase()}`);
  if (v.alcance === "todas") L.push("Que lo vea también la otra zona: sí");
  if (n.pueblo && n.pueblo !== OTRO_PUEBLO) L.push(`Dónde: ${n.pueblo}`); else falta.push("dónde está");
  if (n.datos.length) L.push(`Datos: ${n.datos.join(", ")}`);
  if (n.precio) L.push(`Precio: ${n.moneda === "USD" ? "USD" : "$"} ${fmtNum(n.precio)} ${sufijoPrecio(n)}`.trim()); else falta.push("precio");
  if (n.permuta) L.push("Acepto permuta");
  if (n.financia) L.push("Ofrezco financiación");
  const c = n.operacion === "alquiler" && n.rubro === "inmuebles" ? limpiarCondiciones(n.condiciones) : null;
  if (c) L.push(...renglonesCondiciones(c).map(([q, t]) => `${q}: ${t}`));
  if (n.descripcion) L.push(n.descripcion);
  if (n.nombre) L.push(`Mi nombre: ${n.nombre}`);
  if (n.telefono && n.telefono.length === 10) L.push(`WhatsApp para el aviso: ${formatearTelefono(n.telefono)}`);
  L.push("", falta.length ? `Ahora te mando las fotos y te digo ${falta.join(" y ")}.` : "Ahora te mando las fotos.");
  return L.join("\n");
}
