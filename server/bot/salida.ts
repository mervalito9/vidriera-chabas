// Cola de salida: todo lo que el bot le manda a Felipe se guarda en disco primero y se borra cuando Telegram confirma.
// Si Telegram está caído o el servidor se reinicia, sale después, en el mismo orden.
// Único caso en que algo puede llegar dos veces: Telegram lo recibió pero se cortó su respuesta. Se prefiere eso a perderlo.
import type { BaseBot } from "./base.ts";
import { crearVigia, esperaTras, type Vigia } from "./recibir.ts";
import { claseDe, ErrorTelegram, partirTexto, type Boton, type TelegramApi } from "./telegram.ts";

const TOPE_ESPERA = 5 * 60_000;
/** Después de esto ya no sirve: lo que siga pendiente sale en el resumen del día. */
const VENCE = 3 * 86_400_000;
const TARDE = 10 * 60_000;
/** Si el servidor muere mientras manda, otro puede retomar ese mensaje pasado este tiempo. */
const TOMADO = 60_000;

interface Fila { id: number; chat: number; texto: string; botones: string; creado: number; intentos: number }

const cuando = (t: number): string => new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(t));

export function crearSalida(base: BaseBot, tg: Pick<TelegramApi, "sendMessage">, vigia: Vigia = crearVigia("mandar")) {
  const { db, ahora } = base;
  let trabajando: Promise<void> | null = null;
  let reloj: ReturnType<typeof setTimeout> | null = null;
  let pausaHasta = 0;

  /** Guarda un mensaje para mandar. Con `clave`, el mismo no se manda dos veces (ej. el informe de un lunes). */
  function encolar(chat: number, texto: string, botones?: Boton[][], clave?: string): boolean {
    if (clave && db.prepare("SELECT 1 FROM salida WHERE clave = ?").get(clave)) return false;
    const poner = db.prepare("INSERT OR IGNORE INTO salida (chat, texto, botones, clave, creado) VALUES (?, ?, ?, ?, ?)");
    const partes = partirTexto(texto);
    let puestos = 0;
    db.exec("BEGIN IMMEDIATE");
    try {
      partes.forEach((p, i) => { puestos += Number(poner.run(chat, p, botones?.length && i === partes.length - 1 ? JSON.stringify(botones) : "", clave ? clave + (i ? `:${i}` : "") : null, ahora()).changes); });
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    void despachar();
    return puestos > 0;
  }

  /** El primero de cada chat que ya se puede mandar: si uno espera, los que siguen también (para que lleguen en orden). */
  const proxima = (): Fila | undefined => db.prepare(`SELECT id, chat, texto, botones, creado, intentos FROM salida s WHERE estado = 'espera' AND proximo <= ? AND tomado <= ?
    AND NOT EXISTS (SELECT 1 FROM salida a WHERE a.estado = 'espera' AND a.chat = s.chat AND a.id < s.id) ORDER BY id LIMIT 1`).get(ahora(), ahora()) as Fila | undefined;

  async function mandar(f: Fila): Promise<void> {
    const terminar = (estado: "mandado" | "fallo") => db.prepare("UPDATE salida SET estado = ?, texto = '', botones = '' WHERE id = ?").run(estado, f.id);
    if (ahora() - f.creado > VENCE) {
      console.error(ahoraTexto(), `bot: un mensaje del ${cuando(f.creado)} no salió en 3 días, lo dejo.`);
      return void terminar("fallo");
    }
    const texto = f.intentos && ahora() - f.creado > TARDE ? `⏱ Esto es del ${cuando(f.creado)}: sale tarde porque Telegram estuvo cortado.\n\n${f.texto}` : f.texto;
    const botones = f.botones ? (JSON.parse(f.botones) as Boton[][]) : undefined;
    try {
      try {
        await tg.sendMessage(f.chat, texto, botones);
      } catch (err) {
        if (!botones || claseDe(err) !== "pedido") throw err;
        await tg.sendMessage(f.chat, texto); // si el problema son los botones, que al menos llegue el texto
      }
      terminar("mandado");
      vigia.bien();
    } catch (err) {
      if (claseDe(err) === "pedido") {
        console.error(ahoraTexto(), "bot: Telegram no acepta un mensaje, lo dejo:", err instanceof Error ? err.message : "error");
        return void terminar("fallo");
      }
      vigia.mal(err);
      const espera = esperaTras(f.intentos + 1, err, TOPE_ESPERA);
      if (err instanceof ErrorTelegram && err.clase === "limite") pausaHasta = ahora() + espera;
      db.prepare("UPDATE salida SET intentos = intentos + 1, proximo = ?, tomado = 0 WHERE id = ?").run(ahora() + espera, f.id);
    }
  }

  async function ronda(): Promise<void> {
    while (ahora() >= pausaHasta) {
      const f = proxima();
      if (!f) return;
      // Se marca antes de mandar: si hay dos copias del servidor, lo manda una sola.
      if (!db.prepare("UPDATE salida SET tomado = ? WHERE id = ? AND estado = 'espera' AND tomado <= ?").run(ahora() + TOMADO, f.id, ahora()).changes) continue;
      await mandar(f);
    }
  }

  function programar(): void {
    if (reloj) clearTimeout(reloj);
    const f = db.prepare("SELECT MIN(MAX(proximo, tomado)) AS t FROM salida WHERE estado = 'espera'").get() as { t: number | null };
    if (f.t === null) return;
    reloj = setTimeout(() => void despachar(), Math.min(60_000, Math.max(200, Math.max(Number(f.t), pausaHasta) - ahora())));
    reloj.unref();
  }

  /** Manda todo lo que se pueda mandar ahora. */
  function despachar(): Promise<void> {
    trabajando ??= Promise.resolve().then(ronda)
      .catch((err: unknown) => console.error(ahoraTexto(), "bot: cola de salida:", err instanceof Error ? err.message : "error"))
      .finally(() => {
        trabajando = null;
        try { programar(); } catch { /* se retoma con el próximo mensaje */ }
      });
    return trabajando;
  }

  return {
    encolar,
    despachar,
    /** Volvió la conexión: lo que esperaba sale ya. */
    apurar(): Promise<void> {
      db.prepare("UPDATE salida SET proximo = 0 WHERE estado = 'espera'").run();
      return despachar();
    },
    enEspera: (): number => Number((db.prepare("SELECT COUNT(*) AS n FROM salida WHERE estado = 'espera'").get() as { n: number }).n),
  };
}
const ahoraTexto = (): string => new Date().toISOString();
export type Salida = ReturnType<typeof crearSalida>;

/** El mismo Telegram, pero lo que se manda pasa por la cola: quien lo usa no tiene que ocuparse de las fallas. */
export function conCola(tg: TelegramApi, salida: Salida): TelegramApi {
  return {
    ...tg,
    sendMessage: async (chat, texto, botones) => {
      try { salida.encolar(chat, texto, botones); } catch (err) {
        console.error(ahoraTexto(), "bot: no pude guardar un mensaje en la cola, lo mando directo:", err instanceof Error ? err.message : "error");
        await tg.sendMessage(chat, texto, botones);
      }
    },
  };
}
