import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { prepararConfirmaciones, encolarConfirmacion, enviarSiguiente, aplicarEvento } from "../server/confirmacionWA.ts";

test("el mensaje sale una vez y solo la respuesta del número del aviso confirma sin publicarlo", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE avisos(id INTEGER PRIMARY KEY, estado TEXT, titulo TEXT); INSERT INTO avisos VALUES(42,'pendiente','Casa en Chabás')");
  prepararConfirmaciones(db);
  encolarConfirmacion(db,42,"3464 401234");
  let payload = "";
  let envios = 0;
  const enviar: typeof fetch = async (_url, config) => {
    envios++;
    const mensaje = JSON.parse(String(config?.body));
    assert.equal(mensaje.to,"5493464401234");
    payload = mensaje.template.components[1].parameters[0].payload;
    return Response.json({messages:[{id:"wamid.prueba"}]});
  };
  await enviarSiguiente(db,enviar);
  await enviarSiguiente(db,enviar);
  assert.equal(envios,1);
  const estado = () => db.prepare("SELECT estado FROM confirmaciones_wa").get()?.estado;
  const responder = (from: string, accion: string) => aplicarEvento(db,{object:"whatsapp_business_account",entry:[{changes:[{value:{metadata:{phone_number_id:"empresa"}, messages:[{type:"button",from,button:{payload:accion}}]}}]}]},"empresa");
  responder("5493464400000",payload);
  assert.equal(estado(),"esperando respuesta");
  responder("5493464401234",payload);
  assert.equal(estado(),"confirmado");
  responder("5493464401234",payload);
  assert.equal(db.prepare("SELECT estado FROM avisos").get()?.estado,"pendiente");
  db.close();
});
