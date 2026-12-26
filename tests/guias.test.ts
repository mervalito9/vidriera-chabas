// Guías: cada dato con su fuente, sin montos escritos, la página que ve la gente y los avisos (o pedidos) del pie.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashearClave } from "../server/auth.ts";
import { CATEGORIAS } from "../shared/categorias.ts";
import { guiaParaAviso } from "../shared/guiaDeAviso.ts";
import { GUIAS_PUBLICAS, GUIAS, guiaDe } from "../shared/guias.ts";

const PUERTO = 3910, U = `http://127.0.0.1:${PUERTO}`, CLAVE = "clave-de-prueba-larga";
const dir = mkdtempSync(join(tmpdir(), "vidriera-guias-"));
let servidor: ChildProcess, admin: Record<string, string>;
const ver = async (ruta: string) => { const r = await fetch(U + ruta, { redirect: "manual", headers: { "user-agent": "Googlebot/2.1" } }); return { estado: r.status, html: await r.text() }; };
const mandar = async (ruta: string, d: unknown) => { const r = await fetch(U + ruta, { method: "POST", headers: admin, body: JSON.stringify(d) }); assert.ok(r.ok, `${ruta}: ${r.status} ${await r.clone().text()}`); };
const textos = (g: (typeof GUIAS)[number]): string[] => [g.clave, ...g.secciones.flatMap((s) => [...(s.parrafos ?? []), ...(s.items ?? [])])];

before(async () => {
  servidor = spawn(process.execPath, ["server/index.ts"], { env: { ...process.env, DATA_DIR: dir, PORT: String(PUERTO), ADMIN_PASSWORD_HASH: hashearClave(CLAVE), NODE_ENV: "test", NOINDEX: "0" }, stdio: "ignore" });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${U}/api/salud`)).ok) break; } catch { /* arrancando */ } await new Promise((r) => setTimeout(r, 100)); }
  const H = { "x-vidriera": "1", "content-type": "application/json", "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile" };
  const r = await fetch(`${U}/api/admin/login`, { method: "POST", headers: H, body: JSON.stringify({ clave: CLAVE }) });
  admin = { ...H, cookie: (r.headers.get("set-cookie") ?? "").split(";")[0] ?? "" };
});
after(() => { servidor.kill(); rmSync(dir, { recursive: true, force: true }); });

test("cada llamada [n] tiene su fuente, cada fuente se usa y ningún monto queda escrito", () => {
  for (const g of GUIAS) {
    const usadas = new Set(textos(g).flatMap((t) => [...t.matchAll(/\[(\d+)\](?!\()/g)].map((m) => Number(m[1]))));
    assert.deepEqual([...usadas].sort((a, b) => a - b), g.fuentes.map((_, i) => i + 1), g.ruta);
    for (const f of g.fuentes) assert.match(f.url, /^https:\/\/([a-z0-9-]+\.)*(gob|gov)\.ar\//, `${g.ruta}: ${f.url}`);
    assert.doesNotMatch(textos(g).join(" "), /\$\s?\d|USD|\bpesos \d/, g.ruta);
    assert.match(g.revisada, /^20\d\d-\d\d-\d\d$/);
  }
});

test("títulos para Google del largo justo, rutas únicas y links internos que existen", () => {
  assert.equal(new Set(GUIAS.map((g) => g.ruta)).size, GUIAS.length);
  for (const g of GUIAS) {
    assert.ok(g.seo.length <= 60, `${g.ruta}: título de ${g.seo.length}`);
    assert.ok(g.desc.length >= 90 && g.desc.length <= 158, `${g.ruta}: descripción de ${g.desc.length}`);
    for (const s of g.siguientes) assert.ok(guiaDe(s) && s !== g.ruta, s);
    for (const c of g.categorias) assert.ok(CATEGORIAS.some((x) => x.ruta === c), c);
    const items = g.lista?.grupos.flatMap((x) => x.items) ?? [];
    assert.equal(new Set(items).size, items.length, `${g.ruta}: renglón repetido`);
  }
  for (const a of [{ rubro: "vehiculos", operacion: "venta" }, { rubro: "inmuebles", operacion: "alquiler" }]) assert.ok(guiaDe(guiaParaAviso(a)!.ruta));
  assert.equal(guiaParaAviso({ rubro: "agro", operacion: "venta" }), null);
});

test("las páginas existen, van al sitemap, no traen la app ni código en línea; una inventada da 404", async () => {
  const mapa = (await ver("/sitemap.xml")).html;
  for (const ruta of ["", ...GUIAS.map((g) => `/${g.ruta}`)]) {
    const { estado, html } = await ver(`/guias${ruta}`);
    assert.equal(estado, 200, ruta);
    assert.match(html, new RegExp(`<link rel="canonical" href="[^"]+/guias${ruta}"`));
    assert.equal(html.match(/<h1/g)?.length, 1);
    assert.equal(/noindex/.test(html), !GUIAS_PUBLICAS, ruta);
    assert.doesNotMatch(html, /assets\/app\.js|style="|\son[a-z]+="|\*\*|\]\(/, ruta);
    for (const m of html.matchAll(/<script([^>]*)>/g)) assert.match(m[1]!, /application\/(ld\+)?json|src="\/assets\/guias\.js\?v=/);
    assert.equal(new RegExp(`/guias${ruta}</loc>`).test(mapa), GUIAS_PUBLICAS, ruta);
  }
  assert.equal((await ver("/guias/narnia")).estado, 404);
  assert.equal((await ver("/guias/")).estado, 301);
  for (const f of ["guias.js", "guias.css"]) assert.equal((await ver(`/assets/${f}`)).estado, 200);
});

test("el mensaje de WhatsApp lleva la lista entera y el link", async () => {
  const { html } = await ver("/guias/antes-de-alquilar");
  const m = decodeURIComponent(/class="btn btn-wa" href="https:\/\/wa\.me\/\?text=([^"]+)"/.exec(html)![1]!.replace(/&#39;/g, "'"));
  for (const i of guiaDe("antes-de-alquilar")!.lista!.grupos.flatMap((g) => g.items)) assert.ok(m.includes(i), i);
  assert.match(m, /\/guias\/antes-de-alquilar$/);
});

test("al pie: pedidos si no hay avisos; avisos de verdad cuando hay; nunca un teléfono ni la feria", async () => {
  await mandar("/api/admin/busquedas", { rubro: "inmuebles", que: "casa", titulo: "Alquiler de casa con patio", detalle: "Hasta $500.000", nombre: "Marta", telefono: "3464 555987", directo: true });
  const vacia = (await ver("/guias/antes-de-alquilar")).html;
  assert.match(vacia, /Hoy no hay alquileres publicados[\s\S]*Alquiler de casa con patio/);
  assert.doesNotMatch(vacia, /555987|Marta/);
  const base = { operacion: "alquiler", titulo: "Casa 2 dormitorios en Chabás", precio: "450000", moneda: "ARS", pueblo: "Chabás", nombre: "Laura", telefono: "3464 555123", datos: [], fotos: [] };
  await mandar("/api/admin/avisos", { rubro: "inmuebles", tipo: "Casa", ...base });
  await mandar("/api/admin/avisos", { rubro: "usados", tipo: "Electrodomésticos", ...base, operacion: "venta", titulo: "Heladera Gafa" });
  const con = (await ver("/guias/antes-de-alquilar")).html;
  assert.match(con, /En Vidriera ahora[\s\S]*Casa 2 dormitorios en Chabás[\s\S]*href="\/alquileres\/chabas"/);
  assert.doesNotMatch(con, /555123|Laura|Hoy no hay/);
  for (const g of GUIAS) assert.doesNotMatch((await ver(`/guias/${g.ruta}`)).html, /Heladera Gafa/);
});

test("una guía que nadie revisó en 6 meses lo dice sola", async () => {
  process.env.DATA_DIR = join(dir, "aparte");
  const { esVieja, marcas } = await import("../server/guias.ts");
  assert.equal(esVieja("2026-12-24", new Date("2027-06-20T12:00:00Z")), false);
  assert.equal(esVieja("2026-12-24", new Date("2027-06-26T12:00:00Z")), true);
  assert.equal(marcas("<b>x</b> **ok** [2]"), `&lt;b&gt;x&lt;/b&gt; <b>ok</b><sup><a href="#fuente-2" aria-label="Fuente 2">2</a></sup>`);
});
