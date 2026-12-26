// Informe semanal por Telegram: los lunes a las 9 el bot le manda a Felipe cómo anduvo la semana en 4 o 5 puntos
// de una oración (los mismos que ve en el panel, en «Lo que veo»). También se pide cuando quiera con /informe.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { observaciones } from "../shared/observaciones.ts";
import type { ResumenEstadisticas } from "../shared/tipos.ts";

/** Día de la semana (0 = domingo), hora y fecha en Argentina. */
export const horaAR = (d: Date): { dia: number; hora: number; fecha: string } => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Argentina/Buenos_Aires", weekday: "short", hour: "numeric", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { dia: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday ?? ""), hora: Number(p.hour) % 24, fecha: `${p.year}-${p.month}-${p.day}` };
};

/** ¿Toca mandar el informe? Los lunes desde las 9 (hora argentina), una sola vez por lunes. */
export function tocaInforme(ahora: Date, ultimoEnviado: string): boolean {
  const a = horaAR(ahora);
  return a.dia === 1 && a.hora >= 9 && ultimoEnviado !== a.fecha;
}

/** El texto del informe: título y los puntos de la semana. */
export function armarInforme(semana: ResumenEstadisticas): string {
  const puntos = observaciones(semana);
  return `📊 Tu semana en Vidriera\n\n${puntos.length ? puntos.map((x) => `• ${x}`).join("\n") : "Todavía no hay visitas medidas en la semana."}`;
}

/** Cada 15 minutos se fija si es lunes a la mañana. `enviar` recibe la fecha: con ella la cola no lo manda dos veces. */
export function iniciarInformeSemanal(o: { archivo: string; enviar: (texto: string, fecha: string) => void; resumen: () => ResumenEstadisticas }): void {
  const revisar = () => {
    try {
      const ultimo = existsSync(o.archivo) ? readFileSync(o.archivo, "utf8").trim() : "";
      const ahora = new Date();
      if (!tocaInforme(ahora, ultimo)) return;
      const { fecha } = horaAR(ahora);
      o.enviar(armarInforme(o.resumen()), fecha); // queda en la cola de salida: si Telegram está caído, sale después
      writeFileSync(o.archivo, fecha);
    } catch (err) {
      console.error(new Date().toISOString(), "informe semanal:", err instanceof Error ? err.message : "error");
    }
  };
  setTimeout(revisar, 60_000).unref();
  setInterval(revisar, 15 * 60_000).unref();
}
