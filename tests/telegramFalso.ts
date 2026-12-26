// Un Telegram de mentira, en esta misma máquina: guarda los mensajes hasta que se confirman (como el de verdad), los
// repite si no se confirmaron, corta a quien lee dos veces a la vez (409) y falla cuando la prueba se lo pide.
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type Falla = "corte" | "502" | "429" | "409" | "colgado" | "corte-despues" | "400-botones" | "401";
export interface Mandado { metodo: string; chat: number; texto: string; botones?: { text: string; callback_data: string }[][] }

export async function telegramFalso(puerto = 0) {
  let cola: { update_id: number; [k: string]: unknown }[] = [];
  let siguiente = 100;
  const mandados: Mandado[] = [];
  const pedidos: { metodo: string; offset?: number }[] = [];
  /** Fallas que vienen, por método: se gastan de a una. */
  const fallas: Record<string, Falla[]> = {};
  let caido = false;
  let esperando: { res: ServerResponse; ver: () => boolean; reloj: NodeJS.Timeout } | null = null;

  const json = (res: ServerResponse, estado: number, x: unknown) => { res.writeHead(estado, { "content-type": "application/json" }); res.end(JSON.stringify(x)); };
  const servidor = createServer((req, res) => {
    const trozos: Buffer[] = [];
    req.on("error", () => {});
    req.on("data", (t: Buffer) => trozos.push(t));
    req.on("end", () => {
      const metodo = (req.url ?? "").split("/").pop() ?? "";
      if (caido) return void req.socket.destroy();
      if (req.url?.startsWith("/file/")) { res.writeHead(200); return void res.end(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6])); }
      const crudo = Buffer.concat(trozos);
      const c = (/json/.test(req.headers["content-type"] ?? "") ? JSON.parse(crudo.toString() || "{}") : { chat_id: 0, text: `multipart ${(crudo.toString("latin1").match(/filename=/g) ?? []).length} fotos` }) as Record<string, unknown>;
      pedidos.push({ metodo, offset: c.offset as number | undefined });
      const falla = fallas[metodo]?.shift();
      if (falla === "corte") return void req.socket.destroy();
      if (falla === "502") { res.writeHead(502, { "content-type": "text/html" }); return void res.end("<html>Bad Gateway</html>"); }
      if (falla === "429") return json(res, 429, { ok: false, error_code: 429, description: "Too Many Requests", parameters: { retry_after: 1 } });
      if (falla === "409") return json(res, 409, { ok: false, error_code: 409, description: "Conflict: terminated by other getUpdates request" });
      if (falla === "401") return json(res, 401, { ok: false, error_code: 401, description: "Unauthorized" });
      if (falla === "colgado") return; // nunca contesta
      if (falla === "400-botones" && c.reply_markup) return json(res, 400, { ok: false, description: "BUTTON_DATA_INVALID" });

      if (metodo === "getUpdates") {
        const offset = Number(c.offset ?? 0);
        if (offset) cola = cola.filter((u) => u.update_id >= offset);
        if (falla === "corte-despues") return void req.socket.destroy(); // se pierde la respuesta, no los mensajes
        if (esperando) { clearTimeout(esperando.reloj); json(esperando.res, 409, { ok: false, description: "Conflict: terminated by other getUpdates request" }); esperando = null; }
        const ver = () => { if (!cola.length) return false; json(res, 200, { ok: true, result: cola.slice(0, 100) }); return true; };
        if (ver()) return;
        esperando = { res, ver, reloj: setTimeout(() => { esperando = null; json(res, 200, { ok: true, result: [] }); }, Number(c.timeout ?? 0) * 1000) };
        res.on("close", () => { if (esperando?.res === res) { clearTimeout(esperando.reloj); esperando = null; } });
        return;
      }
      if (metodo === "getFile") return json(res, 200, { ok: true, result: { file_path: "f.jpg", file_size: 10 } });
      if (/^send(Message|Photo|MediaGroup)$/.test(metodo)) {
        mandados.push({ metodo, chat: Number(c.chat_id), texto: String(c.text ?? ""), botones: (c.reply_markup as { inline_keyboard?: Mandado["botones"] } | undefined)?.inline_keyboard });
        if (falla === "corte-despues") return void req.socket.destroy(); // llegó, pero se perdió el «ok»
        return json(res, 200, { ok: true, result: { message_id: mandados.length } });
      }
      json(res, 200, { ok: true, result: true });
    });
  });
  await new Promise<void>((r) => servidor.listen(puerto, "127.0.0.1", r));

  const llega = (u: Record<string, unknown>, id = siguiente++): number => {
    cola.push({ update_id: id, ...u });
    if (esperando?.ver()) { clearTimeout(esperando.reloj); esperando = null; }
    return id;
  };
  const de = (chat: number) => ({ from: { id: chat }, chat: { id: chat, type: "private" } });
  return {
    url: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`,
    mandados, pedidos, fallas,
    textos: () => mandados.map((m) => m.texto),
    caer: (x: boolean) => { caido = x; if (x && esperando) { clearTimeout(esperando.reloj); esperando.res.destroy(); esperando = null; } },
    sinConfirmar: () => cola.length,
    escribe: (chat: number, text: string, extra: Record<string, unknown> = {}, id?: number) => llega({ message: { message_id: siguiente, ...de(chat), text, ...extra } }, id),
    toca: (chat: number, data: string) => llega({ callback_query: { id: "b", from: { id: chat }, data, message: { message_id: 5, chat: { id: chat, type: "private" } } } }),
    cerrar: () => { servidor.closeAllConnections(); servidor.close(); },
  };
}
/** Espera a que se cumpla algo, hasta `ms`. */
export async function hasta(cumple: () => boolean, ms = 5000): Promise<void> {
  const fin = Date.now() + ms;
  while (!cumple()) {
    if (Date.now() > fin) throw new Error("no pasó a tiempo");
    await new Promise((r) => setTimeout(r, 10));
  }
}
