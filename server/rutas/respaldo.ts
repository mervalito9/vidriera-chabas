// Copias de seguridad en el panel (la sesión ya la controló rutas/admin.ts):
//   GET  /api/admin/copia[?solo=datos]        bajar la base y las fotos, o solo la base
//   GET  /api/admin/respaldo                  cómo están las copias
//   POST /api/admin/respaldo                  hacer una ahora
//   GET  /api/admin/respaldo/limpieza?rechazados=&terminados=&pedidos=   simulacro: qué borraría la limpieza (no borra)
//   POST /api/admin/respaldo/subir?desde=&total=   una copia bajada antes, de a pedazos (solo si la base está vacía)
//   POST /api/admin/respaldo/restaurar        ponerla
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { EstadoCopias } from "../../shared/tipos.ts";
import { DATA_DIR, FOTOS_DIR, db } from "../db.ts";
import { ErrorHttp, json } from "../http.ts";
import { planear, plazo, sueltos } from "../limpieza.ts";
import { copiarYVerificar, respaldo } from "../respaldo.ts";
import { estaVacia, restaurar } from "../restaurar.ts";
import { pesoZip, zipFlujo, type Entrada } from "../zipFlujo.ts";
import type { Pedido } from "./comun.ts";

const SUBIDA = join(DATA_DIR, "respaldos", "subida.tmp");
const PEDAZO_MAX = 3 * 1024 * 1024;

const LEEME = `Copia de seguridad de Vidriera Chabás

vidriera.db  todos los datos: avisos, pedidos, precios y estadísticas
fotos/       las fotos de los avisos (si es la copia completa)

Tiene nombres y teléfonos de la gente: guardala en un lugar privado y no la compartas.

Para volver a ponerla no hace falta descomprimirla. En un sitio recién instalado, entrá al panel,
Más, Copias de seguridad, y elegí este archivo donde dice «Volver a poner una copia».
`;

const fotosDelDisco = (): Entrada[] => readdirSync(FOTOS_DIR).filter((f) => /^[A-Za-z0-9_-]+\.[a-z]+$/i.test(f)).map((f) => ({ nombre: `fotos/${f}`, ruta: join(FOTOS_DIR, f), bytes: statSync(join(FOTOS_DIR, f)).size }));

let bajando = 0;
async function bajar({ res, ip, url }: Pedido): Promise<true> {
  if (bajando >= 2) throw new ErrorHttp(429, "Ya hay una copia bajando. Esperá que termine o probá en unos minutos.");
  bajando++;
  const conFotos = url.searchParams.get("solo") !== "datos", r = respaldo();
  // Se arma en el disco temporal del servidor y no en el volumen: así se puede bajar aunque el volumen esté lleno.
  const tmp = join(tmpdir(), `vidriera-${randomBytes(12).toString("hex")}.db`);
  try {
    let base = tmp;
    try { copiarYVerificar(db, tmp); } catch (err) {
      const ultima = r.buenas()[0]; // si la base está rota, al menos la última copia buena
      if (!ultima) throw err;
      console.error(new Date().toISOString(), "copia para bajar:", err);
      base = r.ruta(ultima);
    }
    const entradas: Entrada[] = [{ nombre: "vidriera.db", ruta: base, bytes: statSync(base).size }, { nombre: "LEEME.txt", datos: Buffer.from(LEEME), bytes: Buffer.byteLength(LEEME) }, ...(conFotos ? fotosDelDisco() : [])];
    const dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
    res.writeHead(200, {
      "Content-Type": "application/zip", "Content-Length": String(pesoZip(entradas)), "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="vidriera-${conFotos ? "completa" : "datos"}-${dia}.zip"`,
    });
    res.setTimeout(120_000, () => res.destroy()); // el celular se quedó sin señal: se corta y se libera el lugar
    try {
      // De a un pedazo: el siguiente se lee recién cuando el celular recibió el anterior.
      await pipeline(Readable.from(zipFlujo(entradas), { objectMode: false }), res);
      r.salio(conFotos);
      console.log(new Date().toISOString(), "PANEL: copia de seguridad descargada desde", ip);
    } catch (err) {
      res.destroy();
      console.warn(new Date().toISOString(), "PANEL: la bajada de la copia se cortó:", err instanceof Error ? err.message : err);
    }
    return true;
  } finally {
    bajando--;
    rmSync(tmp, { force: true });
  }
}

function comoEsta(): EstadoCopias {
  const r = respaldo(), base = r.buenas();
  const fotos = fotosDelDisco().reduce((a, f) => a + f.bytes, 0);
  const { cantidad, bytes, faltan } = sueltos(db);
  const datos = ["vidriera.db", "vidriera.db-wal"].reduce((a, f) => a + (existsSync(join(DATA_DIR, f)) ? statSync(join(DATA_DIR, f)).size : 0), 0);
  return {
    copias: base.map((c) => ({ fecha: c.fecha, bytes: c.bytes, avisos: c.conteos.avisosReales ?? 0, pedidos: c.conteos.busquedas ?? 0 })),
    alarmas: r.alarmas().map((a) => a.texto), afuera: r.estado.afuera ?? null, afueraConFotos: r.estado.afueraConFotos ?? null,
    bytesDatos: base[0]?.bytes ?? datos, bytesFotos: fotos, vacia: estaVacia(db),
    sueltos: { cantidad, bytes }, faltan, limpiezaPrendida: process.env.LIMPIEZA === "si",
  };
}

async function cuerpo(p: Pedido): Promise<Buffer> {
  const partes: Buffer[] = [];
  let n = 0;
  for await (const b of p.req) {
    n += (b as Buffer).length;
    if (n > PEDAZO_MAX) { p.req.destroy(); throw new ErrorHttp(413, "El pedazo es demasiado grande."); }
    partes.push(b as Buffer);
  }
  return Buffer.concat(partes);
}

let poniendo = false;
export async function rutasRespaldo(p: Pedido): Promise<boolean> {
  const { res, metodo, a1, a2, url } = p;
  if (a1 === "copia") return !a2 && metodo === "GET" ? bajar(p) : false;
  if (!a2 && metodo === "GET") { json(res, 200, comoEsta()); return true; }
  if (a2 === "limpieza" && metodo === "GET") {
    const q = (n: string) => plazo(url.searchParams.get(n));
    json(res, 200, planear(db, { rechazados: q("rechazados"), terminados: q("terminados"), pedidos: q("pedidos") }));
    return true;
  }
  if (!a2 && metodo === "POST") {
    try { respaldo().hacer(); } catch (err) { throw new ErrorHttp(507, `No se pudo hacer la copia. ${err instanceof Error ? err.message : ""}`); }
    json(res, 200, comoEsta());
    return true;
  }
  if (metodo !== "POST" || (a2 !== "subir" && a2 !== "restaurar")) return false;
  // Solo sobre una base sin avisos: desde el panel no se puede pisar el sitio andando.
  if (!estaVacia(db)) throw new ErrorHttp(409, "El sitio ya tiene avisos cargados. Esto es solo para un sitio vacío.");
  if (poniendo) throw new ErrorHttp(409, "Ya se está poniendo una copia. Esperá un momento.");
  const r = respaldo(); // crea la carpeta si falta
  if (a2 === "subir") {
    const desde = Number(url.searchParams.get("desde")), total = Number(url.searchParams.get("total"));
    if (!Number.isSafeInteger(desde) || !Number.isSafeInteger(total) || desde < 0 || total <= 0) throw new ErrorHttp(400, "Pedido inválido.");
    const b = await cuerpo(p);
    if (desde === 0) {
      if (r.libre() < total * 2) throw new ErrorHttp(507, `No hay lugar en el disco del servidor: hacen falta ${Math.ceil((total * 2) / 1048576)} MB libres.`);
      writeFileSync(SUBIDA, b);
    } else {
      const tengo = existsSync(SUBIDA) ? statSync(SUBIDA).size : 0;
      if (tengo === desde && desde + b.length <= total) appendFileSync(SUBIDA, b);
      else if (tengo !== desde + b.length) throw new ErrorHttp(409, "La subida se desordenó. Empezá de nuevo."); // si ya lo tenía, era un reintento
    }
    json(res, 200, { tengo: statSync(SUBIDA).size });
    return true;
  }
  if (!existsSync(SUBIDA)) throw new ErrorHttp(400, "Primero elegí el archivo de la copia.");
  poniendo = true;
  try {
    const hecho = await restaurar(SUBIDA, { db, carpeta: DATA_DIR });
    console.log(new Date().toISOString(), "PANEL: se puso una copia:", JSON.stringify({ ...hecho, fotosQueFaltan: hecho.fotosQueFaltan.length }));
    json(res, 200, { ...hecho, fotosQueFaltan: hecho.fotosQueFaltan.length });
  } catch (err) {
    console.error(new Date().toISOString(), "PANEL: no se pudo poner la copia:", err);
    throw new ErrorHttp(422, `No se pudo poner la copia. ${err instanceof Error ? err.message : ""} El sitio quedó como estaba.`);
  } finally {
    poniendo = false;
    rmSync(SUBIDA, { force: true });
  }
  return true;
}
