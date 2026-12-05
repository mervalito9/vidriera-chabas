// Rotación de los primeros avisos de la portada, por turnos de 6 horas (00, 06, 12 y 18, hora argentina).
// - 1.º puesto: entre los aprobados en las últimas 48 h, el que menos veces estuvo primero; si no hay novedades,
//   entre todos con el mismo criterio. No repite al primero del turno anterior si hay otra opción.
// - 2.º puesto: del otro rubro que el primero (vehículo ↔ inmueble), si hay.
// - El resto, del más nuevo al más viejo.
// Es determinista: con los mismos avisos y la misma hora, todos ven el mismo orden y no cambia mientras se navega.

export interface ParaRotar { id: number; rubro: string; publicadoEn: string }

export const TURNO_MS = 6 * 3600_000;
export const NOVEDAD_MS = 48 * 3600_000;
const ARGENTINA_MS = 3 * 3600_000; // UTC−3

export const turnoDe = (ms: number): number => Math.floor((ms - ARGENTINA_MS) / TURNO_MS);
export const inicioTurno = (t: number): number => t * TURNO_MS + ARGENTINA_MS;

const grupo = (rubro: string): string => (rubro === "inmuebles" || rubro === "vacaciones" ? "casa" : "vehiculo");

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
