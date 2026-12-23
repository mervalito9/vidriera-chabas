// Pruebas de resistencia: que nada de lo que llega de afuera (o un disco lleno) apague el servidor, que los avisos venzan
// cuando corresponde y que la copia de seguridad se pueda restaurar de verdad. Copiar en tests/ y correr con npm test.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashearClave } from "../server/auth.ts";
import { observaciones } from "../shared/observaciones.ts";

const PUERTO = 3931, URL_BASE = `http://127.0.0.1:${PUERTO}`, CLAVE = "clave-de-prueba-larga";
const dir = mkdtempSync(join(tmpdir(), "vidriera-resist-")), dir2 = mkdtempSync(join(tmpdir(), "vidriera-restaurada-"));
const HASH = hashearClave(CLAVE);
const H = { "x-vidriera": "1", "content-type": "application/json", "user-agent": "Mozilla/5.0" };
let servidor: ChildProcess;

async function levantar(carpeta: string, extra: Record<string, string> = {}): Promise<ChildProcess> {
  const s = spawn(process.execPath, ["server/index.ts"], { env: { ...process.env, DATA_DIR: carpeta, PORT: String(PUERTO), ADMIN_PASSWORD_HASH: HASH, NODE_ENV: "test", ...extra }, stdio: "ignore" });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${URL_BASE}/api/salud`)).ok) return s; } catch { /* arrancando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("el servidor no arrancó");
}
const apagar = (s: ChildProcess) => new Promise<void>((ok) => { if (s.exitCode !== null) return ok(); s.once("exit", () => ok()); s.kill(); });
const vivo = async () => { await new Promise((r) => setTimeout(r, 150)); return servidor.exitCode === null && (await fetch(`${URL_BASE}/api/salud`)).ok; };
/** Pedido crudo (fetch «arregla» las direcciones raras antes de mandarlas). */
const crudo = (texto: string) => new Promise<string>((ok) => {
  const s = connect(PUERTO, "127.0.0.1", () => s.write(texto)); let r = "";
  s.on("data", (d) => { r += String(d); s.end(); }); s.on("close", () => ok(r)); s.on("error", () => ok(r));
});
async function entrar(): Promise<Record<string, string>> {
  const r = await fetch(`${URL_BASE}/api/admin/login`, { method: "POST", headers: H, body: JSON.stringify({ clave: CLAVE }) });
  return { ...H, cookie: (r.headers.get("set-cookie") ?? "").split(";")[0] ?? "" };
}
const aviso = (titulo: string, extra: Record<string, unknown> = {}) => ({ rubro: "vehiculos", tipo: "Auto", titulo, precio: "9500000", moneda: "ARS", pueblo: "Chabás", nombre: "Laura", telefono: "3464 555123", fotos: [], ...extra });
const conBase = <T>(f: (db: DatabaseSync) => T): T => { const db = new DatabaseSync(join(dir, "vidriera.db")); try { db.exec("PRAGMA busy_timeout = 5000"); return f(db); } finally { db.close(); } };

before(async () => { servidor = await levantar(dir); });
after(async () => { await apagar(servidor); rmSync(dir, { recursive: true, force: true }); rmSync(dir2, { recursive: true, force: true }); });

test("una dirección mal formada (GET //) no apaga el servidor", async () => {
  await crudo("GET // HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n");
  assert.ok(await vivo(), "el servidor se cayó");
});

test("cuerpos JSON que no son un objeto: 400, nunca 500", async () => {
  for (const cuerpo of ["null", "5", '"hola"']) {
    const r = await fetch(`${URL_BASE}/api/admin/login`, { method: "POST", headers: H, body: cuerpo });
    assert.ok(r.status >= 400 && r.status < 500, `${cuerpo} → ${r.status}`);
  }
});

test("bajadas de fotos cortadas a la mitad: no quedan archivos abiertos", { skip: !existsSync("/proc/self/fd") && "solo Linux" }, async () => {
  writeFileSync(join(dir, "fotos", "grande.jpg"), Buffer.alloc(8_000_000, 1));
  for (let i = 0; i < 20; i++) await new Promise<void>((ok) => {
    const s = connect(PUERTO, "127.0.0.1", () => s.write("GET /fotos/grande.jpg HTTP/1.1\r\nHost: localhost\r\n\r\n"));
    s.once("data", () => { s.destroy(); ok(); }); s.on("error", () => ok());
  });
  const abiertos = () => readdirSync(`/proc/${servidor.pid}/fd`).length;
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(abiertos() < 45, `quedaron ${abiertos()} archivos abiertos`);
});

test("vencen a los 90 días (usados a los 30), el teléfono deja de salir y renovar los trae de vuelta", async () => {
  const A = await entrar();
  const crear = async (a: object) => ((await (await fetch(`${URL_BASE}/api/admin/avisos`, { method: "POST", headers: A, body: JSON.stringify(a) })).json()) as { id: number }).id;
  const auto = await crear(aviso("Auto por vencer")), usado = await crear(aviso("Mesa usada", { rubro: "usados", tipo: "Hogar y muebles" }));
  const hace = (id: number, dias: number) => conBase((db) => db.prepare("UPDATE avisos SET publicado_en = ? WHERE id = ?").run(new Date(Date.now() - dias * 864e5).toISOString(), id));
  const ve = async (id: number) => (await fetch(`${URL_BASE}/api/avisos/${id}`)).status;
  hace(auto, 89.9); hace(usado, 29.9);
  assert.deepEqual([await ve(auto), await ve(usado)], [200, 200]);
  hace(auto, 90.1); hace(usado, 30.1);
  assert.deepEqual([await ve(auto), await ve(usado)], [404, 404]);
  assert.equal((await fetch(`${URL_BASE}/api/avisos/${auto}/contacto`, { method: "POST", headers: H })).status, 404);
  for (const id of [auto, usado]) await fetch(`${URL_BASE}/api/admin/avisos/${id}`, { method: "PATCH", headers: A, body: '{"renovar":true}' });
  assert.deepEqual([await ve(auto), await ve(usado)], [200, 200]);
});

test("cambiar la moneda no es una baja de precio; bajar el precio sí", async () => {
  const A = await entrar();
  const { id } = (await (await fetch(`${URL_BASE}/api/admin/avisos`, { method: "POST", headers: A, body: JSON.stringify(aviso("Corsa")) })).json()) as { id: number };
  const cambiar = (c: object) => fetch(`${URL_BASE}/api/admin/avisos/${id}`, { method: "PATCH", headers: A, body: JSON.stringify(c) });
  const anterior = async () => ((await (await fetch(`${URL_BASE}/api/avisos/${id}`)).json()) as { precioAnterior: number | null }).precioAnterior;
  await cambiar({ precio: 6000, moneda: "USD" }); assert.equal(await anterior(), null);
  await cambiar({ precio: 5500 }); assert.equal(await anterior(), 6000);
});

test("«% más que antes»: solo si el período anterior se midió completo", async () => {
  const A = await entrar();
  const dia = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(Date.now() - n * 864e5));
  conBase((db) => { db.exec("DELETE FROM estad"); const st = db.prepare("INSERT INTO estad (fecha, clave, valor) VALUES (?, 'personas', 20)"); for (let n = 0; n < 35; n++) st.run(dia(n)); });
  const pedir = async (d: number) => (await fetch(`${URL_BASE}/api/admin/estadisticas?dias=${d}`, { headers: A })).json();
  const r30 = await pedir(30);
  assert.equal(r30.anterior, null, "35 días medidos no alcanzan para comparar 30 contra 30");
  assert.ok(!observaciones(r30).some((x) => /que antes/.test(x)));
  assert.equal((await pedir(7)).anterior.personas, 140);
});

test("si no se puede anotar un error o contar un contacto (disco lleno), el sitio sigue y el contacto sale igual", async () => {
  const A = await entrar();
  const { id } = (await (await fetch(`${URL_BASE}/api/admin/avisos`, { method: "POST", headers: A, body: JSON.stringify(aviso("Gol con disco lleno")) })).json()) as { id: number };
  conBase((db) => db.exec("ALTER TABLE act_errores RENAME TO x_errores; ALTER TABLE estad_vis RENAME TO x_vis;"));
  try {
    const r = await fetch(`${URL_BASE}/api/avisos/${id}/contacto`, { method: "POST", headers: H });
    assert.equal(r.status, 200);
    assert.match(((await r.json()) as { url: string }).url, /wa\.me/);
    await fetch(`${URL_BASE}/no-existe`);
    assert.ok(await vivo(), "el servidor se cayó al anotar un error");
  } finally {
    if (servidor.exitCode === null) conBase((db) => db.exec("ALTER TABLE x_errores RENAME TO act_errores; ALTER TABLE x_vis RENAME TO estad_vis;"));
  }
});

/** Abre un zip sin comprimir (como el de la copia). */
function abrirZip(z: Buffer, destino: string): number {
  let i = 0, n = 0;
  while (z.readUInt32LE(i) === 0x04034b50) {
    const largo = z.readUInt32LE(i + 18), ln = z.readUInt16LE(i + 26), le = z.readUInt16LE(i + 28);
    const nombre = z.toString("utf8", i + 30, i + 30 + ln), desde = i + 30 + ln + le;
    mkdirSync(dirname(join(destino, nombre)), { recursive: true });
    writeFileSync(join(destino, nombre), z.subarray(desde, desde + largo));
    i = desde + largo; n++;
  }
  return n;
}

test("la copia de seguridad se restaura: mismos avisos, fotos y búsquedas (sin repetir)", async () => {
  const A = await entrar();
  const leer = async (h: Record<string, string>) => ({
    avisos: ((await (await fetch(`${URL_BASE}/api/admin/avisos`, { headers: h })).json()) as { ejemplo: boolean; id: number }[]).filter((a) => !a.ejemplo).sort((a, b) => a.id - b.id),
    busquedas: await (await fetch(`${URL_BASE}/api/admin/busquedas`, { headers: h })).json(),
  });
  await fetch(`${URL_BASE}/api/busquedas`, { method: "POST", headers: H, body: JSON.stringify({ rubro: "Casa", que: "Casa para alquilar", nombre: "Juan", telefono: "3464555123", permiso: true }) });
  const antes = await leer(A);
  assert.ok(antes.avisos.length > 0);
  const zip = Buffer.from(await (await fetch(`${URL_BASE}/api/admin/copia`, { headers: A })).arrayBuffer());
  await apagar(servidor);
  assert.ok(abrirZip(zip, dir2) >= 1);
  servidor = await levantar(dir2, { NODE_ENV: "development", DOLAR_REFERENCIA: "1500" }); // como en producción: carga las búsquedas iniciales
  assert.deepEqual(await leer(await entrar()), antes);
});
