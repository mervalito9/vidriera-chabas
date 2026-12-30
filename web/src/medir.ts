// Mide páginas vistas y búsquedas para las estadísticas del panel. Sin cookies, sin servicios externos.
// Si algo falla, no pasa nada: nunca molesta al visitante.
import { clarityPantalla } from "./clarity.ts";
import { PORTADA_B } from "./pruebas.ts";
import { marcaDeEntrada } from "../../shared/texto.ts";

declare const __VISTA_PREVIA__: boolean;
/** En la vista previa (sin servidor) no hay a quién mandarle nada. */
const medir = !__VISTA_PREVIA__;

const de = marcaDeEntrada(new URLSearchParams(window.location.search));
let primera = true;
/** La marca del link con que entró (?de=…): acompaña la consulta por WhatsApp, así no se pierde si cambia de wifi a 4G. */
export const origenVisita = de;

function mandar(cuerpo: Record<string, unknown>): void {
  if (!medir) return;
  try {
    void fetch("/api/m", { method: "POST", headers: { "content-type": "application/json", "x-vidriera": "1" }, body: JSON.stringify(cuerpo), keepalive: true }).catch(() => {});
  } catch { /* nada */ }
}

let paginaActual = "inicio";
let enAdmin = false;
function latir(): void {
  if (!medir || enAdmin || document.visibilityState !== "visible") return;
  try {
    void fetch("/api/latido", { method: "POST", headers: { "content-type": "application/json", "x-vidriera": "1" }, body: JSON.stringify({ pagina: paginaActual }), keepalive: true }).catch(() => {});
  } catch { /* nada */ }
}
// "En vivo": mientras la pestaña esté visible, avisa cada 30 s. En segundo plano no cuenta.
window.setInterval(latir, 30_000);
document.addEventListener("visibilitychange", latir);

// ---------- Qué toca la gente en la portada (para comparar la portada actual con la B) ----------
const VERSION = PORTADA_B ? "b" : "a";
/** Un evento de la portada. El servidor lo cuenta una vez por persona y día. */
export function medirEvento(e: string): void {
  if (enAdmin) return;
  mandar({ t: "ev", e: `${VERSION}:${e}` });
}
// Cualquier cosa marcada con data-ev="…" se mide sola al tocarla; los avisos de la portada, por el puesto que ocupan.
document.addEventListener("click", (ev) => {
  const t = ev.target instanceof Element ? ev.target : null;
  if (!t) return;
  const marcado = t.closest("[data-ev]");
  if (marcado) medirEvento(marcado.getAttribute("data-ev") ?? "");
  if (paginaActual !== "inicio") return;
  // La tarjeta puede ser el link (portada de siempre) o una caja con el link adentro (en prueba, con ♡ y WhatsApp):
  // cuenta solo el toque que abre el aviso.
  if (!t.closest(".pb-grid a.pb-card, .pb-grid a.pb-card-link, .grid.feed > a.card")) return;
  const tarjeta = t.closest(".pb-grid > .pb-card, .grid.feed > a.card");
  if (tarjeta?.parentElement) {
    const puesto = [...tarjeta.parentElement.children].filter((c) => c.matches(".pb-card, a.card")).indexOf(tarjeta) + 1;
    medirEvento(`aviso:${puesto <= 2 ? puesto : "3mas"}`);
  }
}, { capture: true, passive: true });
// Si llegan al final de la portada (con pocos avisos, los cortes intermedios no dicen nada).
let alFinal = false;
window.addEventListener("scroll", () => {
  if (paginaActual !== "inicio" || alFinal) return;
  const alto = document.documentElement.scrollHeight - window.innerHeight;
  if (alto > 0 && window.scrollY >= alto - 40) { alFinal = true; medirEvento("scroll:100"); }
}, { passive: true });
/** Qué aviso estaba primero cuando la persona vio la portada: separa "la portada anda mejor" de "ese aviso es bueno". */
let ultimoPrimero = 0;
export function medirPrimero(id: number | undefined): void {
  if (!id || id === ultimoPrimero) return;
  ultimoPrimero = id;
  medirEvento(`p1:${id}`);
}

/** Cada vez que cambia la página (también la primera). */
export function medirPagina(nombre: string, param: string): void {
  if (nombre === "confirmo" || nombre === "confirmar") param = ""; // son llaves: no se anotan en ningún lado
  clarityPantalla(nombre);
  enAdmin = nombre === "admin";
  if (enAdmin) return;
  if (nombre === "inicio") { alFinal = false; ultimoPrimero = 0; medirEvento("ve"); }
  if (nombre === "publicar") medirEvento("form-publicar");
  paginaActual = param ? `${nombre}--${param}` : nombre;
  latir();
  const aviso = nombre === "aviso" && /^\d+$/.test(param) ? Number(param) : null;
  mandar({ t: "pv", aviso, p: nombre, ent: primera, de: primera ? de : "", ref: primera ? document.referrer : "" });
  if (primera && de) {
    // Saca el ?de=wa de la dirección para que, si la comparten de nuevo, no se cuente mal.
    // Conserva el estado (el número de pantalla que usa "Volver", ver router.ts).
    try { history.replaceState(history.state, "", window.location.pathname + window.location.hash); } catch { /* nada */ }
  }
  primera = false;
}

let espera = 0;
let ultima = "";
/** Búsqueda por palabra: se manda cuando la persona deja de escribir (no cada letra). */
export function medirBusqueda(q: string, resultados: number): void {
  window.clearTimeout(espera);
  const t = q.trim().toLowerCase();
  if (t.length < 3 || t === ultima) return;
  espera = window.setTimeout(() => { ultima = t; mandar({ t: "busca", q: t, n: resultados }); }, 1500);
}
