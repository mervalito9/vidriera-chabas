// De punta a punta: un sitio con avisos → bajar la copia del panel → un sitio vacío → poner la copia → todo igual.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const raiz = mkdtempSync(join(tmpdir(), "vidriera-restaurar-"));
process.env.DATA_DIR = join(raiz, "este");
process.env.NODE_ENV = "test";
const { hashearClave } = await import("../server/auth.ts");
const { rescatar } = await import("../server/rescate.ts");
const { ponerDatos } = await import("../server/restaurar.ts");

const CLAVE = "clave-de-prueba-larga", HASH = hashearClave(CLAVE), H = { "x-vidriera": "1", "content-type": "application/json" };
const PNG = readFileSync(join(import.meta.dirname, "..", "web", "public", "assets", "img", "favicon-32.png"));
const procesos: ChildProcess[] = [];
const viejo = join(raiz, "viejo"), nuevo = join(raiz, "nuevo"), zip = join(raiz, "copia.zip");
const A = "http://127.0.0.1:3907", B = "http://127.0.0.1:3947";
let cookieA = "", cookieB = "";

async function levantar(dir: string, url: string): Promise<string> {
  const p = spawn(process.execPath, ["server/index.ts"], { env: { ...process.env, TMPDIR: raiz, DATA_DIR: dir, PORT: new URL(url).port, ADMIN_PASSWORD_HASH: HASH }, stdio: "ignore" });
  procesos.push(p);
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${url}/api/salud`)).ok) break; } catch { /* arrancando */ } await new Promise((ok) => setTimeout(ok, 100)); }
  const r = await fetch(`${url}/api/admin/login`, { method: "POST", headers: H, body: JSON.stringify({ clave: CLAVE }) });
  return (r.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}
const filas = (dir: string, t: string) => { const d = new DatabaseSync(join(dir, "vidriera.db"), { readOnly: true }); try { return d.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all().map((x) => ({ ...x })); } finally { d.close(); } };
const TABLAS = ["avisos", "fotos", "precios", "busquedas", "pedidos_avisos", "estad", "confirmaciones_wa"];
const correr = (...a: string[]) => { const r = spawnSync(process.execPath, ["scripts/restaurar.ts", ...a], { encoding: "utf8", env: { ...process.env, DATA_DIR: "" } }); return { codigo: r.status, texto: r.stdout + r.stderr }; };

before(async () => {
  cookieA = await levantar(viejo, A);
  for (let i = 1; i <= 4; i++) {
    const r = await fetch(`${A}/api/admin/avisos`, { method: "POST", headers: { ...H, cookie: cookieA }, body: JSON.stringify({ rubro: "vehiculos", tipo: "Auto", titulo: `Gol ${i} «ñandú»`, precio: String(9000 + i), moneda: "USD", pueblo: "Chabás", nombre: "Laura", telefono: "3464 555123", fotos: Array(i).fill(`data:image/png;base64,${PNG.toString("base64")}`) }) });
    const { id } = await r.json() as { id: number };
    if (i === 2) await fetch(`${A}/api/admin/avisos/${id}`, { method: "PATCH", headers: { ...H, cookie: cookieA }, body: JSON.stringify({ precio: 8000 }) });
    if (i === 4) await fetch(`${A}/api/admin/avisos/${id}`, { method: "DELETE", headers: { ...H, cookie: cookieA } });
  }
  await fetch(`${A}/api/busquedas`, { method: "POST", headers: H, body: JSON.stringify({ rubro: "inmuebles", que: "casa en alquiler", presupuesto: "", nombre: "Ana", telefono: "3464 555124" }) });
});
after(() => { for (const p of procesos) p.kill(); rmSync(raiz, { recursive: true, force: true }); });

test("la bajada exige sesión y no se guarda en ningún lado del camino", async () => {
  for (const ruta of ["copia", "copia?solo=datos", "respaldo"]) assert.equal((await fetch(`${A}/api/admin/${ruta}`)).status, 401);
  assert.equal((await fetch(`${A}/api/admin/respaldo`, { method: "POST", headers: H, body: "{}" })).status, 401);
  assert.equal((await fetch(`${A}/api/admin/respaldo`, { method: "POST", headers: { cookie: cookieA } })).status, 403, "otra página no puede pedir una copia");
  for (const x of ["respaldos/estado.json", "fotos/..%2Frespaldos%2Festado.json", "copia.zip"]) assert.equal((await fetch(`${A}/${x}`)).status, 404);
  const r = await fetch(`${A}/api/admin/copia`, { headers: { cookie: cookieA } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("cache-control") ?? "", /no-store/);
  const b = Buffer.from(await r.arrayBuffer());
  assert.equal(b.length, Number(r.headers.get("content-length")), "avisa el peso exacto");
  writeFileSync(zip, b);
  await new Promise((ok) => setTimeout(ok, 200)); // lo borra apenas termina de mandar
  assert.ok(!readdirSync(raiz).some((f) => /^vidriera-[0-9a-f]{24}\.db/.test(f)), "no deja la base suelta en el servidor");
  const datos = Buffer.from(await (await fetch(`${A}/api/admin/copia?solo=datos`, { headers: { cookie: cookieA } })).arrayBuffer());
  assert.ok(datos.length < b.length && !datos.includes("fotos/ejemplo"));
  const e = await (await fetch(`${A}/api/admin/respaldo`, { headers: { cookie: cookieA } })).json() as { afueraConFotos: string; vacia: boolean };
  assert.ok(e.afueraConFotos); assert.equal(e.vacia, false);
});

test("desde el panel no se puede pisar un sitio con avisos", async () => {
  for (const x of ["subir?desde=0&total=10", "restaurar"]) assert.equal((await fetch(`${A}/api/admin/respaldo/${x}`, { method: "POST", headers: { ...H, cookie: cookieA }, body: "{}" })).status, 409);
});

test("sitio vacío: se sube la copia de a pedazos, se pone y queda todo igual", async () => {
  cookieB = await levantar(nuevo, B);
  const b = readFileSync(zip), subir = (desde: number, hasta: number) => fetch(`${B}/api/admin/respaldo/subir?desde=${desde}&total=${b.length}`, { method: "POST", headers: { "x-vidriera": "1", cookie: cookieB }, body: b.subarray(desde, hasta) });
  const poner = () => fetch(`${B}/api/admin/respaldo/restaurar`, { method: "POST", headers: { ...H, cookie: cookieB }, body: "{}" });
  // Primero una subida cortada: se rechaza y no cambia nada.
  await subir(0, Math.floor(b.length / 2));
  const mala = await poner();
  assert.equal(mala.status, 422);
  assert.match(((await mala.json()) as { error: string }).error, /incompleto/);
  const p = Math.ceil(b.length / 3);
  await subir(0, p);
  await subir(p, 2 * p);
  assert.equal((await subir(p, 2 * p)).status, 200, "un reintento del mismo pedazo no lo duplica");
  assert.equal((await subir(2 * p + 5, b.length)).status, 409, "un hueco no pasa");
  await subir(2 * p, b.length);
  const r = await poner();
  assert.deepEqual(await r.json(), { avisos: 3, pedidos: 1, fotos: readdirSync(join(viejo, "fotos")).length, fotosQueFaltan: 0 });
  for (const t of TABLAS) assert.deepEqual(filas(nuevo, t), filas(viejo, t), t);
  for (const f of readdirSync(join(viejo, "fotos"))) assert.ok(readFileSync(join(viejo, "fotos", f)).equals(readFileSync(join(nuevo, "fotos", f))), f);
  assert.ok(!readdirSync(join(nuevo, "respaldos")).some((f) => f.includes(".tmp")));
  // Y anda: sigue la sesión, se ve el sitio, y el número del aviso borrado no se vuelve a usar.
  assert.equal(((await (await fetch(`${B}/api/avisos?rubro=vehiculos`)).json()) as { total: number }).total, 3);
  const nuevoAviso = await (await fetch(`${B}/api/admin/avisos`, { method: "POST", headers: { ...H, cookie: cookieB }, body: JSON.stringify({ rubro: "vehiculos", tipo: "Auto", titulo: "Otro más", precio: "1", moneda: "USD", pueblo: "Chabás", nombre: "Ana", telefono: "3464 555123", fotos: [] }) })).json() as { id: number };
  const maximo = Math.max(...filas(viejo, "avisos").map((x) => Number(x.id)));
  assert.equal(nuevoAviso.id, maximo + 2);
});

test("el script: revisa sin tocar nada, llena una carpeta nueva y no pisa sin permiso", () => {
  assert.match(correr(zip, "--revisar").texto, /La copia está sana. Trae: 3 avisos, 1 pedidos/);
  const c = join(raiz, "script");
  assert.match(correr(zip, "--en", c).texto, /Quedaron: 3 avisos/);
  for (const t of TABLAS) assert.deepEqual(filas(c, t), filas(viejo, t), t);
  const otra = correr(zip, "--en", c);
  assert.equal(otra.codigo, 1); assert.match(otra.texto, /ya tiene avisos/);
  assert.match(correr(zip, "--en", c, "--reemplazar").texto, /Antes guardé[^]*Quedaron: 3 avisos/);
  writeFileSync(join(raiz, "cortada.zip"), readFileSync(zip).subarray(0, 5000));
  const rota = correr(join(raiz, "cortada.zip"), "--en", join(raiz, "rota"));
  assert.equal(rota.codigo, 1); assert.match(rota.texto, /incompleto/);
  const b = readFileSync(zip); b[Math.floor(b.length / 2)]! ^= 0xff; writeFileSync(join(raiz, "danada.zip"), b);
  assert.match(correr(join(raiz, "danada.zip"), "--revisar").texto, /dañad/);
});

test("copia de una versión vieja del sitio: las columnas nuevas quedan con su valor; si algo falla, no cambia nada", () => {
  const v = join(raiz, "antigua.db"), a = new DatabaseSync(v);
  a.exec("CREATE TABLE avisos (id INTEGER PRIMARY KEY AUTOINCREMENT, titulo TEXT NOT NULL); INSERT INTO avisos (titulo) VALUES ('uno'), ('dos'); CREATE TABLE extra (x TEXT); INSERT INTO extra VALUES ('sigue')");
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE avisos (id INTEGER PRIMARY KEY AUTOINCREMENT, titulo TEXT NOT NULL, quien TEXT NOT NULL DEFAULT ''); INSERT INTO avisos (titulo) VALUES ('ejemplo'); CREATE TABLE fotos (id INTEGER PRIMARY KEY, aviso_id INTEGER REFERENCES avisos(id) ON DELETE CASCADE); INSERT INTO fotos VALUES (1, 1)");
  ponerDatos(db, v);
  assert.deepEqual(db.prepare("SELECT titulo, quien FROM avisos").all().map((x) => ({ ...x })), [{ titulo: "uno", quien: "" }, { titulo: "dos", quien: "" }]);
  assert.equal(db.prepare("SELECT x FROM extra").get()?.x, "sigue");
  a.exec("DROP TABLE extra; CREATE TABLE extra (x TEXT, y TEXT); INSERT INTO extra VALUES ('a', 'b'); CREATE TABLE zzz (id INTEGER PRIMARY KEY, a TEXT); INSERT INTO zzz (a) VALUES (NULL); DELETE FROM avisos");
  a.close();
  db.exec("CREATE TABLE zzz (id INTEGER PRIMARY KEY, a TEXT NOT NULL)");
  assert.throws(() => ponerDatos(db, v));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM avisos").get()?.n, 2, "quedó como estaba");
});

test("rescate: con la base rota, el sitio vuelve con la copia del día pedido, una sola vez", async () => {
  const c = join(raiz, "rescate"), r = join(c, "respaldos");
  mkdirSync(r, { recursive: true });
  assert.match(rescatar(c, "ultima"), /ninguna copia sana/);
  const sana = new DatabaseSync(join(viejo, "vidriera.db"));
  sana.prepare("VACUUM INTO ?").run(join(r, "base-20261220-070000.db"));
  sana.close();
  copyFileSync(join(r, "base-20261220-070000.db"), join(r, "base-20261219-070000.db"));
  writeFileSync(join(r, "base-20261221-070000.db"), "trucha");
  writeFileSync(join(c, "vidriera.db"), "rota ".repeat(5000));
  assert.match(rescatar(c, "cualquiera"), /No toqué nada/);
  assert.match(rescatar(c, "2026-12-19"), /base-20261219/);
  assert.equal(filas(c, "avisos").filter((x) => !x.ejemplo).length, 3);
  assert.ok(existsSync(join(r, "reemplazada", "vidriera.db")));
  assert.equal(rescatar(c, "2026-12-19"), "", "el próximo arranque no repite");
  // El servidor de verdad, con la base rota y la variable puesta
  writeFileSync(join(c, "vidriera.db"), "rota ".repeat(5000));
  process.env.RESTAURAR_COPIA = "ultima";
  try { await levantar(c, "http://127.0.0.1:3957"); } finally { delete process.env.RESTAURAR_COPIA; }
  assert.equal(((await (await fetch("http://127.0.0.1:3957/api/avisos?rubro=vehiculos")).json()) as { total: number }).total, 3);
});
