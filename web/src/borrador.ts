// Borrador del aviso que se está cargando, guardado solo en este celular: si se recarga, se vuelve atrás o se corta
// la luz, se sigue donde estaba. Los textos van a localStorage y las fotos a IndexedDB (pesan demasiado para lo otro).
// Se borra al enviar, al tocar «Empezar de cero» y solo después de 7 días.
import type { ValoresForm } from "./components/form/valores.ts";

const CLAVE = "vidriera-borrador";
const PASO = "vidriera-borrador-paso";
const DIAS = 7;

const base = (): Promise<IDBDatabase> => new Promise((ok, mal) => {
  const p = indexedDB.open("vidriera", 1);
  p.onupgradeneeded = () => p.result.createObjectStore("borrador");
  p.onsuccess = () => ok(p.result);
  p.onerror = () => mal(p.error);
});
async function conFotos<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  try {
    const db = await base();
    return await new Promise<T>((ok, mal) => {
      const r = f(db.transaction("borrador", modo).objectStore("borrador"));
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    }).finally(() => db.close());
  } catch { return null; } // sin almacenamiento: queda sin borrador de fotos
}

/** ¿Escribió algo que valga la pena guardar? */
export const tieneAlgo = (v: ValoresForm): boolean => !!(v.titulo.trim() || v.precio || v.descripcion.trim() || v.nombre.trim() || v.telefono.trim() || v.fotos.length || v.datos.trim());

export function guardarTexto(v: ValoresForm): void {
  try { localStorage.setItem(CLAVE, JSON.stringify({ hora: Date.now(), v: { ...v, fotos: [] }})); } catch { /* sin almacenamiento */ }
}
export const guardarFotosBorrador = (fotos: string[]): void => { void conFotos("readwrite", (s) => s.put(fotos, "fotos")); };

export function leerTexto(): ValoresForm | null {
  try {
    const b = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as { hora: number; v: ValoresForm } | null;
    if (!b?.v || typeof b.v.titulo !== "string") return null;
    if (Date.now() - b.hora > DIAS * 864e5) { borrarBorrador(); return null; }
    return { ...b.v, fotos: [] };
  } catch { return null; }
}
export async function leerFotosBorrador(): Promise<string[]> {
  const f = await conFotos<unknown>("readonly", (s) => s.get("fotos"));
  return Array.isArray(f) ? f.filter((x): x is string => typeof x === "string" && x.startsWith("data:image/")) : [];
}
/** Formulario por pasos: en cuál estaba. */
export function guardarPaso(n: number): void { try { localStorage.setItem(PASO, String(n)); } catch { /* sin almacenamiento */ } }
export function leerPaso(): number { try { return Number(localStorage.getItem(PASO)) || 0; } catch { return 0; } }
export function borrarBorrador(): void {
  try { localStorage.removeItem(CLAVE); localStorage.removeItem(PASO); } catch { /* sin almacenamiento */ }
  void conFotos("readwrite", (s) => s.delete("fotos"));
}
