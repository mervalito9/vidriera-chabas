// Pruebas del informe semanal y de los eventos de la portada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { armarInforme, numerosDeLaSemana, tocaInforme } from "../server/informe.ts";
import { esEventoValido } from "../server/estad.ts";
import type { ResumenEstadisticas } from "../shared/tipos.ts";

const base = {
  dias: 7, serie: [], total: { personas: 120, vistas: 300, contactos: 14, paginas: 900 }, anterior: { personas: 100, vistas: 250, contactos: 10 },
  avisos: [{ id: 1, titulo: "Amarok", estado: "publicado", vistas: 80, contactos: 6 }], origenes: [{ nombre: "instagram", n: 70 }],
  busquedas: [{ texto: "alquiler", n: 12 }], sinResultados: [{ texto: "alquiler", n: 9 }], rubros: [], pueblos: [], avisosEstado: {},
  portada: { entran: 90, siguen: 54 }, novedades: { ven: 40, abren: 10, toques: [] },
  eventos: [{ clave: "a:ve", n: 80 }, { clave: "a:aviso:1", n: 20 }, { clave: "b:ve", n: 20 }, { clave: "b:aviso:1", n: 9 }, { clave: "b:publicar:portada", n: 2 }],
  desde: "2026-11-01",
} as unknown as ResumenEstadisticas;

test("informe: los lunes desde las 9 de Argentina, una vez", () => {
  assert.equal(tocaInforme(new Date("2026-12-07T12:30:00Z"), ""), true); // lunes 9:30 AR
  assert.equal(tocaInforme(new Date("2026-12-07T11:30:00Z"), ""), false); // lunes 8:30 AR
  assert.equal(tocaInforme(new Date("2026-12-07T12:30:00Z"), "2026-12-07"), false); // ya se mandó
  assert.equal(tocaInforme(new Date("2026-12-08T12:30:00Z"), ""), false); // martes
});

test("informe: los números comparan las dos portadas", () => {
  const t = numerosDeLaSemana(base);
  assert.match(t, /Personas: 120 \(semana anterior: 100\)/);
  assert.match(t, /Portada A \(actual\): la vieron 80; tocaron un aviso 25%/);
  assert.match(t, /Portada B \(prueba\): la vieron 20; tocaron un aviso 45%/);
  assert.match(t, /no encontraron: alquiler/);
});

test("informe: con IA usa su texto; si falla, manda los números", async () => {
  assert.match(await armarInforme(base, async () => "📈 Buena semana."), /Buena semana/);
  assert.match(await armarInforme(base, async () => { throw new Error("caído"); }), /Personas: 120/);
  assert.match(await armarInforme({ ...base, total: { ...base.total, personas: 0 } }, null), /Todavía no hay visitas/);
});

test("eventos de la portada: solo los conocidos", () => {
  for (const e of ["a:ve", "b:aviso:1", "b:aviso:5-8", "a:publicar:barra", "b:cat:alquiler", "b:scroll:50", "b:menu:escribinos-por-whatsapp"]) assert.ok(esEventoValido(e), e);
  for (const e of ["c:ve", "a:aviso:0", "a:publicar:x", "b:cat:<script>", "a:scroll:33", ""]) assert.ok(!esEventoValido(e), e);
});
