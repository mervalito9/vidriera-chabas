import type { TelegramApi, UpdateTelegram } from "./telegram.ts";

/** El OK pertenece a un pedido concreto, incluso si llegaron otros mensajes después. */
export async function manejarAprobacion(u: UpdateTelegram, tg: TelegramApi, permitidos: Set<number>, botId: number, aprobar: (id: number) => string): Promise<boolean> {
  const boton = u.callback_query;
  const mensaje = boton?.message ?? u.message;
  const actor = boton?.from.id ?? mensaje?.from?.id;
  if (!mensaje || mensaje.chat.type !== "private" || actor !== mensaje.chat.id || !permitidos.has(actor)) return !!boton;
  const respuesta = mensaje.reply_to_message;
  const esOk = /^ok[.!]?$/i.test(mensaje.text?.trim() ?? "");
  const dato = boton?.data ?? (esOk && respuesta?.from?.id === botId ? respuesta.reply_markup?.inline_keyboard.flat().find(b => b.callback_data?.startsWith("buscar:"))?.callback_data : "");
  const id = /^buscar:([1-9]\d*)$/.exec(dato ?? "")?.[1];
  if (!id || !Number.isSafeInteger(Number(id))) return !!boton;
  const resultado = aprobar(Number(id));
  if (boton) await tg.responderBoton?.(boton.id, resultado).catch(() => {});
  await tg.sendMessage(actor, resultado);
  return true;
}
