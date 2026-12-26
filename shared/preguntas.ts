// Preguntas de un toque de la ficha. El navegador manda solo la clave; el texto que le llega a quien publica sale de acá
// (lo arma el servidor). Lo que el aviso no dice se convierte en un motivo para escribir: «No dice los km. Preguntale».
import { slug } from "./texto.ts";
import type { AvisoPublico } from "./tipos.ts";

/** clave: [lo que dice el botón, lo que dice el mensaje] */
export const PREGUNTAS = {
  ver: ["¿Cuándo se puede ver?", "Me interesa. ¿Cuándo se puede ver?"],
  papeles: ["¿Papeles al día?", "¿Tiene los papeles al día para transferir?"],
  permuta: ["¿Tomás permuta?", "¿Tomás algo en parte de pago?"],
  permuto: ["Tengo para permutar", "Tengo algo para dar en parte de pago. ¿Te lo cuento?"],
  financia: ["¿Cómo es la financiación?", "¿Cómo es la financiación?"],
  requisitos: ["¿Qué piden para alquilar?", "¿Qué piden para alquilar?"],
  disponible: ["¿Desde cuándo está?", "¿Desde cuándo está disponible?"],
  escritura: ["¿Tiene escritura?", "¿Tiene escritura?"],
  servicios: ["¿Tiene luz, agua y gas?", "¿Tiene luz, agua y gas?"],
  fechas: ["¿Qué fechas quedan?", "¿Qué fechas te quedan libres?"],
  anda: ["¿Funciona bien?", "¿Funciona bien?"],
  precio: ["¿Cuánto sale?", "¿Cuánto sale?"],
  fotos: ["Pedile más fotos", "¿Me mandás más fotos?"],
  anio: ["el año", "¿De qué año es?"],
  km: ["los km", "¿Cuántos kilómetros tiene?"],
  horas: ["las horas de uso", "¿Cuántas horas de uso tiene?"],
  dormitorios: ["cuántos dormitorios", "¿Cuántos dormitorios tiene?"],
  medidas: ["las medidas", "¿Qué medidas tiene?"],
  personas: ["para cuántas personas", "¿Para cuántas personas es?"],
} as const satisfies Record<string, readonly [string, string]>;
export type Pregunta = keyof typeof PREGUNTAS;

type Dicho = Pick<AvisoPublico, "rubro" | "tipo" | "operacion" | "titulo" | "descripcion" | "datos" | "permuta" | "financia" | "precio" | "condiciones">;
const todo = (a: Dicho): string => [a.titulo, ...a.datos, a.descripcion].join(" · ").toLowerCase();

/** Lo importante que el aviso no dice en ningún lado (ni en los datos, ni en el título, ni en la descripción). Hasta 2. */
export function faltan(a: Dicho): Pregunta[] {
  const t = todo(a), tipo = slug(a.tipo), f: Pregunta[] = [];
  const no = (re: RegExp, p: Pregunta) => { if (!re.test(t)) f.push(p); };
  if (a.rubro === "vehiculos" || a.rubro === "agro") {
    no(/\b(19[4-9]\d|20[0-4]\d)\b|modelo '?\d{2}\b|\b0 ?km\b/, "anio");
    if (a.rubro === "vehiculos") no(/\d\s?(mil\s)?(km|kms|kil[oó]metros)\b/, "km");
    else if (/^(tractor|cosechadora|pulverizadora)$/.test(tipo)) no(/\d\s?(hs|h|horas)\b/, "horas");
  }
  if (a.rubro === "inmuebles") {
    if (tipo === "casa" || tipo === "departamento") no(/dormitorio|\bdorm\b|habitaci|monoambiente|ambientes?\b/, "dormitorios");
    else no(/m²|\bm2\b|metros|hect[aá]rea|\d\s?[x×]\s?\d/, "medidas");
  }
  if (a.rubro === "vacaciones") no(/personas|dormitorio/, "personas");
  return f.slice(0, 2);
}

/** Hasta 3 preguntas según lo que es, sin preguntar lo que el aviso ya contesta. */
export function preguntasPara(a: Dicho): Pregunta[] {
  const t = todo(a), l: Pregunta[] = [];
  if (!a.precio) l.push("precio");
  if (a.rubro === "vacaciones") l.push("fechas");
  else if (a.rubro === "usados") l.push("anda", "ver");
  else {
    l.push("ver");
    if (a.operacion === "alquiler") {
      if (!a.condiciones?.garantias.length) l.push("requisitos");
      if (!a.condiciones?.disponible) l.push("disponible");
    } else if (a.rubro === "inmuebles") {
      if (slug(a.tipo) === "terreno" && !/\bluz\b|\bagua\b|servicios/.test(t)) l.push("servicios");
      if (!/escritur|t[ií]tulo/.test(t)) l.push("escritura");
      if (a.financia) l.push("financia");
    } else {
      if (!/papeles|documentaci|transfer|al d[ií]a|titular/.test(t)) l.push("papeles");
      l.push(a.permuta ? "permuto" : "permuta");
      if (a.financia) l.push("financia");
    }
  }
  return l.slice(0, 3);
}
