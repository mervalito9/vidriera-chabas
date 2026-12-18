// ORDEN AL AZAR (lo que usa la portada desde el 07/12/2026, a pedido de Felipe: "que roten más al azar").
// Cada persona, al entrar, recibe su propio orden mezclado; no cambia mientras navega (la semilla dura lo que la visita).
// - Los avisos de las últimas 48 h tienen 3 veces más chance de quedar arriba.
// - El 2.º es del otro tipo que el 1.º (vehículo ↔ inmueble), si hay.
// - Los fijados con ★ desde el panel quedan siempre arriba de todo.

/** Número al azar repetible a partir de una semilla (mulberry32). */
function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mezclar<T extends ParaRotar>(avisos: T[], semilla: number, ahora: number, o: { nuevosPrimero?: boolean } = {}): T[] {
  // Los fijados (★ en el panel) van siempre primero; después, el resto al azar.
  const fijados = avisos.filter((a) => a.destacado);
  let resto = avisos.filter((a) => !a.destacado);
  // Con nuevosPrimero, lo de las últimas 48 h va arriba (lo más nuevo primero), así quien vuelve ve qué cambió.
  const nuevos = o.nuevosPrimero ? resto.filter((a) => ahora - Date.parse(a.publicadoEn) <= NOVEDAD_MS).sort((x, y) => Date.parse(y.publicadoEn) - Date.parse(x.publicadoEn)) : [];
  if (nuevos.length) resto = resto.filter((a) => !nuevos.includes(a));
  return [...(fijados.length ? mezclarSueltos(fijados, semilla, ahora) : []), ...nuevos, ...mezclarSueltos(resto, semilla, ahora)];
}

function mezclarSueltos<T extends ParaRotar>(avisos: T[], semilla: number, ahora: number): T[] {
  const r = azar(semilla);
  // Mezcla con pesos (Efraimidis-Spirakis): cada aviso saca un número; los de más peso tienden a quedar adelante.
  const orden = [...avisos]
    .sort((x, y) => x.id - y.id) // mismo punto de partida siempre, para que la semilla dé siempre el mismo orden
    .map((a) => ({ a, k: Math.pow(r(), 1 / (ahora - Date.parse(a.publicadoEn) <= NOVEDAD_MS ? 3 : 1)) }))
    .sort((x, y) => y.k - x.k)
    .map((x) => x.a);
  if (orden.length > 2 && grupo(orden[0]!.rubro) === grupo(orden[1]!.rubro)) {
    const i = orden.findIndex((a, k) => k > 1 && grupo(a.rubro) !== grupo(orden[0]!.rubro));
    if (i > 1) orden.splice(1, 0, ...orden.splice(i, 1));
  }
  return orden;
}

// Rotación anterior (hasta el 07/12/2026), por turnos de 6 horas (00, 06, 12 y 18, hora argentina). Queda por si se vuelve a usar.
// - 1.º puesto: entre los aprobados en las últimas 48 h, el que menos veces estuvo primero; si no hay novedades,
//   entre todos con el mismo criterio. No repite al primero del turno anterior si hay otra opción.
// - 2.º puesto: del otro rubro que el primero (vehículo ↔ inmueble), si hay.
// - El resto, del más nuevo al más viejo.
// Es determinista: con los mismos avisos y la misma hora, todos ven el mismo orden y no cambia mientras se navega.

export interface ParaRotar { id: number; rubro: string; publicadoEn: string; destacado?: boolean }

export const TURNO_MS = 6 * 3600_000;
export const NOVEDAD_MS = 48 * 3600_000;
const ARGENTINA_MS = 3 * 3600_000; // UTC−3

export const turnoDe = (ms: number): number => Math.floor((ms - ARGENTINA_MS) / TURNO_MS);
export const inicioTurno = (t: number): number => t * TURNO_MS + ARGENTINA_MS;

const grupo = (rubro: string): string => (rubro === "inmuebles" || rubro === "vacaciones" ? "casa" : rubro === "usados" ? "cosa" : "vehiculo");

export function rotar<T extends ParaRotar>(avisos: T[], ahora: number, maxTurnos = 120): T[] {
  const porFecha = [...avisos].sort((x, y) => Date.parse(y.publicadoEn) - Date.parse(x.publicadoEn) || y.id - x.id);
  if (porFecha.length < 2) return porFecha;
  const fin = turnoDe(ahora);
  const masViejo = Math.min(...porFecha.map((a) => turnoDe(Date.parse(a.publicadoEn))));
  const veces = new Map<number, number>();
  const veces2 = new Map<number, number>();
  let prev: number | null = null;
  let arriba: [T | null, T | null] = [null, null];
  for (let t = Math.max(masViejo, fin - maxTurnos); t <= fin; t++) {
    const desde = inicioTurno(t);
    // Los que ya estaban aprobados al empezar el turno (así el orden no cambia en medio de un turno).
    const pool = porFecha.filter((a) => Date.parse(a.publicadoEn) <= desde);
    if (!pool.length) continue;
    const v = (a: T) => veces.get(a.id) ?? 0;
    const novedades = pool.filter((a) => desde - Date.parse(a.publicadoEn) <= NOVEDAD_MS);
    let cand = novedades.length ? novedades : pool;
    if (prev !== null && cand.length > 1) cand = cand.filter((a) => a.id !== prev);
    else if (prev !== null && cand.length === 1 && cand[0]!.id === prev && pool.length > 1) cand = pool.filter((a) => a.id !== prev);
    const min = Math.min(...cand.map(v));
    const p1 = cand.find((a) => v(a) === min)!; // pool viene del más nuevo al más viejo: gana el más reciente
    const otros = pool.filter((a) => a.id !== p1.id && grupo(a.rubro) !== grupo(p1.rubro));
    let p2: T | null = null;
    if (otros.length) {
      const nov2 = otros.filter((a) => desde - Date.parse(a.publicadoEn) <= NOVEDAD_MS);
      const c2 = nov2.length ? nov2 : otros;
      const m2 = Math.min(...c2.map((a) => veces2.get(a.id) ?? 0));
      p2 = c2.find((a) => (veces2.get(a.id) ?? 0) === m2)!;
      veces2.set(p2.id, m2 + 1);
    }
    if (pool.length > 1) veces.set(p1.id, min + 1); // si no había con quién turnarse, no cuenta
    prev = p1.id;
    arriba = [p1, p2];
  }
  const [p1, p2] = arriba;
  if (!p1) return porFecha;
  const fijos = [p1, ...(p2 ? [p2] : [])];
  return [...fijos, ...porFecha.filter((a) => !fijos.includes(a))];
}
