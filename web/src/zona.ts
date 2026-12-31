// En revisión (?nuevo=1): de dónde es quien mira. Lo elige en la barra de arriba o viene en el link (?zona=rosario|chabas),
// y queda solo en este celular. Sin elegir, el sitio es el de siempre: Chabás y la zona.
import { useSyncExternalStore } from "react";
import { esZona, seVeEn, zonaDePueblo, type ZonaId } from "../../shared/zonas.ts";
import type { AvisoPublico } from "../../shared/tipos.ts";
import { NUEVO } from "./pruebas.ts";

const CLAVE = "vidriera-zona";
let elegida: ZonaId | "" = "";
const oyentes = new Set<() => void>();
const guardar = (z: ZonaId): void => { elegida = z; try { localStorage.setItem(CLAVE, z); } catch { /* sin almacenamiento: vale mientras esté abierta */ } };

if (NUEVO) {
  try { const g = localStorage.getItem(CLAVE); if (esZona(g)) elegida = g; } catch { /* sin almacenamiento */ }
  const u = new URL(window.location.href), pedida = u.searchParams.get("zona");
  if (esZona(pedida)) {
    guardar(pedida);
    // Se saca de la dirección (el resto queda): si no, al recargar pisaría lo que eligió después.
    u.searchParams.delete("zona");
    window.history.replaceState(window.history.state, "", u);
  }
}

/** Lo que eligió ("" = nada todavía). */
export const zonaElegida = (): ZonaId | "" => elegida;
export const zonaActual = (): ZonaId => elegida || "chabas";
export function elegirZona(z: ZonaId): void { guardar(z); oyentes.forEach((f) => f()); }
export const useZona = (): ZonaId | "" => useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, zonaElegida);

/** Si el aviso es solo para la otra zona, para quién es. "" = nada que avisar. */
export function paraOtraZona(a: Pick<AvisoPublico, "pueblo" | "rubro" | "alcance" | "ejemplo">): string {
  if (!NUEVO || a.ejemplo || seVeEn(a, zonaActual())) return "";
  return zonaDePueblo(a.pueblo) === "rosario" ? "Rosario" : "Chabás y la zona";
}
