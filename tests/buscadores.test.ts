// Buscadores: de dónde viene la gente, títulos y el aviso a Bing (con un servidor imitado).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tituloAviso } from "../shared/categorias.ts";
import { limpiarMarca, marcaDeEntrada } from "../shared/texto.ts";
import type { AvisoPublico, NuevoAviso } from "../shared/tipos.ts";

const dir = mkdtempSync(join(tmpdir(), "vidriera-buscadores-"));
process.env.DATA_DIR = dir;
const { origenDe } = await import("../server/estad.ts");
const { avisarCambios } = await import("../server/indexnow.ts");
const datos = await import("../server/db.ts");
after(() => { datos.db.close(); rmSync(dir, { recursive: true, force: true }); });

test("origen: cada buscador y cada asistente por separado", () => {
  const casos: [string, string][] = [
    ["https://www.google.com.ar/", "Google"], ["android-app://com.google.android.googlequicksearchbox/", "Google"], ["https://gemini.google.com/app", "Gemini"], ["https://mail.google.com/", "Otros sitios"],
    ["https://www.bing.com/", "Bing"], ["https://copilot.microsoft.com/", "Copilot"], ["https://chatgpt.com/", "ChatGPT"], ["https://chat.openai.com/", "ChatGPT"],
    ["https://www.perplexity.ai/search", "Perplexity"], ["https://claude.ai/chat/1", "Claude"], ["https://duckduckgo.com/", "Otros buscadores"], ["https://notgoogle.com.evil.ar/", "Otros sitios"],
  ];
  for (const [ref, nombre] of casos) assert.equal(origenDe("", ref, "vidrierachabas.ar"), nombre, ref);
  const entra = (q: string) => origenDe(limpiarMarca(marcaDeEntrada(new URLSearchParams(q))), "", "vidrierachabas.ar");
  assert.equal(entra("utm_source=chatgpt.com"), "ChatGPT");
  assert.equal(entra("utm_source=perplexity"), "Perplexity");
  assert.equal(entra("utm_source=android"), "Directo"); // no se confunde con un anuncio (an…)
  assert.equal(entra("de=ig&utm_source=chatgpt.com"), "Instagram");
});

test("título: dice si se alquila o se vende, sin repetir, y sin precio no lo inventa", () => {
  const a = { titulo: "Casa 2 dormitorios", rubro: "inmuebles", operacion: "alquiler", pueblo: "Casilda", precio: 300000 } as AvisoPublico;
  assert.equal(tituloAviso(a, "$ 300.000"), "Casa 2 dormitorios en alquiler en Casilda · $ 300.000");
  assert.equal(tituloAviso({ ...a, titulo: "Alquilo casa en Casilda", precio: null }, "Consultar precio"), "Alquilo casa en Casilda");
});

test("IndexNow: avisa altas, cambios y bajas todo junto; si falla, reintenta; si no hay nada, calla", async () => {
  const llegó: { key: string; keyLocation: string; host: string; urlList: string[] }[] = [];
  let estado = 503;
  const s = createServer((q, r) => { let b = ""; q.on("data", (x) => (b += x)); q.on("end", () => { llegó.push(JSON.parse(b)); r.writeHead(estado); r.end(); }); });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  const o = { sitio: "https://ejemplo.test", clave: "clave-12345", destino: `http://127.0.0.1:${(s.address() as AddressInfo).port}/` };
  try {
    const nuevo = (titulo: string) => datos.crearAviso({ rubro: "vehiculos", tipo: "Auto", operacion: "venta", titulo, precio: 100, moneda: "USD", pueblo: "Sanford", anunciante: "", zona: "", descripcion: "", datos: [], permuta: false, financia: false, nombre: "Ana", telefono: "3464555123", condiciones: "", lat: null, lng: null, quien: "", foco: null, calendario: "" } as unknown as NuevoAviso, [], { estado: "publicado" });
    const uno = nuevo("Gol 2010"), dos = nuevo("Corsa 2008");
    assert.equal(await avisarCambios(o), 0); // 503: no se da por avisado
    estado = 202;
    assert.ok(await avisarCambios(o) > 0);
    const alta = llegó.at(-1)!;
    assert.equal(alta.host, "ejemplo.test"); assert.equal(alta.keyLocation, "https://ejemplo.test/clave-12345.txt");
    for (const r of ["/", `/a/${uno}`, `/a/${dos}`, "/autos-usados/sanford"]) assert.ok(alta.urlList.includes(o.sitio + r), r);
    const van = llegó.length;
    assert.equal(await avisarCambios(o), 0); assert.equal(llegó.length, van); // nada nuevo: ni un pedido
    datos.db.prepare("UPDATE avisos SET estado = 'vendido' WHERE id = ?").run(uno);
    datos.db.prepare("UPDATE avisos SET precio = 90, actualizado_en = '2099-01-01T00:00:00.000Z' WHERE id = ?").run(dos);
    await avisarCambios(o);
    for (const r of [`/a/${uno}`, `/a/${dos}`, "/autos-usados"]) assert.ok(llegó.at(-1)!.urlList.includes(o.sitio + r), r);
    assert.ok(!llegó.at(-1)!.urlList.includes(`${o.sitio}/sobre`));
    assert.equal(await avisarCambios({ ...o, destino: "http://127.0.0.1:1/" }), 0); // sin conexión: no rompe
  } finally { s.close(); }
});
