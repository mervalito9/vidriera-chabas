// Confirmar el número antes de que Felipe decida: sin Meta (confirma él), con webhook, celular ya conocido, vencidos y cortes.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BotonTelegram } from "../server/bot/telegram.ts";

const dir = mkdtempSync(join(tmpdir(), "vidriera-num-"));
process.env.DATA_DIR = dir; process.env.NODE_ENV = "test"; process.env.SITE_URL = "https://x.ar"; process.env.WA_VERIFICAR_NUMERO = "3464 40-9999";
for (const k of ["AUTOPUBLICAR", "WA_PHONE_ID", "OPENROUTER_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
const datos = await import("../server/db.ts");
const auto = await import("../server/autopublicar.ts");
const rev = await import("../server/revision.ts");
const { crearNotificador } = await import("../server/notificar.ts");
const { crearAccesoSitio } = await import("../server/bot/sitio.ts");
const { grupoDe, mensajeRecordar } = await import("../shared/confirmacion.ts");
const { db } = datos;
after(() => rmSync(dir, { recursive: true, force: true }));

let telegram: { texto: string; botones: BotonTelegram[] }[] = [], arrancados: number[] = [], reloj = 0, tel = 500000, caido = false;
const tg = { getUpdates: async () => [], descargar: async () => Buffer.alloc(0), sendMessage: async (_c: number, texto: string, _p?: number, _e?: string, botones: BotonTelegram[] = []) => { if (caido) throw new Error("caído"); telegram.push({ texto, botones }); } };
const revisar = (id: number) => { arrancados.push(id); rev.empezar(id); };
beforeEach(() => {
  db.exec("DELETE FROM avisos; DELETE FROM telefonos_confirmados; DELETE FROM wa_vistos");
  telegram = []; arrancados = []; reloj = 0; caido = false;
  Object.assign(auto.entorno, { permitido: false, waListo: false, ahora: () => Date.now() + reloj, notificar: crearNotificador(tg, [7]), alConfirmar: revisar });
  Object.assign(rev.entorno, { preguntar: null, ahora: () => Date.now() + reloj, notificar: crearNotificador(tg, [7]) });
});
const EQ = "ab".repeat(16), OTRO = "cd".repeat(16);
function mandar(telefono = `3464${++tel}`, equipo = "", titulo = "Fiat Cronos") {
  const id = datos.crearAviso({ rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo, precio: 9500, moneda: "USD", pueblo: "Chabás", anunciante: "", quien: "dueno", zona: "", descripcion: "", datos: [], permuta: false, financia: false, nombre: "Laura Pérez", telefono, fotos: [], condiciones: null, lat: null, lng: null }, [], { estado: "pendiente", verificacion: auto.nuevaVerificacion(equipo, telefono) });
  auto.reconocer(id);
  const r = auto.respuestaDe(id);
  return { id, telefono, codigo: r.verificar!.codigo, ...r };
}
const ver = (id: number) => datos.obtenerAdmin(id)!, grupo = (id: number) => grupoDe(ver(id));
const wa = (codigo: string, de: string) => auto.recibirMensajes([{ id: "", de, texto: `Hola! Código: ${codigo}` }]);
async function calma(id: number) { for (let i = 0; i < 100; i++) { await rev.seguir(id); if (ver(id).revision?.estado === "lista") break; await new Promise((r) => setTimeout(r, 5)); } await rev.pasada(); }

test("sin confirmar: silencio, sin revisar y sin forma de publicarlo por Telegram; al confirmar, un solo mensaje con Publicar", async () => {
  const x = mandar();
  assert.equal(x.confirmado, false); assert.equal(x.verificar!.automatico, false);
  assert.match(decodeURIComponent(x.verificar!.link), new RegExp(`«Fiat Cronos».*Código: ${x.codigo}\\nhttps://x\\.ar/#confirmar--${x.codigo}$`));
  await auto.pasada(); await rev.pasada();
  assert.deepEqual([telegram.length, arrancados.length, ver(x.id).revision, grupo(x.id)], [0, 0, null, "falta"]);
  assert.deepEqual(auto.botonesDe(x.id), []);
  assert.match(String(auto.accionBoton(`aviso:publicar:${x.id}:0`)), /no confirmó su número/);
  assert.match(crearAccesoSitio("https://x.ar").editar(x.id, { estado: "publicado" }), /no confirmó/);
  assert.equal(ver(x.id).estado, "pendiente"); assert.equal(telegram.length, 0);
  assert.deepEqual([auto.confirmarNumero(x.id), auto.confirmarNumero(x.id)], [[x.id], []]);
  assert.equal(grupo(x.id), "revisando");
  await calma(x.id);
  assert.deepEqual([grupo(x.id), telegram.length, arrancados.length], ["publicar", 1, 1]);
  assert.match(telegram[0]!.texto, /número confirmado/);
  assert.equal(telegram[0]!.botones[0]!.text, "Publicar");
  auto.accionBoton(telegram[0]!.botones[0]!.callback_data!);
  assert.equal(ver(x.id).estado, "publicado");
});

test("con Meta: código adivinado, ajeno o reusado no confirma; el número que Felipe corrigió, sí", async () => {
  auto.entorno.waListo = true;
  const x = mandar(), y = mandar();
  assert.match(x.verificar!.link, /^https:\/\/wa\.me\/5493464409999\?/); assert.ok(!decodeURIComponent(x.verificar!.link).includes("#confirmar"));
  wa("VC-ZZZZZZ", `549${x.telefono}`); wa(x.codigo, `549${y.telefono}`);
  assert.equal(ver(x.id).confirmacion!.estado, "falta"); assert.match(ver(x.id).confirmacion!.nota, /otro número/);
  assert.deepEqual([auto.estadoDe(x.seguimiento)!.estado, auto.estadoDe(x.seguimiento)!.otroNumero], ["esperando", true]);
  assert.equal(telegram.length, 0);
  wa(x.codigo, `549${x.telefono}`); await calma(x.id);
  const cuando = ver(x.id).confirmacion!.cuando;
  assert.deepEqual([grupo(x.id), grupo(y.id), telegram.length], ["publicar", "falta", 1]);
  wa(x.codigo, `549${y.telefono}`); wa(x.codigo, `549${x.telefono}`); await calma(x.id);
  assert.deepEqual([ver(x.id).confirmacion!.cuando, ver(x.id).confirmacion!.nota, telegram.length], [cuando, "", 1]);
  db.prepare("UPDATE avisos SET telefono = '3464111222' WHERE id = ?").run(y.id);
  wa(y.codigo, `549${y.telefono}`); assert.equal(grupo(y.id), "falta");
  wa(y.codigo, "5493464111222"); await calma(y.id); assert.equal(grupo(y.id), "publicar");
  db.prepare("UPDATE avisos SET telefono = '3464111333' WHERE id = ?").run(y.id); // lo cambia después de confirmar: no se esconde
  assert.deepEqual([grupo(y.id), ver(y.id).confirmacion!.cambio], ["publicar", true]);
});

test("dos avisos del mismo teléfono: desde el mismo celular alcanza un mensaje; desde otro, cada uno el suyo", () => {
  const t = "3464700001", a = mandar(t, EQ, "Fiat"), b = mandar(t, EQ, "Moto"), otro = mandar(t, OTRO, "Casa"), sin = mandar(t, "", "Lote");
  assert.deepEqual(auto.confirmarNumero(b.id).sort(), [a.id, b.id].sort());
  assert.deepEqual([a, b, otro, sin].map((x) => ver(x.id).confirmacion!.estado), ["confirmado", "confirmado", "falta", "falta"]);
});

test("el celular que ya confirmó no repite por 90 días, solo con ese número; la llave no queda en la base", () => {
  const t = "3464700002", a = mandar(t, EQ); auto.confirmarNumero(a.id);
  assert.equal(mandar(t, EQ).confirmado, true);
  assert.deepEqual([mandar(t, OTRO), mandar("3464700003", EQ), mandar(t, "")].map((x) => x.confirmado), [false, false, false]);
  assert.ok(!JSON.stringify([db.prepare("SELECT * FROM telefonos_confirmados").all(), db.prepare("SELECT * FROM verificaciones").all()]).includes(EQ));
  reloj = 89 * 864e5; assert.equal(mandar(t, EQ).confirmado, true);
  reloj = 91 * 864e5; assert.equal(mandar(t, EQ).confirmado, false, "reconocerlo no lo estira");
  // Si Felipe corrigió el número, ese celular no queda como dueño del número nuevo.
  reloj = 0; const c = mandar("3464700004", OTRO); db.prepare("UPDATE avisos SET telefono = '3464700005' WHERE id = ?").run(c.id); auto.confirmarNumero(c.id);
  assert.equal(mandar("3464700005", OTRO).confirmado, false);
});

test("a los 7 días sale de la vista sin borrarse ni ocupar cupo; si confirma después, vuelve", async () => {
  const x = mandar(); assert.equal(datos.contarPendientes(), 1);
  db.prepare("UPDATE verificaciones SET vence = ? WHERE aviso = ?").run(Date.now() - 1000, x.id);
  assert.deepEqual([grupo(x.id), ver(x.id).estado, datos.contarPendientes(), auto.estadoDe(x.seguimiento)!.estado], ["vencido", "pendiente", 0, "esperando"]);
  auto.confirmarNumero(x.id); await calma(x.id);
  assert.deepEqual([grupo(x.id), telegram.length, datos.contarPendientes()], ["publicar", 1, 1]);
});

test("confirmar y revisar a la vez, o con la revisión ya pedida: el Telegram sale igual, y uno solo", async () => {
  const x = mandar();
  rev.empezar(x.id, true); const vuelo = rev.seguir(x.id); auto.confirmarNumero(x.id); await vuelo; await calma(x.id);
  assert.equal(telegram.length, 1);
  const y = mandar(); rev.empezar(y.id, true); await calma(y.id); // Felipe lo miró antes de que confirmara
  assert.deepEqual([telegram.length, grupo(y.id)], [1, "falta"]);
  auto.confirmarNumero(y.id); await calma(y.id); await rev.pasada();
  assert.equal(telegram.length, 2);
  const z = mandar(); datos.actualizarAviso(z.id, { estado: "publicado" }); auto.confirmarNumero(z.id); await rev.pasada(); // ya lo publicó a mano
  assert.deepEqual([telegram.length, arrancados.includes(z.id)], [2, false]);
});

test("se corta justo al confirmar, o Telegram está caído días: igual le llega", async () => {
  const x = mandar(); auto.entorno.alConfirmar = () => {}; // confirmó y se apagó antes de ponerlo a revisar
  auto.confirmarNumero(x.id); assert.equal(ver(x.id).revision, null);
  auto.entorno.alConfirmar = revisar; caido = true;
  await auto.pasada(); await calma(x.id); assert.equal(telegram.length, 0);
  assert.equal(grupo(x.id), "publicar");
  reloj = 3 * 864e5; caido = false; await rev.pasada(); await rev.pasada();
  assert.equal(telegram.length, 1);
  // Aunque la revisión no termine nunca, a los 15 minutos se muestra.
  assert.equal(grupoDe({ confirmacion: ver(x.id).confirmacion, revision: null }, Date.now() + 4 * 864e5), "publicar");
});

test("pendientes viejos y cargados por Felipe: como siempre", async () => {
  const x = mandar(); db.prepare("DELETE FROM verificaciones WHERE aviso = ?").run(x.id);
  assert.deepEqual([ver(x.id).confirmacion, grupo(x.id), datos.faltaConfirmar(x.id)], [null, "publicar", false]);
  assert.equal(auto.botonesDe(x.id)[0]!.text, "Publicar");
  const y = mandar(); assert.deepEqual([datos.pendientesSinMejora().includes(x.id), datos.pendientesSinMejora().includes(y.id)], [true, false]);
});

test("«Ya lo mandé» no confirma nada, pero Felipe lo ve", () => {
  const x = mandar(); assert.equal(auto.dijoQueMando(x.seguimiento), true); assert.equal(auto.dijoQueMando("a".repeat(32)), false);
  assert.deepEqual([ver(x.id).confirmacion!.dijo, grupo(x.id), auto.botonesDe(x.id).length], [true, "falta", 0]);
  auto.confirmarNumero(x.id); assert.equal(ver(x.id).confirmacion!.dijo, false);
});

test("«No coincide» y «Recordarle» no cambian nada más; el recordatorio lleva el link para confirmar y no el código", () => {
  const x = mandar(); auto.noCoincide(x.id); auto.recordado(x.id);
  const c = ver(x.id).confirmacion!; assert.deepEqual([c.estado, !!c.nota, !!c.recordado, ver(x.id).estado], ["falta", true, true, "pendiente"]);
  const m = mensajeRecordar(ver(x.id), "https://x.ar"); assert.match(m, /^Hola Laura!.*#confirmo--[0-9a-f]{32}\n/s); assert.ok(!m.includes(x.codigo));
  auto.confirmarNumero(x.id); auto.noCoincide(x.id); assert.equal(ver(x.id).confirmacion!.nota, "");
  assert.ok(!JSON.stringify(auto.estadoDe(x.seguimiento)).includes(x.telefono));
});
