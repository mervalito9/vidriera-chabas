// Huella de lo que se ve en las imágenes "Para redes" de un aviso. Si cambia (precio, título, foto de tapa…),
// las imágenes guardadas para el equipo de anuncios quedan viejas y el panel las vuelve a armar.
import type { AvisoPublico } from "./tipos.ts";

export function firmaRedes(a: AvisoPublico): string {
  const texto = JSON.stringify([a.titulo, a.precio, a.moneda, a.operacion, a.permuta, a.pueblo, a.fotos[0] ?? "", a.foco, a.datos, a.tipo, a.reservado, a.quien, a.rubro]);
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
