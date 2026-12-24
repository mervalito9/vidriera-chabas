import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashearClave } from "../server/auth.ts";
import { claveDemanda, contarDemanda } from "../shared/demanda.ts";
import { esEventoValido } from "../server/estad.ts";

const P = (titulo: string, telefono = "", rubro = "inmuebles", detalle = "") => ({ rubro, titulo, que: "", detalle, presupuesto: "", telefono, texto: titulo });

test("demanda: separa vivienda, local, compra, terreno y vehículos; lo dudoso no cuenta", () => {
  const d = contarDemanda([
    P("Alquiler de casa o dpto"), P("Alquiler de casa"), P("Alquiler de local"), P("Casa para comprar"), P("Terreno"),
    P("Casa o departamento para alquilar", "a", "Casa o departamento para alquilar"), P("Auto hasta $8 millones", "b", "Auto o camioneta"), P("Moto", "b", "Moto"),
    P("Casa"), P("algo lindo"),
  ]);
  assert.equal(d["alquiler-vivienda"]?.personas, 3);
  assert.equal(d["alquiler-local"]?.personas, 1);
  assert.equal(d["venta-vivienda"]?.personas, 1);
  assert.equal(d.terreno?.personas, 1);
  assert.equal(d.auto?.personas, 1);
  assert.equal(d.moto?.personas, 1);
  assert.deepEqual(contarDemanda([]), {});
});
test("demanda: la misma persona cuenta una sola vez", () => {
  const d = contarDemanda([P("Alquiler de casa", "549346411"), P("Alquiler de departamento", "549346411"), P("Alquiler de casa", "549346422")]);
  assert.equal(d["alquiler-vivienda"]?.personas, 2);
  assert.deepEqual(d["alquiler-vivienda"]?.pedidos, ["Alquiler de casa", "Alquiler de departamento"]);
});
test("demanda: a qué se compara lo que se publica", () => {
  assert.equal(claveDemanda("inmuebles", "Departamento", "alquiler"), "alquiler-vivienda");
  assert.equal(claveDemanda("inmuebles", "Terreno", "venta"), "terreno");
  assert.equal(claveDemanda("vehiculos", "Camión o acoplado", "venta"), "");
  assert.equal(claveDemanda("usados", "Otros", "venta"), "");
});
test("los pasos del formulario se pueden medir", () => {
  assert.ok(esEventoValido("b:form:fotos"));
  assert.ok(!esEventoValido("b:form:otra"));
});

// ---------- por la API ----------
const PUERTO = 3904, U = `http://127.0.0.1:${PUERTO}`, H = { "x-vidriera": "1", "content-type": "application/json" };
const dir = mkdtempSync(join(tmpdir(), "vidriera-demanda-"));
let servidor: ChildProcess;
before(async () => {
  servidor = spawn(process.execPath, ["server/index.ts"], { env: { ...process.env, DATA_DIR: dir, PORT: String(PUERTO), ADMIN_PASSWORD_HASH: hashearClave("clave-de-prueba-larga"), NODE_ENV: "test" }, stdio: "ignore" });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${U}/api/salud`)).ok) return; } catch { /* arrancando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("el servidor no arrancó");
});
after(() => { servidor.kill(); rmSync(dir, { recursive: true, force: true }); });

test("GET /api/demanda: cuenta solo lo que está a la vista en «Se busca» y nunca muestra datos personales", async () => {
  const ver = async () => (await fetch(`${U}/api/demanda`)).json();
  const inicial = (await ver())["alquiler-vivienda"]?.personas ?? 0; // los pedidos que el servidor carga la primera vez
  const r = await fetch(`${U}/api/admin/login`, { method: "POST", headers: H, body: JSON.stringify({ clave: "clave-de-prueba-larga" }) });
  const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0]!;
  const dejar = async (permiso: boolean) => (await (await fetch(`${U}/api/busquedas`, { method: "POST", headers: H, body: JSON.stringify({ rubro: "Casa o departamento para alquilar", que: "Casa, llamar al 3464 401234", nombre: "Beto", telefono: "3464401234", permiso }) })).json()).id as number;
  const mostrar = (id: number, publica: boolean) => fetch(`${U}/api/admin/busquedas/${id}`, { method: "PATCH", headers: { ...H, cookie }, body: JSON.stringify({ publica }) });
  const a = await dejar(true), b = await dejar(true);
  assert.equal((await ver())["alquiler-vivienda"]?.personas ?? 0, inicial, "sin revisar no cuenta");
  await mostrar(a, true); await mostrar(b, true);
  const d = await ver();
  assert.equal(d["alquiler-vivienda"].personas, inicial + 1, "dos pedidos del mismo teléfono son una persona");
  assert.ok(!/Beto|3464|401234|telefono|nombre/.test(JSON.stringify(d)));
  await mostrar(a, false); await mostrar(b, false);
  assert.equal((await ver())["alquiler-vivienda"]?.personas ?? 0, inicial, "si Felipe lo oculta, deja de contar");
});
