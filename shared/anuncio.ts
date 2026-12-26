// ¿De qué era el anuncio que tocó esta persona? La marca del link (?de=an…) lo dice: «an111» es el aviso 111 (así las arma
// Material), «anvento» los que se llaman Vento y «anautos» una categoría. Ante la duda no afirma nada.
import { slug } from "./texto.ts";

export type CategoriaAnuncio = "auto" | "camioneta" | "moto" | "casa" | "alquiler" | "terreno";
const CATEGORIA: Record<string, CategoriaAnuncio> = {
  auto: "auto", autos: "auto", autosusados: "auto", camioneta: "camioneta", camionetas: "camioneta", utilitarios: "camioneta", moto: "moto", motos: "moto",
  casa: "casa", casas: "casa", alquiler: "alquiler", alquileres: "alquiler", terreno: "terreno", terrenos: "terreno", lote: "terreno", lotes: "terreno",
};

/** Lo que va después de «an», limpio. "" si no es un anuncio. */
export const marcaDeAnuncio = (de: string): string => /^an([a-z0-9]{1,24})/.exec(slug(de).replace(/-/g, ""))?.[1] ?? "";
export const categoriaDeMarca = (marca: string): CategoriaAnuncio | "" => (Object.hasOwn(CATEGORIA, marca) ? CATEGORIA[marca]! : "");

/** Los avisos que nombra la marca. `falta`: era un número y ese aviso ya no está publicado. */
export function avisosDeMarca(marca: string, avisos: { id: number; titulo: string }[]): { ids: number[]; falta: number } {
  if (!marca || categoriaDeMarca(marca)) return { ids: [], falta: 0 };
  if (/^\d{1,7}$/.test(marca)) {
    const id = Number(marca);
    return avisos.some((a) => a.id === id) ? { ids: [id], falta: 0 } : { ids: [], falta: id };
  }
  // Palabras seguidas y enteras del título: «ka» no es un Kangoo, y «volkswagenvento» sí es el Volkswagen Vento.
  const nombra = (titulo: string, m: string): boolean => {
    const p = slug(titulo).split("-");
    return p.some((_, i) => { let s = ""; for (const x of p.slice(i)) { s += x; if (s === m) return true; if (s.length >= m.length) return m.length >= 24 && s.startsWith(m); } return false; });
  };
  const con = (m: string) => (m.length < 2 ? [] : avisos.filter((a) => nombra(a.titulo, m)).map((a) => a.id));
  const ids = con(marca);
  // «vento2»: el segundo anuncio del mismo.
  return { ids: ids.length ? ids : con(marca.replace(/\d{1,2}$/, "")), falta: 0 };
}

/** Primero los del anuncio, después los del mismo grupo (autos con autos) y al final el resto, cada grupo en el orden que traía. */
export function primeroLosDelAnuncio<T extends { id: number }>(orden: T[], ids: number[], mismoGrupo: (a: T) => boolean): T[] {
  const lugar = (a: T) => (ids.includes(a.id) ? 0 : mismoGrupo(a) ? 1 : 2);
  return [0, 1, 2].flatMap((n) => orden.filter((a) => lugar(a) === n));
}
