// «Primero se confirma el número, después decide Felipe»: en qué grupo del panel va cada pendiente y qué se le escribe a quien no confirmó.
import type { AvisoAdmin } from "./tipos.ts";
import { primerNombre } from "./avisoPublicado.ts";

export type Grupo = "publicar" | "revisando" | "falta" | "vencido";
/** La revisión tarda uno o dos minutos y nunca más de diez: pasado esto, se muestra igual. Un aviso confirmado no puede quedar escondido. */
const MAX_REVISANDO = 15 * 60_000;
/** Solo para avisos pendientes. Los que cargó Felipe y los de antes de este cambio no tienen `confirmacion`: van derecho a «Para publicar». */
export function grupoDe(a: Pick<AvisoAdmin, "confirmacion" | "revision">, ahora = Date.now()): Grupo {
  const c = a.confirmacion;
  if (!c) return "publicar";
  if (c.estado !== "confirmado") return c.estado;
  return a.revision?.estado !== "lista" && ahora - Date.parse(c.cuando) < MAX_REVISANDO ? "revisando" : "publicar";
}
export const faltaNumero = (a: Pick<AvisoAdmin, "confirmacion">): boolean => !!a.confirmacion && a.confirmacion.estado !== "confirmado";

/** El link abre la misma pantalla que vio al mandar el aviso, en cualquier celular. */
export const mensajeRecordar = (a: Pick<AvisoAdmin, "nombre" | "titulo" | "confirmacion">, sitio: string): string =>
  `Hola${a.nombre ? ` ${primerNombre(a.nombre)}` : ""}! Soy Felipe, de Vidriera Chabás. Me llegó tu aviso «${a.titulo}», pero falta confirmar que este número es tuyo. Tocá este link y mandame el mensaje que aparece escrito:\n${sitio}/#confirmo--${a.confirmacion?.seguimiento ?? ""}\n\nSin eso no lo puedo publicar. Si no lo mandaste vos, avisame.`;
