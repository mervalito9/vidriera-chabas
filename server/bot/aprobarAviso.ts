import type { TelegramApi, UpdateTelegram } from "./telegram.ts";

/** Botones Publicar y Ocultar de un aviso concreto (los arma autopublicar.ts). Solo Felipe, en su chat privado. true = era de esto. */
export async function manejarBotonAviso(u: UpdateTelegram, tg: TelegramApi, permitidos: Set<number>, accion: (dato: string) => string): Promise<boolean> {
  const boton = u.callback_query;
  if (!boton?.data?.startsWith("aviso:")) return false;
  const chat = boton.message?.chat;
  if (chat?.type !== "private" || boton.from.id !== chat.id || !permitidos.has(boton.from.id)) return true;
  const resultado = accion(boton.data);
  await tg.responderBoton?.(boton.id, resultado.slice(0, 200)).catch(() => {}); // Telegram acepta hasta 200 caracteres
  await tg.sendMessage(chat.id, resultado);
  return true;
}
