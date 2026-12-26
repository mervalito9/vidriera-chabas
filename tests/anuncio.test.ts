import test from "node:test";
import assert from "node:assert/strict";
import { avisosDeMarca, categoriaDeMarca, marcaDeAnuncio, primeroLosDelAnuncio } from "../shared/anuncio.ts";

const avisos = [
  { id: 2, titulo: "Volkswagen Vento 2.0 MT 4P" }, { id: 3, titulo: "Ford Focus 2.0 4P" }, { id: 5, titulo: "Renault Kangoo 1.6" },
  { id: 7, titulo: "Citroën C3 2014" }, { id: 8, titulo: "Fiat Palio 1.4" }, { id: 9, titulo: "Fiat Fiorino 2024" }, { id: 208, titulo: "Peugeot 208 Active" },
];
const de = (m: string) => avisosDeMarca(marcaDeAnuncio(m), avisos);

test("anuncio: la marca del link encuentra el aviso", () => {
  assert.deepEqual(de("an3"), { ids: [3], falta: 0 });
  assert.deepEqual(de("anfocus").ids, [3]);
  assert.deepEqual(de("anVolkswagen-Vento").ids, [2]);
  assert.deepEqual(de("anvento2").ids, [2]);
  assert.deepEqual(de("anc3").ids, [7]);
  assert.deepEqual(de("anfiat").ids, [8, 9]);
});
test("anuncio: ante la duda no afirma nada", () => {
  assert.deepEqual(de("anka"), { ids: [], falta: 0 }, "Ka no es Kangoo");
  assert.deepEqual(de("anverano"), { ids: [], falta: 0 });
  assert.deepEqual(de("an111"), { ids: [], falta: 111 }, "ese aviso ya no está");
  for (const m of ["", "ig", "wa", "an", "<script>"]) assert.equal(marcaDeAnuncio(m), "", m);
  assert.equal(categoriaDeMarca("constructor"), "");
});
test("anuncio: de una categoría", () => {
  assert.equal(categoriaDeMarca(marcaDeAnuncio("anAlquileres")), "alquiler");
  assert.equal(categoriaDeMarca(marcaDeAnuncio("anautos")), "auto");
  assert.deepEqual(de("anautos").ids, []);
});
test("anuncio: el resto conserva su orden al azar", () => {
  const orden = [5, 9, 3, 8, 2].map((id) => ({ id }));
  assert.deepEqual(primeroLosDelAnuncio(orden, [3], (a) => a.id > 6).map((a) => a.id), [3, 9, 8, 5, 2]);
});
