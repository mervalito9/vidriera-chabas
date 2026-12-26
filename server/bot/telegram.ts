// Cliente mínimo de la API de Telegram, sin dependencias (usa el fetch de Node).
// El token vive solo en una variable de entorno y nunca se escribe en los registros.

export interface FotoTelegram {
  file_id: string;
  file_size?: number;
  width: number;
  height: number;
}

export interface MensajeTelegram {
  message_id: number;
  from?: { id: number; is_bot?: boolean };
  chat: { id: number; type: string };
  text?: string;
  reply_to_message?: MensajeTelegram;
  reply_markup?: { inline_keyboard: { callback_data?: string }[][] };
  caption?: string;
  /** Reenviado: lo escribió otra persona, no Felipe. */
  forward_origin?: unknown;
  forward_date?: number;
  photo?: FotoTelegram[];
  document?: { file_id: string; mime_type?: string; file_size?: number };
  /** Nota de voz (OGG/Opus) o archivo de audio. */
  voice?: { file_id: string; duration?: number; mime_type?: string; file_size?: number };
  audio?: { file_id: string; duration?: number; mime_type?: string; file_size?: number };
}

/** Un botón debajo del mensaje. El dato vuelve tal cual cuando Felipe lo toca (Telegram admite hasta 64 bytes). */
export interface Boton { text: string; callback_data: string }

export interface UpdateTelegram {
  update_id: number;
  message?: MensajeTelegram;
  callback_query?: { id: string; from: { id: number }; data?: string; message?: MensajeTelegram };
}

export interface TelegramApi {
  /** Pide mensajes nuevos y espera hasta `segundos` si no hay (long polling). */
  getUpdates(offset: number, segundos: number): Promise<UpdateTelegram[]>;
  sendMessage(chatId: number, texto: string, botones?: Boton[][]): Promise<void>;
  responderBoton?(id: string, texto: string): Promise<void>;
  /** Saca los botones de un mensaje que ya se resolvió. */
  quitarBotones?(chatId: number, mensajeId: number): Promise<void>;
  /** Manda hasta 10 fotos juntas. */
  mandarFotos?(chatId: number, fotos: { nombre: string; datos: Buffer }[], pie: string): Promise<void>;
  /** Muestra «escribiendo…» unos segundos (opcional). */
  escribiendo?(chatId: number): Promise<void>;
  /** Baja un archivo de Telegram. Falla si pesa más de `maxBytes`. */
  descargar(fileId: string, maxBytes: number): Promise<Buffer>;
}

export const MAX_TEXTO = 4000; // Telegram acepta hasta 4096 caracteres por mensaje

/**
 * Qué clase de falla fue, para decidir qué hacer: `red` y `servidor` se reintentan solas; `limite` dice cuánto esperar;
 * `conflicto` es otra copia del bot leyendo los mismos mensajes; `clave` y `pedido` no se arreglan reintentando.
 */
export type ClaseError = "red" | "servidor" | "limite" | "conflicto" | "clave" | "pedido";
export class ErrorTelegram extends Error {
  clase: ClaseError;
  /** Lo que pidió esperar Telegram (429). */
  esperarMs: number;
  constructor(mensaje: string, clase: ClaseError, esperarMs = 0) {
    super(mensaje);
    this.clase = clase;
    this.esperarMs = esperarMs;
  }
}
export const claseDe = (err: unknown): ClaseError => (err instanceof ErrorTelegram ? err.clase : "red");
const claseDeEstado = (n: number): ClaseError => (n === 429 ? "limite" : n === 409 ? "conflicto" : n === 401 || n === 403 || n === 404 ? "clave" : n >= 500 ? "servidor" : "pedido");

const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function crearTelegram(token: string, f: typeof fetch = fetch, servidor = process.env.TELEGRAM_BASE_URL || "https://api.telegram.org"): TelegramApi {
  const base = `${servidor}/bot${token}`;

  /** Los errores nombran el método y el motivo, nunca la URL: la URL lleva el token. */
  function sinRespuesta(que: string, err: unknown): ErrorTelegram {
    const e = err as { name?: string; code?: unknown; cause?: { code?: unknown } } | null;
    const codigo = String(e?.cause?.code ?? e?.code ?? "");
    const motivo = e?.name === "TimeoutError" ? "pasó el tiempo de espera" : /^[A-Z_]{3,40}$/.test(codigo) ? codigo : "se cortó la conexión";
    return new ErrorTelegram(`Telegram ${que}: no hubo respuesta (${motivo})`, "red");
  }

  async function llamar<T>(metodo: string, cuerpo: Record<string, unknown> | FormData, esperaMs = 15_000): Promise<T> {
    let r: Response;
    let texto: string;
    try {
      r = await f(`${base}/${metodo}`, {
        method: "POST",
        ...(cuerpo instanceof FormData ? { body: cuerpo } : { headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }),
        signal: AbortSignal.timeout(esperaMs),
      });
      texto = await r.text(); // también se puede cortar a mitad de la respuesta
    } catch (err) {
      throw sinRespuesta(metodo, err);
    }
    let j: { ok?: boolean; result?: T; description?: string; parameters?: { retry_after?: number } } | null = null;
    try { j = JSON.parse(texto); } catch { /* un 502 trae una página, no JSON */ }
    if (!r.ok) {
      const webhook = r.status === 409 && /webhook/i.test(j?.description ?? "") ? " (el bot tiene un webhook puesto: hay que sacarlo)" : "";
      throw new ErrorTelegram(`Telegram ${metodo}: error ${r.status}${webhook}`, webhook ? "clave" : claseDeEstado(r.status), Math.max(0, Number(j?.parameters?.retry_after) || 0) * 1000);
    }
    if (!j?.ok || j.result === undefined) throw new ErrorTelegram(`Telegram ${metodo}: respuesta inválida`, "servidor");
    return j.result;
  }

  /** Para lo que hay que tener sí o sí (bajar una foto): tres intentos si la falla es pasajera. */
  async function insistir<T>(hacer: () => Promise<T>): Promise<T> {
    for (let i = 1; ; i++) {
      try {
        return await hacer();
      } catch (err) {
        if (i >= 3 || !(err instanceof ErrorTelegram) || err.clase === "clave" || err.clase === "pedido") throw err;
        await dormir(Math.min(err.esperarMs || 500 * i * i, 10_000));
      }
    }
  }

  return {
    // Telegram contesta a los `segundos` aunque no haya nada. El margen es corto: si la conexión murió callada,
    // cada segundo de más es un mensaje de Felipe que espera.
    getUpdates: (offset, segundos) => llamar<UpdateTelegram[]>("getUpdates", { ...(offset > 0 ? { offset } : {}), timeout: segundos, allowed_updates: ["message", "callback_query"] }, (segundos + 10) * 1000),

    async escribiendo(chatId) {
      await llamar("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
    },
    async responderBoton(id, texto) {
      await llamar("answerCallbackQuery", { callback_query_id: id, text: texto.slice(0, 190) });
    },
    async quitarBotones(chatId, mensajeId) {
      await llamar("editMessageReplyMarkup", { chat_id: chatId, message_id: mensajeId });
    },
    async sendMessage(chatId, texto, botones) {
      const partes = partirTexto(texto);
      for (const [i, parte] of partes.entries()) {
        await llamar("sendMessage", { chat_id: chatId, text: parte, disable_web_page_preview: true,
          reply_markup: botones?.length && i === partes.length - 1 ? { inline_keyboard: botones } : undefined });
      }
    },
    async mandarFotos(chatId, fotos, pie) {
      const lista = fotos.slice(0, 10);
      const armar = (): FormData => {
        const d = new FormData();
        d.set("chat_id", String(chatId));
        lista.forEach((x, i) => d.set(lista.length === 1 ? "photo" : `f${i}`, new Blob([new Uint8Array(x.datos)]), x.nombre));
        if (lista.length === 1) d.set("caption", pie);
        else d.set("media", JSON.stringify(lista.map((_, i) => ({ type: "photo", media: `attach://f${i}`, ...(i ? {} : { caption: pie }) }))));
        return d;
      };
      if (lista.length) await llamar(lista.length === 1 ? "sendPhoto" : "sendMediaGroup", armar(), 40_000);
    },

    descargar: (fileId, maxBytes) => insistir(async () => {
      const info = await llamar<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
      if (!info.file_path) throw new Error("Telegram getFile: sin ruta");
      if (info.file_size !== undefined && info.file_size > maxBytes) throw new Error("archivo demasiado pesado");
      let b: Buffer;
      try {
        const r = await f(`${servidor}/file/bot${token}/${info.file_path}`, { signal: AbortSignal.timeout(30_000) });
        if (!r.ok) throw new ErrorTelegram(`Telegram descarga: error ${r.status}`, claseDeEstado(r.status));
        b = Buffer.from(await r.arrayBuffer());
      } catch (err) {
        throw err instanceof ErrorTelegram ? err : sinRespuesta("descarga", err);
      }
      if (b.length > maxBytes) throw new Error("archivo demasiado pesado");
      return b;
    }),
  };
}

/** Corta un texto largo en mensajes que Telegram acepta, de ser posible entre renglones. */
export function partirTexto(texto: string): string[] {
  const partes: string[] = [];
  let resto = texto;
  while (resto.length > MAX_TEXTO) {
    const corte = resto.lastIndexOf("\n", MAX_TEXTO);
    const hasta = corte > MAX_TEXTO / 2 ? corte : MAX_TEXTO;
    partes.push(resto.slice(0, hasta));
    resto = resto.slice(hasta).replace(/^\n/, "");
  }
  return [...partes, resto];
}
