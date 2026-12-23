// Las fotos se guardan sin ubicación, pero sin perder para qué lado van.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { sinMetadatosJpeg } from "../server/imagenes.ts";

type S = (x: unknown) => { jpeg(): { withMetadata(o: object): { toBuffer(): Promise<Buffer> }; toBuffer(): Promise<Buffer> }; metadata(): Promise<{ orientation?: number; width?: number; exif?: Buffer }> };
let sharp: S | null = null;
try { sharp = createRequire(import.meta.url)("sharp") as S; } catch { /* sin sharp no se puede armar la foto de prueba */ }

test("foto de celular: se va la ubicación y sigue derecha", { skip: !sharp && "falta sharp" }, async () => {
  const base = { create: { width: 60, height: 40, channels: 3, background: "#a33" } };
  for (const lado of [1, 3, 6, 8]) {
    const con = await sharp!(base).jpeg().withMetadata({ orientation: lado, exif: { IFD0: { Make: "Marca" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "33/1 12/1 0/1" } } }).toBuffer();
    assert.ok(con.includes("Marca"));
    const sin = sinMetadatosJpeg(con)!;
    const m = await sharp!(sin).metadata();
    assert.equal(m.orientation ?? 1, lado);
    assert.equal(m.width, 60);
    assert.ok(!sin.includes("Marca") && (m.exif?.length ?? 0) < 60);
  }
});
