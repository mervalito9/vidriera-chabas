// La portada anterior (?portadab=0) no se queda con los estilos de la B, que ahora vienen puestos desde el servidor.
import assert from "node:assert/strict";
import { test } from "node:test";

test("?portadab=0 saca la clase que mandó el servidor", async () => {
  const clases = new Set(["mejoras", "portada-nueva", "portada-feed", "con-portada-b"]), guardado = new Map<string, string>();
  const almacen = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v), removeItem: (k: string) => void guardado.delete(k) };
  const classList = { add: (...c: string[]) => c.forEach((x) => clases.add(x)), toggle: (c: string, si: boolean) => void (si ? clases.add(c) : clases.delete(c)) };
  Object.assign(globalThis, { window: { location: { search: "?portadab=0" }, localStorage: almacen }, document: { documentElement: { classList } } });
  const { PORTADA_B } = await import("../web/src/pruebas.ts");
  assert.equal(PORTADA_B, false);
  assert.equal(clases.has("con-portada-b"), false);
});
