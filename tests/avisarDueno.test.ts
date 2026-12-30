// Avisarle a quien mandó el aviso que ya está publicado. WhatsApp y Telegram imitados.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import type { BotonTelegram } from "../server/bot/telegram.ts";

const dir = mkdtempSync(join(tmpdir(), "vidriera-avisar-"));
Object.assign(process.env, { DATA_DIR: dir, NODE_ENV: "test", SITE_URL: "https://x.ar", AVISAR_PUBLICADO: "1", WA_CLOUD_TOKEN: "t", WA_PHONE_ID: "55", WA_IDIOMA: "es_AR", WA_GRAPH_VERSION: "v99.0", WA_APP_SECRET: "s", WA_WEBHOOK_VERIFY: "v", WA_PLANTILLA_PUBLICADO: "aviso_publicado" });
for (const k of ["AUTOPUBLICAR", "WA_PLANTILLA", "OPENROUTER_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
const datos = await import("../server/db.ts");
const auto = await import("../server/autopublicar.ts");
const av = await import("../server/avisarDueno.ts");
const rev = await import("../server/revision.ts");
const { entregasDe, waActivo } = await import("../server/confirmacionWA.ts");
const { guardarFotos } = await import("../server/imagenes.ts");
const { crearAccesoSitio } = await import("../server/bot/sitio.ts");
const { PLANTILLA_PUBLICADO } = await import("../shared/avisoPublicado.ts");
const { db } = datos;
after(() => rmSync(dir, { recursive: true, force: true }));

let mandados: { to: string; texto: string[]; nombre: string }[] = [], telegram: { texto: string; botones: BotonTelegram[] }[] = [], reloj = 0, tel = 300000, telegramAnda = true;
let meta: () => Response = () => Response.json({ messages: [{ id: `wamid.${mandados.length}` }] });
beforeEach(() => {
  db.exec("DELETE FROM avisos");
  mandados = []; telegram = []; reloj = 0; telegramAnda = true; meta = () => Response.json({ messages: [{ id: `wamid.${mandados.length}` }] });
  Object.assign(av.entorno, {
    activo: true, ahora: () => Date.now() + reloj, notificar: { decision: async (texto: string, botones: BotonTelegram[]) => { if (telegramAnda) telegram.push({ texto, botones }); return telegramAnda; } },
    enviar: async (_u: string, c: RequestInit) => { const j = JSON.parse(String(c.body)); mandados.push({ to: j.to, nombre: j.template.name, texto: j.template.components[0].parameters.map((x: { text: string }) => x.text) }); return meta(); },
  });
});
const foto = async () => `data:image/jpeg;base64,${(await sharp(randomBytes(108), { raw: { width: 9, height: 4, channels: 3 } }).resize(900, 900, { fit: "fill", kernel: "nearest" }).jpeg().toBuffer()).toString("base64")}`;
async function crear(publico = true, telefono = `3464${++tel}`): Promise<number> {
  const id = datos.crearAviso({ rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo: "Volkswagen Gol", precio: 9500, moneda: "USD", pueblo: "Chabás", anunciante: "", quien: "dueno", zona: "", descripcion: "", datos: [], permuta: false, financia: false, nombre: "Laura Pérez", telefono, fotos: [], condiciones: null, lat: null, lng: null }, guardarFotos([await foto()]), { estado: "pendiente", ...(publico ? { verificacion: auto.nuevaVerificacion() } : {}) });
  auto.confirmarNumero(id);
  return id;
}
const boton = (id: number, que: string) => { const b = auto.botonesDe(id).find((x) => x.callback_data?.includes(`:${que}:`)); return auto.accionBoton(b!.callback_data!); };
const publicar = (id: number) => boton(id, "publicar") as { texto: string; botones: BotonTelegram[] };
const estado = (id: number) => datos.obtenerAdmin(id)?.alDueno?.estado;
const pasan = (ms: number) => { reloj += ms; return av.pasada(); };

test("a mano: al publicar sale el botón con el mensaje escrito, sin el link privado, y queda anotado hasta que Felipe dice que ya está", async () => {
  av.entorno.activo = false;
  const id = await crear(), r = publicar(id);
  const wa = r.botones.find((b) => b.text === "Avisarle a Laura")!;
  const dice = decodeURIComponent(wa.url!.split("text=")[1]!);
  assert.equal(dice.split("https://").length, 2, "un solo link");
  assert.match(dice, new RegExp(`https://x\\.ar/a/${id}\\?de=dueno\\n`));
  assert.match(dice, /ya está publicado[\s\S]*estado de WhatsApp y en tus grupos/);
  assert.doesNotMatch(JSON.stringify(r), /mi-aviso/);
  assert.equal(estado(id), "falta");
  assert.deepEqual((auto.accionBoton(`aviso:publicar:${id}:x`) as typeof r).botones, r.botones, "tocar dos veces vuelve a mostrar lo que falta");
  assert.match(String(auto.accionBoton(`aviso:avisado:${id}`)), /Laura ya le avisaste/);
  assert.equal(estado(id), "avisado");
  datos.actualizarAviso(id, { estado: "pendiente" }); datos.actualizarAviso(id, { estado: "publicado" });
  assert.equal(estado(id), "avisado", "ocultar y volver a publicar no lo pide otra vez");
  await pasan(36e5);
  assert.equal(mandados.length, 0);
});

test("el link privado va en otro mensaje, y una sola vez", async () => {
  const id = await crear();
  publicar(id);
  const r = auto.accionBoton(`aviso:link:${id}`) as { texto: string; botones: BotonTelegram[] };
  const dice = decodeURIComponent(r.botones[0]!.url!.split("text=")[1]!);
  assert.match(dice, /solo para vos, no lo compartas[\s\S]*#mi-aviso--[0-9a-f]{48}\n[\s\S]*Compartirlo por WhatsApp»\.$/);
  assert.match(String(auto.accionBoton(`aviso:link:${id}`)), /ya tuvo su link/, "otro anularía el que ya tiene");
});

test("automático: espera dos minutos, manda una sola vez y con los datos de la plantilla", async () => {
  assert.equal(waActivo, false, "no prende la confirmación por WhatsApp");
  const id = await crear();
  assert.match(publicar(id).texto, /En un par de minutos/);
  assert.equal(estado(id), "saliendo");
  await av.pasada();
  assert.equal(mandados.length, 0);
  await Promise.all([pasan(130_000), av.pasada()]);
  assert.deepEqual(mandados.map((m) => [m.nombre, m.texto]), [["aviso_publicado", ["Laura", "Volkswagen Gol", `https://x.ar/a/${id}?de=dueno`]]]);
  assert.match(mandados[0]!.to, /^5493464/);
  datos.actualizarAviso(id, { estado: "pendiente" }); datos.actualizarAviso(id, { estado: "publicado" });
  await pasan(36e5);
  assert.equal(mandados.length, 1);
  assert.equal(estado(id), "enviado");
  assert.equal([...PLANTILLA_PUBLICADO.matchAll(/\{\{\d\}\}/g)].length, 3);
});

test("automático: no manda si se ocultó, si lo cargó Felipe, si cambió el teléfono ni si Felipe ya le escribió", async () => {
  const oculto = await crear(), propio = await crear(false), otro = await crear(), hecho = await crear();
  for (const id of [oculto, propio, otro, hecho]) publicar(id);
  auto.accionBoton(`aviso:ocultar:${oculto}`);
  db.prepare("UPDATE avisos SET telefono = '3464999999' WHERE id = ?").run(otro);
  auto.accionBoton(`aviso:avisado:${hecho}`);
  await pasan(130_000);
  assert.equal(mandados.length, 0);
  assert.equal(estado(propio), undefined);
  assert.deepEqual(telegram.map((t) => t.texto.match(/n\.° (\d+)/)?.[1]), [String(otro)]);
  assert.equal(telegram[0]!.botones[0]!.text, "Avisarle a Laura");
});

test("automático: si WhatsApp lo rechaza o no contesta no se repite, y le toca a Felipe; si frena los envíos, prueba tres veces", async () => {
  for (const [respuesta, dice] of [[() => Response.json({ error: { code: 132001 } }, { status: 400 }), /no lo aceptó \(error 132001\)/], [() => { throw new Error("corte"); }, /puede que le haya llegado/], [() => new Response("", { status: 500 }), /puede que le haya llegado/]] as [() => Response, RegExp][]) {
    mandados = []; telegram = []; meta = respuesta;
    const id = await crear();
    publicar(id);
    telegramAnda = false;
    await pasan(130_000);
    assert.equal(telegram.length, 0);
    telegramAnda = true; // Telegram estaba caído: se lo cuenta cuando vuelve
    await pasan(36e5); await pasan(36e5);
    assert.equal(mandados.length, 1);
    assert.equal(telegram.length, 1);
    assert.match(telegram[0]!.texto, dice);
    assert.equal(estado(id), "falta");
  }
  mandados = []; telegram = []; meta = () => Response.json({ error: { code: 130429 } }, { status: 400 });
  publicar(await crear());
  for (let i = 0; i < 8; i++) await pasan(16 * 60_000);
  assert.equal(mandados.length, 3);
  assert.equal(telegram.length, 1);
});

test("automático: WhatsApp cuenta después que no se entregó, y tope por teléfono", async () => {
  const mismo = `3464${++tel}`, ids = [];
  for (let i = 0; i < 4; i++) { const id = await crear(true, mismo); publicar(id); ids.push(id); }
  await pasan(130_000);
  assert.equal(mandados.length, 3);
  assert.match(telegram[0]!.texto, /hoy ya le mandé 3/);
  const evento = (numero: string) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { metadata: { phone_number_id: numero }, statuses: [{ id: "wamid.1", status: "failed" }] } }] }] });
  av.entregas(entregasDe(evento("otro"), "55"));
  assert.equal(estado(ids[0]!), "enviado");
  av.entregas(entregasDe(evento("55"), "55"));
  await av.pasada();
  assert.equal(estado(ids[0]!), "falta");
  assert.match(telegram[1]!.texto, /no se lo pudo entregar/);
  assert.equal(mandados.length, 3);
});

test("el asistente del bot no publica por su cuenta lo que mandó la gente", async () => {
  const sitio = crearAccesoSitio("https://x.ar");
  const id = await crear();
  assert.match(sitio.editar(id, { estado: "publicado", precio: 8000 }), /^falta: NO está publicado/);
  assert.equal(datos.obtenerAdmin(id)?.estado, "pendiente");
  assert.equal(datos.obtenerAdmin(id)?.precio, 8000);
});

test("lo que le llama la atención a la IA que ordena queda en amarillo, también si llega tarde; en ese caso se manda de nuevo", async () => {
  const propuesta = (alertas?: string[]) => ({ tipo: "Auto", operacion: "venta" as const, titulo: "Volkswagen Gol", precio: 9500, moneda: "USD" as const, pueblo: "Chabás", zona: "", descripcion: "", datos: [], permuta: false, financia: false, ordenFotos: [0], notasFotos: "", faltan: [], mensajeDueno: "", sugerencias: [], cambios: [], ...(alertas ? { alertas } : {}) });
  const textos: string[] = [];
  Object.assign(rev.entorno, { preguntar: async (p: { nombre: string }) => (p.nombre === "revisar_fotos" ? { fotos: [{ n: 1, hallazgos: [] }] } : { puntos: [] }), notificar: { revision: async (t: string) => { textos.push(t); return true; } } });
  const revisar = async (alertas?: string[]) => {
    const id = await crear();
    datos.guardarMejora(id, { estado: "lista", propuesta: propuesta(alertas), error: "", fecha: "" });
    rev.empezar(id); await rev.seguir(id); await rev.pasada();
    return id;
  };
  assert.equal(datos.obtenerAdmin(await revisar([]))?.revision?.color, "verde");
  assert.equal(datos.obtenerAdmin(await revisar())?.revision?.color, "amarillo", "no contestó el control: nunca verde");
  const con = await revisar(["fotos: son de catálogo"]);
  assert.equal(datos.obtenerAdmin(con)?.revision?.color, "amarillo");
  assert.match(textos.at(-1)!, /🟡[\s\S]*Al ordenarlo, la IA avisó: fotos: son de catálogo/);
  const id = await revisar([]), antes = textos.length;
  datos.guardarMejora(id, { estado: "lista", propuesta: propuesta(["estafa: pide seña"]), error: "", fecha: "z" });
  rev.sumarAlertas(id); rev.sumarAlertas(id); await rev.pasada(); await rev.pasada();
  assert.equal(datos.obtenerAdmin(id)?.revision?.color, "amarillo");
  assert.equal(textos.length, antes + 1);
});

test("la plantilla documentada para Meta es la que espera el servidor", async () => {
  assert.ok((await readFile(new URL("../README.md", import.meta.url), "utf8")).includes(PLANTILLA_PUBLICADO));
});
