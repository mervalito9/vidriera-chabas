// Páginas por categoría y pueblo para Google: /autos-usados, /casas-en-venta/chabas…
// Una sola lista: de acá salen las rutas del servidor, el sitemap y los links del pie.
import { slug } from "./texto.ts";
import type { AvisoPublico, RubroId } from "./tipos.ts";

export interface Categoria {
  ruta: string;
  /** "Autos usados" → título "Autos usados en Chabás" */
  nombre: string;
  /** para "Hay 3 …": singular y plural */
  uno: string;
  varios: string;
  rubro: RubroId;
  ok: (a: AvisoPublico) => boolean;
  /** Pregunta para quien tiene uno */
  tenes: string;
  /** Más corto para el título de Google (si el nombre no entra) */
  titulo?: string;
  /** Pedidos de «Se busca» que van con esta página (sobre el texto sin tildes) */
  pide: RegExp;
  /** Qué mirar antes de comprar o alquilar: propio de cada página */
  consejo: string;
}
const de = (rubro: RubroId, tipo: string, op = "") => (a: AvisoPublico) => a.rubro === rubro && (!tipo || slug(a.tipo) === tipo) && (!op || a.operacion === op);

export const CATEGORIAS: readonly Categoria[] = [
  { ruta: "autos-usados", nombre: "Autos usados", uno: "auto usado", varios: "autos usados", rubro: "vehiculos", ok: de("vehiculos", "auto"), tenes: "¿Vendés tu auto?", pide: /\bautos?\b/, consejo: "Antes de señar, miralo de día y con el motor frío, probalo en ruta y pedí ver la cédula y el título. El auto es tuyo recién cuando la transferencia queda inscripta en el Registro Automotor." },
  { ruta: "camionetas-usadas", nombre: "Camionetas y utilitarios usados", uno: "camioneta o utilitario usado", varios: "camionetas y utilitarios usados", rubro: "vehiculos", ok: de("vehiculos", "camioneta-o-utilitario"), tenes: "¿Vendés tu camioneta?", titulo: "Camionetas usadas", pide: /camioneta|utilitario|pick/, consejo: "Fijate si trabajó en el campo o con carga: mirá la caja por debajo, el tren delantero y las cubiertas, y preguntá por los service. La camioneta es tuya recién cuando la transferencia queda inscripta en el Registro Automotor." },
  { ruta: "motos-usadas", nombre: "Motos usadas", uno: "moto usada", varios: "motos usadas", rubro: "vehiculos", ok: de("vehiculos", "moto"), tenes: "¿Vendés tu moto?", pide: /\bmotos?\b/, consejo: "Mirá cadena, frenos y cubiertas, escuchala arrancar en frío y compará el número de motor y de cuadro con los papeles. La moto es tuya recién cuando la transferencia queda inscripta en el Registro Automotor." },
  { ruta: "casas-en-venta", nombre: "Casas en venta", uno: "casa en venta", varios: "casas en venta", rubro: "inmuebles", ok: de("inmuebles", "casa", "venta"), tenes: "¿Vendés tu casa?", pide: /^(?!.*alquil).*(casa|vivienda)/, consejo: "Preguntá qué servicios tiene conectados, en qué estado están el techo y la instalación eléctrica, y si la escritura está al día. La escritura la hace una escribanía." },
  { ruta: "terrenos-en-venta", nombre: "Terrenos en venta", uno: "terreno en venta", varios: "terrenos en venta", rubro: "inmuebles", ok: de("inmuebles", "terreno", "venta"), tenes: "¿Vendés un terreno?", pide: /terreno|lote/, consejo: "Preguntá las medidas exactas, qué servicios pasan por la cuadra y si tiene escritura. En la comuna o la municipalidad podés averiguar qué se puede construir. La escritura la hace una escribanía." },
  { ruta: "alquileres", nombre: "Alquileres", uno: "alquiler", varios: "alquileres", rubro: "inmuebles", ok: de("inmuebles", "", "alquiler"), tenes: "¿Tenés algo para alquilar?", pide: /alquil/, consejo: "Antes de cerrar, preguntá cada cuánto se actualiza el precio, qué gastos van aparte y qué piden para entrar. No mandes una seña sin haber visto el lugar." },
  { ruta: "maquinaria-agricola", nombre: "Maquinaria agrícola usada", uno: "máquina agrícola usada", varios: "máquinas agrícolas usadas", rubro: "agro", ok: de("agro", ""), tenes: "¿Vendés una máquina?", pide: /./, consejo: "Preguntá por las horas de uso, dónde se hicieron los service y si hay repuestos en la zona, y pedí verla trabajando." },
];
export const categoriaDeAviso = (a: AvisoPublico): Categoria | undefined => CATEGORIAS.find((c) => c.ok(a));
/** Título de la pestaña y del resultado de Google: qué es, si se vende o se alquila (inmuebles), dónde está y cuánto sale. */
export function tituloAviso(a: AvisoPublico, precio: string): string {
  const op = a.rubro === "inmuebles" && !/alquil|venta|vend/i.test(a.titulo) ? (a.operacion === "alquiler" ? " en alquiler" : " en venta") : "";
  return `${a.titulo}${op}${slug(a.titulo).includes(slug(a.pueblo)) ? "" : ` en ${a.pueblo}`}${a.precio ? ` · ${precio}` : ""}`;
}
