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

// Aprobadas por Felipe el 25/11/2026 y prendidas para todos:
/** Portada en formato feed: avisos de a uno, foto grande, precio sobre la foto. */
export const FEED = true;
/** Versión nueva: sin cuadros arriba, categorías con cantidad, «Nuevo», «N fotos», cómo publicar, «Se buscan». */
export const PORTADA_NUEVA = true;
// Los estilos de la versión nueva cuelgan de estas clases.
document.documentElement.classList.add("portada-nueva", "portada-feed");

/** Portada B («como en el video»): buscador fijo, categorías que se tocan, avisos de a dos y rotación cada 6 horas.
 *  - vidrierachabas.ar/?portadab=1 la muestra en ese celular; ?portadab=0 vuelve a la de siempre.
 *  - REPARTO_B: qué porcentaje de los visitantes nuevos ve la B sin link, sorteado una vez por celular. Así A y B se
 *    comparan con gente parecida, al mismo tiempo (el informe de métricas pide repartir por persona, no por horario).
 *    En 0 hasta que Felipe la apruebe para la prueba. */
const REPARTO_B = 0;
const VERSION = "vidriera-portada";
function versionPortada(): "a" | "b" {
  try {
    const pedido = new URLSearchParams(window.location.search).get("portadab");
    if (pedido === "1") window.localStorage.setItem(VERSION, "b");
    if (pedido === "0") window.localStorage.setItem(VERSION, "a");
    const guardada = window.localStorage.getItem(VERSION);
    if (guardada === "a" || guardada === "b") return guardada;
    if (!REPARTO_B) return "a";
    const v = Math.random() * 100 < REPARTO_B ? "b" : "a";
    window.localStorage.setItem(VERSION, v);
    return v;
  } catch {
    return "a";
  }
}
export const PORTADA_B = versionPortada() === "b";
if (PORTADA_B) document.documentElement.classList.add("con-portada-b");
