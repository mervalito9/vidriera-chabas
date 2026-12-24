import { test } from "node:test";
import assert from "node:assert/strict";
import { OPCIONES, PASOS, anioDelTitulo, conTitulo, elegir, faltaEn, fichaDe, fraseDemanda, mensajeParaFelipe, primerPaso, revisar, sugerencias, telefonoCompleto, tituloSugerido, vistaDelAviso } from "../web/src/components/form/asistente.ts";
import { valoresIniciales, type ValoresForm } from "../web/src/components/form/valores.ts";
import { RUBROS } from "../shared/config.ts";

const op = (id: string) => OPCIONES.find((o) => o.id === id)!;
const con = (id: string, tipo: string, extra: Partial<ValoresForm> = {}, etiqueta = ""): ValoresForm => { const v = valoresIniciales(""); return { ...v, ...elegir(v, op(id), tipo, etiqueta), ...extra }; };
const FOTO = "data:image/jpeg;base64,AAAA";

test("cada tipo que se ofrece existe en el sitio, y las etiquetas entran en el límite", () => {
  for (const o of OPCIONES) for (const [, tipo] of o.tipos) {
    assert.ok(RUBROS[o.rubro].tipos.includes(tipo), tipo);
    assert.ok(fichaDe(o.rubro, tipo).extras.every((e) => e.length <= 40 && !e.includes(",")));
  }
});
test("el título se arma solo con lo que se tocó", () => {
  assert.equal(tituloSugerido(con("alquilo", "Casa", { datos: "2 dormitorios, Cochera, Patio" })), "Casa de 2 dormitorios con patio y cochera");
  assert.equal(tituloSugerido(con("alquilo", "Departamento", { datos: "1 dormitorio" })), "Departamento de 1 dormitorio");
  assert.equal(tituloSugerido(con("alquilo", "Casa", { pueblo: "Chabás" })), "Casa en alquiler en Chabás");
  assert.equal(tituloSugerido(con("vendo", "Terreno", { datos: "300 m², En esquina" })), "Terreno de 300 m² en esquina");
  assert.equal(tituloSugerido(con("alquilo", "Galpón o local", {}, "Local")), "Local en alquiler");
  assert.equal(tituloSugerido(con("vacaciones", "Casa", { puebloOtro: "Villa Gesell", datos: "Para 6 personas" })), "Casa en Villa Gesell para 6 personas");
  assert.equal(tituloSugerido(con("vehiculo", "Auto")), "", "marca y modelo los escribe la persona");
  assert.equal(conTitulo(con("alquilo", "Casa", { titulo: "Mi casa linda" })).titulo, "Mi casa linda");
  assert.equal(anioDelTitulo("Gol Trend 2015"), "2015");
  assert.equal(anioDelTitulo("Peugeot 2008"), "2008"); // se puede corregir en el campo Año
});
test("al cambiar de idea no quedan datos escondidos del rubro o tipo anterior", () => {
  const auto = con("vehiculo", "Auto", { datos: "2018, 98.000 km, Nafta, Papeles al día, Motor hecho", permuta: true });
  const casa = { ...auto, ...elegir(auto, op("alquilo"), "Casa") };
  assert.equal(casa.datos, "Motor hecho");
  assert.equal(casa.permuta, false);
  assert.equal(casa.moneda, "ARS");
  const lote = { ...casa, datos: "3 dormitorios, 200 m², Patio" };
  assert.equal(elegir(lote, op("vendo"), "Terreno").datos, "200 m²");
  const local = con("alquilo", "Galpón o local", { datos: "Local, En esquina" });
  assert.equal(elegir(local, op("alquilo"), "Galpón o local", "Galpón").datos, "En esquina, Galpón");
  assert.equal(elegir(con("vehiculo", "Auto", { quien: "agencia", anunciante: "X" }), op("alquilo"), "Casa").quien, "dueno");
});
test("cada paso pide solo lo suyo, y completo pasa el mismo control que el servidor", () => {
  let v = con("alquilo", "Casa");
  assert.deepEqual(faltaEn(1, v, true).map((e) => e.campo), ["pueblo"]);
  v = { ...v, pueblo: "Chabás" };
  assert.equal(faltaEn(1, v, true).length, 0);
  assert.equal(PASOS[primerPaso(v, true)], "fotos");
  v = { ...v, fotos: [FOTO] };
  assert.equal(PASOS[primerPaso(v, true)], "vos", "el precio es opcional");
  v = { ...v, nombre: "Marta Gómez", telefono: "3464 401234" };
  assert.equal(PASOS[primerPaso(v, true)], "revisar");
  const r = revisar(v, true);
  assert.ok(r.ok);
  assert.equal(r.valor.operacion, "alquiler");
  assert.equal(vistaDelAviso(v).publica, "Marta", "del dueño se ve solo el primer nombre");
  assert.ok(!JSON.stringify(vistaDelAviso(v)).includes("3464401234"));
  assert.match(faltaEn(1, con("vehiculo", "Auto"), true)[0]!.msg, /marca y el modelo/);
});
test("sugerencias: hasta 3 y solo de lo que falta", () => {
  assert.equal(sugerencias(con("alquilo", "Casa", { fotos: [FOTO] })).length, 3);
  assert.deepEqual(sugerencias(con("vehiculo", "Auto", { fotos: [FOTO, FOTO, FOTO], precio: "100", datos: "2015, 98.000 km" })), []);
});
test("demanda: nada si es 0, y singular si es 1", () => {
  assert.equal(fraseDemanda(0, "alquiler-vivienda"), "");
  assert.equal(fraseDemanda(1, "terreno"), "1 persona busca terreno");
  assert.equal(fraseDemanda(7, "alquiler-vivienda"), "7 personas buscan casa o departamento para alquilar");
});
test("teléfono de 6 números: propone el código de área solo donde se conoce", () => {
  assert.equal(telefonoCompleto("40-1234", "Chabás"), "3464 40-1234");
  assert.equal(telefonoCompleto("15 401234", "Casilda"), "3464 40-1234");
  assert.equal(telefonoCompleto("401234", "otro"), "");
  assert.equal(telefonoCompleto("3464 401234", "Chabás"), "");
});
test("mensaje para mandar por WhatsApp: lleva lo cargado y dice qué falta", () => {
  assert.match(mensajeParaFelipe(valoresIniciales("")), /Quiero publicar algo/);
  const m = mensajeParaFelipe(con("alquilo", "Casa", { datos: "2 dormitorios", pueblo: "Chabás" }));
  assert.match(m, /Alquilo: Casa de 2 dormitorios/);
  assert.match(m, /te digo precio/);
  assert.ok(!m.includes("undefined") && !m.includes("null") && !m.includes(": -"));
});
