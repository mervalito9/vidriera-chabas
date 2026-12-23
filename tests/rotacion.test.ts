// Pruebas de la rotación de la portada por turnos de 6 horas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inicioTurno, rotar, turnoDe, TURNO_MS } from "../shared/rotacion.ts";

const H = 3600_000;
const T0 = inicioTurno(turnoDe(Date.parse("2026-12-05T12:00:00-03:00")));
const aviso = (id: number, rubro: string, horasAntes: number) => ({ id, rubro, publicadoEn: new Date(T0 - horasAntes * H).toISOString() });
const AVISOS = [
  aviso(1, "vehiculos", 5), // novedad
  aviso(2, "inmuebles", 30), // novedad
  aviso(3, "vehiculos", 70),
  aviso(4, "vehiculos", 100),
  aviso(5, "inmuebles", 150),
  aviso(6, "vehiculos", 200),
];
const ids = (l: { id: number }[]) => l.map((a) => a.id);

test("rotación: los turnos empiezan a las 0, 6, 12 y 18 de Argentina", () => {
  assert.equal(new Date(T0).toISOString(), "2026-12-05T15:00:00.000Z");
  assert.equal(turnoDe(T0 + TURNO_MS - 1), turnoDe(T0));
  assert.equal(turnoDe(T0 + TURNO_MS), turnoDe(T0) + 1);
});

test("rotación: arriba va una novedad y abajo uno del otro rubro", () => {
  const o = ids(rotar(AVISOS, T0 + H));
  assert.ok([1, 2].includes(o[0]!));
  const r = (id: number) => AVISOS.find((a) => a.id === id)!.rubro;
  assert.notEqual(r(o[0]!), r(o[1]!));
  assert.equal(o.length, AVISOS.length);
});

test("rotación: no repite el primero en turnos seguidos y las novedades se turnan", () => {
  const primeros = [0, 1, 2, 3].map((k) => rotar(AVISOS, T0 + k * TURNO_MS + H)[0]!.id);
  for (let k = 1; k < primeros.length; k++) assert.notEqual(primeros[k], primeros[k - 1]);
  assert.ok(primeros.slice(0, 2).includes(1) && primeros.slice(0, 2).includes(2));
});

test("rotación: el orden no cambia dentro del mismo turno, aunque entre un aviso nuevo", () => {
  const antes = ids(rotar(AVISOS, T0 + H)).slice(0, 2);
  const conNuevo = [...AVISOS, { id: 9, rubro: "vehiculos", publicadoEn: new Date(T0 + 2 * H).toISOString() }];
  const despues = ids(rotar(conNuevo, T0 + 3 * H));
  assert.deepEqual(despues.slice(0, 2), antes);
  assert.equal(despues[2], 9); // el recién aprobado entra tercero, por fecha
});

test("rotación: sin novedades, rota entre todos sin repetir", () => {
  const viejos = AVISOS.filter((a) => a.id > 2);
  const primeros = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => rotar(viejos, T0 + k * TURNO_MS + H)[0]!.id);
  for (let k = 1; k < primeros.length; k++) assert.notEqual(primeros[k], primeros[k - 1]);
  assert.equal(new Set(primeros).size, viejos.length); // en dos días pasan todos por arriba
});

import { mezclar } from "../shared/rotacion.ts";

test("orden al azar: misma visita, mismo orden; otra visita, otro orden", () => {
  const a = ids(mezclar(AVISOS, 12345, T0)), b = ids(mezclar(AVISOS, 12345, T0));
  assert.deepEqual(a, b);
  const distintos = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((s) => mezclar(AVISOS, s, T0)[0]!.id));
  assert.ok(distintos.size >= 3, "con distintas visitas, arriba aparecen distintos avisos");
  assert.equal(new Set(a).size, AVISOS.length);
});

test("orden al azar: el 2.º es del otro tipo y las novedades salen arriba más seguido", () => {
  const r = (id: number) => AVISOS.find((x) => x.id === id)!.rubro;
  let novedadArriba = 0;
  for (let s = 1; s <= 600; s++) {
    const o = ids(mezclar(AVISOS, s, T0));
    assert.notEqual(r(o[0]!) === "inmuebles", r(o[1]!) === "inmuebles");
    if (o[0] === 1 || o[0] === 2) novedadArriba++;
  }
  // 2 novedades con peso 3 entre 6 avisos: arriba bastante más que el 33 % que tendrían sin peso.
  assert.ok(novedadArriba / 600 > 0.5, `novedades arriba: ${novedadArriba}/600`);
});

test("orden al azar: el aviso fijado queda primero en todas las visitas", () => {
  const conFijado = AVISOS.map((a) => ({ ...a, destacado: a.id === 5 }));
  for (let s = 1; s <= 50; s++) assert.equal(mezclar(conFijado, s, T0)[0]!.id, 5);
  assert.equal(new Set(ids(mezclar(conFijado, 7, T0))).size, AVISOS.length);
});

import { origenDe } from "../server/estad.ts";

test("origen: cada anuncio se mide aparte con ?de=an…", () => {
  assert.equal(origenDe("anamarok", "", "vidrierachabas.ar"), "Anuncio amarok");
  assert.equal(origenDe("ig", "", "vidrierachabas.ar"), "Instagram");
  assert.equal(origenDe("an<script>", "", "vidrierachabas.ar"), "Directo");
});

import { buscarEn, coincide, gruposDeBusqueda, textoBuscable } from "../shared/buscar.ts";

test("buscador: entiende cómo escribe la gente", () => {
  const casa = textoBuscable({ titulo: "Casa 3 dormitorios con patio", tipo: "Casa", descripcion: "", pueblo: "Chabás", zona: null, datos: [], operacion: "alquiler", rubro: "inmuebles", moneda: "ARS" });
  const hilux = textoBuscable({ titulo: "Toyota Hilux SRV 2019", tipo: "Camioneta o utilitario", descripcion: "", pueblo: "Chabás", zona: null, datos: ["Diésel"], operacion: "venta", rubro: "vehiculos" });
  const ve = (t: string, q: string) => coincide(t, gruposDeBusqueda(q));
  assert.ok(ve(casa, "alquiler casa") && ve(casa, "casa en alquiler") && ve(casa, "casas") && ve(casa, "alquilo"));
  assert.ok(!ve(casa, "venta casa"));
  assert.ok(ve(hilux, "pickup") && ve(hilux, "chata toyota") && ve(hilux, "camionetas"));
  assert.ok(!ve(hilux, "moto"));
});

test("orden al azar: con nuevosPrimero, lo de 48 h va arriba (más nuevo primero) y el resto rota", () => {
  const nuevos = AVISOS.filter((a) => T0 - Date.parse(a.publicadoEn) <= 48 * 3600e3).sort((x, y) => Date.parse(y.publicadoEn) - Date.parse(x.publicadoEn)).map((a) => a.id);
  for (let s = 1; s <= 20; s++) assert.deepEqual(ids(mezclar(AVISOS, s, T0, { nuevosPrimero: true })).slice(0, nuevos.length), nuevos);
});

test("buscador: sin falsos positivos (auto no trae motos, tres no es entre) y con «o» y marcas", () => {
  const moto = textoBuscable({ titulo: "Honda XR 150", tipo: "Moto", descripcion: "Entre dos dueños", pueblo: "Chabás", zona: null, datos: [], operacion: "venta", rubro: "vehiculos" });
  const gol = textoBuscable({ titulo: "VW Gol Trend 2015", tipo: "Auto", descripcion: "", pueblo: "Chabás", zona: null, datos: [], operacion: "venta", rubro: "vehiculos", permuta: true });
  const depto = textoBuscable({ titulo: "Departamento 2 ambientes", tipo: "Departamento", descripcion: "", pueblo: "Casilda", zona: null, datos: [], operacion: "alquiler", rubro: "inmuebles" });
  const ve = (t: string, q: string) => coincide(t, gruposDeBusqueda(q));
  assert.ok(ve(gol, "auto") && ve(gol, "autos") && ve(gol, "vendo auto"));
  assert.ok(!ve(moto, "auto") && !ve(moto, "autos") && !ve(moto, "tres"));
  assert.ok(ve(depto, "casa o depto") && ve(depto, "depto o casa en alquiler"));
  assert.ok(ve(gol, "permuta") && !ve(moto, "permuta"));
});

test("buscador: palabras enteras (moto no es motor, auto no es automática, coche no es cochera) y plurales con sinónimo", () => {
  const focus = textoBuscable({ titulo: "Ford Focus 2.0", tipo: "Auto", descripcion: "Motor recién hecho", pueblo: "Chabás", zona: null, datos: [], operacion: "venta", rubro: "vehiculos" });
  const gilera = textoBuscable({ titulo: "Gilera Smash 110", tipo: "Moto", descripcion: "Transmisión automática", pueblo: "Chabás", zona: null, datos: [], operacion: "venta", rubro: "vehiculos" });
  const casa = textoBuscable({ titulo: "Casa 3 dormitorios con cochera", tipo: "Casa", descripcion: "", pueblo: "Chabás", zona: null, datos: [], operacion: "venta", rubro: "inmuebles" });
  const hilux = textoBuscable({ titulo: "Toyota Hilux SRV", tipo: "Camioneta o utilitario", descripcion: "", pueblo: "Chabás", zona: null, datos: [], operacion: "venta", rubro: "vehiculos" });
  const ve = (t: string, q: string) => coincide(t, gruposDeBusqueda(q));
  assert.ok(!ve(focus, "moto") && ve(gilera, "moto") && ve(gilera, "motos"));
  assert.ok(!ve(gilera, "auto") && !ve(gilera, "autos") && ve(focus, "autos"));
  assert.ok(!ve(casa, "coche") && !ve(casa, "coches") && ve(focus, "coches"));
  assert.ok(ve(hilux, "chatas") && ve(hilux, "pickups") && ve(hilux, "toyo") === false);
  // Si no hay ninguno exacto, busca más suelto.
  const titulos = (q: string) => buscarEn([["focus", focus], ["gilera", gilera], ["casa", casa], ["hilux", hilux], ["xr", " honda xr 190 moto "], ["eco", " ford ecosport auto "]], q, (x) => x[1]!).map((x) => x[0]);
  assert.deepEqual(titulos("hil"), ["hilux"]); assert.deepEqual(titulos("xr190"), ["xr"]); assert.deepEqual(titulos("eco sport"), ["eco"]);
  assert.deepEqual(titulos("auto barato"), ["focus", "eco"]); assert.deepEqual(titulos("tractor"), []);
});

test("origen: marcas largas y los canales propios no caen en Directo", () => {
  for (const [de, nombre] of [["ancamionetas", "Anuncio camionetas"], ["grupo", "Grupos de Facebook"], ["estado", "Estado de WhatsApp"], ["canal", "Canal de WhatsApp"], ["constructor", "Directo"]] as const)
    assert.equal(origenDe(de, "", "vidrierachabas.ar"), nombre);
});
