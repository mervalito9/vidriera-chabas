// Le avisa a Felipe por Telegram cuando alguien publica un aviso o deja una búsqueda.
// Usa el mismo bot que el asistente (TELEGRAM_BOT_TOKEN y TELEGRAM_USER_ID), pero no necesita la clave de Claude.
// Si faltan las variables, no hace nada. Nunca frena ni rompe el pedido del vecino: el mensaje se
// guarda en una cola en disco (bot/salida.ts) y, si Telegram está caído, sale cuando vuelve.
import { RUBROS } from "../shared/config.ts";
import type { AvisoAdmin, NuevaBusqueda, NuevoAviso, PropuestaMejora, RubroId } from "../shared/tipos.ts";
import { numeroWA } from "../shared/whatsapp.ts";
import { motor, tokenDe } from "./bot/motor.ts";
import type { Boton, TelegramApi } from "./bot/telegram.ts";

/** Tope de mensajes por hora: si alguien manda basura en cantidad, el celular no explota. */
const TOPE_POR_HORA = 20;

export interface Notificador {
  avisoNuevo(a: Pick<NuevoAviso, "rubro" | "operacion" | "titulo" | "precio" | "moneda" | "pueblo" | "nombre" | "telefono">, id: number, sitio: string): void;
  busquedaNueva(b: NuevaBusqueda, sitio: string, id?: number): void;
  mejoraLista(a: AvisoAdmin, p: PropuestaMejora, sitio: string): void;
}

const corto = (s: string, n = 120): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function textoPrecio(precio: number | null, moneda: string): string {
  if (!precio) return "Precio: a consultar";
  return `${moneda === "USD" ? "USD" : "$"} ${precio.toLocaleString("es-AR")}`;
}

function whatsapp(telefono: string): string {
  const d = numeroWA(telefono);
  return d ? `https://wa.me/${d}` : telefono;
}

const OPERACION: Record<string, string> = { venta: "Venta", alquiler: "Alquiler" };

export function textoAvisoNuevo(a: Parameters<Notificador["avisoNuevo"]>[0], id: number, sitio: string): string {
  const rubro = RUBROS[a.rubro as RubroId]?.nombre ?? a.rubro;
  return [
    "📬 Publicaron un aviso nuevo (está pendiente)",
    "",
    `«${corto(a.titulo)}»`,
    `${rubro} · ${OPERACION[a.operacion] ?? a.operacion} · ${a.pueblo}`,
    textoPrecio(a.precio, a.moneda),
    "",
    `De: ${corto(a.nombre, 60)} · ${whatsapp(a.telefono)}`,
    `Aviso n.° ${id}. Aprobalo en ${sitio || "el sitio"}/#admin`,
  ].join("\n");
}

export function textoBusquedaNueva(b: NuevaBusqueda, sitio: string, id?: number): string {
  const rubro = RUBROS[b.rubro as RubroId]?.nombre ?? b.rubro;
  return [
    `🔎 ${rubro || "Pedido"} · ${b.que}`,
    "",
    id ? `Pedido #${id}` : "",
    b.presupuesto ? `Presupuesto: ${corto(b.presupuesto, 80)}` : "",
    "",
    `De: ${corto(b.nombre, 60) || "sin nombre"} · ${whatsapp(b.telefono)}`,
    b.permiso ? "Autorizó publicar el pedido. Revisá el texto antes de dar el OK." : "No marcó que se publique. Preguntale por WhatsApp y, si te dice que sí, tocá el botón (sale sin nombre ni teléfono).",
    `Panel: ${sitio || "el sitio"}/#admin--busquedas`,
  ]
    .filter((l, i, todas) => l !== "" || todas[i - 1] !== "")
    .join("\n");
}

export function textoMejoraLista(a: AvisoAdmin, p: PropuestaMejora, sitio: string): string {
  return [
    `✨ Ordené el aviso n.° ${a.id}`,
    "",
    `Antes: «${corto(a.titulo)}»`,
    `Ahora: «${corto(p.titulo)}»`,
    p.cambios.length ? `Cambios: ${corto(p.cambios.join(" · "), 300)}` : "",
    p.faltan.length ? `Falta: ${p.faltan.map((f) => f.que).join(", ")}` : "No falta nada importante.",
    p.notasFotos ? `Fotos: ${corto(p.notasFotos, 200)}` : "",
    "",
    `Revisalo y publicalo en ${sitio || "el sitio"}/#admin--editar-${a.id}`,
  ]
    .filter((l, i, todas) => l !== "" || todas[i - 1] !== "")
    .join("\n");
}

export function crearNotificador(tg: Pick<TelegramApi, "sendMessage">, destinos: number[], ahora: () => number = Date.now, ventanaMs = 3_600_000): Notificador {
  let ventana = 0;
  let enviados = 0;
  let callados: string[] = [];
  let reloj: ReturnType<typeof setTimeout> | null = null;

  /** Los que no se mandaron de a uno por el tope: salen juntos al terminar la hora, no se pierden. */
  function resumen(): string {
    const n = callados.length;
    const t = `En la última hora no te mandé ${n} avisos más, para no llenarte de mensajes:\n${callados.slice(0, 15).join("\n")}${n > 15 ? `\ny ${n - 15} más` : ""}\nEstán todos en el panel.`;
    callados = [];
    return t;
  }
  function enviar(texto: string, botones?: Boton[][]): void {
    for (const chat of destinos) {
      tg.sendMessage(chat, texto, botones).catch((err: unknown) => {
        console.error(new Date().toISOString(), "aviso por Telegram:", err instanceof Error ? err.message : "error");
      });
    }
  }
  function mandar(texto: string, renglon: string, botones?: Boton[][]): void {
    const t = ahora();
    if (t - ventana > ventanaMs) {
      ventana = t;
      enviados = 0;
      if (callados.length) texto = `(${resumen()})\n\n${texto}`;
    }
    if (enviados >= TOPE_POR_HORA) {
      callados.push(renglon);
      reloj ??= setTimeout(() => { reloj = null; if (callados.length) enviar(resumen()); }, Math.max(0, ventana + ventanaMs - t));
      reloj.unref();
      return;
    }
    enviados++;
    enviar(texto, botones);
  }

  return {
    avisoNuevo: (a, id, sitio) => mandar(textoAvisoNuevo(a, id, sitio), `- aviso n.º ${id}: ${corto(a.titulo, 60)}`),
    busquedaNueva: (b, sitio, id) => mandar(textoBusquedaNueva(b, sitio, id), `- pedido #${id ?? ""}: ${corto(b.que, 60)}`,
      id ? [[{ text: b.permiso ? "OK · Publicar en Se busca" : "Me dijo que sí · Publicar", callback_data: `buscar:${id}` }]] : undefined),
    mejoraLista: (a, p, sitio) => mandar(textoMejoraLista(a, p, sitio), `- aviso n.º ${a.id} ordenado: ${corto(p.titulo, 60)}`),
  };
}

const NADA: Notificador = { avisoNuevo: () => {}, busquedaNueva: () => {}, mejoraLista: () => {} };

export { tokenDe };

function desdeEntorno(): Notificador {
  const m = motor();
  if (!m) return NADA;
  console.log("Avisos por Telegram activos.");
  return crearNotificador(m.tg, m.destinos);
}

export const notificar: Notificador = desdeEntorno();
