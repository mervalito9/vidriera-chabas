// Lo que comparten el bot y los avisos de novedades: un Telegram, una memoria y una cola de salida por servidor.
import { join } from "node:path";
import { abrirBase, type BaseBot } from "./base.ts";
import { conCola, crearSalida, type Salida } from "./salida.ts";
import { crearTelegram, type TelegramApi } from "./telegram.ts";

export interface Motor {
  token: string;
  /** IDs de Telegram de Felipe. */
  destinos: number[];
  base: BaseBot;
  salida: Salida;
  /** Manda por la cola: no falla ni se pierde. */
  tg: TelegramApi;
}

/** Saca el token aunque la variable traiga texto de más (por ejemplo, si se pegó "TELEGRAM_BOT_TOKEN=..." con otras líneas). */
export function tokenDe(valor: string): string {
  return /\d{6,}:[A-Za-z0-9_-]{30,}/.exec(valor)?.[0] ?? "";
}

export const dirBot = (): string => join(process.env.DATA_DIR ?? join(process.cwd(), "datos"), "bot");

let unico: Motor | null | undefined;
/** null si falta el token, no hay a quién escribirle o son las pruebas. */
export function motor(): Motor | null {
  if (unico !== undefined) return unico;
  const token = tokenDe(process.env.TELEGRAM_BOT_TOKEN ?? "");
  const destinos = [...new Set((process.env.TELEGRAM_USER_ID ?? "").split(",").map((x) => Number(x.trim())).filter((n) => Number.isSafeInteger(n) && n > 0))];
  if (!token || !destinos.length || process.env.NODE_ENV === "test") return (unico = null);
  const directo = crearTelegram(token);
  const base = abrirBase(dirBot());
  const salida = crearSalida(base, directo);
  void salida.despachar(); // lo que quedó sin mandar antes de un reinicio
  return (unico = { token, destinos, base, salida, tg: conCola(directo, salida) });
}
