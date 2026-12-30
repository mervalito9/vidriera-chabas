// El «ya está publicado» que recibe quien mandó el aviso. Un solo texto para los dos caminos: el WhatsApp que manda Felipe con un
// toque y la plantilla de la API oficial (server/avisarDueno.ts). Lleva SOLO el link público: el privado va aparte, en otro mensaje,
// porque este está hecho para reenviarse.
import { WA_NUMERO } from "./config.ts";
import { formatearTelefono } from "./whatsapp.ts";

/** Con marca de origen: en Estadísticas se ve cuánta gente trajo lo que comparten los dueños. */
export const linkParaCompartir = (sitio: string, id: number): string => `${sitio}/a/${id}?de=dueno`;
export const primerNombre = (nombre: string): string => nombre.trim().split(/\s+/)[0] ?? "";
const texto = (nombre: string, titulo: string, link: string, contacto: string): string =>
  `Hola${nombre ? ` ${nombre}` : ""}! Soy Felipe, de Vidriera Chabás. Tu aviso «${titulo}» ya está publicado:\n${link}\n\nCompartí ese link en tu estado de WhatsApp y en tus grupos. Si hay que corregir algo o ya no está disponible, ${contacto}.`;

export const mensajePublicado = (a: { id: number; nombre: string; titulo: string }, sitio: string): string =>
  texto(primerNombre(a.nombre), a.titulo, linkParaCompartir(sitio, a.id), "avisame por acá");
/** Lo que se carga en Meta. No dice «avisame por acá»: las respuestas al número de la API no las lee nadie. */
export const PLANTILLA_PUBLICADO = texto("{{1}}", "{{2}}", "{{3}}", `escribime al ${formatearTelefono(WA_NUMERO)}`);

/** El link privado, siempre en un mensaje aparte. */
export const mensajePrivado = (a: { titulo: string; operacion: string }, link: string): string =>
  `Este link es solo para vos, no lo compartas: quien lo tenga puede cambiar tu aviso «${a.titulo}». Ahí ves cuántos lo miraron, cambiás el precio o lo marcás ${a.operacion === "alquiler" ? "alquilado" : "vendido"}.\n${link}\n\nPara mostrarle el aviso a otros, entrá ahí y tocá «Compartirlo por WhatsApp».`;
