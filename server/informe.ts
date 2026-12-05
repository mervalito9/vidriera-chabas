// Informe semanal por Telegram: los lunes a la mañana el bot le manda a Felipe cómo anduvo la semana y hasta 3
// cambios para probar, cada uno apoyado en un número. Lo arma la IA (OpenRouter) con las estadísticas propias del
// sitio, sin cookies. Sin clave de IA, manda solo los números. También se pide cuando quiera con /informe.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { ResumenEstadisticas } from "../shared/tipos.ts";

export type PedirIA = (sistema: string, usuario: string) => Promise<string>;

const AR = (d: Date): { dia: number; hora: number; fecha: string } => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Argentina/Buenos_Aires", weekday: "short", hour: "numeric", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { dia: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday ?? ""), hora: Number(p.hour) % 24, fecha: `${p.year}-${p.month}-${p.day}` };
};

/** ¿Toca mandar el informe? Los lunes desde las 9 (hora argentina), una sola vez por lunes. */
export function tocaInforme(ahora: Date, ultimoEnviado: string): boolean {
  const a = AR(ahora);
  return a.dia === 1 && a.hora >= 9 && ultimoEnviado !== a.fecha;
}

const pct = (n: number, de: number): string => (de > 0 ? `${Math.round((n / de) * 100)}%` : "—");

/** Los números de la semana, cortos, para el informe (y para la IA). */
export function numerosDeLaSemana(r: ResumenEstadisticas): string {
  const t = r.total, ant = r.anterior;
  const cambio = (_n: number, antes?: number) => (antes ? ` (semana anterior: ${antes})` : "");
  const ev = (v: string, ok: (k: string) => boolean) => r.eventos.filter((e) => e.clave.startsWith(`${v}:`) && ok(e.clave.slice(2))).reduce((s, e) => s + e.n, 0);
  const portada = (v: "a" | "b") => {
    const ven = ev(v, (k) => k === "ve");
    if (!ven) return "";
    return `Portada ${v === "a" ? "A (actual)" : "B (prueba)"}: la vieron ${ven}; tocaron un aviso ${pct(ev(v, (k) => k.startsWith("aviso:")), ven)}, ` +
      `el 1.º o 2.º ${pct(ev(v, (k) => k === "aviso:1" || k === "aviso:2"), ven)}, Publicar ${pct(ev(v, (k) => k.startsWith("publicar:")), ven)}, ` +
      `una categoría ${pct(ev(v, (k) => k.startsWith("cat:")), ven)}, buscaron ${pct(ev(v, (k) => k === "buscar"), ven)}, llegaron al final ${pct(ev(v, (k) => k === "scroll:100"), ven)}.`;
  };
  return [
    `Personas: ${t.personas}${cambio(t.personas, ant?.personas)}. Avisos abiertos: ${t.vistas}${cambio(t.vistas, ant?.vistas)}. Contactos por WhatsApp: ${t.contactos}${cambio(t.contactos, ant?.contactos)}.`,
    r.portada.entran ? `Entraron por la portada ${r.portada.entran} y siguieron a otra pantalla ${pct(r.portada.siguen, r.portada.entran)}.` : "",
    portada("a"), portada("b"),
    r.novedades.ven ? `Pastilla de novedades: la vieron ${r.novedades.ven}, la abrieron ${pct(r.novedades.abren, r.novedades.ven)}.` : "",
    r.avisos.length ? `Avisos que más rinden: ${r.avisos.slice(0, 5).map((a) => `«${a.titulo}» (${a.vistas} vistas, ${a.contactos} contactos)`).join("; ")}.` : "",
    r.origenes.length ? `De dónde vienen: ${r.origenes.slice(0, 5).map((o) => `${o.nombre} ${o.n}`).join(", ")}.` : "",
    r.busquedas.length ? `Lo que buscaron: ${r.busquedas.slice(0, 8).map((b) => b.texto).join(", ")}.` : "",
    r.sinResultados.length ? `Buscaron y no encontraron: ${r.sinResultados.slice(0, 8).map((b) => b.texto).join(", ")}.` : "",
  ].filter(Boolean).join("\n");
}

export const SISTEMA_INFORME = `Sos el analista de Vidriera Chabás (vidrierachabas.ar), un tablón de avisos gratis de casas, autos y vacaciones de Chabás y la zona (Santa Fe). Le escribís a Felipe, el dueño, que no es programador, por Telegram: castellano rioplatense, voseo, frases cortas, sin tecnicismos.
Con los números de la semana, escribí:
1) Cómo anduvo la semana, en 2 o 3 líneas, con los números más importantes y si subieron o bajaron.
2) Qué está funcionando y qué no. Si hay datos de las dos portadas (A actual y B de prueba), compará y decí cuál rinde mejor; si una tiene muy pocas personas (menos de 30), avisá que todavía no alcanza para decidir.
3) Hasta 3 cambios concretos para probar esta semana, cada uno con el número que lo justifica (por ejemplo: "buscaron 'alquiler' 12 veces y no encontraron: conseguí 2 alquileres y publicalos").
Reglas: usá SOLO los números que te paso, no inventes nada. Si hay pocos datos, decilo y sugerí cómo traer más gente. Máximo 220 palabras. Sin markdown, sin asteriscos ni numerales: usá emojis simples como viñetas (📈 📉 ✅ 👉).`;

/** El texto del informe: con IA si hay, si no solo los números. Nunca tira error: si la IA falla, manda los números. */
export async function armarInforme(semana: ResumenEstadisticas, ia: PedirIA | null): Promise<string> {
  const numeros = numerosDeLaSemana(semana);
  const titulo = "📊 Informe de la semana · Vidriera Chabás";
  if (!semana.total.personas) return `${titulo}\n\nTodavía no hay visitas medidas en la semana.`;
  if (ia) {
    try {
      const t = (await ia(SISTEMA_INFORME, `Números de los últimos 7 días:\n${numeros}`)).trim();
      if (t) return `${titulo}\n\n${t}`;
    } catch { /* sigue con los números */ }
  }
  return `${titulo}\n\n${numeros}`;
}

/** Pide un texto a OpenRouter (mismo modelo barato del bot, con respaldo). */
export function crearIAInforme(clave: string, modelo: string, respaldo: string, base = "https://openrouter.ai/api/v1", f: typeof fetch = fetch): PedirIA {
  return async (sistema, usuario) => {
    const r = await f(`${base}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${clave}`, "content-type": "application/json" },
      body: JSON.stringify({ model: modelo, models: [modelo, respaldo].filter(Boolean), max_tokens: 700, messages: [{ role: "system", content: sistema }, { role: "user", content: usuario }] }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) throw new Error(`OpenRouter ${r.status}`);
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    return j.choices?.[0]?.message?.content ?? "";
  };
}

/** Cada 15 minutos se fija si es lunes a la mañana y no se mandó todavía. */
export function iniciarInformeSemanal(o: { archivo: string; enviar: (texto: string) => Promise<void>; resumen: () => ResumenEstadisticas; ia: PedirIA | null }): void {
  const revisar = async () => {
    try {
      const ultimo = existsSync(o.archivo) ? readFileSync(o.archivo, "utf8").trim() : "";
      const ahora = new Date();
      if (!tocaInforme(ahora, ultimo)) return;
      writeFileSync(o.archivo, AR(ahora).fecha); // primero se anota: si algo falla, no se manda dos veces
      await o.enviar(await armarInforme(o.resumen(), o.ia));
    } catch (err) {
      console.error(new Date().toISOString(), "informe semanal:", err instanceof Error ? err.message : "error");
    }
  };
  setTimeout(() => void revisar(), 60_000).unref();
  setInterval(() => void revisar(), 15 * 60_000).unref();
}
