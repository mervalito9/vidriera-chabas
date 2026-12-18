// Búsqueda por palabras, igual en el servidor y en la vista previa. Entiende cómo escribe la gente:
// sin tildes ni mayúsculas, ignora palabras vacías ("casa en alquiler"), plurales, sinónimos comunes
// ("depto", "pickup", "chata") y busca también en la operación ("alquiler", "venta") y la categoría.
import { RUBROS } from "./config.ts";
import { slug } from "./texto.ts";

const VACIAS = new Set(["en", "de", "del", "la", "el", "los", "las", "un", "una", "unos", "unas", "y", "o", "con", "sin", "para", "por", "a", "al", "que", "se", "busco", "busca", "quiero", "hay", "algun", "alguna"]);

const SINONIMOS: Record<string, string[]> = {
  depto: ["departamento"], dpto: ["departamento"], depa: ["departamento"], departamentos: ["departamento"],
  pickup: ["camioneta"], pick: ["camioneta"], chata: ["camioneta"], camionetas: ["camioneta"], utilitario: ["camioneta", "utilitario"],
  alquilo: ["alquiler"], alquilar: ["alquiler"], alquila: ["alquiler"], alquileres: ["alquiler"], renta: ["alquiler"],
  vendo: ["venta"], vende: ["venta"], vender: ["venta"], compro: ["venta"], comprar: ["venta"],
  lote: ["lote", "terreno"], terreno: ["terreno", "lote"], terrenos: ["terreno", "lote"], lotes: ["lote", "terreno"],
  auto: ["auto", "vehiculo"], autos: ["auto", "vehiculo"], coche: ["auto"], moto: ["moto"], motos: ["moto"],
  vivienda: ["casa", "departamento"], casas: ["casa"], quinta: ["quinta", "casa"],
  dolares: ["usd"], dolar: ["usd"], gnc: ["gnc"], nafta: ["nafta"], diesel: ["diesel", "gasoil"], gasoil: ["gasoil", "diesel"],
};

/** Cada palabra buscada, con sus alternativas (alcanza con que aparezca una de cada grupo). */
export function gruposDeBusqueda(q: string): string[][] {
  return slug(q).split("-").filter((p) => p && !VACIAS.has(p)).map((p) => {
    const alt = new Set([p, ...(SINONIMOS[p] ?? [])]);
    // Plurales simples: "camionetas" → "camioneta", "motores" → "motor"
    if (p.length > 4 && p.endsWith("es")) alt.add(p.slice(0, -2));
    if (p.length > 3 && p.endsWith("s")) alt.add(p.slice(0, -1));
    return [...alt];
  });
}

/** El texto donde se busca un aviso. */
export function textoBuscable(a: { titulo: string; tipo: string; descripcion: string; pueblo?: string; zona?: string | null; datos: string[] | string; operacion: string; rubro: string; moneda?: string }): string {
  const datos = Array.isArray(a.datos) ? a.datos.join(" ") : a.datos;
  const rubro = (RUBROS as Record<string, { nombre: string }>)[a.rubro]?.nombre ?? a.rubro;
  return ` ${slug([a.titulo, a.tipo, a.descripcion, a.pueblo ?? "", a.zona ?? "", datos, a.operacion, rubro, a.moneda ?? ""].join(" ")).replace(/-/g, " ")} `;
}

export const coincide = (texto: string, grupos: string[][]): boolean => grupos.every((g) => g.some((p) => texto.includes(p)));
