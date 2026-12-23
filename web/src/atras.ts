import { useEffect, useRef } from "react";

/** El botón «atrás» del celular cierra lo que tapa la pantalla (foto en grande, menú, filtros) en vez de salir de ella.
 * Al abrir se suma un paso al historial con la marca `capa`; al cerrar con la × ese paso se saca. */
export function useAtrasCierra(abierto: boolean, cerrar: () => void): void {
  const ultimo = useRef(cerrar);
  ultimo.current = cerrar;
  useEffect(() => {
    if (!abierto) return;
    abiertas++;
    window.history.pushState({ ...(window.history.state as object | null), capa: 1 }, "");
    const al = () => ultimo.current();
    window.addEventListener("popstate", al);
    return () => {
      window.removeEventListener("popstate", al);
      abiertas--;
      if (enCapa()) window.history.back();
    };
  }, [abierto]);
}
let abiertas = 0;
// Si desde el menú se tocó un link, su paso quedó en el medio del historial: al volver se saltea solo.
window.addEventListener("popstate", () => { if (enCapa() && abiertas === 0) window.history.back(); });

/** Para onClick de un menú: un link a la pantalla en la que ya se está solo cierra (los demás cierran al cambiar de pantalla). */
export function esLinkAca(e: { target: EventTarget | null; preventDefault: () => void }): boolean {
  const a = e.target instanceof Element ? e.target.closest("a") : null;
  if (!a || a.getAttribute("href") !== (window.location.hash || "#inicio")) return false;
  e.preventDefault();
  return true;
}
const enCapa = () => (window.history.state as { capa?: number } | null)?.capa === 1;
