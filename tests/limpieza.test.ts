// Limpieza de datos viejos (apagada por defecto) y archivos sueltos.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { NuevoAviso } from "../shared/tipos.ts";

const dir = mkdtempSync(join(tmpdir(), "vidriera-limpieza-"));
process.env.DATA_DIR = dir;
process.env.NODE_ENV = "test";
for (const k of ["LIMPIEZA", "LIMPIEZA_RECHAZADOS_DIAS", "LIMPIEZA_TERMINADOS_DIAS", "LIMPIEZA_PEDIDOS_DIAS"]) delete process.env[k];
const { db, crearAviso, crearBusqueda, crearBusquedaPublica, FOTOS_DIR } = await import("../server/db.ts");
const { limpiezaDelDia, planear, plazo, sueltos } = await import("../server/limpieza.ts");
after(() => rmSync(dir, { recursive: true, force: true }));

const hace = (d: number) => new Date(Date.now() - d * 864e5).toISOString();
function aviso(titulo: string, estado: "pendiente" | "publicado" | "rechazado" | "vendido", dias: number): number {
  const foto = `${titulo}.jpg`;
  writeFileSync(join(FOTOS_DIR, foto), "x");
  const a = { rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo, precio: 1000, moneda: "USD", pueblo: "Chabás", anunciante: "", quien: "dueno", zona: "", descripcion: "Soy Ana", datos: [], permuta: false, financia: false, nombre: "Ana", telefono: "3464555123", fotos: [], condiciones: null, lat: 1, lng: 1 } as unknown as NuevoAviso;
  const id = crearAviso(a, [foto], { estado });
  db.prepare("UPDATE avisos SET actualizado_en = ?, publicado_en = CASE WHEN estado IN ('publicado','vendido') THEN ? END WHERE id = ?").run(hace(dias), hace(dias), id);
  return id;
}
const pedido = (dias: number) => { const id = crearBusqueda({ rubro: "inmuebles", que: "casa", presupuesto: "", nombre: "Juan", telefono: "3464555124", permiso: true }); db.prepare("UPDATE busquedas SET creado_en = ? WHERE id = ?").run(hace(dias), id); return id; };

const ids = { rechViejo: aviso("rech-viejo", "rechazado", 200), rechNuevo: aviso("rech-nuevo", "rechazado", 10), vendViejo: aviso("vend-viejo", "vendido", 400), vencido: aviso("vencido", "publicado", 500), vigente: aviso("vigente", "publicado", 5), pend: aviso("pendiente", "pendiente", 500), pedViejo: pedido(300), pedNuevo: pedido(5) };
const mio = crearBusquedaPublica({ rubro: "inmuebles", titulo: "Casa", detalle: "", directo: false } as never);
db.prepare("UPDATE busquedas SET creado_en = ?, publica_desde = ? WHERE id = ?").run(hace(900), hace(900), mio);
const nums = (l: { id: number }[]) => l.map((x) => x.id);

test("el simulacro muestra lo que toca y no cambia nada; sin plazo, nada", () => {
  const antes = JSON.stringify(db.prepare("SELECT * FROM avisos").all());
  const p = planear(db, { rechazados: 180, terminados: 180, pedidos: 180 });
  assert.deepEqual([nums(p.rechazados), nums(p.terminados), nums(p.pedidos)], [[ids.rechViejo], [ids.vendViejo, ids.vencido], [ids.pedViejo]]);
  assert.equal(JSON.stringify(db.prepare("SELECT * FROM avisos").all()), antes);
  assert.deepEqual(planear(db, { rechazados: null, terminados: null, pedidos: null }), { rechazados: [], terminados: [], pedidos: [] });
  assert.deepEqual(["", undefined, "0", "7", "-90", "abc", "90"].map(plazo), [null, null, null, null, null, null, 90]);
});

test("apagada no borra, y prendida sin plazos tampoco", () => {
  assert.equal(limpiezaDelDia(), "");
  process.env.LIMPIEZA_PEDIDOS_DIAS = "180";
  assert.equal(limpiezaDelDia(), "", "con plazo pero sin prender");
  delete process.env.LIMPIEZA_PEDIDOS_DIAS;
  process.env.LIMPIEZA = "si";
  assert.equal(limpiezaDelDia(), "");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM busquedas").get()?.n, 3);
});

test("prendida: borra solo lo vencido, deja la ficha y el historial de lo vendido, y no repite", () => {
  Object.assign(process.env, { LIMPIEZA: "si", LIMPIEZA_RECHAZADOS_DIAS: "180", LIMPIEZA_TERMINADOS_DIAS: "180", LIMPIEZA_PEDIDOS_DIAS: "180" });
  assert.match(limpiezaDelDia(), /4 registros y 3 fotos/);
  const a = (id: number) => db.prepare("SELECT titulo, nombre, telefono, descripcion, lat FROM avisos WHERE id = ?").get(id);
  assert.equal(a(ids.rechViejo), undefined);
  assert.deepEqual({ ...a(ids.vendViejo) }, { titulo: "vend-viejo", nombre: "", telefono: "", descripcion: "", lat: null });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM precios WHERE aviso_id = ?").get(ids.vendViejo)?.n, 1);
  for (const id of [ids.rechNuevo, ids.vigente, ids.pend]) assert.equal(a(id)?.nombre, "Ana");
  assert.ok(!existsSync(join(FOTOS_DIR, "vend-viejo.jpg")) && existsSync(join(FOTOS_DIR, "vigente.jpg")));
  assert.deepEqual((db.prepare("SELECT id FROM busquedas ORDER BY id").all() as { id: number }[]).map((x) => x.id), [ids.pedNuevo, mio]);
  assert.equal(limpiezaDelDia(), "");
});

test("archivos sueltos: los encuentra, no los borra, y avisa si a un aviso le falta la foto", () => {
  for (const f of ["huerfana.jpg", "recien.jpg"]) writeFileSync(join(FOTOS_DIR, f), "12345");
  const ayer = new Date(Date.now() - 2 * 864e5);
  utimesSync(join(FOTOS_DIR, "huerfana.jpg"), ayer, ayer);
  rmSync(join(FOTOS_DIR, "vigente.jpg"));
  assert.deepEqual(sueltos(db), { cantidad: 1, bytes: 5, nombres: ["fotos/huerfana.jpg"], faltan: [ids.vigente] });
  assert.ok(existsSync(join(FOTOS_DIR, "huerfana.jpg")));
});
