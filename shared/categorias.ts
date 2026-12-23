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
}
const de = (rubro: RubroId, tipo: string, op = "") => (a: AvisoPublico) => a.rubro === rubro && (!tipo || slug(a.tipo) === tipo) && (!op || a.operacion === op);

export const CATEGORIAS: readonly Categoria[] = [
  { ruta: "autos-usados", nombre: "Autos usados", uno: "auto usado", varios: "autos usados", rubro: "vehiculos", ok: de("vehiculos", "auto"), tenes: "¿Vendés tu auto?" },
  { ruta: "camionetas-usadas", nombre: "Camionetas y utilitarios usados", uno: "camioneta o utilitario usado", varios: "camionetas y utilitarios usados", rubro: "vehiculos", ok: de("vehiculos", "camioneta-o-utilitario"), tenes: "¿Vendés tu camioneta?" },
  { ruta: "motos-usadas", nombre: "Motos usadas", uno: "moto usada", varios: "motos usadas", rubro: "vehiculos", ok: de("vehiculos", "moto"), tenes: "¿Vendés tu moto?" },
  { ruta: "casas-en-venta", nombre: "Casas en venta", uno: "casa en venta", varios: "casas en venta", rubro: "inmuebles", ok: de("inmuebles", "casa", "venta"), tenes: "¿Vendés tu casa?" },
  { ruta: "terrenos-en-venta", nombre: "Terrenos en venta", uno: "terreno en venta", varios: "terrenos en venta", rubro: "inmuebles", ok: de("inmuebles", "terreno", "venta"), tenes: "¿Vendés un terreno?" },
  { ruta: "alquileres", nombre: "Alquileres", uno: "alquiler", varios: "alquileres", rubro: "inmuebles", ok: de("inmuebles", "", "alquiler"), tenes: "¿Tenés algo para alquilar?" },
  { ruta: "maquinaria-agricola", nombre: "Maquinaria agrícola usada", uno: "máquina agrícola usada", varios: "máquinas agrícolas usadas", rubro: "agro", ok: de("agro", ""), tenes: "¿Vendés una máquina?" },
];
export const categoriaDeAviso = (a: AvisoPublico): Categoria | undefined => CATEGORIAS.find((c) => c.ok(a));
/** Título de la pestaña y del resultado de Google: qué es, dónde está y cuánto sale. */
export const tituloAviso = (a: AvisoPublico, precio: string): string => `${a.titulo}${slug(a.titulo).includes(slug(a.pueblo)) ? "" : ` en ${a.pueblo}`} · ${precio}`;
