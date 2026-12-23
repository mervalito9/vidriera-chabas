// Búsqueda por palabras, igual en el servidor y en la vista previa. Entiende cómo escribe la gente:
// sin tildes ni mayúsculas, ignora palabras vacías ("casa en alquiler"), plurales, sinónimos comunes
// ("depto", "pickup", "chata"), "o" ("casa o depto") y busca también en la operación ("alquiler", "venta"),
// la categoría y las marcas del aviso ("permuta", "financia").
// Cada palabra tiene que ser una palabra del aviso (o su plural): "moto" no encuentra "motor", "auto" no encuentra
// "automática" y "tres" no encuentra "entre". Si así no aparece nada (todavía está escribiendo "amar", o puso "xr190"),
// se busca más suelto: palabras empezadas y sin mirar los espacios. Ver buscarEn.
import { RUBROS } from "./config.ts";
import { slug } from "./texto.ts";

const VACIAS = new Set(["en", "de", "del", "la", "el", "los", "las", "un", "una", "unos", "unas", "y", "con", "para", "por", "a", "al", "que", "se", "busco", "busca", "quiero", "hay", "algun", "alguna", "barato", "barata", "baratos", "baratas", "economico", "economica"]);

const SINONIMOS: Record<string, string[]> = {
  depto: ["departamento"], dpto: ["departamento"], depa: ["departamento"], departamentos: ["departamento"],
  pickup: ["camioneta"], pick: ["camioneta"], chata: ["camioneta"], camionetas: ["camioneta"], utilitario: ["camioneta", "utilitario"],
  alquilo: ["alquiler"], alquilar: ["alquiler"], alquila: ["alquiler"], alquileres: ["alquiler"], renta: ["alquiler"],
  vendo: ["venta"], vende: ["venta"], vender: ["venta"], compro: ["venta"], comprar: ["venta"],
  lote: ["lote", "terreno"], terreno: ["terreno", "lote"], terrenos: ["terreno", "lote"], lotes: ["lote", "terreno"],
  coche: ["auto"], vivienda: ["casa", "departamento"], quinta: ["quinta", "casa"],
  permuto: ["permuta"], permutas: ["permuta"], financio: ["financia"], financiado: ["financia"], financiacion: ["financia"], cuotas: ["financia", "cuotas"],
  vw: ["volkswagen"], volks: ["volkswagen"], chevro: ["chevrolet"], dos: ["2"], tres: ["3"], cuatro: ["4"],
  dolares: ["usd"], dolar: ["usd"], diesel: ["diesel", "gasoil"], gasoil: ["gasoil", "diesel"],
};

/** Cada palabra buscada, con sus alternativas (alcanza con que aparezca una de cada grupo). "casa o depto" es un solo grupo. */
export function gruposDeBusqueda(q: string): string[][] {
  const grupos: string[][] = [];
  let unir = false;
  for (const p of slug(q).split("-")) {
    if (!p) continue;
    if (p === "o") { unir = grupos.length > 0; continue; }
    if (VACIAS.has(p)) continue;
    const alt = new Set([p, ...(SINONIMOS[p] ?? [])]);
    // Plurales simples ("camionetas" → "camioneta", "motores" → "motor"), con sus sinónimos ("chatas", "deptos", "coches").
    // Solo en palabras de 5 letras o más: "tres" queda igual.
    const singulares = [p.length > 5 && p.endsWith("es") ? p.slice(0, -2) : "", p.length > 4 && p.endsWith("s") ? p.slice(0, -1) : ""].filter(Boolean);
    for (const s of singulares) { alt.add(s); for (const x of SINONIMOS[s] ?? []) alt.add(x); }
    if (unir) grupos[grupos.length - 1]!.push(...alt);
    else grupos.push([...alt]);
    unir = false;
  }
  return grupos;
}

/** El texto donde se busca un aviso (palabras separadas por un espacio, con un espacio al principio). */
export function textoBuscable(a: { titulo: string; tipo: string; descripcion: string; pueblo?: string; zona?: string | null; datos: string[] | string; operacion: string; rubro: string; moneda?: string; permuta?: boolean; financia?: boolean }): string {
  const datos = Array.isArray(a.datos) ? a.datos.join(" ") : a.datos;
  const rubro = (RUBROS as Record<string, { nombre: string }>)[a.rubro]?.nombre ?? a.rubro;
  const marcas = [a.permuta ? "permuta" : "", a.financia ? "financia" : ""].join(" ");
  return ` ${slug([a.titulo, a.tipo, a.descripcion, a.pueblo ?? "", a.zona ?? "", datos, a.operacion, rubro, a.moneda ?? "", marcas].join(" ")).replace(/-/g, " ")} `;
}

/** ¿Está la palabra en el texto (sola o en plural)? */
const tiene = (texto: string, p: string): boolean =>
  texto.includes(` ${p} `) || texto.includes(` ${p}s `) || texto.includes(` ${p}es `);

/** ¿Aparece cada grupo (alguna de sus alternativas) en el texto? */
export const coincide = (texto: string, grupos: string[][]): boolean => grupos.every((g) => g.some((p) => tiene(texto, p)));

/** Más suelto: cada palabra alcanza con ser el principio de otra ("amar" → Amarok), o todo junto sin espacios ("xr190", "eco sport"). */
function coincideSuelto(texto: string, grupos: string[][], junto: string): boolean {
  if (junto.length >= 4 && texto.replace(/ /g, "").includes(junto)) return true;
  return grupos.every((g) => g.some((p) => tiene(texto, p) || (p.length >= 2 && texto.includes(` ${p}`))));
}

/** Filtra una lista por lo que se escribió. Primero por palabras enteras; solo si no hay nada, más suelto. */
export function buscarEn<T>(lista: T[], q: string, texto: (a: T) => string): T[] {
  const grupos = gruposDeBusqueda(q);
  if (!grupos.length) return lista;
  const con = lista.map((a) => ({ a, t: texto(a) }));
  const exactos = con.filter((x) => coincide(x.t, grupos));
  const junto = slug(q).replace(/-/g, "");
  return (exactos.length ? exactos : con.filter((x) => coincideSuelto(x.t, grupos, junto))).map((x) => x.a);
}
