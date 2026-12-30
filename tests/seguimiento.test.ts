// «Confirmá que sos vos» del lado del celular: qué se guarda, cuándo vence, cuándo se retoma y cada cuánto se pregunta.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { armarSeguimiento, borrarSeguimiento, esLinkDueno, faltaConfirmar, guardarSeguimiento, leerSeguimiento, proximaConsulta, rutaPublicada, vuelveDeWhatsApp } from "../web/src/seguimiento.ts";

const caja = new Map<string, string>();
const bueno = { getItem: (k: string) => caja.get(k) ?? null, setItem: (k: string, v: string) => void caja.set(k, v), removeItem: (k: string) => void caja.delete(k) };
const poner = (x: unknown) => Object.defineProperty(globalThis, "localStorage", { value: x, configurable: true, writable: true });
beforeEach(() => { caja.clear(); poner(bueno); });
const verificar = { codigo: "VC-ABC234", link: "https://wa.me/5493464000000?text=Hola%20VC-ABC234", automatico: true };
const nuevo = () => armarSeguimiento({ id: 7, seguimiento: "tok", verificar }, "Ford Focus", "03464 15 40-1234")!;

test("sin verificar, sin token o con un link raro se ve la pantalla de siempre", () => {
  assert.equal(armarSeguimiento({ id: 7, seguimiento: "tok", verificar: null }, "x", "1"), null);
  assert.equal(armarSeguimiento({ id: 7 }, "x", "1"), null);
  assert.equal(armarSeguimiento({ id: 7, verificar }, "x", "1"), null);
  assert.equal(armarSeguimiento({ id: 7, seguimiento: "t", verificar: { ...verificar, link: "" } }, "x", "1"), null);
  assert.equal(armarSeguimiento({ id: 7, seguimiento: "t", verificar: { ...verificar, link: "javascript:alert(1)" } }, "x", "1"), null);
});

test("se guarda sin el teléfono entero, vence a los 7 días y aguanta basura", () => {
  guardarSeguimiento(nuevo());
  assert.equal(leerSeguimiento()?.fin, "1234");
  assert.ok(![...caja.values()].join().includes("401234"));
  guardarSeguimiento({ ...nuevo(), hora: Date.now() - 7 * 864e5 - 1 });
  assert.equal(leerSeguimiento(), null);
  assert.equal(caja.size, 0);
  caja.set("vidriera-seguimiento", "{roto");
  assert.equal(leerSeguimiento(), null);
});

test("sin almacenamiento no se rompe nada", () => {
  poner({ getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); }, removeItem() { throw new Error("no"); } });
  guardarSeguimiento(nuevo());
  borrarSeguimiento();
  assert.equal(leerSeguimiento(), null);
});

test("la vuelta de WhatsApp se retoma una sola vez y solo si fue recién", () => {
  guardarSeguimiento(nuevo());
  assert.equal(vuelveDeWhatsApp(), null);
  guardarSeguimiento({ ...nuevo(), salio: Date.now() - 1000 });
  assert.equal(vuelveDeWhatsApp()?.id, 7);
  assert.equal(vuelveDeWhatsApp(), null);
  assert.ok(leerSeguimiento());
  guardarSeguimiento({ ...nuevo(), salio: Date.now() - 11 * 60_000 });
  assert.equal(vuelveDeWhatsApp(), null);
});

test("en la portada solo se recuerda lo que falta confirmar", () => {
  assert.equal(faltaConfirmar(null), false);
  assert.equal(faltaConfirmar(nuevo()), true);
  assert.equal(faltaConfirmar({ ...nuevo(), mando: true }), false);
  assert.equal(faltaConfirmar({ ...nuevo(), estado: "a_mano" }), false);
});

test("las consultas se espacian y se cortan en unos 5 minutos", () => {
  let total = 0, n = 0, antes = 0;
  for (let ms = proximaConsulta(0); ms !== null; ms = proximaConsulta(++n)) { assert.ok(ms >= antes); antes = ms; total += ms; }
  assert.ok(n < 20 && total > 240_000 && total < 360_000, `${n} consultas en ${total} ms`);
});

test("el link publicado solo puede ser de este sitio", () => {
  assert.equal(rutaPublicada("/a/7", 7), "/a/7");
  assert.equal(rutaPublicada("https://otro.com/a/7", 7), "/a/7");
  assert.equal(rutaPublicada(undefined, 7), "/a/7");
});

test("el link del dueño queda guardado solo si tiene la forma justa", () => {
  const link = `https://vidrierachabas.ar/#mi-aviso--${"a1".repeat(24)}`;
  assert.ok(esLinkDueno(link));
  for (const malo of [undefined, null, "", "javascript:alert(1)//#mi-aviso--" + "a1".repeat(24), link + "x", link.slice(0, -1)]) assert.equal(esLinkDueno(malo), false);
  guardarSeguimiento({ ...nuevo(), estado: "publicado", link });
  assert.equal(leerSeguimiento()?.link, link);
  assert.equal(faltaConfirmar(leerSeguimiento()), false);
  guardarSeguimiento({ ...nuevo(), link: "https://otro.com/" });
  assert.equal(leerSeguimiento()?.link, undefined);
  borrarSeguimiento();
});
