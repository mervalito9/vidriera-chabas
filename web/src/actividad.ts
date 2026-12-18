// «Actividad» de cada persona, guardada en su celular (sin cuentas, como Argenprop/Zonaprop pero sin login):
// favoritos, vistos recientemente y contactados. Nada de esto sale del navegador.
import { useEffect, useState } from "react";

type Lista = "favoritos" | "vistos" | "contactados";
const CLAVE: Record<Lista, string> = { favoritos: "vidriera-favoritos", vistos: "vidriera-vistos", contactados: "vidriera-contactados" };
const MAX: Record<Lista, number> = { favoritos: 100, vistos: 30, contactados: 60 };
const EVENTO = "vidriera-actividad";

const leer = (l: Lista): number[] => {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE[l]) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : [];
  } catch { return []; }
};
const guardar = (l: Lista, ids: number[]) => {
  try { localStorage.setItem(CLAVE[l], JSON.stringify(ids.slice(0, MAX[l]))); } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new Event(EVENTO));
};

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
    const al = () => setIds(leer(l));
    window.addEventListener(EVENTO, al);
    window.addEventListener("storage", al);
    return () => { window.removeEventListener(EVENTO, al); window.removeEventListener("storage", al); };
  }, [l]);
  return ids;
}
