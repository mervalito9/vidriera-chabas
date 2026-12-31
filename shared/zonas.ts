// Zona Chabás y zona Rosario: de dónde es cada aviso y quién lo ve. Es un filtro para ordenar las listas, no un muro:
// el aviso se abre siempre con su link.
import { slug } from "./texto.ts";

export type ZonaId = "chabas" | "rosario";
/** `zona` = lo ve la gente de su zona; `todas` = sale también en la lista de la otra. */
export type Alcance = "zona" | "todas";

/** Los pueblos de la zona Rosario. Todos los demás (los de PUEBLOS y «Otro») son zona Chabás. */
export const PUEBLOS_ROSARIO: readonly string[] = ["Rosario", "Funes", "Roldán", "Pérez", "Granadero Baigorria", "Villa Gobernador Gálvez"];
export const ZONAS: Readonly<Record<ZonaId, { nombre: string; soy: string }>> = {
  chabas: { nombre: "Chabás y la zona", soy: "Soy de la zona de Chabás." },
  rosario: { nombre: "Rosario", soy: "Soy de Rosario." },
};
/** Con menos avisos publicados de Rosario, la barra no la ofrece (el link ?zona=rosario anda igual). */
export const MINIMO_ROSARIO = 8;

const DE_ROSARIO = new Set(PUEBLOS_ROSARIO.map(slug));
export const esZona = (x: unknown): x is ZonaId => x === "chabas" || x === "rosario";
export const zonaDePueblo = (pueblo: string): ZonaId => (DE_ROSARIO.has(slug(pueblo)) ? "rosario" : "chabas");

interface ConZona { pueblo: string; rubro: string; alcance?: string }
/** ¿Sale en las listas de esa zona? Vacaciones sale en las dos. */
export const seVeEn = (a: ConZona, zona: ZonaId): boolean => a.rubro === "vacaciones" || a.alcance === "todas" || zonaDePueblo(a.pueblo) === zona;
/** Los de la zona primero, sin cambiar el orden que traían. */
export const propiosPrimero = <T extends { pueblo: string }>(l: T[], zona: ZonaId): T[] => {
  const otros = l.filter((a) => zonaDePueblo(a.pueblo) !== zona);
  return otros.length ? [...l.filter((a) => zonaDePueblo(a.pueblo) === zona), ...otros] : l;
};
