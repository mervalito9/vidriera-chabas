// Pruebas de la conexión del bot con Telegram, contra un Telegram de mentira: cortes, 429, 502, respuestas que no llegan,
// mensajes repetidos, reinicios y dos copias a la vez. Nada sale de esta máquina.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirBase } from "../server/bot/base.ts";
import { crearReceptor, crearVigia, esperaTras } from "../server/bot/recibir.ts";
import { conCola, crearSalida } from "../server/bot/salida.ts";
import { crearTelegram, ErrorTelegram, partirTexto, type TelegramApi } from "../server/bot/telegram.ts";
import { hasta, telegramFalso } from "./telegramFalso.ts";

const FELIPE = 111;
const raiz = mkdtempSync(join(tmpdir(), "vidriera-tg-"));
after(() => rmSync(raiz, { recursive: true, force: true }));
const carpeta = () => mkdtempSync(join(raiz, "b-"));
const callado = () => crearVigia("x", { anotar: () => {} });

/** Una copia del servidor: recibe de `tg` y anota lo que atendió. */
function copia(tg: Pick<TelegramApi, "getUpdates">, dir: string, o: { manejar?: (t: string) => void | Promise<void>; dueno?: string } = {}) {
  const atendidos: string[] = [];
  const base = abrirBase(dir);
  const r = crearReceptor({ tg, base, dueno: o.dueno ?? "a", vigia: callado(), segundos: 1, dormir: (ms) => new Promise((s) => setTimeout(s, Math.min(ms, 20))),
    manejar: async (u) => { const t = u.message?.text ?? ""; atendidos.push(t); await o.manejar?.(t); } });
  return { r, base, atendidos };
}

test("recibir: cortes, 502, 429, 409 y respuestas perdidas no pierden ni repiten mensajes", async () => {
  const t = await telegramFalso();
  const c = copia(crearTelegram("1:x", fetch, t.url), carpeta());
  t.fallas.getUpdates = ["corte", "502", "429", "corte-despues", "409", "corte"];
  for (const x of ["uno", "dos", "tres"]) t.escribe(FELIPE, x);
  void c.r.iniciar();
  await hasta(() => c.atendidos.length >= 3);
  t.fallas.getUpdates = ["corte-despues", "502"];
  t.escribe(FELIPE, "cuatro");
  await hasta(() => c.atendidos.length >= 4 && t.sinConfirmar() === 0);
  assert.deepEqual(c.atendidos, ["uno", "dos", "tres", "cuatro"]);
  c.r.parar();
  t.cerrar();
});

test("recibir: una conexión que no contesta se corta sola y dice el motivo, sin mostrar el token", async () => {
  const t = await telegramFalso();
  t.fallas.sendMessage = ["colgado"];
  const lento: typeof fetch = (u, i) => fetch(u, { ...i, signal: AbortSignal.timeout(60) });
  await assert.rejects(crearTelegram("1:SECRETO", lento, t.url).sendMessage(1, "x"), (e: Error) => /pasó el tiempo de espera/.test(e.message) && !/SECRETO/.test(e.message));
  t.caer(true);
  await assert.rejects(crearTelegram("1:SECRETO", fetch, t.url).sendMessage(1, "x"), (e: ErrorTelegram) => e.clase === "red" && /no hubo respuesta/.test(e.message));
  t.cerrar();
});

test("reinicio a mitad de camino: lo atendido no se repite y lo que quedó a medias se retoma", async () => {
  const t = await telegramFalso();
  const tg = crearTelegram("1:x", fetch, t.url), dir = carpeta();
  t.escribe(FELIPE, "uno"); t.escribe(FELIPE, "dos"); t.escribe(FELIPE, "tres");
  // Se apaga de golpe mientras atiende «dos»: nunca termina.
  const a = copia(tg, dir, { manejar: (x) => (x === "dos" ? new Promise(() => {}) : undefined) });
  void a.r.vuelta();
  await hasta(() => a.atendidos.length === 2);
  a.r.parar();
  const b = copia(tg, dir, { dueno: "b" });
  await b.r.vuelta();
  assert.deepEqual(b.atendidos, ["dos", "tres"]);
  t.cerrar();
});

test("un mensaje que siempre rompe no traba a los que siguen, y se avisa", async () => {
  const t = await telegramFalso();
  const fallo: number[] = [];
  const base = abrirBase(carpeta()), vistos: string[] = [];
  const r = crearReceptor({ tg: crearTelegram("1:x", fetch, t.url), base, dueno: "a", vigia: callado(), segundos: 0, alFallar: (u) => fallo.push(u.update_id),
    manejar: async (u) => { vistos.push(u.message?.text ?? ""); if (u.message?.text === "malo") throw new Error("roto"); } });
  const original = console.error; console.error = () => {};
  t.escribe(FELIPE, "malo"); t.escribe(FELIPE, "bueno");
  await r.vuelta(); await r.vuelta();
  console.error = original;
  assert.deepEqual(vistos, ["malo", "bueno"]);
  assert.equal(fallo.length, 1);
  // Y si apaga el servidor cada vez: a la tercera se saltea.
  for (const toca of [true, true, true, false]) assert.equal(base.empezar(7), toca);
  t.cerrar();
});

test("dos copias a la vez (redeploy): atiende una sola; al apagarse, la otra sigue sin perder nada", async () => {
  const t = await telegramFalso();
  const tg = crearTelegram("1:x", fetch, t.url), dir = carpeta();
  const vieja = copia(tg, dir, { dueno: "vieja" }), nueva = copia(tg, dir, { dueno: "nueva" });
  void vieja.r.iniciar();
  await hasta(() => t.pedidos.length > 0);
  void nueva.r.iniciar();
  t.escribe(FELIPE, "uno"); t.escribe(FELIPE, "dos");
  await hasta(() => vieja.atendidos.length === 2);
  assert.deepEqual(nueva.atendidos, []);
  vieja.r.parar();
  t.escribe(FELIPE, "tres");
  await hasta(() => nueva.atendidos.length + vieja.atendidos.length >= 3);
  await hasta(() => t.sinConfirmar() === 0);
  assert.deepEqual([...vieja.atendidos, ...nueva.atendidos].sort(), ["dos", "tres", "uno"]);
  nueva.r.parar();
  t.cerrar();
});

test("si el servidor muere sin avisar, el turno se vence y otro lo toma", () => {
  let reloj = 1_000_000;
  const dir = carpeta(), a = abrirBase(dir, () => reloj), b = abrirBase(dir, () => reloj);
  assert.equal(a.tomarTurno("a"), true);
  assert.equal(b.tomarTurno("b"), false);
  reloj += 46_000;
  assert.equal(b.tomarTurno("b"), true);
  assert.equal(a.tomarTurno("a"), false);
});

test("si Telegram vuelve a numerar desde más abajo tras una semana callado, los mensajes nuevos no se descartan", async () => {
  const t = await telegramFalso();
  const c = copia(crearTelegram("1:x", fetch, t.url), carpeta());
  t.escribe(FELIPE, "viejo", {}, 900_000);
  await c.r.vuelta(); await c.r.vuelta(); // lo atiende y lo confirma
  t.escribe(FELIPE, "nuevo", {}, 5);
  await c.r.vuelta();
  assert.deepEqual(c.atendidos, ["viejo", "nuevo"]);
  t.cerrar();
});

test("registros: un corte suelto no se anota; uno largo sí, una vez, y cuando vuelve", () => {
  let reloj = 0;
  const dicho: string[] = [];
  const v = crearVigia("recibir", { ahora: () => reloj, anotar: (x) => dicho.push(x) });
  const falla = new ErrorTelegram("Telegram getUpdates: no hubo respuesta (ECONNRESET)", "red");
  for (let i = 0; i < 21; i++) { v.mal(falla); reloj += 2000; v.bien(); reloj += 30 * 60_000; } // la noche del 23/12: 21 en 11 horas
  assert.deepEqual(dicho, []);
  reloj += 14 * 3_600_000; v.bien();
  assert.equal(dicho.length, 1);
  assert.match(dicho[0]!, /21 cortes cortos.*no se perdió nada/);
  for (let i = 0; i < 20; i++) { v.mal(falla); reloj += 30_000; }
  assert.equal(dicho.length, 2);
  assert.match(dicho[1]!, /no anda hace 3 min.*ECONNRESET/);
  v.bien();
  assert.match(dicho[2]!, /anda de nuevo \(estuvo cortado 10 min\)/);
  v.mal(new ErrorTelegram("Telegram getUpdates: error 401", "clave"));
  assert.match(dicho[3]!, /401/, "una clave mala se dice enseguida");
});

test("la espera entre intentos crece, tiene tope y respeta lo que pide Telegram", () => {
  const red = new ErrorTelegram("x", "red");
  assert.deepEqual([1, 2, 3, 4, 20].map((n) => esperaTras(n, red, 30_000, 0.5)), [1000, 2000, 4000, 8000, 30_000]);
  assert.equal(esperaTras(1, new ErrorTelegram("x", "limite", 7000)), 7500);
  assert.equal(esperaTras(1, new ErrorTelegram("x", "clave")), 300_000);
});

test("mandar: con Telegram caído nada se pierde; sale todo, en orden y una sola vez, aunque se reinicie en el medio", async () => {
  const t = await telegramFalso();
  const tg = crearTelegram("1:x", fetch, t.url), dir = carpeta();
  t.caer(true);
  const s1 = crearSalida(abrirBase(dir), tg, callado());
  for (const x of ["aviso 1", "aviso 2", "pedido 3"]) s1.encolar(FELIPE, x);
  await s1.despachar();
  assert.equal(s1.enEspera(), 3);
  // Reinicio y vuelve Telegram, todavía con problemas.
  t.caer(false);
  t.fallas.sendMessage = ["502", "429", "corte"];
  const s2 = crearSalida(abrirBase(dir), tg, callado());
  void s2.apurar();
  await hasta(() => s2.enEspera() === 0, 15_000);
  assert.deepEqual(t.textos(), ["aviso 1", "aviso 2", "pedido 3"]);
  t.cerrar();
});

test("mandar: con dos copias del servidor cada mensaje sale una vez; el informe de un lunes no se repite", async () => {
  const t = await telegramFalso();
  const tg = crearTelegram("1:x", fetch, t.url), dir = carpeta();
  const a = crearSalida(abrirBase(dir), tg, callado()), b = crearSalida(abrirBase(dir), tg, callado());
  for (let i = 0; i < 6; i++) (i % 2 ? a : b).encolar(FELIPE, `m${i}`);
  assert.equal(a.encolar(FELIPE, "informe", undefined, "informe:2026-12-21"), true);
  assert.equal(b.encolar(FELIPE, "informe", undefined, "informe:2026-12-21"), false);
  await hasta(() => { void a.despachar(); void b.despachar(); return a.enEspera() === 0; });
  assert.deepEqual([...t.textos()].sort(), ["informe", "m0", "m1", "m2", "m3", "m4", "m5"]);
  t.cerrar();
});

test("mandar: lo que sale tarde dice de cuándo es; lo que Telegram no acepta no traba la cola; sin botones válidos va el texto", async () => {
  const t = await telegramFalso();
  let reloj = Date.parse("2026-12-24T15:00:00Z");
  const base = abrirBase(carpeta(), () => reloj);
  const s = crearSalida(base, crearTelegram("1:x", fetch, t.url), callado());
  t.fallas.sendMessage = ["502"];
  s.encolar(FELIPE, "aviso nuevo");
  await s.despachar();
  reloj += 40 * 60_000;
  await s.apurar();
  assert.match(t.textos()[0]!, /Esto es del jue.*12:00.*sale tarde[\s\S]*aviso nuevo/);
  t.fallas.sendMessage = ["400-botones", "400-botones"];
  s.encolar(FELIPE, "con botón", [[{ text: "Ver", callback_data: "ver:1" }]]);
  await s.despachar();
  assert.equal(t.textos()[1], "con botón");
  const original = console.error; console.error = () => {};
  const malo = crearSalida(base, { sendMessage: async (_c, x) => { if (x === "malo") throw new ErrorTelegram("error 400", "pedido"); } }, callado());
  malo.encolar(FELIPE, "malo"); malo.encolar(FELIPE, "bueno");
  await malo.despachar();
  console.error = original;
  assert.equal(malo.enEspera(), 0);
  t.cerrar();
});

test("si la cola no se puede guardar (disco lleno), el mensaje sale directo", async () => {
  const dichos: string[] = [];
  const tg = { sendMessage: async (_c: number, x: string) => void dichos.push(x) } as TelegramApi;
  const original = console.error; console.error = () => {};
  await conCola(tg, { encolar: () => { throw new Error("disk full"); } } as never).sendMessage(1, "hola");
  console.error = original;
  assert.deepEqual(dichos, ["hola"]);
});

test("una memoria rota no frena al bot: se guarda aparte y arranca una nueva", () => {
  const dir = carpeta();
  writeFileSync(join(dir, "bot.db"), "esto no es una base".repeat(100));
  const original = console.error; console.error = () => {};
  const base = abrirBase(dir);
  console.error = original;
  assert.equal(base.empezar(1), true);
});

test("bajar una foto insiste si la falla es pasajera; los textos largos se cortan entre renglones", async () => {
  const t = await telegramFalso();
  t.fallas.getFile = ["502", "corte"];
  assert.equal((await crearTelegram("1:x", fetch, t.url).descargar("f", 1000)).length, 10);
  t.cerrar();
  const partes = partirTexto(Array.from({ length: 300 }, (_, i) => `renglón ${i} con algo de texto`).join("\n"));
  assert.ok(partes.length > 1 && partes.every((p) => p.length <= 4000 && p.startsWith("renglón")));
});
