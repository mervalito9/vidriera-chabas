// IndexNow: le avisa a Bing (y a los buscadores que comparten ese aviso) qué páginas salieron, cambiaron o se bajaron.
// Apagado salvo que esté INDEXNOW_CLAVE. Google no lo usa: para Google está el sitemap.
// Cada 10 minutos compara lo publicado con lo último que avisó y manda todo junto. Así entran también los avisos que
// vencen solos y lo que cambian el bot o el panel, sin enganchar nada en cada lugar. Si falla, prueba en la próxima vuelta.
import { INDEXAR, INDEXNOW_CLAVE, SITE_URL } from "./config.ts";
import { db } from "./db.ts";
import { paginasPublicas } from "./paginas.ts";

const DESTINO = "https://api.indexnow.org/indexnow";
const CADA = 10 * 60_000, TOPE = 1000;

/** Una pasada: devuelve cuántas direcciones avisó (0 si no había nada o si falló). Nunca tira error. */
export async function avisarCambios(o: { sitio: string; clave: string; destino?: string }): Promise<number> {
  try {
    db.exec("CREATE TABLE IF NOT EXISTS indexnow (ruta TEXT PRIMARY KEY, huella TEXT NOT NULL)");
    const antes = new Map((db.prepare("SELECT ruta, huella FROM indexnow").all() as { ruta: string; huella: string }[]).map((f) => [f.ruta, f.huella]));
    const ahora = new Map(paginasPublicas().map((p) => [p.ruta, p.huella]));
    const rutas = [...[...ahora].filter(([r, h]) => antes.get(r) !== h).map(([r]) => r), ...[...antes.keys()].filter((r) => !ahora.has(r))].slice(0, TOPE);
    if (!rutas.length) return 0;
    const r = await fetch(o.destino ?? DESTINO, {
      method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ host: new URL(o.sitio).host, key: o.clave, keyLocation: `${o.sitio}/${o.clave}.txt`, urlList: rutas.map((x) => o.sitio + x) }),
    });
    await r.body?.cancel();
    if (!r.ok) return 0;
    const poner = db.prepare("INSERT INTO indexnow (ruta, huella) VALUES (?, ?) ON CONFLICT (ruta) DO UPDATE SET huella = excluded.huella"), sacar = db.prepare("DELETE FROM indexnow WHERE ruta = ?");
    for (const x of rutas) { const h = ahora.get(x); if (h) poner.run(x, h); else sacar.run(x); }
    return rutas.length;
  } catch { return 0; }
}

export function iniciarIndexNow(): void {
  if (!INDEXNOW_CLAVE || !INDEXAR || !SITE_URL.startsWith("https://") || process.env.NODE_ENV === "test") return;
  const pasada = () => void avisarCambios({ sitio: SITE_URL, clave: INDEXNOW_CLAVE });
  setTimeout(pasada, 60_000).unref();
  setInterval(pasada, CADA).unref();
}
