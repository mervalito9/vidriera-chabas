// Recibe los mensajes de Telegram (long polling): el servidor pregunta «¿hay algo nuevo?» y Telegram tarda hasta
// 25 segundos en decir que no. Que una de esas esperas se corte es normal: se vuelve a preguntar y Telegram entrega lo
// mismo, porque un mensaje solo se da por recibido cuando se pide el siguiente. Por eso un corte suelto no se anota.
import type { BaseBot } from "./base.ts";
import { claseDe, ErrorTelegram, type TelegramApi, type UpdateTelegram } from "./telegram.ts";

const MIN = 60_000;
const textoDe = (err: unknown): string => (err instanceof Error ? err.message : "error");
const minutos = (ms: number): string => (ms < 2 * MIN ? `${Math.max(1, Math.round(ms / 1000))} s` : ms < 120 * MIN ? `${Math.round(ms / MIN)} min` : `${Math.round(ms / (60 * MIN))} h`);

/** Cuánto esperar antes de probar de nuevo: 1 s, 2 s, 4 s… hasta `tope`, con un poco de azar para no ir en fila. */
export function esperaTras(fallas: number, err: unknown, tope = 30_000, azar = Math.random()): number {
  if (err instanceof ErrorTelegram && err.esperarMs) return err.esperarMs + 500;
  const clase = claseDe(err);
  if (clase === "clave") return 5 * MIN; // el token no sirve: preguntar seguido no lo arregla
  const base = clase === "conflicto" ? 5000 : 1000;
  return Math.round(Math.min(tope, base * 2 ** Math.min(fallas - 1, 10)) * (0.8 + azar * 0.4));
}

/**
 * Decide qué cortes van a los registros: los que duran 3 minutos o más (al empezar, cada hora, y al volver) y los que no se
 * arreglan solos. Los cortos se cuentan y salen en un solo renglón por día.
 */
export function crearVigia(que: string, o: { ahora?: () => number; anotar?: (texto: string, grave: boolean) => void; umbral?: number } = {}) {
  const ahora = o.ahora ?? Date.now;
  const umbral = o.umbral ?? 3 * MIN;
  const anotar = o.anotar ?? ((t, grave) => (grave ? console.error : console.log)(new Date().toISOString(), t));
  let desde = 0, ultimoAviso = 0;
  let dia = ahora(), cortos = 0, largo = 0;
  function cierreDelDia(): void {
    if (ahora() - dia < 24 * 60 * MIN) return;
    if (cortos) anotar(`bot: ${cortos} cortes cortos con Telegram al ${que} en el último día (el más largo, ${minutos(largo)}). Es normal, no se perdió nada.`, false);
    dia = ahora(); cortos = 0; largo = 0;
  }
  return {
    mal(err: unknown): void {
      const t = ahora();
      desde ||= t;
      const grave = claseDe(err) === "clave";
      if ((grave || t - desde >= umbral) && (!ultimoAviso || t - ultimoAviso >= 60 * MIN)) {
        ultimoAviso = t;
        anotar(`bot: ${que} no anda${t > desde ? ` hace ${minutos(t - desde)}` : ""}. ${textoDe(err)}${claseDe(err) === "conflicto" ? ": hay otra copia usando el mismo bot" : ""}. Sigo probando.`, true);
      }
      cierreDelDia();
    },
    bien(): void {
      if (desde) {
        const duro = ahora() - desde;
        if (ultimoAviso) anotar(`bot: ${que} anda de nuevo (estuvo cortado ${minutos(duro)}).`, false);
        else { cortos++; largo = Math.max(largo, duro); }
        desde = 0; ultimoAviso = 0;
      }
      cierreDelDia();
    },
    /** ¿Está cortado ahora? */
    cortado: () => desde > 0,
  };
}
export type Vigia = ReturnType<typeof crearVigia>;

export function crearReceptor(o: {
  tg: Pick<TelegramApi, "getUpdates">;
  base: BaseBot;
  /** Identifica a esta copia del servidor. */
  dueno: string;
  manejar: (u: UpdateTelegram) => Promise<void>;
  /** Si un mensaje no se pudo atender: para pedirle a Felipe que lo mande de nuevo. */
  alFallar?: (u: UpdateTelegram) => void;
  /** Esta copia empieza a atender (al arrancar, o cuando la otra se apagó). */
  alTomar?: () => void;
  /** Otra copia tomó el turno: no tocar más nada. */
  alSoltar?: () => void;
  /** Volvió la conexión después de un corte. */
  alVolver?: () => void;
  vigia?: Vigia;
  segundos?: number;
  dormir?: (ms: number) => Promise<void>;
}) {
  const vigia = o.vigia ?? crearVigia("recibir");
  const dormir = o.dormir ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  let offset = 0, fallas = 0, parado = false, mio = false;

  function turno(): boolean {
    let ok = false;
    try { ok = o.base.tomarTurno(o.dueno); } catch (err) { console.error(new Date().toISOString(), "bot: no pude tomar el turno:", textoDe(err)); }
    if (ok && !mio) { mio = true; offset = 0; o.alTomar?.(); }
    if (!ok && mio) { mio = false; o.alSoltar?.(); }
    return ok;
  }

  /** Una vuelta: pide mensajes y los atiende. Devuelve cuánto esperar antes de la próxima. */
  async function vuelta(): Promise<number> {
    if (!turno()) return 3000;
    let nuevos: UpdateTelegram[];
    try {
      nuevos = await o.tg.getUpdates(offset, o.segundos ?? 25);
    } catch (err) {
      vigia.mal(err);
      return esperaTras(++fallas, err);
    }
    vigia.bien();
    if (fallas) { fallas = 0; o.alVolver?.(); }
    if (!turno()) return 3000; // mientras esperaba, el turno pasó a otra copia: esa los va a recibir
    for (const u of nuevos) {
      if (parado) return 0;
      if (o.base.empezar(u.update_id)) {
        try {
          await o.manejar(u);
        } catch (err) {
          console.error(new Date().toISOString(), "bot: error con un mensaje:", textoDe(err));
          try { o.alFallar?.(u); } catch { /* ya quedó anotado */ }
        }
        o.base.terminar(u.update_id);
      }
      offset = u.update_id + 1;
    }
    // Si contestó «nada nuevo», lo anterior ya quedó confirmado y se vuelve a pedir sin número. Telegram puede empezar a
    // numerar de nuevo tras una semana sin mensajes: con un número viejo más alto, los nuevos se descartarían sin verlos.
    if (!nuevos.length) offset = 0;
    return 0;
  }

  return {
    vuelta,
    async iniciar(): Promise<void> {
      const renovar = setInterval(() => { if (mio) turno(); }, 10_000);
      renovar.unref();
      while (!parado) {
        let espera = 1000;
        try { espera = await vuelta(); } catch (err) { console.error(new Date().toISOString(), "bot:", textoDe(err)); }
        if (espera && !parado) await dormir(espera);
      }
      clearInterval(renovar);
    },
    parar(): void {
      parado = true;
      if (mio) try { o.base.soltarTurno(o.dueno); } catch { /* se vence solo */ }
      mio = false;
    },
  };
}
