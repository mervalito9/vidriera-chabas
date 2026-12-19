// «Actividad» de cada persona, guardada en su celular (sin cuentas, como Argenprop/Zonaprop pero sin login):
// favoritos, vistos recientemente y contactados. Nada de esto sale del navegador.
import { useEffect, useState } from "react";

type Lista = "favoritos" | "vistos" | "contactados";
const CLAVE: Record<Lista, string> = { favoritos: "vidriera-favoritos", vistos: "vidriera-vistos", contactados: "vidriera-contactados" };
const MAX: Record<Lista, number> = { favoritos: 100, vistos: 30, contactados: 60 };
const EVENTO = "vidriera-actividad";

// Si el navegador no deja guardar (modo privado estricto), queda en memoria mientras la página esté abierta.
const memoria: Record<Lista, number[]> = { favoritos: [], vistos: [], contactados: [] };
/** Se pone en true si alguna vez no se pudo guardar: desde ahí, lo que vale es lo de la memoria. */
let sinGuardar = false;
const leer = (l: Lista): number[] => {
  if (sinGuardar) return memoria[l];
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE[l]) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : [];
  } catch { return memoria[l]; }
};
const guardar = (l: Lista, ids: number[]) => {
  if (!sinGuardar) for (const k of Object.keys(memoria) as Lista[]) if (k !== l) memoria[k] = leer(k);
  memoria[l] = ids.slice(0, MAX[l]);
  try { localStorage.setItem(CLAVE[l], JSON.stringify(memoria[l])); } catch { sinGuardar = true; }
  window.dispatchEvent(new Event(EVENTO));
};

export const leerActividad = (l: Lista): number[] => leer(l);

/** Pone el id primero (lo más reciente arriba). */
const alFrente = (l: Lista, id: number) => guardar(l, [id, ...leer(l).filter((x) => x !== id)]);

export const marcarVisto = (id: number) => alFrente("vistos", id);
export const marcarContactado = (id: number) => alFrente("contactados", id);
export const alternarFavorito = (id: number): boolean => {
  const ya = leer("favoritos").includes(id);
  if (ya) guardar("favoritos", leer("favoritos").filter((x) => x !== id));
  else alFrente("favoritos", id);
  return !ya;
};

/** La lista, y se actualiza sola cuando cambia (en cualquier pantalla o pestaña). */
export function useActividad(l: Lista): number[] {
  const [ids, setIds] = useState(() => leer(l));
  useEffect(() => {
    const al = (e: Event) => {
      // De otra pestaña: solo si cambió esta lista.
      if (e instanceof StorageEvent && e.key !== null && e.key !== CLAVE[l]) return;
      setIds(leer(l));
    };
    window.addEventListener(EVENTO, al);
    window.addEventListener("storage", al);
    return () => { window.removeEventListener(EVENTO, al); window.removeEventListener("storage", al); };
  }, [l]);
  return ids;
}
