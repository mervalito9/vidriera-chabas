// Aparte de guias.ts para que la app no baje los textos de las guías.
/** La guía que va con un aviso (para el link de la ficha). null = ninguna. */
export function guiaParaAviso(a: { rubro: string; tipo: string; operacion: string }): { ruta: string; texto: string } | null {
  if (a.rubro === "vehiculos") return { ruta: "comprar-auto-o-moto-usada", texto: "Lista de papeles y cosas para mirar" };
  if (a.rubro === "inmuebles" && a.operacion === "alquiler") return { ruta: "antes-de-alquilar", texto: "Lista de qué mirar y qué preguntar" };
  if (a.rubro === "inmuebles" && a.tipo === "Terreno") return { ruta: "comprar-un-terreno", texto: "Qué averiguar antes de comprar un terreno" };
  return null;
}
