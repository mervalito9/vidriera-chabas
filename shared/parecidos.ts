// Avisos comparables con el que se está mirando: la misma operación, el mismo tipo y un precio parecido.
import { enPesos } from "./filtrar.ts";
import { fmtNum, slug } from "./texto.ts";
import type { AvisoPublico } from "./tipos.ts";

export interface Referencia { id: number; tipo: string; operacion: string; precio: number | null; moneda: "USD" | "ARS"; titulo?: string; datos?: string[]; pueblo?: string }
/** «comparables»: mismo tipo y entre 40 % menos y 60 % más. Si no hay al menos dos, los del mismo tipo; si tampoco, los demás. */
export interface Parecidos { clase: "comparables" | "tipo" | "otros"; avisos: AvisoPublico[] }

const anio = (a: { titulo?: string; datos?: string[] }): number => Number(/\b(19[4-9]\d|20[0-4]\d)\b/.exec([...(a.datos ?? []), a.titulo ?? ""].join(" · "))?.[0] ?? 0);

export function comparables(a: Referencia, lista: AvisoPublico[], dolar: number, max = 8): Parecidos {
  const p = enPesos(a, dolar), y = anio(a);
  const razon = (x: AvisoPublico): number => { const px = enPesos(x, dolar); return p && px ? px / p : 0; };
  const lejos = (x: AvisoPublico): number => {
    const r = razon(x), yx = anio(x);
    return (r ? Math.abs(Math.log(r)) : 2) + (y && yx ? Math.min(20, Math.abs(y - yx)) * 0.04 : 0.2) + (a.pueblo && x.pueblo !== a.pueblo ? 0.05 : 0);
  };
  const orden = (l: AvisoPublico[]) => l.sort((x, z) => lejos(x) - lejos(z)).slice(0, max);
  // Uno señado o de ejemplo no sirve para comparar: no se puede comprar.
  const otros = lista.filter((x) => x.id !== a.id && !x.ejemplo && !x.reservado && x.operacion === a.operacion);
  const tipo = otros.filter((x) => slug(x.tipo) === slug(a.tipo));
  const cerca = tipo.filter((x) => razon(x) >= 0.6 && razon(x) <= 1.6);
  if (cerca.length > 1) return { clase: "comparables", avisos: orden(cerca) };
  return tipo.length ? { clase: "tipo", avisos: orden(tipo) } : { clase: "otros", avisos: orden(otros) };
}

/** «$ 1.500.000 menos», «Precio parecido»… Solo en la misma moneda: con el dólar de referencia la cuenta no sería exacta. */
export function diferencia(a: Pick<Referencia, "precio" | "moneda">, x: Pick<AvisoPublico, "precio" | "moneda">): string {
  if (!a.precio || !x.precio || a.moneda !== x.moneda) return "";
  const d = x.precio - a.precio;
  if (Math.abs(d) < a.precio * 0.03) return "Precio parecido";
  return `${a.moneda === "USD" ? "USD" : "$"} ${fmtNum(Math.abs(d))} ${d < 0 ? "menos" : "más"}`;
}
