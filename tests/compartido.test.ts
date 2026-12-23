// Pruebas de lo que comparten la web y el servidor: teléfonos y datos guiados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatearTelefono, linkWA, numeroWA, telefonoArgentino } from "../shared/whatsapp.ts";
import { escribirGuiado, leerGuiados } from "../shared/datosGuiados.ts";
import { validarAviso, validarBusqueda } from "../shared/validar.ts";

test("teléfonos: se entienden como los escribe la gente", () => {
  const casos: [string, string][] = [
    ["03464 15 40-0000", "3464400000"],
    ["3464 15 400000", "3464400000"],
    ["3464-400000", "3464400000"],
    ["+54 9 3464 40-0000", "3464400000"],
    ["5493464400000", "3464400000"],
    ["(011) 15 4567-8901", "1145678901"],
    ["341 155 123456", "3415123456"],
    ["0341 15 512-3456", "3415123456"],
  ];
  for (const [entrada, salida] of casos) assert.equal(telefonoArgentino(entrada), salida, entrada);
});

test("teléfonos: sin código de área o raros, no pasan", () => {
  for (const malo of ["400000", "15 400000", "12345", "", "abc", "0000000000"]) assert.equal(telefonoArgentino(malo), "", malo);
  assert.equal(numeroWA("15 400000"), "");
  assert.equal(linkWA("15 400000", "hola"), "");
});

test("teléfonos: link de WhatsApp y forma de mostrar", () => {
  assert.equal(numeroWA("03464 15 40-0000"), "5493464400000");
  assert.match(linkWA("3464400000", "Hola!"), /^https:\/\/wa\.me\/5493464400000\?text=Hola!$/);
  assert.equal(formatearTelefono("3464401234"), "3464 40-1234");
  assert.equal(formatearTelefono("3415123456"), "341 512-3456");
  assert.equal(formatearTelefono("1145678901"), "11 4567-8901");
});

test("validar: guarda el teléfono normalizado y explica el error", () => {
  const base = { rubro: "inmuebles", tipo: "Casa", titulo: "Casa con patio", pueblo: "Chabás", nombre: "Roberto", fotos: [] };
  assert.equal(validarAviso({ ...base, telefono: "03464 15 40-0000" }, { exigirFotos: false }).valor.telefono, "3464400000");
  const mal = validarAviso({ ...base, telefono: "15 400000" }, { exigirFotos: false });
  assert.equal(mal.ok, false);
  assert.match(mal.errores.find((e) => e.campo === "telefono")?.msg ?? "", /código de área/);
  assert.equal(validarBusqueda({ rubro: "x", que: "casa", nombre: "Laura", telefono: "0346415555123" }).valor.telefono, "3464555123");
});

test("datos guiados: escriben etiquetas, las leen y respetan lo demás", () => {
  let d = escribirGuiado("vehiculos", ["Cubiertas nuevas"], "km", "98000");
  d = escribirGuiado("vehiculos", d, "anio", "2018");
  d = escribirGuiado("vehiculos", d, "combustible", "Diésel");
  assert.deepEqual(d, ["2018", "98.000 km", "Diésel", "Cubiertas nuevas"]);
  assert.deepEqual(leerGuiados("vehiculos", d).valores, { anio: "2018", km: "98000", combustible: "Diésel" });
  assert.deepEqual(escribirGuiado("vehiculos", d, "km", ""), ["2018", "Diésel", "Cubiertas nuevas"]);
  assert.deepEqual(escribirGuiado("vehiculos", ["2018"], "anio", "20"), [], "un año a medio escribir no se guarda");
  const casa = escribirGuiado("inmuebles", escribirGuiado("inmuebles", [], "dorm", "1"), "cochera", "si");
  assert.deepEqual(casa, ["1 dormitorio", "Cochera"]);
  assert.deepEqual(leerGuiados("inmuebles", ["3 dormitorios", "Patio", "180 m²"]), { valores: { dorm: "3", m2: "180" }, resto: ["Patio"] });
});

test("precios: dólares y pesos se comparan juntos al ordenar y filtrar", async () => {
  const { filtrarAvisos } = await import("../shared/filtrar.ts");
  const base = { rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo: "x", descripcion: "", zona: "", datos: [], pueblo: "Chabás", permuta: false, financia: false };
  const avisos = [
    { ...base, id: 1, precio: 32000, moneda: "USD" },
    { ...base, id: 2, precio: 7_500_000, moneda: "ARS" },
    { ...base, id: 3, precio: null, moneda: "ARS" },
    { ...base, id: 4, precio: 46_000_000, moneda: "ARS" },
  ] as never[];
  const f = { rubro: "", pueblo: "", q: "", tipo: "", op: "", max: "", moneda: "USD", permuta: false, financia: false, orden: "barato" } as const;
  const ids = (l: { id: number }[]) => l.map((a) => a.id);
  assert.deepEqual(ids(filtrarAvisos(avisos, f, 1000)), [2, 1, 4, 3]);
  assert.deepEqual(ids(filtrarAvisos(avisos, { ...f, orden: "caro" }, 1000)), [4, 1, 2, 3]);
  assert.deepEqual(ids(filtrarAvisos(avisos, { ...f, orden: "", max: "35000" }, 1000)), [1, 2], "hasta USD 35.000 incluye el auto de $7,5 millones");
});

test("alquiler: las condiciones se limpian y se muestran en palabras", async () => {
  const { limpiarCondiciones, renglonesCondiciones, etiquetasCondiciones } = await import("../shared/alquiler.ts");
  assert.equal(limpiarCondiciones({}), null, "sin nada completo no se guarda");
  assert.equal(limpiarCondiciones("cualquier cosa"), null);
  const c = limpiarCondiciones({
    garantias: ["caucion", "inventada", "propietaria"], deposito: "1", adelantado: true, duracion: 24, ajuste: 5, indice: "IPC",
    mascotas: "si", amoblado: "talvez", disponible: "2027-03-01", expensas: 45000, paga: ["luz", "agua", "nafta"], requisitos: "  ingresos   comprobables ",
  });
  assert.ok(c);
  assert.deepEqual(c.garantias, ["propietaria", "caucion"]);
  assert.equal(c.ajuste, null, "cada 5 meses no es una opción");
  assert.equal(c.amoblado, null);
  assert.deepEqual(c.paga, ["luz", "agua"]);
  assert.equal(c.requisitos, "ingresos comprobables");
  const r = Object.fromEntries(renglonesCondiciones(c));
  assert.equal(r["Garantía"], "Garantía propietaria o Seguro de caución");
  assert.equal(r["Para entrar"], "1 mes de depósito + 1 mes por adelantado");
  assert.equal(r["Contrato"], "2 años");
  assert.equal(r["Ajuste"], "Por IPC");
  assert.equal(r["Expensas"], "$ 45.000 por mes");
  assert.equal(r["Paga el inquilino"], "Luz y agua");
  assert.match(r["Disponible"] ?? "", /^Desde el 1 de marzo/);
  assert.deepEqual(etiquetasCondiciones(c), ["Acepta caución", "Con mascotas"]);
});

test("ubicación: solo puntos razonables dentro de Argentina, redondeados", async () => {
  const { ubicacion } = await import("../shared/validar.ts");
  assert.deepEqual(ubicacion(-33.2457123456, -61.358), { lat: -33.245712, lng: -61.358 });
  assert.deepEqual(ubicacion("-33.1", "-61.2"), { lat: -33.1, lng: -61.2 });
  assert.deepEqual(ubicacion(40.4, -3.7), { lat: null, lng: null }, "Madrid no");
  assert.deepEqual(ubicacion(null, null), { lat: null, lng: null });
  assert.deepEqual(ubicacion("abc", -61), { lat: null, lng: null });
});

test("errores del panel: se explican en criollo", async () => {
  const { explicarError } = await import("../web/src/panel/errores.ts");
  const e = (ruta: string, estado = 404, robot = false) => explicarError({ ruta, estado, robot, metodo: "GET" });
  assert.match(e("/wp-login.php").texto, /Robot buscando/);
  assert.match(e("/.env").texto, /Robot buscando/);
  assert.match(e("/favicon.ico").texto, /Ícono/);
  assert.match(e("/assets/partes/chunk-ABC.js").texto, /versión anterior/);
  assert.match(e("/api/avisos/12").texto, /ya no está/);
  assert.equal(e("/api/x", 500).importa, true);
  assert.equal(e("/#admin--actividad").importa, false);
});

test("vacaciones: siempre alquiler, precio por noche/semana y dueños de la zona aparte", async () => {
  const { validarAviso } = await import("../shared/validar.ts");
  const { sufijoPrecio, duenosDe, datosVisibles } = await import("../shared/vacaciones.ts");
  const r = validarAviso({ rubro: "vacaciones", tipo: "Casa", operacion: "venta", titulo: "Casa en Villa Gesell a 3 cuadras del mar", precio: "120000", moneda: "ARS", pueblo: "Villa Gesell", quien: "dueno", nombre: "Marta", telefono: "3464401200", datos: ["Dueños de Chabás", "Precio por noche", "Para 6 personas", "Pileta"], condiciones: { garantias: ["recibo"] } }, { exigirFotos: false });
  assert.equal(r.ok, true, JSON.stringify(r.errores));
  assert.equal(r.valor.operacion, "alquiler");
  assert.equal(r.valor.condiciones, null, "las condiciones de alquiler largo no van en vacaciones");
  assert.equal(r.valor.pueblo, "Villa Gesell");
  const a = { ...r.valor, rubro: "vacaciones" as const };
  assert.equal(sufijoPrecio(a), "por noche");
  assert.equal(duenosDe(a), "Chabás");
  assert.deepEqual(datosVisibles(a), ["Para 6 personas", "Pileta"]);
  assert.equal(sufijoPrecio({ rubro: "inmuebles", operacion: "alquiler", precio: 1, datos: [] }), "por mes");
  assert.equal(sufijoPrecio({ rubro: "vehiculos", operacion: "venta", precio: 1, datos: [] }), "");
});

test("calendario de vacaciones: marcar, liberar, días libres y filtro por fechas", async () => {
  const { marcarRango, estadoDia, libreEntre, limpiarCalendario, periodosLibres, anioTemporada } = await import("../shared/vacaciones.ts");
  const y = anioTemporada() + 1;
  let c = marcarRango(null, `${y}-01-03`, `${y}-01-10`, true);
  c = marcarRango(c, `${y}-01-11`, `${y}-01-12`, true); // se une con el anterior
  assert.deepEqual(c.ocupado, [[`${y}-01-03`, `${y}-01-12`]]);
  c = marcarRango(c, `${y}-01-06`, `${y}-01-07`, false); // se cayó una parte
  assert.deepEqual(c.ocupado, [[`${y}-01-03`, `${y}-01-05`], [`${y}-01-08`, `${y}-01-12`]]);
  const a = { rubro: "vacaciones" as const, datos: [] as string[], calendario: c };
  assert.equal(estadoDia(a, `${y}-01-04`), "ocupado");
  assert.equal(estadoDia(a, `${y}-01-06`), "libre");
  assert.equal(estadoDia(a, `${y}-01-20`), "libre");
  assert.equal(libreEntre(a, `${y}-01-06`, `${y}-01-08`), true, "la noche de la salida no cuenta");
  assert.equal(libreEntre(a, `${y}-01-06`, `${y}-01-09`), false);
  assert.ok(periodosLibres(a).includes("2ª quincena de enero"));
  assert.ok(!periodosLibres(a).includes("1ª quincena de enero"));
  // Sin calendario: se usan las quincenas marcadas.
  const q = { rubro: "vacaciones" as const, datos: ["Libre: 2ª quincena de enero"], calendario: null };
  assert.equal(estadoDia(q, `${y}-01-20`), "libre");
  assert.equal(estadoDia(q, `${y}-01-05`), "ocupado");
  assert.equal(estadoDia(q, `${y}-06-05`), "", "fuera de la temporada no dice nada");
  assert.equal(limpiarCalendario({ ocupado: [["mal", "x"], [`${y}-02-01`, `${y}-02-03`]] })?.ocupado.length, 1);
});

test("leerPrecio: como lo escribe la gente", async () => {
  const { leerPrecio, precioEnPalabras } = await import("../shared/precio.ts");
  for (const [t, d] of [["15.000,50", "15000"], ["15.000.000,00", "15000000"], ["1,5 millones", "1500000"], ["1.5 millones", "1500000"], ["8 palos", "8000000"], ["450 mil", "450000"], ["$ 8.500.000", "8500000"], ["0", ""], ["", ""], ["USD 18.000", "18000"], ["1.500 millones", "1500000000"], ["1.00", "100"], ["85 mil km", "85000"]]) assert.equal(leerPrecio(t!), d, t);
  assert.equal(precioEnPalabras("8500000"), "8 millones 500 mil");
  assert.equal(precioEnPalabras("1000000"), "1 millón");
  assert.equal(precioEnPalabras("8500123"), "");
});

test("telefonoArgentino: incompletos no pasan y el 15 o el 9 adelante sí", () => {
  for (const [t, d] of [["15 3464 401234", "3464401234"], ["9 3464 401234", "3464401234"], ["+54 9 3464 40-1", ""], ["1540123456", ""], ["0800 555 1234", ""], ["+54 3464 401234", "3464401234"], ["11 4567 8901", "1145678901"]]) assert.equal(telefonoArgentino(t!), d, t);
});

test("teléfonos en textos públicos: los detecta y no los confunde con precios ni kilómetros", async () => {
  const { tieneTelefono, sinTelefono } = await import("../shared/texto.ts");
  for (const si of ["Llamar al 3464 40-1234", "soy Marta 3464 112233", "+54 9 3464 401234", "0341 15 456-7890", "1145678901"]) assert.ok(tieneTelefono(si), si);
  for (const no of ["Peugeot de 4000000", "$ 28.500.000 o 98.000 km", "Año 2018 con 120000 km", "Lote 10x30, 300 m2", "Gol 2012 2500000 pesos"]) assert.ok(!tieneTelefono(no), no);
  assert.equal(sinTelefono("Terreno, soy Marta 3464 112233"), "Terreno, soy Marta");
});
