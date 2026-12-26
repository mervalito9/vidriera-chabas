// La ficha: qué se pregunta con un toque, con qué se compara, el link directo a WhatsApp y lo que contesta el servidor.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashearClave } from "../server/auth.ts";
import { esEventoValido } from "../server/estad.ts";
import { comparables, diferencia } from "../shared/parecidos.ts";
import { PREGUNTAS, faltan, preguntasPara } from "../shared/preguntas.ts";
import type { AvisoPublico } from "../shared/tipos.ts";
import { linkAppWA, linkWA, navegadorDe } from "../shared/whatsapp.ts";

const a = (x: Partial<AvisoPublico> = {}): AvisoPublico => ({ id: 1, rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo: "Ford Focus", precio: 13_000_000, moneda: "ARS", pueblo: "Chabás", zona: "", descripcion: "", datos: [], permuta: false, financia: false, fotos: [], anunciante: "", quien: "dueno", publica: "", ejemplo: false, reservado: false, destacado: false, publicadoEn: "2026-12-01T00:00:00Z", venceEn: "2027-03-01T00:00:00Z", precioAnterior: null, condiciones: null, lat: null, lng: null, foco: null, calendario: null, ...x });

test("lo que falta: solo si no lo dice en ningún lado", () => {
  assert.deepEqual(faltan(a()), ["anio", "km"]);
  assert.deepEqual(faltan(a({ datos: ["2016", "110.000 km"] })), []);
  assert.deepEqual(faltan(a({ titulo: "Ford Focus 2016", descripcion: "Tiene 110 mil km, muy cuidado" })), []);
  assert.deepEqual(faltan(a({ titulo: "Ford Focus 2016", descripcion: "Anda como el primer kilómetro" })), ["km"]);
  assert.deepEqual(faltan(a({ rubro: "inmuebles", tipo: "Casa", titulo: "Casa con patio" })), ["dormitorios"]);
  assert.deepEqual(faltan(a({ rubro: "inmuebles", tipo: "Terreno", titulo: "Lote 10x30" })), []);
  assert.deepEqual(faltan(a({ rubro: "agro", tipo: "Herramientas", titulo: "Soldadora 2015" })), []);
});

test("preguntas de un toque: según lo que es, sin repetir lo que ya contesta", () => {
  assert.deepEqual(preguntasPara(a()), ["ver", "papeles", "permuta"]);
  assert.deepEqual(preguntasPara(a({ descripcion: "Papeles al día", permuta: true, financia: true })), ["ver", "permuto", "financia"]);
  assert.deepEqual(preguntasPara(a({ rubro: "inmuebles", tipo: "Terreno" })), ["ver", "servicios", "escritura"]);
  assert.deepEqual(preguntasPara(a({ rubro: "inmuebles", tipo: "Casa", operacion: "alquiler" })), ["ver", "requisitos", "disponible"]);
  assert.equal(preguntasPara(a({ precio: null }))[0], "precio");
  for (const k of Object.keys(PREGUNTAS)) assert.ok(esEventoValido(`b:menu:preg-${k}`), k);
});

test("comparables: mismo tipo y precio cercano; nunca uno reservado, de ejemplo o de otra operación", () => {
  const lista = [a(), a({ id: 2, precio: 14_000_000 }), a({ id: 3, precio: 12_000_000 }), a({ id: 4, precio: 43_000_000 }), a({ id: 5, reservado: true }), a({ id: 6, tipo: "Moto" }), a({ id: 7, operacion: "alquiler" }), a({ id: 8, precio: 9_000, moneda: "USD" })];
  const r = comparables(lista[0]!, lista, 1500);
  assert.equal(r.clase, "comparables");
  assert.deepEqual(r.avisos.map((x) => x.id).sort(), [2, 3, 8]);
  const cara = comparables(lista[3]!, lista, 1500);
  assert.equal(cara.clase, "tipo", "si no hay de precio parecido, no los llama comparables");
  assert.equal(comparables(a({ id: 9, tipo: "Camión o acoplado" }), lista, 1500).clase, "otros");
  assert.equal(diferencia(lista[0]!, lista[1]!), "$ 1.000.000 más");
  assert.equal(diferencia(lista[0]!, a({ precio: 13_100_000 })), "Precio parecido");
  assert.equal(diferencia(lista[0]!, lista[7]!), "", "en otra moneda no hace la cuenta");
});

test("WhatsApp: link directo a la aplicación y navegadores internos", () => {
  const url = linkWA("3464401234", "Hola! ¿Sigue? 100% & más\nlink");
  assert.equal(linkAppWA(url), url.replace("https://wa.me/5493464401234?", "whatsapp://send?phone=5493464401234&"));
  assert.equal(linkAppWA("https://wa.me/?text=hola"), "whatsapp://send?text=hola");
  assert.equal(linkAppWA("https://otro.sitio/549?text=x"), "");
  assert.equal(navegadorDe("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile/15E148 Instagram 360.0"), "ios");
  assert.equal(navegadorDe("Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile [FB_IAB/FB4A;FBAV/490.0]"), "android");
  assert.equal(navegadorDe("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1"), "");
});

const U = "http://127.0.0.1:3901", H = { "x-vidriera": "1", "content-type": "application/json" };
const dir = mkdtempSync(join(tmpdir(), "vidriera-ficha-"));
let servidor: ChildProcess;
before(async () => {
  servidor = spawn(process.execPath, ["server/index.ts"], { env: { ...process.env, DATA_DIR: dir, PORT: "3901", ADMIN_PASSWORD_HASH: hashearClave("clave-de-prueba-larga"), NODE_ENV: "test" }, stdio: "ignore" });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${U}/api/salud`)).ok) return; } catch { /* arrancando */ } await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("el servidor no arrancó");
});
after(() => { servidor.kill(); rmSync(dir, { recursive: true, force: true }); });

test("servidor: el texto de la pregunta sale de la lista, y un vendido dice qué era sin dar datos del dueño", async () => {
  const cookie = ((await fetch(`${U}/api/admin/login`, { method: "POST", headers: H, body: JSON.stringify({ clave: "clave-de-prueba-larga" }) })).headers.get("set-cookie") ?? "").split(";")[0]!;
  const crear = async (titulo: string) => (await (await fetch(`${U}/api/admin/avisos`, { method: "POST", headers: { ...H, cookie }, body: JSON.stringify({ rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo, precio: "6500000", moneda: "ARS", pueblo: "Chabás", nombre: "Ana", telefono: "3464401234", datos: [], fotos: [] }) })).json()).id as number;
  const cambiar = (id: number, c: object) => fetch(`${U}/api/admin/avisos/${id}`, { method: "PATCH", headers: { ...H, cookie }, body: JSON.stringify(c) });
  const era = async (id: number) => (await (await fetch(`${U}/api/avisos/${id}/era`)).json()).era;
  const id = await crear("Fiat Palio 2007"), otro = await crear("Renault Clio 2009");
  const texto = async (p: string) => decodeURIComponent((await (await fetch(`${U}/api/avisos/${id}/contacto`, { method: "POST", headers: H, body: JSON.stringify({ p }) })).json()).url);
  assert.match(await texto("km"), /«Fiat Palio 2007» \(\$ 6\.500\.000\).*¿Cuántos kilómetros tiene\?/);
  assert.match(await texto("cualquier cosa <b>"), /¿Sigue disponible\?/);
  assert.match(await texto("constructor"), /¿Sigue disponible\?/);
  assert.equal((await era(id)).titulo, undefined, "si no se vendió, no cuenta más que el tipo");
  await cambiar(id, { estado: "vendido" });
  assert.deepEqual(await era(id), { rubro: "vehiculos", tipo: "Auto", operacion: "venta", vendido: true, titulo: "Fiat Palio 2007", precio: 6500000, moneda: "ARS" });
  await cambiar(otro, { estado: "rechazado" });
  const r = await era(otro);
  assert.ok(!r || r.titulo === undefined);
});
