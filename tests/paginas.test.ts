// Lo que ven Google y WhatsApp: cada aviso y cada categoría como página de verdad, sin mostrar nada que no esté publicado.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashearClave } from "../server/auth.ts";

const PUERTO = 3937, U = `http://127.0.0.1:${PUERTO}`, CLAVE = "clave-de-prueba-larga", UA = "Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile";
const dir = mkdtempSync(join(tmpdir(), "vidriera-paginas-"));
const H = { "x-vidriera": "1", "content-type": "application/json", "user-agent": UA };
let servidor: ChildProcess, admin: Record<string, string>;
const ver = async (ruta: string, h: Record<string, string> = {}) => { const r = await fetch(U + ruta, { redirect: "manual", headers: { "user-agent": "Googlebot/2.1", ...h } }); return { estado: r.status, html: await r.text() }; };
const crear = async (d: Record<string, unknown>): Promise<number> => {
  const r = await fetch(`${U}/api/admin/avisos`, { method: "POST", headers: admin, body: JSON.stringify({ rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo: "Ford Focus 2016", precio: "13000000", moneda: "ARS", pueblo: "Chabás", nombre: "Laura", telefono: "3464 555123", datos: [], fotos: [], ...d }) });
  const j = await r.json() as { id?: number; aviso?: { id: number } };
  assert.ok(r.ok, JSON.stringify(j));
  return j.id ?? j.aviso!.id;
};
const conBase = <T>(f: (db: DatabaseSync) => T): T => { const db = new DatabaseSync(join(dir, "vidriera.db")); try { db.exec("PRAGMA busy_timeout = 5000"); return f(db); } finally { db.close(); } };

before(async () => {
  servidor = spawn(process.execPath, ["server/index.ts"], { env: { ...process.env, DATA_DIR: dir, PORT: String(PUERTO), ADMIN_PASSWORD_HASH: hashearClave(CLAVE), NODE_ENV: "test", NOINDEX: "0", GOOGLE_VERIFICACION: '<meta name="google-site-verification" content="codigo-google-1" />', BING_VERIFICACION: "ABCDEF123456", INDEXNOW_CLAVE: "clave-indexnow-1" }, stdio: "ignore" });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${U}/api/salud`)).ok) break; } catch { /* arrancando */ } await new Promise((r) => setTimeout(r, 100)); }
  const r = await fetch(`${U}/api/admin/login`, { method: "POST", headers: H, body: JSON.stringify({ clave: CLAVE }) });
  admin = { ...H, cookie: (r.headers.get("set-cookie") ?? "").split(";")[0] ?? "" };
});
after(() => { servidor.kill(); rmSync(dir, { recursive: true, force: true }); });

test("un aviso publicado es una página que Google puede guardar, sin teléfono ni nombre a la vista", async () => {
  const id = await crear({});
  const { estado, html } = await ver(`/a/${id}`);
  assert.equal(estado, 200);
  assert.match(html, /<title>Ford Focus 2016 en Chabás · \$ 13\.000\.000/);
  assert.match(html, new RegExp(`<link rel="canonical" href="[^"]+/a/${id}"`));
  assert.doesNotMatch(html, /noindex|http-equiv="refresh"/);
  assert.doesNotMatch(html, /555123|Laura/);
  assert.match((await ver("/sitemap.xml")).html, new RegExp(`/a/${id}</loc>`));
});

test("un título con código no se ejecuta", async () => {
  const id = await crear({ titulo: "Gol </script><img src=x onerror=alert(1)>", descripcion: "</script><script>alert(2)</script>" });
  const { html } = await ver(`/a/${id}`);
  assert.doesNotMatch(html, /<img src=x|<script>alert/);
});

test("vendido: 410; pendiente o inventado: 404, sin contar qué hay; ninguno queda en el sitemap", async () => {
  const id = await crear({ titulo: "Fiat Palio vendido" });
  conBase((db) => db.prepare("UPDATE avisos SET estado = 'vendido' WHERE id = ?").run(id));
  assert.equal((await ver(`/a/${id}`)).estado, 410);
  conBase((db) => db.prepare("UPDATE avisos SET estado = 'pendiente', publicado_en = NULL WHERE id = ?").run(id));
  const p = await ver(`/a/${id}`);
  assert.equal(p.estado, 404);
  assert.doesNotMatch(p.html, /Palio/);
  assert.equal((await ver("/a/987654")).estado, 404);
  assert.doesNotMatch((await ver("/sitemap.xml")).html, new RegExp(`/a/${id}<`));
});

test("la feria sigue privada: no entra en Google, ni en el sitemap, ni en las categorías", async () => {
  const id = await crear({ rubro: "usados", tipo: "Electrodomésticos", titulo: "Heladera Gafa con freezer" });
  const { html } = await ver(`/a/${id}`);
  assert.match(html, /noindex/);
  assert.doesNotMatch((await ver("/sitemap.xml")).html, new RegExp(`/a/${id}<`));
  for (const r of ["/", "/avisos", "/autos-usados"]) assert.doesNotMatch((await ver(r)).html, /Heladera Gafa/, r);
});

test("categorías por pueblo: muestran lo que hay; vacías no se guardan en Google; inventadas no existen", async () => {
  const con = await ver("/autos-usados/chabas");
  assert.equal(con.estado, 200);
  assert.match(con.html, /Ford Focus 2016/);
  assert.doesNotMatch(con.html, /noindex/);
  assert.match((await ver("/alquileres")).html, /noindex/);
  assert.equal((await ver("/autos-usados/narnia")).estado, 404);
  assert.equal((await ver("/autos-usados/")).estado, 301);
});

test("la visita a una categoría cuenta una vez por persona; los robots no", async () => {

  const personas = () => conBase((db) => (db.prepare("SELECT COALESCE(SUM(valor),0) AS n FROM estad WHERE clave = 'personas'").get() as { n: number }).n);
  const antes = personas();
  await ver("/autos-usados");
  assert.equal(personas(), antes);
  await ver("/autos-usados?de=grupo", { "user-agent": UA }); await ver("/autos-usados", { "user-agent": UA });
  assert.equal(personas(), antes + 1);

});

test("portada sin JavaScript: verificación de Google y Bing, los avisos nuevos y quién es Vidriera", async () => {
  const id = await crear({ titulo: "Peugeot 208 recién publicado" });
  const { html } = await ver("/");
  assert.match(html, /<meta name="google-site-verification" content="codigo-google-1">/);
  assert.match(html, /<meta name="msvalidate.01" content="ABCDEF123456">/);
  assert.match(html, new RegExp(`<a href="/a/${id}">Peugeot 208`));
  assert.match(html, /"@type":"Organization"/);
  assert.doesNotMatch((await ver(`/a/${id}`)).html, /google-site-verification/);
  assert.equal((await ver("/clave-indexnow-1.txt")).html, "clave-indexnow-1");
});

test("/sobre: página de verdad, en el sitemap y contada por asistente", async () => {
  const { estado, html } = await ver("/sobre");
  assert.equal(estado, 200);
  assert.match(html, /<h1>Qué es Vidriera Chabás<\/h1>/);
  assert.match(html, /<link rel="canonical" href="[^"]+\/sobre"/);
  assert.doesNotMatch(html, /noindex|<script type="module"/);
  assert.match((await ver("/sitemap.xml")).html, /\/sobre<\/loc>/);
  await ver("/sobre?utm_source=chatgpt.com", { "user-agent": `${UA} otra-persona` });
  assert.equal(conBase((db) => (db.prepare("SELECT valor FROM estad WHERE clave = 'de:ChatGPT'").get() as { valor: number } | undefined)?.valor), 1);
});

test("cada categoría tiene su texto y muestra los pedidos que van con ella", async () => {
  await crear({ titulo: "Peugeot 2008 Allure 2019", datos: ["90.000 km"] }); await crear({ titulo: "Peugeot 2008", datos: ["2021"] });
  assert.doesNotMatch((await ver("/autos-usados")).html, /modelo 2008|al 2008/); // 2008 es el modelo del auto, no el año
  const autos = (await ver("/autos-usados")).html, motos = (await ver("/motos-usadas")).html;
  assert.match(autos, /Antes de comprar/); assert.match(autos, /El más nuevo se publicó el/);
  assert.match(motos, /número de motor y de cuadro/); assert.doesNotMatch(autos, /número de motor y de cuadro/);
});
