// En revisión (?nuevo=1): qué se sabe de esta visita, solo en este celular: el anuncio que tocó y cuándo vino la última vez.
import { marcaDeAnuncio } from "../../shared/anuncio.ts";
import { NUEVO } from "./pruebas.ts";

/** Lo que valga durante la visita (la pestaña abierta): se calcula una vez y sobrevive a recargar. */
function unaVez(clave: string, calcular: () => string): string {
  if (!NUEVO) return "";
  try {
    const ya = sessionStorage.getItem(clave);
    if (ya !== null) return ya;
    const v = calcular();
    sessionStorage.setItem(clave, v);
    return v;
  } catch { return ""; }
}
const enPortada = window.location.pathname === "/" && /^(#(inicio)?)?$/.test(window.location.hash);
const marca = marcaDeAnuncio(new URLSearchParams(window.location.search).get("de") ?? "");
// Si toca otro anuncio con la página ya abierta, vale el último.
if (NUEVO && marca) try { sessionStorage.removeItem("vidriera-anuncio"); } catch { /* sin almacenamiento */ }
/** La marca del anuncio con que entró a la portada («111», «vento»). "" si no vino de uno o entró directo al aviso. */
export const MARCA_ANUNCIO = unaVez("vidriera-anuncio", () => (enPortada ? marca : "")) || (NUEVO && enPortada ? marca : "");
/** Cuándo empezó la visita anterior (0 = es la primera). */
export const VISITA_ANTERIOR = Number(unaVez("vidriera-visita-anterior", () => {
  const antes = localStorage.getItem("vidriera-visita") ?? "0";
  localStorage.setItem("vidriera-visita", String(Date.now()));
  return antes;
})) || 0;
