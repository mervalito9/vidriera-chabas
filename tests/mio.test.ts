// Link privado del dueño (server/mio.ts): seguridad y reglas, de punta a punta contra un servidor de verdad con base temporal.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const dir = mkdtempSync(join(tmpdir(), "vidriera-mio-")), dir2 = mkdtempSync(join(tmpdir(), "vidriera-mio2-"));
process.env.DATA_DIR = dir2; // los módulos que se importan acá usan otra base que la del servidor
process.env.NODE_ENV = "test";
const { hashearClave } = await import("../server/auth.ts");

const PUERTO = 3942, U = `http://127.0.0.1:${PUERTO}`, CLAVE = "clave-de-prueba-larga";
const H = { "x-vidriera": "1", "content-type": "application/json" };
const PNG = `data:image/png;base64,${readFileSync(join(import.meta.dirname, "..", "web", "public", "assets", "img", "favicon-32.png")).toString("base64")}`;
const env = { ...process.env, DATA_DIR: dir, PORT: String(PUERTO), ADMIN_PASSWORD_HASH: hashearClave(CLAVE), NODE_ENV: "test", NOINDEX: "0", SITE_URL: "", TRUST_PROXY: "1" };
let servidor: ChildProcess, registro = "", galleta = "", base: DatabaseSync, ip = 1;

// Cada prueba sale de una IP distinta, para no chocar con el límite de pedidos.
const pedir = (metodo: string, ruta: string, cuerpo?: unknown, h: Record<string, string> = {}) =>
  fetch(`${U}/api/${ruta}`, { method: metodo, headers: { ...H, "x-real-ip": `10.0.0.${ip}`, ...h }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
const admin = (metodo: string, ruta: string, cuerpo?: unknown) => pedir(metodo, `admin/${ruta}`, cuerpo, { cookie: galleta });
const ver = (llave: string) => pedir("GET", "mio", undefined, { "x-llave": llave });
const cambiar = (llave: string, accion: string, valor?: unknown, confirmo?: boolean) => pedir("POST", "mio", { accion, valor, confirmo }, { "x-llave": llave });
const datos = (extra: Record<string, unknown> = {}) => ({ rubro: "vehiculos", tipo: "Auto", titulo: "Gol Trend 2015", precio: "9500", moneda: "USD", pueblo: "Chabás", nombre: "Laura Gómez", telefono: "3464 555123", descripcion: "Muy cuidado", fotos: [PNG], ...extra });
async function nuevo(extra: Record<string, unknown> = {}): Promise<{ id: number; llave: string }> {
  ip++;
  const r = await admin("POST", "avisos", datos(extra));
  assert.equal(r.status, 201);
  const { id } = await r.json() as { id: number };
  return { id, llave: await linkDe(id) };
}
async function linkDe(id: number): Promise<string> {
  const r = await admin("POST", `dueno/${id}`, {});
  assert.equal(r.status, 201);
  const { url, wa } = await r.json() as { url: string; wa: string };
  const llave = /^http:\/\/127\.0\.0\.1:3942\/#mi-aviso--([0-9a-f]{48})$/.exec(url)?.[1] ?? "";
  assert.ok(llave, url);
  assert.ok(wa.startsWith("https://wa.me/5493464555123?text=") && decodeURIComponent(wa).includes(url));
  return llave;
}
const cambios = async () => (await (await admin("GET", "dueno")).json() as { cambios: { id: number; avisoId: number; accion: string; antes: string; ahora: string; deshecho: boolean }[] }).cambios;
const publico = (id: number) => fetch(`${U}/api/avisos/${id}`);
const envejecer = (id: number, dias: number) => base.prepare("UPDATE avisos SET publicado_en = ? WHERE id = ?").run(new Date(Date.now() - dias * 864e5).toISOString(), id);

before(async () => {
  servidor = spawn(process.execPath, ["server/index.ts"], { env });
  servidor.stdout?.on("data", (d) => { registro += d; });
  servidor.stderr?.on("data", (d) => { registro += d; });
  for (let i = 0; ; i++) {
    if (await fetch(`${U}/api/salud`).then((r) => r.ok, () => false)) break;
    if (i > 80) throw new Error(`no arrancó: ${registro}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  galleta = (await pedir("POST", "admin/login", { clave: CLAVE })).headers.get("set-cookie")?.split(";")[0] ?? "";
  base = new DatabaseSync(join(dir, "vidriera.db"));
  base.exec("PRAGMA busy_timeout = 5000");
});
after(() => { base?.close(); servidor.kill(); rmSync(dir, { recursive: true, force: true }); rmSync(dir2, { recursive: true, force: true }); });

test("con la llave se ve solo lo del aviso: sin nombre, teléfono ni nada interno, y sin caché", async () => {
  const { id, llave } = await nuevo();
  const r = await ver(llave);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  assert.match(r.headers.get("x-robots-tag") ?? "", /noindex/);
  const texto = await r.text(), a = JSON.parse(texto) as Record<string, unknown>;
  assert.equal(a.id, id);
  assert.deepEqual(Object.keys(a).sort(), ["alcance", "contactos", "estado", "foto", "id", "moneda", "operacion", "pausado", "pedidos", "precio", "precios", "pueblo", "puedeRenovar", "puedeVolver", "quedanPedidos", "quedanPrecios", "reservado", "rubro", "semana", "titulo", "venceEn", "vencido", "vistas"]);
  assert.doesNotMatch(texto, /555123|Laura|G\u00f3mez|telefono|huella/);
  assert.equal(texto.includes(llave), false);
});

test("sin llave, con otra o con basura: siempre el mismo 404", async () => {
  await nuevo();
  const malas = ["", "0".repeat(48), "x", "a".repeat(47), "' OR 1=1 --", "%", "A".repeat(48), "a".repeat(5000)];
  const dichos = new Set<string>();
  for (const m of malas) { const r = await ver(m); assert.equal(r.status, 404); dichos.add(await r.text()); }
  dichos.add(await (await pedir("GET", "mio")).text());
  assert.equal(dichos.size, 1);
  assert.equal((await cambiar("0".repeat(48), "vendido")).status, 404);
  // La llave en la dirección no sirve: así nadie la termina usando ahí.
  const { llave } = await nuevo();
  assert.equal((await pedir("GET", `mio?llave=${llave}`)).status, 404);
  assert.equal((await pedir("GET", `mio/${llave}`)).status, 404);
});

test("una llave no toca otro aviso, aunque el pedido diga otro número", async () => {
  const uno = await nuevo(), dos = await nuevo({ titulo: "Corsa 2008" });
  await pedir("POST", "mio", { accion: "precio", valor: 9000, id: dos.id, avisoId: dos.id, aviso_id: dos.id }, { "x-llave": uno.llave });
  assert.equal((await (await publico(uno.id)).json() as { precio: number }).precio, 9000);
  assert.equal((await (await publico(dos.id)).json() as { precio: number }).precio, 9500);
});

test("la llave no abre el panel, y las rutas del panel piden sesión", async () => {
  const { id, llave } = await nuevo();
  for (const [m, r] of [["GET", "dueno"], ["POST", `dueno/${id}`], ["DELETE", `dueno/${id}`], ["PATCH", "dueno/1"], ["GET", "avisos"]] as const)
    assert.equal((await pedir(m, `admin/${r}`, m === "GET" ? undefined : {}, { "x-llave": llave })).status, 401, r);
  assert.equal((await ver(llave)).status, 200);
});

test("desde otra página no se puede (CSRF)", async () => {
  const { llave } = await nuevo();
  const r = await fetch(`${U}/api/mio`, { method: "POST", headers: { "content-type": "application/json", "x-llave": llave, "x-real-ip": "10.0.1.1" }, body: '{"accion":"vendido"}' });
  assert.equal(r.status, 403);
  assert.equal((await pedir("POST", "mio", { accion: "vendido" }, { "x-llave": llave, origin: "https://otro.com" })).status, 403);
});

test("en la base queda solo la huella; ni la base ni los registros tienen la llave", async () => {
  const { id, llave } = await nuevo();
  await ver(llave);
  await cambiar(llave, "reservado", true);
  await cambiar(llave, "cualquiera");
  const f = base.prepare("SELECT * FROM mio_links WHERE aviso_id = ?").get(id) as Record<string, string>;
  assert.match(f.huella!, /^[0-9a-f]{64}$/);
  assert.notEqual(f.huella, llave);
  for (const a of ["vidriera.db", "vidriera.db-wal"]) if (existsSync(join(dir, a))) assert.equal(readFileSync(join(dir, a)).includes(llave), false, a);
  assert.equal(registro.includes(llave), false);
  assert.equal((await (await admin("GET", "actividad?periodo=24h")).text()).includes(llave), false);
  assert.equal((await (await admin("GET", "dueno")).text()).includes(f.huella!), false);
});

test("uno por aviso: el nuevo anula al anterior; anular, cambiar el WhatsApp, rechazar o borrar lo cortan", async () => {
  const { id, llave } = await nuevo();
  const otra = await linkDe(id);
  assert.notEqual(otra, llave);
  assert.equal((await ver(llave)).status, 404);
  assert.equal((await ver(otra)).status, 200);
  await admin("DELETE", `dueno/${id}`);
  assert.equal((await ver(otra)).status, 404);
  const tres = await linkDe(id);
  assert.equal((await admin("PUT", `avisos/${id}`, datos({ telefono: "3464 555123", fotos: [] }))).status, 200);
  assert.equal((await ver(tres)).status, 200, "editar sin tocar el teléfono no lo corta");
  await admin("PUT", `avisos/${id}`, datos({ telefono: "3464 555999", fotos: [] }));
  assert.equal((await ver(tres)).status, 404);
  const { id: id2, llave: l2 } = await nuevo();
  await admin("PATCH", `avisos/${id2}`, { estado: "rechazado" });
  assert.equal((await ver(l2)).status, 404);
  assert.equal((await cambiar(l2, "volver")).status, 404);
  await admin("DELETE", `avisos/${id2}`);
  assert.equal((base.prepare("SELECT COUNT(*) AS n FROM mio_links WHERE aviso_id = ?").get(id2) as { n: number }).n, 0);
  assert.equal((await admin("POST", "dueno/999999", {})).status, 404);
});

test("no aparece en el sitemap, robots ni en la página", async () => {
  const { llave } = await nuevo();
  for (const r of ["sitemap.xml", "robots.txt", "", "avisos"]) {
    const t = await (await fetch(`${U}/${r}`)).text();
    assert.equal(t.includes("mi-aviso") || t.includes(llave), false, r);
  }
});

test("precio: cambia, queda en el historial, pide confirmar saltos grandes y tiene tope por día", async () => {
  const { id, llave } = await nuevo();
  for (const mal of ["9000", 0, -5, 1.5, null, 1e15, [9000], { a: 1 }]) assert.equal((await cambiar(llave, "precio", mal)).status, 422, JSON.stringify(mal));
  const salto = await cambiar(llave, "precio", 900);
  assert.equal(salto.status, 422);
  assert.equal((await salto.json() as { campos: unknown[] }).campos.length, 1);
  assert.equal((await cambiar(llave, "precio", 9000)).status, 200);
  const a = await (await publico(id)).json() as { precio: number; precioAnterior: number };
  assert.deepEqual([a.precio, a.precioAnterior], [9000, 9500]);
  assert.equal((await cambiar(llave, "precio", 9000)).status, 200); // el mismo: no gasta
  assert.equal((await cambiar(llave, "precio", 900, true)).status, 200);
  assert.equal((await cambiar(llave, "precio", 8000, true)).status, 200);
  assert.equal((await cambiar(llave, "precio", 7900)).status, 429);
  assert.equal((await cambiar(llave, "reservado", true)).status, 200, "el tope de precio no traba lo demás");
});

test("subir y volver a bajar no inventa una rebaja", async () => {
  const { id, llave } = await nuevo();
  await cambiar(llave, "precio", 12000);
  await cambiar(llave, "precio", 9500);
  assert.equal((await (await publico(id)).json() as { precioAnterior: number | null }).precioAnterior, null);
});

test("reservado, pausa y vendido se ven en el sitio; el vendido propio se puede desandar", async () => {
  const { id, llave } = await nuevo();
  await cambiar(llave, "reservado", true);
  assert.equal((await (await publico(id)).json() as { reservado: boolean }).reservado, true);
  await cambiar(llave, "pausado", true);
  assert.equal((await publico(id)).status, 404);
  assert.equal((await pedir("POST", `avisos/${id}/contacto`, {})).status, 404);
  await cambiar(llave, "pausado", false);
  assert.equal((await publico(id)).status, 200);
  const desde = (base.prepare("SELECT publicado_en FROM avisos WHERE id = ?").get(id) as { publicado_en: string }).publicado_en;
  const v = await (await cambiar(llave, "vendido")).json() as { estado: string; puedeVolver: boolean };
  assert.deepEqual([v.estado, v.puedeVolver], ["vendido", true]);
  assert.equal((await publico(id)).status, 404);
  assert.equal((await cambiar(llave, "precio", 9000)).status, 409);
  assert.equal((await cambiar(llave, "volver")).status, 200);
  assert.equal((base.prepare("SELECT publicado_en FROM avisos WHERE id = ?").get(id) as { publicado_en: string }).publicado_en, desde, "volver no lo renueva gratis");
  // Si lo cerró Felipe, el dueño no lo puede reabrir.
  await admin("PATCH", `avisos/${id}`, { estado: "vendido" });
  assert.equal((await cambiar(llave, "volver")).status, 409);
});

test("un aviso que todavía no aprobó Felipe no se publica ni se cambia con el link", async () => {
  ip++;
  const { id } = await (await pedir("POST", "publicaciones", datos())).json() as { id: number };
  const llave = await linkDe(id);
  for (const [a, v] of [["precio", 1000], ["volver"], ["renovar"], ["pausado", false], ["vendido"], ["reservado", true]] as const) assert.equal((await cambiar(llave, a, v)).status, 409, a);
  assert.equal((await (await ver(llave)).json() as { estado: string }).estado, "revision");
  assert.equal((await cambiar(llave, "pedido", "Son 92.000 km")).status, 200);
});

test("renovar: solo cerca del vencimiento o vencido, y tocar dos veces no hace nada", async () => {
  const { id, llave } = await nuevo();
  envejecer(id, 60);
  assert.equal((await cambiar(llave, "renovar")).status, 409);
  envejecer(id, 95);
  assert.equal((await publico(id)).status, 404);
  assert.equal((await cambiar(llave, "renovar")).status, 200);
  assert.equal((await publico(id)).status, 200);
  assert.equal((await cambiar(llave, "renovar")).status, 200);
  assert.equal((await cambios()).filter((c) => c.avisoId === id).length, 1);
});

test("un pedido no cambia el aviso, queda para Felipe y tiene tope", async () => {
  const { id, llave } = await nuevo();
  assert.equal((await cambiar(llave, "pedido", "ab")).status, 422);
  assert.equal((await cambiar(llave, "pedido", "x".repeat(601))).status, 422);
  assert.equal((await cambiar(llave, "pedido", { titulo: "Otro" })).status, 422);
  for (let i = 0; i < 3; i++) assert.equal((await cambiar(llave, "pedido", `Poné que es modelo 201${i}`)).status, 200);
  assert.equal((await cambiar(llave, "pedido", "Uno más por favor")).status, 429);
  // Campos que no son del dueño: se ignoran.
  assert.equal((await pedir("POST", "mio", { accion: "titulo", valor: "HACKEADO", titulo: "HACKEADO", telefono: "3464000000", destacado: true }, { "x-llave": llave })).status, 400);
  const a = await (await publico(id)).json() as { titulo: string; destacado: boolean };
  assert.deepEqual([a.titulo, a.destacado], ["Gol Trend 2015", false]);
  const suyos = (await cambios()).filter((c) => c.avisoId === id);
  assert.equal(suyos.length, 3);
  assert.equal((await admin("PATCH", `dueno/${suyos[0]!.id}`, { accion: "deshacer" })).status, 404);
  assert.equal((await admin("PATCH", `dueno/${suyos[0]!.id}`, { accion: "listo" })).status, 200);
  assert.equal((await cambios()).filter((c) => c.avisoId === id).length, 2);
});

test("deshacer vuelve a lo de antes, y no pisa un cambio más nuevo", async () => {
  const { id, llave } = await nuevo();
  await cambiar(llave, "precio", 12000);
  await cambiar(llave, "vendido");
  const [vendido, precio] = (await cambios()).filter((c) => c.avisoId === id);
  assert.deepEqual([precio!.antes, precio!.ahora], ["USD 9.500", "USD 12.000"]);
  assert.equal((await admin("PATCH", `dueno/${vendido!.id}`, { accion: "deshacer" })).status, 200);
  assert.equal((await admin("PATCH", `dueno/${vendido!.id}`, { accion: "deshacer" })).status, 404);
  assert.equal((await admin("PATCH", `dueno/${precio!.id}`, { accion: "deshacer" })).status, 200);
  const a = await (await publico(id)).json() as { precio: number; precioAnterior: number | null };
  assert.deepEqual([a.precio, a.precioAnterior], [9500, null]);
  await cambiar(llave, "precio", 9000);
  await admin("PATCH", `avisos/${id}`, { precio: "8800" });
  const ultimo = (await cambios()).find((c) => c.avisoId === id && !c.deshecho)!;
  assert.equal((await admin("PATCH", `dueno/${ultimo.id}`, { accion: "deshacer" })).status, 409);
});

test("tope de cambios por día y límite de intentos por IP", async () => {
  const { llave } = await nuevo();
  let r = 200, n = 0;
  while (r === 200 && n < 30) { r = (await cambiar(llave, "pausado", n % 2 === 0)).status; n++; }
  assert.deepEqual([r, n], [429, 16]);
  ip++;
  const vistos: number[] = [];
  for (let i = 0; i < 22; i++) vistos.push((await ver(String(i).padStart(48, "0"))).status);
  assert.deepEqual([vistos[19], vistos[20]], [404, 429]);
  for (let i = 0; i < 100; i++) r = (await ver(llave)).status;
  assert.equal(r, 429);
});

test("crearLinkDueno se puede usar suelta y el mensaje a Felipe dice lo de antes y lo de ahora", async () => {
  const db = await import("../server/db.ts"), mio = await import("../server/mio.ts"), { crearNotificador } = await import("../server/notificar.ts"), { ponerDatos } = await import("../server/restaurar.ts");
  const { validarAviso } = await import("../shared/validar.ts");
  const v = validarAviso(datos({ fotos: [] }), { exigirFotos: false });
  assert.ok(v.ok);
  // Una copia hecha antes de que existiera esto (sin las tablas): se tiene que poder restaurar igual.
  const id0 = db.crearAviso(v.valor, [], { estado: "publicado" });
  const vieja = join(dir2, "vieja.db");
  db.db.exec(`VACUUM INTO '${vieja}'`);
  const d = new DatabaseSync(vieja);
  d.exec("DROP TRIGGER mio_borrado; DROP TRIGGER mio_telefono; DROP TABLE mio_links; DROP TABLE mio_cambios;");
  d.close();
  const id = db.crearAviso(v.valor, [], { estado: "publicado" });
  const llave = mio.crearLinkDueno(id).split("--")[1];
  assert.equal(mio.avisoDeLlave(llave), id);
  const enviados: string[] = [];
  const n = crearNotificador({ getUpdates: async () => [], sendMessage: async (_c, t) => { enviados.push(t); }, descargar: async () => Buffer.alloc(0) }, [1]);
  n.cambioDueno(mio.cambiarMio(id, { accion: "precio", valor: 9000 })!);
  assert.match(enviados[0]!, /bajó el precio[\s\S]*Antes: USD 9\.500\nAhora: USD 9\.000/);
  assert.equal(mio.cambiarMio(id, { accion: "precio", valor: 9000 }), null);
  ponerDatos(db.db, vieja);
  assert.ok(db.obtenerAdmin(id0));
  assert.equal(mio.avisoDeLlave(llave), null);
});
