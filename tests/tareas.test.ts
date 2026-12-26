import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashearClave } from "../server/auth.ts";
import { calidad, mensajeFalta, mensajeSigue, mismoAviso, paraMirar, tareas } from "../shared/tareas.ts";
import type { AvisoAdmin, Busqueda, Gestion } from "../shared/tipos.ts";

const AHORA = Date.parse("2026-12-24T12:00:00Z"), dia = (d: number) => new Date(AHORA + d * 864e5).toISOString();
const A = (id: number, e: Partial<AvisoAdmin> = {}): AvisoAdmin => ({ id, rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo: `Auto ${id}`, precio: 9_000_000, moneda: "ARS", pueblo: "Chabás", zona: "", descripcion: "Muy cuidado, siempre en cochera.", datos: ["2016", "90.000 km"], permuta: false, financia: false, fotos: ["/fotos/a.jpg", "/fotos/b.jpg", "/fotos/c.jpg"], anunciante: "", quien: "dueno", publica: "", ejemplo: false, reservado: false, destacado: false, publicadoEn: dia(-5), venceEn: dia(85), precioAnterior: null, condiciones: null, lat: null, lng: null, foco: null, calendario: null, mejora: null, estado: "publicado", nombre: "Ana Paz", telefono: `346440${1000 + id}`, vistas: 20, contactos: 1, creadoEn: dia(-5), ...e });
const B = (id: number, e: Partial<Busqueda> = {}): Busqueda => ({ id, rubro: "inmuebles", que: "Alquiler de casa", presupuesto: "", nombre: "Juan Ruiz", telefono: `346450${1000 + id}`, creadoEn: dia(-3), permiso: true, titulo: "Alquiler de casa", detalle: "", directo: false, publicaDesde: dia(-3), ...e });
const G = (clave: string, d: number, accion: Gestion["accion"] = "mandado", veces = 1): Gestion => ({ clave, accion, veces, fecha: dia(d) });
const T = (avisos: AvisoAdmin[], busquedas: Busqueda[] = [], gestiones: Gestion[] = []) => tareas({ avisos, busquedas, porAvisar: [], gestiones, sitio: "https://x.ar", ahora: AHORA });
const texto = (wa: string) => decodeURIComponent(wa.split("text=")[1] ?? "");

test("semáforo: completo, le faltan cosas, flojo", () => {
  assert.equal(calidad(A(1)).nivel, "bien");
  assert.deepEqual([calidad(A(1, { precio: null })).nivel, calidad(A(1, { precio: null })).faltas.map((f) => f.que)], ["regular", ["precio"]]);
  assert.equal(calidad(A(1, { fotos: [] })).nivel, "flojo");
  assert.equal(calidad(A(1, { telefono: "" })).nivel, "flojo");
  assert.deepEqual(calidad(A(1, { datos: [] })).faltas.map((f) => f.que), ["año", "km"]);
  assert.deepEqual(calidad(A(1, { rubro: "inmuebles", tipo: "Casa", operacion: "alquiler", datos: ["2 dormitorios"] })).faltas.map((f) => f.que), ["requisitos"]);
});

test("un aviso sano no da trabajo, y los reservados, vendidos y de ejemplo tampoco", () => {
  assert.deepEqual(T([A(1), A(2, { estado: "vendido", fotos: [] }), A(3, { ejemplo: true, fotos: [] }), A(4, { reservado: true, fotos: [] })]).hacer, []);
});

test("orden: aprobar, después lo que mueve a quien busca, y al final lo que no apura", () => {
  const r = T([A(1, { estado: "pendiente" }), A(2, { fotos: [] }), A(3, { venceEn: dia(-2) }), A(4, { venceEn: dia(45), publicadoEn: dia(-45) }), A(5, { vistas: 60, contactos: 0, publicadoEn: dia(-9) })],
    [B(1), B(2), B(3, { publicaDesde: null })]);
  assert.deepEqual(r.hacer.map((t) => t.clase), ["pendiente", "oferta", "publicar", "vence", "falta", "interes", "sigue"]);
});

test("una persona con varios avisos recibe un solo mensaje", () => {
  const tel = "3464555111", r = T([A(1, { telefono: tel, venceEn: dia(-1) }), A(2, { telefono: tel, venceEn: dia(3) }), A(3, { venceEn: dia(3) })]).hacer;
  assert.equal(r.length, 2);
  assert.equal(r[0]!.porque, "1 venció y no se ve y 1 vence esta semana");
  assert.match(texto(r[0]!.wa), /• Auto 1 \(venció, ahora no se ve\)\n• Auto 2\n/);
});

test("no se hace dos veces: lo mandado espera, vuelve a los 5 días, y a la segunda no insiste", () => {
  const flojo = [A(1, { fotos: [] })];
  assert.equal(T(flojo).hacer.length, 1);
  const uno = T(flojo, [], [G("falta:1", -1)]);
  assert.deepEqual([uno.hacer.length, uno.esperando.length], [0, 1]);
  const seis = T(flojo, [], [G("falta:1", -6)]);
  assert.match(seis.hacer[0]!.porque, /Le escribiste hace 6 días/); assert.match(texto(seis.hacer[0]!.wa), /te escribo de nuevo/);
  const dos = T(flojo, [], [G("falta:1", -6, "mandado", 2)]);
  assert.deepEqual([dos.hacer.length, dos.esperando.length], [0, 0]);
  assert.equal(T([A(1)], [], [G("falta:1", -1)]).esperando.length, 0); // ya mandó las fotos: se va sola
});

test("a la misma persona no se le escribe por otra cosa en la misma semana, salvo que venza", () => {
  const tel = "3464555111", l = [A(1, { telefono: tel, fotos: [] }), A(2, { telefono: tel, vistas: 90, contactos: 0, publicadoEn: dia(-9) }), A(3, { telefono: tel, venceEn: dia(-1) })];
  assert.deepEqual(T(l, [], [G("falta:1", -2)]).hacer.map((t) => t.clase), ["vence"]);
});

test("«Ahora no» esconde una semana; «nunca», para siempre; renovar cierra la charla", () => {
  const v = [A(1, { venceEn: dia(3) })];
  assert.equal(T(v, [], [G("sigue:1", -3, "luego", 0)]).hacer.length, 0);
  assert.equal(T(v, [], [G("sigue:1", -8, "luego", 0)]).hacer.length, 1);
  assert.equal(T([], [B(1, { publicaDesde: null })], [G("publicar:1", -300, "nunca", 0)]).hacer.length, 0);
  // Le escribió, contestó, se renovó, y pasaron 85 días: vuelve a proponerse limpio.
  const r = T([A(1, { venceEn: dia(5) })], [], [G("sigue:1", -86)]);
  assert.equal(r.hacer.length, 1); assert.doesNotMatch(r.hacer[0]!.porque, /Le escribiste/);
});

test("repetidos: el mismo aviso dos veces sí, dos autos parecidos no", () => {
  const t = { telefono: "3464555111" };
  assert.ok(mismoAviso(A(1, { ...t, titulo: "Honda XR 190 2024" }), A(2, { ...t, titulo: "Honda XR190 2024" })));
  assert.ok(!mismoAviso(A(1, { ...t, titulo: "Fiat Cronos" }), A(2, { ...t, titulo: "Fiat Cronos", datos: ["2020", "40.000 km"] })));
  assert.ok(!mismoAviso(A(1, { titulo: "Fiat Cronos" }), A(2, { titulo: "Fiat Cronos" }))); // de dos personas
  const r = T([A(1, { ...t, titulo: "Fiat Cronos", fotos: ["a", "b", "c", "d"] }), A(2, { ...t, titulo: "Fiat Cronos" })]).hacer;
  assert.deepEqual(r.map((x) => [x.clase, x.sobra?.id]), [["repetido", 2]]);
});

test("salir a conseguir: solo si hay pedidos a la vista y casi no hay oferta", () => {
  const casa = (id: number) => A(id, { rubro: "inmuebles", tipo: "Casa", operacion: "alquiler", datos: ["2 dormitorios"], condiciones: {} as never });
  assert.equal(T([], [B(1)]).hacer.length, 0);
  assert.equal(T([], [B(1), B(2)]).hacer[0]!.titulo, "2 pedidos de casa o departamento para alquilar");
  assert.equal(T([casa(1)], [B(1), B(2)]).hacer.length, 0);
  assert.equal(T([], [B(1), B(2, { telefono: "3464501001" })]).hacer.length, 0); // la misma persona, dos pedidos
});

test("mensajes: hablan de lo que es, y nunca prometen", () => {
  assert.match(mensajeSigue([A(1, { operacion: "alquiler", venceEn: dia(3) })], AHORA), /vence en 3 días\. ¿Sigue disponible o ya lo alquilaste\?/);
  assert.match(mensajeFalta([A(1, { precio: null })]), /^Hola Ana! Soy Felipe, de Vidriera Chabás\. Para completar tu aviso «Auto 1» me falta:\n\n• el precio\n/);
  assert.equal(paraMirar(A(1, { descripcion: "Se vende sin papeles" })), "sin papeles");
  assert.equal(paraMirar(A(1, { titulo: "Balanza de precisión" })), "");
});

// ---------- servidor: anotar y deshacer ----------
const PUERTO = 3905, U = `http://127.0.0.1:${PUERTO}/api`, dir = mkdtempSync(join(tmpdir(), "vidriera-hoy-"));
let srv: ChildProcess, cookie = "";
const api = async (m: string, r: string, c?: unknown) => { const x = await fetch(`${U}/${r}`, { method: m, headers: { "x-vidriera": "1", "content-type": "application/json", cookie }, body: c === undefined ? undefined : JSON.stringify(c) }); return { s: x.status, d: (await x.json()) as any, c: x.headers.get("set-cookie") }; }; // eslint-disable-line
before(async () => {
  srv = spawn(process.execPath, ["server/index.ts"], { env: { ...process.env, DATA_DIR: dir, PORT: String(PUERTO), ADMIN_PASSWORD_HASH: hashearClave("clave-larga-de-prueba"), NODE_ENV: "test" }, stdio: "ignore" });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${U}/salud`)).ok) break; } catch { /* arrancando */ } await new Promise((r) => setTimeout(r, 100)); }
  cookie = ((await api("POST", "admin/login", { clave: "clave-larga-de-prueba" })).c ?? "").split(";")[0]!;
});
after(() => { srv.kill(); rmSync(dir, { recursive: true, force: true }); });
const nuevo = async (e: Record<string, unknown> = {}) => (await api("POST", "admin/avisos", { rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo: "Gol Trend 2015", precio: "9500000", moneda: "ARS", pueblo: "Chabás", nombre: "Laura", telefono: "3464555123", fotos: [], datos: ["2015"], ...e })).d.id as number;
const ver = async (id: number) => (await api("GET", "admin/avisos?estado=")).d.find((a: { id: number }) => a.id === id);

test("deshacer deja el aviso igual, y una sola vez", async () => {
  const id = await nuevo(), antes = await ver(id);
  for (const c of [{ estado: "vendido" }, { estado: "rechazado" }, { renovar: true }, { reservado: true }, { anunciante: "Autos SA", quien: "agencia" }]) {
    const { d } = await api("PATCH", `admin/avisos/${id}`, c);
    assert.equal((await api("POST", "admin/deshacer", { claves: [d.deshacer] })).s, 200);
    assert.deepEqual(await ver(id), antes, JSON.stringify(c));
    assert.equal((await api("POST", "admin/deshacer", { claves: [d.deshacer] })).s, 409);
  }
  const p = await api("PATCH", `admin/avisos/${id}`, { precio: "9000000" });
  assert.equal(p.d.deshacer, undefined); // el precio tiene historial propio
});

test("deshacer no pisa un cambio hecho después", async () => {
  const id = await nuevo({ titulo: "Clio 2010" });
  const { d } = await api("PATCH", `admin/avisos/${id}`, { estado: "vendido" });
  await new Promise((r) => setTimeout(r, 5));
  await api("PATCH", `admin/avisos/${id}`, { titulo: "Clio Mio 2010" });
  assert.equal((await api("POST", "admin/deshacer", { claves: [d.deshacer] })).s, 409);
  assert.equal((await ver(id)).estado, "vendido");
});

test("deshacer un pedido borrado lo trae de vuelta con lo que ya se le había mandado", async () => {
  const id = await nuevo({ titulo: "Honda Wave", tipo: "Moto" });
  await api("POST", "busquedas", { rubro: "Moto", que: "Honda Wave", nombre: "Juan", telefono: "3464409999", permiso: true });
  const p = (await api("GET", "admin/por-avisar")).d[0];
  assert.equal(p.avisos[0].id, id);
  await api("POST", `admin/por-avisar/${p.id}`, { avisos: [id], accion: "avisado" });
  const antes = (await api("GET", "admin/busquedas")).d;
  const { d } = await api("DELETE", `admin/busquedas/${p.id}`);
  assert.equal((await api("GET", "admin/busquedas")).d.length, antes.length - 1);
  assert.equal((await api("POST", "admin/deshacer", { claves: [d.deshacer] })).s, 200);
  assert.deepEqual((await api("GET", "admin/busquedas")).d, antes);
  assert.deepEqual((await api("GET", "admin/por-avisar")).d, []); // sigue anotado
});

test("gestiones: se anotan, cuentan las veces, se deshacen y exigen sesión", async () => {
  await api("POST", "admin/gestiones", { claves: ["falta:1", "falta:2"], accion: "mandado" });
  const { d } = await api("POST", "admin/gestiones", { claves: ["falta:1"], accion: "mandado" });
  const l = async () => Object.fromEntries((await api("GET", "admin/gestiones")).d.map((g: Gestion) => [g.clave, `${g.accion} ${g.veces}`]));
  assert.deepEqual(await l(), { "falta:1": "mandado 2", "falta:2": "mandado 1" });
  await api("POST", "admin/deshacer", { claves: [d.deshacer] });
  assert.deepEqual(await l(), { "falta:1": "mandado 1", "falta:2": "mandado 1" });
  for (const c of [{ claves: ["DROP TABLE"], accion: "mandado" }, { claves: [], accion: "mandado" }, { claves: ["falta:1"], accion: "borrar" }]) assert.equal((await api("POST", "admin/gestiones", c)).s, 400);
  for (const r of ["gestiones", "deshacer"]) assert.equal((await fetch(`${U}/admin/${r}`, { method: "POST", headers: { "x-vidriera": "1", "content-type": "application/json" }, body: "{}" })).status, 401);
});
