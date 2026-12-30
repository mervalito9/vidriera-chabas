import { useEffect, useState } from "react";

declare const __VISTA_PREVIA__: boolean;

/**
 * Rutas por "#": funcionan en cualquier hosting y en la vista previa, sin configurar nada.
 * Formato: #nombre o #nombre--parametro   (ej: #aviso--12, #vehiculos--moto, #publicar--agro)
 */
export interface Ruta {
  nombre: string;
  param: string;
}

export function leerRuta(hash: string): Ruta {
  let s = hash.replace(/^#/, "");
  try {
    s = decodeURIComponent(s);
  } catch {
    s = "";
  }
  const [nombre = "", param = ""] = s.split("--");
  return { nombre: nombre || "inicio", param };
}

/**
 * El link privado del dueño (#mi-aviso--<llave>): apenas se abre, la llave sale de la dirección y queda solo en esta pestaña.
 * Así no se copia ni se comparte sin querer, y ninguna medición la ve: se escucha antes que nadie (captura, al cargar app.js).
 */
const LLAVE = "vidriera-llave-aviso";
let llave = "";
export const llaveDueno = (): string => { if (!llave) try { llave = sessionStorage.getItem(LLAVE) ?? ""; } catch { /* sin almacenamiento */ } return llave; };
function guardarLlave(): void {
  const m = /^#mi-aviso--([^#]*)$/.exec(window.location.hash);
  if (!m) return;
  llave = m[1] ?? "";
  try { sessionStorage.setItem(LLAVE, llave); } catch { /* queda en memoria */ }
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#mi-aviso`);
}
guardarLlave();
window.addEventListener("popstate", guardarLlave, true);
window.addEventListener("hashchange", guardarLlave, true);

/** La ruta de la dirección actual: el "#" manda; sin "#", /a/12 es el aviso 12 (así lo comparte la gente y lo lee Google). */
const DE_SERVIDOR = /^\/a\/(\d{1,9})\/?$/;
export function rutaActual(): Ruta {
  const m = window.location.hash.length > 1 ? null : DE_SERVIDOR.exec(window.location.pathname);
  return m ? { nombre: "aviso", param: m[1] ?? "" } : leerRuta(window.location.hash);
}
/** Link a un aviso: dirección de verdad (Google la sigue, y al copiarla se comparte con foto). App la abre sin recargar. */
export const irAviso = (id: number): string => (__VISTA_PREVIA__ ? ir("aviso", id) : `/a/${id}`);

export const ir = (nombre: string, param?: string | number): string =>
  `#${nombre}${param !== undefined && param !== "" ? `--${param}` : ""}`;

// ---------- Volver a donde estabas ----------
// Cada pantalla del historial lleva un número en history.state. Al ir "atrás" o "adelante" el número ya existe,
// y se vuelve a la altura en que la persona la dejó. Una pantalla nueva arranca arriba.
const alturas = new Map<number, number>();
let siguiente = 1;
let pantallaActual = 0;
let restaurando = 0;
/** ¿Hay una pantalla del sitio antes de esta? Si se entró directo (link de un anuncio), no.
 * La primera pantalla de cada visita es la 1 y las siguientes tienen números más altos; el número queda guardado
 * en el historial, así que esto sigue valiendo después de recargar. */
export const hayPantallaAnterior = (): boolean => pantallaActual > 1;

/** Número de la pantalla actual; si es nueva, se lo pone. Devuelve también si ya existía (= se volvió a ella). */
function marcarPantalla(): { numero: number; vuelta: boolean } {
  const previo = (window.history.state as { pantalla?: unknown } | null)?.pantalla;
  if (typeof previo === "number") {
    siguiente = Math.max(siguiente, previo + 1);
    return { numero: previo, vuelta: true };
  }
  const numero = siguiente++;
  window.history.replaceState({ ...(window.history.state as object | null), pantalla: numero }, "");
  return { numero, vuelta: false };
}

/** Va a la altura guardada. La página puede estar cargando todavía: reintenta hasta 1,5 s o hasta que la persona toque. */
function irAAltura(y: number): void {
  cancelAnimationFrame(restaurando);
  window.scrollTo(0, y);
  const hasta = performance.now() + 1500;
  const soltar = () => cancelAnimationFrame(restaurando);
  window.addEventListener("touchstart", soltar, { once: true, passive: true });
  window.addEventListener("wheel", soltar, { once: true, passive: true });
  const intentar = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max >= y - 2) return void window.scrollTo(0, y);
    window.scrollTo(0, max);
    if (performance.now() < hasta) restaurando = requestAnimationFrame(intentar);
  };
  restaurando = requestAnimationFrame(intentar);
}

export function useRuta(): Ruta {
  const [ruta, setRuta] = useState<Ruta>(rutaActual);
  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    pantallaActual = marcarPantalla().numero;
    const mostrar = () => {
      // De /a/12 a otra pantalla: la dirección vuelve a la raíz (/#inicio, no /a/12#inicio).
      if (window.location.hash.length > 1 && DE_SERVIDOR.test(window.location.pathname)) window.history.replaceState(window.history.state, "", `/${window.location.hash}`);
      alturas.set(pantallaActual, window.scrollY);
      const { numero, vuelta } = marcarPantalla();
      pantallaActual = numero;
      // Hacia dónde se movió la persona: la pantalla nueva entra desde la derecha, o desde la izquierda si volvió.
      document.documentElement.dataset.nav = vuelta ? "atras" : "adelante";
      setRuta(rutaActual());
      const y = vuelta ? alturas.get(numero) : undefined;
      if (y) irAAltura(y);
      else {
        cancelAnimationFrame(restaurando);
        window.scrollTo(0, 0);
      }
    };
    // La animación de entrada de cada pantalla la hace App (ver .pantalla en style.css).
    let camino = window.location.pathname; // la última dirección mostrada, sin el "#"
    let hecha = "";
    const cambio = () => {
      if (window.location.href === hecha) return void (hecha = "");
      hecha = "";
      mostrar();
      camino = window.location.pathname;
    };
    window.addEventListener("hashchange", cambio);
    // Entre /a/12 y /#inicio cambia la dirección entera: al ir atrás o adelante el navegador avisa con "popstate" y no siempre con "hashchange".
    const alVolver = () => {
      if (window.location.pathname === camino) return;
      mostrar();
      camino = window.location.pathname;
      hecha = window.location.href;
    };
    window.addEventListener("popstate", alVolver);
    return () => { window.removeEventListener("hashchange", cambio); window.removeEventListener("popstate", alVolver); };
  }, []);
  return ruta;
}

/** Anima la salida de la pantalla actual y después llama a `seguir`. Devuelve false si no hay animación
 * ("reducir movimiento" o nada que animar): entonces el que llama sigue de inmediato. */
export function salirDePantalla(hacia: "adelante" | "atras", seguir: () => void): boolean {
  const pantalla = document.querySelector(".pantalla");
  if (!pantalla || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  // Ya se está yendo (doble toque): no hacer nada más.
  if (pantalla.classList.contains("sale-izq") || pantalla.classList.contains("sale-der")) return true;
  pantalla.classList.add(hacia === "adelante" ? "sale-izq" : "sale-der");
  window.setTimeout(seguir, 150);
  return true;
}

export function navegar(hash: string): void {
  window.location.hash = hash;
}
