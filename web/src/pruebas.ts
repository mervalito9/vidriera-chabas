declare const __DISENO_CSS__: string;
import { CLAVE_PRUEBA_USADOS, USADOS_PUBLICO } from "../../shared/config.ts";

// Funciones en prueba: solo las ve quien entró una vez con ?<clave>=1 (queda guardado en ese navegador).
// ?<clave>=0 las vuelve a apagar. Cuando Felipe aprueba una, se borra su bandera y queda para todos.
export function enPrueba(clave: string): boolean {
  try {
    const guardada = `vidriera-prueba-${clave}`;
    const pedido = new URLSearchParams(window.location.search).get(clave);
    if (pedido === "1") window.localStorage.setItem(guardada, "1");
    if (pedido === "0") window.localStorage.removeItem(guardada);
    return window.localStorage.getItem(guardada) === "1";
  } catch {
    return false;
  }
}

/** Mejoras de la revisión del 18/12. Revisadas en dos rondas de pruebas y publicadas para todos el 19/12
 *  (pedido de Felipe). Para volver atrás: `export const MEJORAS = enPrueba("mejoras-p3");`. */
export const MEJORAS = true;
// Los estilos que solo valen en prueba cuelgan de esta clase.
if (MEJORAS) document.documentElement.classList.add("mejoras");

/** ¿Es la primera vez que esta persona entra al sitio (en este navegador)? */
export const PRIMERA_VISITA = (() => {
  if (!MEJORAS) return false;
  try {
    const ya = localStorage.getItem("vidriera-visito");
    localStorage.setItem("vidriera-visito", "1");
    return !ya;
  } catch { return false; }
})();
/** ¿Llegó tocando un anuncio pago? (los links de anuncios llevan ?de=an…) */
export const VINO_DE_ANUNCIO = /[?&]de=an/.test(window.location.search);

/** En revisión (24/12): TODO cambio de aspecto o de recorrido de la tanda de la noche cuelga de acá.
 *  Se ve entrando una vez con vidrierachabas.ar/?nuevo=1 (0 lo apaga). Incluye la ficha nueva. Clase html: "v2". */
export const NUEVO = enPrueba("nuevo");
if (NUEVO) document.documentElement.classList.add("v2");

/** En revisión (23/12): ficha con los datos y el botón juntos y preguntas de un toque; y, para quien llega de un anuncio,
 *  la portada con los avisos primero. Se ve con vidrierachabas.ar/?fichanueva=1 (0 la apaga). */
export const FICHA_NUEVA = NUEVO || enPrueba("fichanueva");
if (FICHA_NUEVA) {
  document.documentElement.classList.add("ficha-nueva");
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = __DISENO_CSS__;
  document.head.append(css);
}
if (FICHA_NUEVA && VINO_DE_ANUNCIO) document.documentElement.classList.add("de-anuncio");

/** Usados: sección nueva en revisión. Se ve entrando una vez con vidrierachabas.ar/?usados-k7q2=1 (y ?usados-k7q2=0 la apaga). */
export const USADOS_VISIBLE = USADOS_PUBLICO || enPrueba(CLAVE_PRUEBA_USADOS);

// Aprobadas por Felipe el 25/11/2026 y prendidas para todos:
/** Portada en formato feed: avisos de a uno, foto grande, precio sobre la foto. */
export const FEED = true;
/** Versión nueva: sin cuadros arriba, categorías con cantidad, «Nuevo», «N fotos», cómo publicar, «Se buscan». */
export const PORTADA_NUEVA = true;
// Los estilos de la versión nueva cuelgan de estas clases.
document.documentElement.classList.add("portada-nueva", "portada-feed");

/** Portada B («como en el video»): desde el 05/12/2026 es la portada de todos (Felipe la eligió).
 *  vidrierachabas.ar/?portadab=0 muestra la anterior en ese celular (para comparar); ?portadab=1 vuelve a la B.
 *  Las mediciones siguen separando "a:" y "b:". */
const VERSION = "vidriera-portada";
function versionPortada(): "a" | "b" {
  try {
    const pedido = new URLSearchParams(window.location.search).get("portadab");
    if (pedido === "1") window.localStorage.setItem(VERSION, "b");
    if (pedido === "0") window.localStorage.setItem(VERSION, "a");
    return window.localStorage.getItem(VERSION) === "a" ? "a" : "b";
  } catch {
    return "b";
  }
}
export const PORTADA_B = versionPortada() === "b";
// El servidor ya manda la clase puesta: con la portada anterior hay que sacarla.
document.documentElement.classList.toggle("con-portada-b", PORTADA_B);
