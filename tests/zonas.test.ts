// Zona Chabás y zona Rosario: qué sale en cada lista, y que las bases viejas sigan enteras.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { propiosPrimero, seVeEn, zonaDePueblo } from "../shared/zonas.ts";
import { validarAviso } from "../shared/validar.ts";

const dir = mkdtempSync(join(tmpdir(), "zonas-"));
process.env.DATA_DIR = dir;
const PUERTO = 3950, U = `http://127.0.0.1:${PUERTO}`;
const base = { rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo: "Gol", precio: 100, moneda: "USD", pueblo: "Chabás", anunciante: "", quien: "dueno", zona: "", descripcion: "", datos: [], permuta: false, financia: false, nombre: "Ana", telefono: "3464555123", fotos: [], condiciones: null, lat: null, lng: null } as const;
let datos: typeof import("../server/db.ts"), servidor: ChildProcess;
const ids: Record<string, number> = {};

before(async () => {
  // Una base de antes: sin la columna, con un aviso cargado.
  const r = spawnSync(process.execPath, ["-e", `import("./server/db.ts").then((d) => d.crearAviso(${JSON.stringify({ ...base, titulo: "El de antes" })}, ["a.jpg"], { estado: "publicado" }))`], { env: process.env });
  assert.equal(r.status, 0, String(r.stderr));
  const vieja = new DatabaseSync(join(dir, "vidriera.db"));
  vieja.exec("ALTER TABLE avisos DROP COLUMN alcance");
  vieja.close();
  datos = await import("../server/db.ts");
  ids.antes = 1;
  const poner = (k: string, extra: object) => { ids[k] = datos.crearAviso({ ...base, titulo: k, ...extra } as never, [], { estado: "publicado" }); };
  poner("chabasTodas", { alcance: "todas" });
  poner("rosario", { pueblo: "Rosario" });
  poner("funesTodas", { pueblo: "funes", alcance: "todas" });
  poner("otro", { pueblo: "Arequito" });
  poner("playa", { rubro: "vacaciones", tipo: "Casa", operacion: "alquiler", pueblo: "Villa Gesell" });
  servidor = spawn(process.execPath, ["server/index.ts"], { env: { ...process.env, PORT: String(PUERTO), NODE_ENV: "test" }, stdio: "ignore" });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${U}/api/salud`)).ok) return; } catch { /* arrancando */ }
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error("el servidor no arrancó");
});
after(() => { servidor?.kill(); datos?.db.close(); rmSync(dir, { recursive: true, force: true }); });

interface Lista { avisos: { id: number; titulo: string }[]; total: number; conteo: Record<string, number>; deRosario: number }
const lista = async (q = ""): Promise<Lista> => (await fetch(`${U}/api/avisos?limite=60${q}`)).json() as Promise<Lista>;
const titulos = (l: Lista) => l.avisos.map((a) => a.titulo);

test("de qué zona es cada pueblo, y quién lo ve", () => {
  for (const p of ["Rosario", "rosario", "perez", "Villa Gobernador Galvez"]) assert.equal(zonaDePueblo(p), "rosario", p);
  for (const p of ["Chabás", "Arequito", "", "Rosario del Tala"]) assert.equal(zonaDePueblo(p), "chabas", p);
  assert.equal(seVeEn({ pueblo: "Rosario", rubro: "vehiculos" }, "chabas"), false);
  assert.equal(seVeEn({ pueblo: "Rosario", rubro: "vacaciones" }, "chabas"), true);
  assert.deepEqual(propiosPrimero([{ pueblo: "Funes" }, { pueblo: "Chabás" }, { pueblo: "Firmat" }], "chabas").map((a) => a.pueblo), ["Chabás", "Firmat", "Funes"]);
});

test("validar: solo los dos alcances; el pueblo queda con su nombre", () => {
  const v = (x: object) => validarAviso({ ...base, ...x }, { exigirFotos: false }).valor;
  assert.equal(v({ alcance: "todas" }).alcance, "todas");
  assert.equal("alcance" in v({ alcance: "cualquiera" }), false);
  assert.equal(v({ pueblo: "villa gobernador galvez" }).pueblo, "Villa Gobernador Gálvez");
});

test("la base de antes no pierde nada y queda en «zona»; editar sin decir el alcance no lo toca", () => {
  const a = datos.obtenerAdmin(1)!;
  assert.deepEqual([a.titulo, a.alcance, a.fotos.length, a.precio, a.telefono], ["El de antes", "zona", 1, 100, "3464555123"]);
  datos.editarAviso(ids.chabasTodas!, { ...base, titulo: "chabasTodas" } as never, []);
  assert.equal(datos.obtenerAdmin(ids.chabasTodas!)!.alcance, "todas");
});

test("listas: cada zona ve lo suyo primero y de la otra solo lo que es para todas; vacaciones en las dos", async () => {
  const c = await lista(), r = await lista("&zona=rosario");
  assert.deepEqual([...titulos(c)].sort(), ["El de antes", "chabasTodas", "funesTodas", "otro", "playa"].sort());
  assert.equal(titulos(c).at(-1), "funesTodas");
  assert.deepEqual([...titulos(r)].sort(), ["chabasTodas", "funesTodas", "playa", "rosario"].sort());
  assert.deepEqual([...titulos(r).slice(0, 2)].sort(), ["funesTodas", "rosario"]);
  assert.deepEqual([c.conteo.vehiculos, r.conteo.vehiculos, c.deRosario, r.deRosario], [4, 3, 2, 2]);
  assert.equal((await lista("&zona=cualquiera")).total, c.total);
  assert.equal((await lista("&zona=rosario&pueblo=Rosario")).total, 1);
});

test("Google: el de Rosario tiene su página, pero no sale en las de Chabás", async () => {
  const html = async (r: string) => (await fetch(U + r)).text();
  for (const r of ["/", "/autos-usados", "/sitemap.xml", `/a/${ids.antes}`]) assert.ok(!(await html(r)).includes(`/a/${ids.rosario}<`) && !(await html(r)).includes(`/a/${ids.rosario}"`), r);
  assert.ok((await html("/autos-usados")).includes(`/a/${ids.funesTodas}`));
  const ficha = await fetch(`${U}/a/${ids.rosario}`);
  assert.equal(ficha.status, 200);
  assert.ok(!(await ficha.text()).includes("/autos-usados/rosario"), "sin link a una página que no existe");
});

test("WhatsApp: dice de dónde es solo si lo eligió", async () => {
  const pedir = async (cuerpo: object) => decodeURIComponent(((await (await fetch(`${U}/api/avisos/1/contacto`, { method: "POST", headers: { "x-vidriera": "1", "content-type": "application/json" }, body: JSON.stringify(cuerpo) })).json()) as { url: string }).url);
  assert.match(await pedir({ p: "", z: "rosario" }), /disponible\? Soy de Rosario\.\n/);
  assert.match(await pedir({ z: "chabas" }), /Soy de la zona de Chabás\./);
  assert.doesNotMatch(await pedir({ z: "x" }), /Soy de/);
});

test("el dueño lo cambia desde su link; Felipe lo ve y lo puede deshacer", async () => {
  const mio = await import("../server/mio.ts"), id = ids.rosario!;
  assert.match(mio.cambiarMio(id, { accion: "alcance", valor: "todas" })!, /cambió quién lo ve[\s\S]*Antes: solo su zona\nAhora: las dos zonas/);
  assert.equal(mio.cambiarMio(id, { accion: "alcance", valor: "todas" }), null);
  assert.equal(mio.verMiAviso(id).alcance, "todas");
  assert.ok(titulos(await lista()).includes("rosario"));
  assert.throws(() => mio.cambiarMio(id, { accion: "alcance", valor: "x" }));
  assert.throws(() => mio.cambiarMio(ids.playa!, { accion: "alcance", valor: "todas" }), /dos zonas/);
  mio.deshacerCambio(mio.panelDuenos().cambios[0]!.id);
  assert.equal(datos.obtenerAdmin(id)!.alcance, "zona");
});
