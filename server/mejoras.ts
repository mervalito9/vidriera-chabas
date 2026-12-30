// Conecta el asistente de avisos (mejorar.ts) con la base, las fotos y Telegram.
// Sin ANTHROPIC_API_KEY queda apagado: los avisos llegan igual y Felipe los revisa a mano.
import { SITE_URL } from "./config.ts";
import * as auto from "./autopublicar.ts";
import * as datos from "./db.ts";
import { FOTOS_DIR } from "./db.ts";
import { achicar } from "./fotosRevision.ts";
import { gastar } from "./gastoIA.ts";
import { crearCola, crearMejorador, crearMejoradorOpenRouter, crearPreguntador, crearPreguntadorOpenRouter, leerFotos, type FotoParaClaude } from "./mejorar.ts";
import { notificar } from "./notificar.ts";
import * as revision from "./revision.ts";

// OpenRouter (OPENROUTER_API_KEY) o la API de Claude directa (ANTHROPIC_API_KEY). Si están las dos, va OpenRouter.
const claveOR = (process.env.OPENROUTER_API_KEY ?? "").trim();
const claveAnthropic = (process.env.ANTHROPIC_API_KEY ?? "").trim();
const clave = claveOR || claveAnthropic;
const base = claveOR ? process.env.OPENROUTER_BASE_URL : process.env.ANTHROPIC_BASE_URL;
export const ASISTENTE_ACTIVO = !!clave && (process.env.NODE_ENV !== "test" || !!base);

auto.entorno.iaActiva = ASISTENTE_ACTIVO;
// Felipe recibe un solo Telegram, cuando termina la revisión. La cola deja el aviso «trabajando» antes de volver.
auto.entorno.alConfirmar = (id) => { if (!datos.obtenerAdmin(id)?.mejora) mejorarEnSegundoPlano(id); revision.empezar(id); };
// El que ordena y los que revisan usan el mismo proveedor, la misma clave y el mismo modelo.
const MODELO_OR = "anthropic/claude-haiku-5.5", MODELO_CLAUDE = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
if (ASISTENTE_ACTIVO) revision.entorno.preguntar = claveOR ? crearPreguntadorOpenRouter(claveOR, MODELO_OR, fetch, base || undefined) : crearPreguntador(claveAnthropic, MODELO_CLAUDE, fetch, base || undefined);
const ordenar = claveOR ? crearMejoradorOpenRouter(claveOR, MODELO_OR, fetch, base || undefined) : crearMejorador(claveAnthropic, MODELO_CLAUDE, fetch, base || undefined);
/** Las fotos van achicadas: para elegir la tapa y ver qué hay alcanza, y cuesta menos. Si no se puede, va la original. */
const chica = async (f: FotoParaClaude | null): Promise<FotoParaClaude | null> => {
  const b = f && (await achicar(Buffer.from(f.data, "base64"), 1000));
  return b ? { media_type: "image/jpeg", data: b.toString("base64") } : f;
};

const cola = ASISTENTE_ACTIVO
  ? crearCola({
      mejorar: async (a, fotos) => { const chicas = []; for (const f of fotos.slice(0, 12)) chicas.push(await chica(f)); return ordenar(a, chicas); },
      gastar,
      leer: (id) => {
        const aviso = datos.obtenerAdmin(id);
        return aviso ? { aviso, fotos: leerFotos(FOTOS_DIR, datos.archivosDe(id).slice(0, 12)) } : null;
      },
      guardar: (id, m) => { datos.guardarMejora(id, m); if (m.estado !== "trabajando") { revision.sumarAlertas(id); void auto.revisar(id); void revision.seguir(id); } },
      // Los del formulario ya llegan en el mensaje de la revisión.
      avisar: (a, p) => { if (!datos.faltaConfirmar(a.id) && !auto.porDecidir(a.id) && !datos.obtenerAdmin(a.id)?.revision) notificar.mejoraLista(a, p, SITE_URL, auto.botonesDe(a.id)); },
    })
  : null;

/** Pide que el asistente ordene un aviso (en segundo plano: no frena al que publica). */
export function mejorarEnSegundoPlano(id: number, pedidoPorFelipe = false): boolean {
  if (!cola) return false;
  cola.encolar(id, pedidoPorFelipe);
  return true;
}

/** Al arrancar: los pendientes que quedaron sin mirar (o a medio mirar) vuelven a la fila. */
export function retomarMejoras(): void {
  if (!cola) return;
  const ids = datos.pendientesSinMejora();
  for (const id of ids) cola.encolar(id);
  console.log(`Asistente de avisos activo${ids.length ? ` (${ids.length} por ordenar)` : ""}.`);
}
