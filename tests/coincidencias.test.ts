import { test } from "node:test";
import assert from "node:assert/strict";
import { avisosPara, interpretar, leerPresupuesto, mensajeParaQuienBusca } from "../shared/coincidencias.ts";
import type { AvisoPublico } from "../shared/tipos.ts";

const A = (id: number, e: Partial<AvisoPublico>): AvisoPublico => ({ id, rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo: "Auto", precio: 1, moneda: "ARS", pueblo: "Chabás", zona: "", descripcion: "", datos: [], permuta: false, financia: false, fotos: [], anunciante: "", quien: "", publica: "", ejemplo: false, reservado: false, destacado: false, publicadoEn: "2026-12-20T00:00:00Z", venceEn: "", precioAnterior: null, condiciones: null, lat: null, lng: null, foco: null, calendario: null, ...e });
const LISTA = [
  A(1, { titulo: "Peugeot 208 Active", precio: 17_500_000 }),
  A(2, { titulo: "Renault Clio 2009", precio: 7_500_000 }),
  A(3, { titulo: "Fiat Palio 2008", precio: 8_400_000 }),
  A(4, { titulo: "Honda XR 190", tipo: "Moto", precio: 5_500_000 }),
  A(5, { rubro: "inmuebles", tipo: "Casa", operacion: "alquiler", titulo: "Casa 2 dormitorios con patio", precio: 450_000 }),
  A(6, { rubro: "inmuebles", tipo: "Departamento", operacion: "alquiler", titulo: "Departamento céntrico", precio: 320_000, pueblo: "Casilda" }),
  A(7, { rubro: "inmuebles", tipo: "Casa", titulo: "Casa 3 dormitorios", precio: 85_000, moneda: "USD" }),
  A(8, { rubro: "inmuebles", tipo: "Galpón o local", operacion: "alquiler", titulo: "Local de 2 plantas", precio: 600_000 }),
  A(9, { rubro: "inmuebles", tipo: "Terreno", titulo: "Lote 10x30", precio: 18_000, moneda: "USD" }),
];
const ids = (rubro: string, que: string, presupuesto = "") => avisosPara({ rubro, que, presupuesto }, LISTA, 1550).map((c) => `${c.aviso.id}${c.nivel === "alto" ? "+" : "?"}`);

test("lee el presupuesto como lo escribe la gente", () => {
  const v = (t: string) => { const r = leerPresupuesto(t); return r.dudoso ? "?" : r.tope === null ? null : `${r.moneda} ${r.tope}`; };
  assert.equal(v("hasta $ 400.000 por mes"), "ARS 400000");
  assert.equal(v("$8 millones"), "ARS 8000000");
  assert.equal(v("400 mil"), "ARS 400000");
  assert.equal(v("10 palos"), "ARS 10000000");
  assert.equal(v("1,5 millones"), "ARS 1500000");
  assert.equal(v("USD 20.000"), "USD 20000");
  assert.equal(v("20000 dólares"), "USD 20000");
  assert.equal(v("20000"), "?"); // no se adivina la moneda
  assert.equal(v("2 dormitorios, 2015"), null);
  assert.equal(v(""), null);
});

test("los pedidos que hay hoy en el sitio", () => {
  assert.deepEqual(ids("Auto o camioneta", "Peugeot", "4.000.000"), []); // hay un Peugeot, pero vale 4 veces más
  assert.deepEqual(ids("Casa o departamento para alquilar", "2 dormitorios con patio"), ["5+", "6?"]);
  assert.deepEqual(ids("inmuebles", "Alquiler de local, preferencia en esquina"), ["8?"]);
  assert.deepEqual(ids("inmuebles", "Alquiler de casa o dpto 1 habitación · Hasta $300.000"), ["6?"]); // se pasa 7% y no dice dormitorios
  assert.deepEqual(ids("inmuebles", "Alquiler de casa hasta $400.000"), ["6?"]);
  assert.deepEqual(ids("Terreno", "terrenos"), ["9?"]);
  assert.equal(interpretar({ rubro: "Casa o departamento para alquilar", que: "2 habitaciones, o con 1 si no hay", presupuesto: "" }).dormitorios, 1);
});

test("vehículos: respeta tope, marca, modelo y año; no mezcla motos con autos", () => {
  assert.deepEqual(ids("Otra cosa", "Auto hasta $8 millones"), ["2+", "3?"]);
  assert.deepEqual(ids("Auto o camioneta", "Renault Clio"), ["2+"]);
  assert.deepEqual(ids("Auto o camioneta", "Corsa"), []);
  assert.deepEqual(ids("Moto", "una moto para trabajar"), ["4?"]);
  assert.deepEqual(ids("Auto o camioneta", "modelo 2015 o más", "$ 20 millones"), ["1?"]); // el 208 no dice el año: duda
  assert.deepEqual(ids("Casa o departamento para comprar", "casa 4 dormitorios"), []);
});

test("no ofrece reservados, y si no entiende qué busca no propone nada", () => {
  assert.deepEqual(avisosPara({ rubro: "Moto", que: "moto", presupuesto: "" }, [A(4, { tipo: "Moto", reservado: true })], 1550), []);
  assert.deepEqual(ids("Otra cosa", "trabajo de limpieza"), []);
});

test("el mensaje dice qué buscaba, precio y link medido", () => {
  const m = mensajeParaQuienBusca("Juan", "auto hasta $8 millones", [LISTA[1]!], "https://x.ar");
  assert.match(m, /Hola Juan!/); assert.match(m, /\$ 7\.500\.000/); assert.match(m, /https:\/\/x\.ar\/a\/2\?de=pedido/);
});
