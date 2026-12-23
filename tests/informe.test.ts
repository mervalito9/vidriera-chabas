// Pruebas del informe semanal y de los eventos de la portada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { armarInforme, tocaInforme } from "../server/informe.ts";
import { observaciones } from "../shared/observaciones.ts";
import { esEventoValido } from "../server/estad.ts";
import type { ResumenEstadisticas } from "../shared/tipos.ts";

const base = {
  dias: 7, serie: [], total: { personas: 120, vistas: 300, contactos: 14, paginas: 900 }, anterior: { personas: 100, vistas: 250, contactos: 10 },
  avisos: [{ id: 1, titulo: "Amarok", estado: "publicado", vistas: 80, contactos: 6 }], origenes: [{ nombre: "instagram", n: 70 }],
  busquedas: [{ texto: "alquiler", n: 12 }], sinResultados: [{ texto: "alquiler", n: 9 }], rubros: [], pueblos: [], avisosEstado: {},
  portada: { entran: 90, siguen: 54 }, novedades: { ven: 40, abren: 10, toques: [] },
  porPersona: {},
  eventos: [{ clave: "a:ve", n: 80 }, { clave: "a:aviso:1", n: 20 }, { clave: "b:ve", n: 20 }, { clave: "b:aviso:1", n: 9 }, { clave: "b:publicar:portada", n: 2 }],
  salud: { avisosEvaluados: 10, conContactoEn7Dias: 6, diasHastaPrimerContacto: 2, sinContacto: [{ id: 3, titulo: "Gol", aperturas7: 40, problema: "mejorar el aviso" }], contactosCada100Aperturas: 4.7,
    fuentes: [{ fuente: "Instagram", visitas: 300, contactos: 12 }], publicar: { abrieronElFormulario: 20, enviados: 5, aprobados: 4, horasHastaAprobar: 6 }, seBusca: { pedidosNuevos: 3, publicadosHaceMasDe7Dias: 2 } },
  desde: "2026-11-01",
} as unknown as ResumenEstadisticas;

test("informe: los lunes desde las 9 de Argentina, una vez", () => {
  assert.equal(tocaInforme(new Date("2026-12-07T12:30:00Z"), ""), true); // lunes 9:30 AR
  assert.equal(tocaInforme(new Date("2026-12-07T11:30:00Z"), ""), false); // lunes 8:30 AR
  assert.equal(tocaInforme(new Date("2026-12-07T12:30:00Z"), "2026-12-07"), false); // ya se mandó
  assert.equal(tocaInforme(new Date("2026-12-08T12:30:00Z"), ""), false); // martes
});

test("lo que veo: 4 o 5 puntos de una oración, con el número", () => {
  const o = observaciones(base);
  assert.ok(o.length >= 4 && o.length <= 5, `${o.length} puntos`);
  for (const x of o) {
    assert.ok(x.split(/\s+/).length <= 20, `largo: ${x}`);
    assert.equal(x.replace(/\.$/, "").includes(". "), false, `una sola oración: ${x}`);
  }
  assert.equal(o[0], "Entraron 120 personas esta semana, 20% más que antes.");
  assert.match(o[1]!, /14 consultas.*«Amarok» \(6\)/);
  assert.match(o[2]!, /6 de 10 avisos/);
  assert.match(o[3]!, /«Gol» lo abren pero nadie consulta/);
});

test("informe: los mismos puntos, corto; sin visitas lo dice", () => {
  const t = armarInforme(base);
  assert.match(t, /^📊 Tu semana en Vidriera\n\n• Entraron 120 personas/);
  assert.ok(t.split(/\s+/).length < 90);
  assert.match(armarInforme({ ...base, total: { ...base.total, personas: 0, contactos: 0 }, avisos: [], sinResultados: [], salud: undefined } as unknown as ResumenEstadisticas), /Todavía no hay visitas/);
});

test("eventos de la portada: solo los conocidos", () => {
  for (const e of ["a:ve", "b:aviso:1", "b:aviso:3mas", "a:publicar:barra", "b:cat:alquiler", "b:scroll:100", "a:p1:136", "b:form-publicar", "b:menu:escribinos-por-whatsapp"]) assert.ok(esEventoValido(e), e);
  for (const e of ["c:ve", "a:aviso:0", "a:aviso:5-8", "a:publicar:x", "b:cat:<script>", "a:scroll:50", "a:p1:x", ""]) assert.ok(!esEventoValido(e), e);
});
