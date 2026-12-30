import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ErrorHttp, json } from "./http.ts";
import { numeroWA } from "../shared/whatsapp.ts";

const cfg = {
  token: process.env.WA_CLOUD_TOKEN?.trim(), numero: process.env.WA_PHONE_ID?.trim(),
  plantilla: process.env.WA_PLANTILLA?.trim(), idioma: process.env.WA_IDIOMA?.trim(),
  version: process.env.WA_GRAPH_VERSION?.trim(), secreto: process.env.WA_APP_SECRET?.trim(),
  verificacion: process.env.WA_WEBHOOK_VERIFY?.trim(),
};
export const waActivo = Object.values(cfg).every(Boolean);
/** Para RECIBIR alcanza con esto: sin plantilla ni clave de envío (autopublicar.ts). */
export const waRecepcion = !!(cfg.numero && cfg.secreto && cfg.verificacion);
/** Lo que falta para MANDAR una plantilla que no es la de confirmar (avisarDueno.ts tiene la suya). El webhook cuenta las entregas. */
export const faltanParaMandar = ([["token", "WA_CLOUD_TOKEN"], ["numero", "WA_PHONE_ID"], ["idioma", "WA_IDIOMA"], ["version", "WA_GRAPH_VERSION"], ["secreto", "WA_APP_SECRET"], ["verificacion", "WA_WEBHOOK_VERIFY"]] as const).filter(([k]) => !cfg[k]).map(([, v]) => v);
/** Códigos de Meta para «vas muy rápido»: no tomó el mensaje y se puede probar más tarde. */
const MUY_RAPIDO = new Set([4, 80007, 130429, 131056]);
export interface Envio { id: string; reintentar: boolean; motivo: string }
/** Manda una plantilla por la API oficial. Sin `id` no salió, o no se sabe; se puede repetir solo si `reintentar`. */
export async function mandarPlantilla(enviar: typeof fetch, para: string, nombre: string, components: object[]): Promise<Envio> {
  const no = (motivo: string, reintentar = false): Envio => ({ id: "", reintentar, motivo });
  try {
    const res = await enviar(`https://graph.facebook.com/${cfg.version}/${cfg.numero}/messages`, {
      method: "POST", headers: { Authorization: "Bearer " + cfg.token, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "template", template: { name: nombre, language: { code: cfg.idioma }, components } }), signal: AbortSignal.timeout(12000),
    });
    const r = await res.json().catch(() => null) as { messages?: { id: string }[]; error?: { code?: number } } | null;
    if (res.ok) return r?.messages?.[0]?.id ? { id: r.messages[0].id, reintentar: false, motivo: "" } : no("WhatsApp contestó algo raro y puede que le haya llegado");
    if (res.status === 429 || MUY_RAPIDO.has(Number(r?.error?.code))) return no("WhatsApp frenó los envíos por un rato", true);
    return no(res.status >= 500 ? "WhatsApp falló y puede que le haya llegado" : `WhatsApp no lo aceptó (error ${Number(r?.error?.code) || res.status})`);
  } catch { return no("WhatsApp no contestó y puede que le haya llegado"); } // Si Meta lo recibió y se perdió la respuesta, repetirlo sería un segundo mensaje.
}
export function prepararConfirmaciones(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS confirmaciones_wa (
    aviso INTEGER PRIMARY KEY REFERENCES avisos(id) ON DELETE CASCADE,
    telefono TEXT NOT NULL, referencia TEXT UNIQUE NOT NULL,
    estado TEXT NOT NULL, intentos INTEGER DEFAULT 0, proximo INTEGER DEFAULT 0,
    creado INTEGER DEFAULT (unixepoch()), mensaje TEXT
  ); CREATE INDEX IF NOT EXISTS confirmaciones_por_tel ON confirmaciones_wa(telefono, creado);`);
}
export function encolarConfirmacion(db: DatabaseSync, id: number, telefono: string) {
  const numero = numeroWA(telefono);
  const recientes = db.prepare("SELECT count(*) AS n FROM confirmaciones_wa WHERE telefono=? AND creado>unixepoch()-86400").get(numero);
  const estado = !numero || Number(recientes?.n) >= 3 ? "requiere revisión manual" : "por enviar";
  db.prepare("INSERT OR REPLACE INTO confirmaciones_wa (aviso,telefono,referencia,estado) VALUES (?,?,?,?)")
    .run(id, numero, randomUUID(), estado);
}

export async function enviarSiguiente(db: DatabaseSync, enviar: typeof fetch = fetch) {
  const fila = db.prepare(`SELECT c.*, a.titulo FROM confirmaciones_wa c JOIN avisos a ON a.id=c.aviso
    WHERE a.estado='pendiente' AND c.estado='por enviar' AND c.proximo<=unixepoch() AND c.creado>unixepoch()-86400 ORDER BY c.aviso LIMIT 1`).get();
  if (!fila) return;
  const referencia = String(fila.referencia);
  db.prepare("UPDATE confirmaciones_wa SET estado='en proceso', intentos=intentos+1 WHERE referencia=?").run(referencia);
  const r = await mandarPlantilla(enviar, String(fila.telefono), cfg.plantilla ?? "", [
      { type: "body", parameters: [{ type: "text", text: String(fila.titulo).replace(/\s+/g, " ").trim() }] },
      ...["si","no"].map((opcion,index) => ({ type: "button", sub_type: "quick_reply", index: String(index),
        parameters: [{ type: "payload", payload: opcion + ":" + referencia }] })),
    ]);
  // «revisar envío»: no se sabe si salió, no se repite.
  const estado = r.id ? "esperando respuesta" : r.reintentar && Number(fila.intentos) < 2 ? "por enviar" : "revisar envío", mensaje = r.id;
  db.prepare("UPDATE confirmaciones_wa SET estado=?, mensaje=?, proximo=unixepoch()+300 WHERE referencia=? AND estado='en proceso'").run(estado,mensaje,referencia);
}

export interface EstadoEntrega { id: string; status: string }
interface Evento { object?: string; entry?: { changes?: { value?: {
  metadata?: {phone_number_id?:string}; statuses?: {id:string;status:string}[];
  messages?: {type:string;from:string;id?:string;text?:{body?:string};button?:{payload?:string}}[];
} }[] }[] }
export function aplicarEvento(db: DatabaseSync, evento: Evento, numeroServicio: string) {
  if (evento.object !== "whatsapp_business_account") return;
  for (const entrada of evento.entry ?? []) for (const cambio of entrada.changes ?? []) {
    const v = cambio.value;
    if (!v || v.metadata?.phone_number_id !== numeroServicio) continue;
    for (const s of v.statuses ?? []) if (s.status === "failed")
      db.prepare("UPDATE confirmaciones_wa SET estado='falló la entrega' WHERE mensaje=? AND estado='esperando respuesta'").run(s.id);
    for (const m of v.messages ?? []) {
      const match = /^(si|no):([a-f0-9-]{36})$/.exec(m.button?.payload ?? "");
      if (m.type !== "button" || !match) continue;
      db.prepare(`UPDATE confirmaciones_wa SET estado=? WHERE referencia=? AND telefono=? AND creado>unixepoch()-604800
        AND estado IN ('en proceso','esperando respuesta','revisar envío','falló la entrega') AND aviso IN (SELECT id FROM avisos WHERE estado='pendiente')`)
        .run(match[1]==="si" ? "confirmado" : "desconocido por el contacto",match[2]!,numeroWA(m.from));
    }
  }
}
/** Qué pasó con los mensajes que mandamos (entregado, falló…). */
export const entregasDe = (evento: Evento, numeroServicio: string): EstadoEntrega[] =>
  evento?.object !== "whatsapp_business_account" || !Array.isArray(evento.entry) ? [] : evento.entry.flatMap((e) => e.changes ?? []).flatMap(({ value: v }) => (v?.metadata?.phone_number_id === numeroServicio ? (v.statuses ?? []) : []));
export interface MensajeWA { id: string; de: string; texto: string }
/** Los mensajes de texto que le llegaron a nuestro número. */
export function mensajesDe(evento: Evento, numeroServicio: string): MensajeWA[] {
  if (evento?.object !== "whatsapp_business_account" || !Array.isArray(evento.entry)) return [];
  return evento.entry.flatMap((e) => e.changes ?? []).flatMap(({ value: v }) => {
    if (!v?.messages) return [];
    if (v.metadata?.phone_number_id !== numeroServicio) { console.warn("WhatsApp: llegó un mensaje para otro número. Revisá WA_PHONE_ID."); return []; }
    return v.messages.filter((m) => m.type === "text").map((m) => ({ id: String(m.id ?? ""), de: String(m.from ?? ""), texto: String(m.text?.body ?? "").slice(0, 4096) }));
  });
}
export async function webhookWA(db: DatabaseSync, req: IncomingMessage, res: ServerResponse, url: URL, recibir: (m: MensajeWA[]) => void = () => {}, entregas: (l: EstadoEntrega[]) => void = () => {}) {
  if (!waRecepcion) throw new ErrorHttp(404,"No disponible.");
  res.setHeader("Cache-Control","no-store");
  if (req.method === "GET") {
    if (url.searchParams.get("hub.mode")!=="subscribe" || url.searchParams.get("hub.verify_token")!==cfg.verificacion)
      throw new ErrorHttp(403,"Verificación inválida.");
    res.setHeader("Content-Type","text/plain"); res.end(url.searchParams.get("hub.challenge") ?? ""); return;
  }
  if (req.method !== "POST") throw new ErrorHttp(405,"Método no permitido.");
  const partes: Buffer[] = []; let largo=0;
  for await (const p of req) {
    const parte=Buffer.from(p); largo+=parte.length;
    if (largo>1024*1024) throw new ErrorHttp(413,"Evento demasiado grande.");
    partes.push(parte);
  }
  const raw=Buffer.concat(partes);
  const firma=String(req.headers["x-hub-signature-256"] ?? "");
  const esperada=createHmac("sha256",cfg.secreto!).update(raw).digest();
  if (!/^sha256=[a-f0-9]{64}$/.test(firma) || !timingSafeEqual(Buffer.from(firma.slice(7),"hex"),esperada)) throw new ErrorHttp(403,"Firma inválida.");
  let evento: Evento;
  try { evento = JSON.parse(raw.toString()); } catch { throw new ErrorHttp(400,"JSON inválido."); }
  if (waActivo) aplicarEvento(db, evento, cfg.numero!);
  entregas(entregasDe(evento, cfg.numero!));
  recibir(mensajesDe(evento, cfg.numero!));
  json(res,200,{ok:true});
}
export function iniciarConfirmaciones(db: DatabaseSync) {
  if (!waActivo) return;
  db.prepare("UPDATE confirmaciones_wa SET estado='revisar envío' WHERE estado='en proceso'").run();
  const tick = () => { void enviarSiguiente(db).catch(() => console.error("No se pudo procesar la confirmación por WhatsApp.")); };
  setInterval(tick,5000).unref(); tick();
}
