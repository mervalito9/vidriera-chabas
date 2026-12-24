// Copias de seguridad: copia verificada, rotación, alarmas y qué pasa cuando algo se corta en el medio.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const raiz = mkdtempSync(join(tmpdir(), "vidriera-respaldo-"));
process.env.DATA_DIR = join(raiz, "sitio");
process.env.NODE_ENV = "test";
const { aConservar, crearRespaldo, porAvisar, verificarBase } = await import("../server/respaldo.ts");
type Copia = ReturnType<typeof aConservar>[number];
after(() => rmSync(raiz, { recursive: true, force: true }));

const DIA = 864e5;
let n = 0;
function base(avisos = 12, relleno = 0): { db: DatabaseSync; ruta: string; dir: string } {
  const dir = join(raiz, `b${++n}`);
  mkdirSync(dir);
  const ruta = join(dir, "vidriera.db"), db = new DatabaseSync(ruta);
  db.exec("PRAGMA journal_mode = WAL; CREATE TABLE avisos (id INTEGER PRIMARY KEY, titulo TEXT, telefono TEXT, ejemplo INTEGER DEFAULT 0); CREATE TABLE fotos (id INTEGER PRIMARY KEY, aviso_id INTEGER, archivo TEXT); CREATE TABLE busquedas (id INTEGER PRIMARY KEY, que TEXT)");
  for (let i = 0; i < avisos; i++) db.prepare("INSERT INTO avisos (titulo, telefono) VALUES (?, ?)").run(`Aviso ${i}`, "3464000000");
  if (relleno) { db.exec("BEGIN"); for (let i = 0; i < relleno; i++) db.prepare("INSERT INTO busquedas (que) VALUES (?)").run("x".repeat(1000)); db.exec("COMMIT"); }
  return { db, ruta, dir: join(dir, "respaldos") };
}

test("la copia tiene todo, está controlada y no arrastra lo borrado", () => {
  const { db, dir } = base();
  db.prepare("INSERT INTO avisos (titulo, telefono) VALUES ('se va', '3464-BORRADO')").run();
  db.prepare("DELETE FROM avisos WHERE titulo = 'se va'").run();
  const r = crearRespaldo({ db, dir });
  const c = r.hacer();
  assert.equal(c.conteos.avisosReales, 12);
  assert.deepEqual(verificarBase(r.ruta(c)), c.conteos);
  const d = new DatabaseSync(r.ruta(c), { readOnly: true });
  assert.equal(d.prepare("SELECT titulo FROM avisos WHERE id = 3").get()?.titulo, "Aviso 2");
  d.close();
  assert.ok(!readdirSync(dir).some((f) => f.includes(".tmp") && f.startsWith("base")), "no quedan archivos a medias");
});

test("con otro proceso escribiendo sin parar, la copia sale entera y coherente", async () => {
  const { db, dir, ruta } = base(5);
  db.exec("PRAGMA busy_timeout = 5000");
  // Cada aviso entra junto con su foto: en ninguna copia puede haber uno sin el otro.
  const escribe = `const {DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(${JSON.stringify(ruta)});d.exec("PRAGMA busy_timeout=5000");process.stdout.write("ya");for(;;){d.exec("BEGIN IMMEDIATE");const r=d.prepare("INSERT INTO avisos (titulo) VALUES ('nuevo')").run();d.prepare("INSERT INTO fotos (aviso_id, archivo) VALUES (?, 'a.jpg')").run(r.lastInsertRowid);d.exec("COMMIT");}`;
  const otro = spawn(process.execPath, ["-e", escribe], { stdio: ["ignore", "pipe", "ignore"] });
  await new Promise((ok) => otro.stdout.once("data", ok));
  try {
    const r = crearRespaldo({ db, dir });
    for (let i = 0; i < 8; i++) {
      const c = r.hacer();
      assert.equal(c.conteos.avisos, 5 + (c.conteos.fotos ?? 0), "cada aviso con su foto");
      await new Promise((ok) => setTimeout(ok, 30));
    }
    const cs = r.buenas();
    assert.ok((cs[0]?.conteos.fotos ?? 0) > 0, "de verdad se estaba escribiendo");
  } finally { otro.kill("SIGKILL"); }
});

test("si el servidor se apaga a mitad de la copia, la anterior sigue sana y no queda ninguna a medias como buena", async () => {
  const { db, dir, ruta } = base(12, 40_000); // 40 MB: tarda lo suficiente para cortarla
  const r = crearRespaldo({ db, dir });
  const buena = r.hacer();
  db.close();
  const modulo = new URL("../server/respaldo.ts", import.meta.url).href;
  const hijo = `import(${JSON.stringify(modulo)}).then(({crearRespaldo})=>{const{DatabaseSync}=process.getBuiltinModule("node:sqlite");crearRespaldo({db:new DatabaseSync(${JSON.stringify(ruta)}),dir:${JSON.stringify(dir)}}).hacer()})`;
  let cortadas = 0;
  for (let i = 0; i < 3; i++) {
    const p = spawn(process.execPath, ["-e", hijo], { stdio: "ignore", env: process.env });
    let vivo = true;
    p.on("exit", () => { vivo = false; });
    while (vivo) {
      if (readdirSync(dir).some((f) => /^base-.*\.tmp$/.test(f) && statSync(join(dir, f)).size > 0)) { p.kill("SIGKILL"); cortadas++; break; }
      await new Promise((ok) => setTimeout(ok, 1));
    }
    while (vivo) await new Promise((ok) => setTimeout(ok, 5));
  }
  assert.ok(cortadas > 0, "se cortó al menos una a la mitad");
  const d = new DatabaseSync(ruta), otra = crearRespaldo({ db: d, dir });
  assert.ok(!readdirSync(dir).some((f) => f.startsWith("base-") && !f.endsWith(".db")), "limpia lo que quedó a medias");
  assert.ok(otra.buenas().some((c) => c.sha256 === buena.sha256));
  for (const c of otra.buenas()) assert.equal(verificarBase(otra.ruta(c)).avisosReales, 12);
  assert.equal(otra.hacer().conteos.avisosReales, 12, "y se puede volver a copiar");
  d.close();
});

test("sin lugar en el disco: no copia, no rompe las anteriores y avisa", () => {
  const { db, dir } = base();
  let libre = 1e9;
  const r = crearRespaldo({ db, dir, libre: () => libre });
  r.hacer(); r.hacer();
  libre = 1000;
  assert.throws(() => r.hacer(), /No hay lugar/);
  assert.equal(r.buenas().length, 1, "las del mismo día se reducen a la última");
  assert.match(r.estado.error?.mensaje ?? "", /No hay lugar/);
  libre = 1e9;
  r.hacer();
  assert.equal(r.estado.error, undefined);
});

test("la base dañada no da una copia buena y la alarma salta en el momento", () => {
  const { db, dir, ruta } = base(12, 300);
  const r = crearRespaldo({ db, dir });
  const buena = r.hacer();
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  db.close();
  const b = Buffer.alloc(statSync(ruta).size - 8192, 0xab);
  const { openSync, writeSync, closeSync } = process.getBuiltinModule("node:fs");
  const f = openSync(ruta, "r+"); writeSync(f, b, 0, b.length, 8192); closeSync(f);
  const d = new DatabaseSync(ruta), rota = crearRespaldo({ db: d, dir });
  assert.throws(() => rota.hacer());
  assert.equal(rota.buenas()[0]?.sha256, buena.sha256);
  assert.match(rota.alarmas()[0]?.texto ?? "", /puede estar dañada/);
  d.close();
});

test("rotación: 7 días y 4 semanas, con tope de espacio y nunca menos de 2", () => {
  const hoy = Date.parse("2026-12-24T12:00:00Z");
  const todas: Copia[] = Array.from({ length: 60 }, (_, i) => ({ archivo: `${i}`, fecha: new Date(hoy - i * DIA).toISOString(), bytes: 10, sha256: "", conteos: {} }));
  const q = aConservar(todas, 1e9);
  assert.deepEqual(q.slice(0, 7).map((c) => c.archivo), ["0", "1", "2", "3", "4", "5", "6"]);
  assert.ok(q.length >= 9 && q.length <= 10, `${q.length}`);
  assert.ok(Number(q.at(-1)?.archivo) >= 17, "la más vieja tiene más de dos semanas");
  assert.equal(aConservar(todas, 35).length, 3);
  assert.equal(aConservar(todas, 0).length, 2);
});

test("una por día, desde las 4 de la mañana; alarmas por días sin copia y sin sacarla afuera", () => {
  const { db, dir } = base();
  let t = Date.parse("2026-12-24T15:00:00Z"); // mediodía en Chabás
  const r = crearRespaldo({ db, dir, ahora: () => t });
  assert.equal(r.toca(), true);
  r.hacer();
  assert.equal(r.toca(), false);
  t = Date.parse("2026-12-25T06:00:00Z"); assert.equal(r.toca(), false, "3 de la mañana: todavía no");
  t = Date.parse("2026-12-25T07:30:00Z"); assert.equal(r.toca(), true);
  assert.deepEqual(r.alarmas().map((a) => a.tipo), ["afuera"]);
  r.salio(true);
  assert.deepEqual(r.alarmas(), []);
  t = Date.parse("2026-12-27T15:00:00Z");
  assert.match(r.alarmas()[0]?.texto ?? "", /Hace 3 días/);
  assert.equal(porAvisar(r, Date.parse("2026-12-27T06:00:00Z")).length, 0, "de noche no molesta");
  assert.equal(porAvisar(r, t).length, 1);
  assert.equal(porAvisar(r, t + 3600e3).length, 0, "no repite");
  t += 20 * DIA;
  assert.deepEqual(r.alarmas().map((a) => a.tipo), ["copia", "afuera"]);
  db.exec("DELETE FROM avisos WHERE id > 2");
  r.hacer();
  assert.equal(r.alarmas()[0]?.tipo, "caida");
});

test("si se pierde el estado, las copias del disco se controlan de nuevo; las truchas no cuentan", () => {
  const { db, dir } = base();
  const c = crearRespaldo({ db, dir }).hacer();
  rmSync(join(dir, "estado.json"));
  writeFileSync(join(dir, "base-20990101-000000.db"), "esto no es una base");
  assert.deepEqual(crearRespaldo({ db, dir }).buenas().map((x) => x.sha256), [c.sha256]);
});
