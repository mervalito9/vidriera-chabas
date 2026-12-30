// Cómo se lee la revisión de un aviso (server/revision.ts la hace). Lo usan Telegram y el panel, para que digan lo mismo.
import type { PasoRevision, PuntoRevision, Revision } from "./tipos.ts";

export const NOMBRE_PASO: Record<PasoRevision["clave"], string> = { datos: "Datos y teléfono", fotos: "Fotos repetidas y calidad", fotosIA: "Qué se ve en las fotos", coherencia: "Texto contra fotos" };
export const VEREDICTO: Record<Revision["color"], string> = { verde: "Listo para publicar", amarillo: "Mirá esto", rojo: "No lo publicaría" };
const PESO = { problema: 0, mirar: 1, "no se pudo": 2, info: 3 } as const;

/** Todo lo que encontró, lo más importante primero. */
export const puntosDe = (r: Revision): PuntoRevision[] => r.pasos.flatMap((p) => p.puntos).sort((a, b) => PESO[a.nivel] - PESO[b.nivel]);
export function colorDe(pasos: PasoRevision[]): Revision["color"] {
  const niveles = pasos.flatMap((p) => p.puntos.map((x) => x.nivel));
  if (niveles.includes("problema")) return "rojo";
  return pasos.length === 4 && pasos.every((p) => p.resultado === "bien") && !niveles.some((n) => n !== "info") ? "verde" : "amarillo";
}
/** «Fotos 2 y 5: …», con el número que tienen ahora en el aviso. */
export function conFotos(p: PuntoRevision, fotos: string[]): string {
  const n = (p.fotos ?? []).map((f) => fotos.findIndex((x) => x.split("/").pop() === f) + 1).filter((x) => x > 0).sort((a, b) => a - b);
  if (!n.length) return p.texto;
  return `${n.length === 1 ? `Foto ${n[0]}` : `Fotos ${n.slice(0, -1).join(", ")} y ${n.at(-1)}`}: ${p.texto.charAt(0).toLowerCase()}${p.texto.slice(1)}`;
}
/** Los puntos que van arriba de todo: en rojo, los problemas; en amarillo, hasta tres para mirar. */
export function principales(r: Revision, fotos: string[]): string[] {
  const p = puntosDe(r), problemas = p.filter((x) => x.nivel === "problema");
  return (problemas.length ? problemas : p.filter((x) => x.nivel !== "info")).slice(0, 3).map((x) => conFotos(x, fotos));
}
