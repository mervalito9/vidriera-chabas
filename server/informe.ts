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

const pct = (n: number, de: number): string => (de > 0 ? `${Math.round((n / de) * 100)}% (${n} de ${de})` : "—");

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
  const s = r.salud;
  const saludTxt = s ? [
    s.avisosEvaluados ? `MÉTRICA PRINCIPAL: avisos con al menos 1 contacto en sus primeros 7 días: ${pct(s.conContactoEn7Dias, s.avisosEvaluados)} (avisos publicados en los últimos 60 días que ya cumplieron 7).` : "MÉTRICA PRINCIPAL: todavía no hay avisos con 7 días cumplidos para evaluar.",
    s.diasHastaPrimerContacto !== null ? `Días hasta el primer contacto (mediana): ${s.diasHastaPrimerContacto}.` : "",
    s.contactosCada100Aperturas !== null ? `Contactos cada 100 aperturas de aviso (30 días): ${s.contactosCada100Aperturas}.` : "",
    s.sinContacto.length ? `Avisos sin ningún contacto en sus primeros 7 días: ${s.sinContacto.map((a) => `«${a.titulo}» con ${a.aperturas7} aperturas → ${a.problema}`).join("; ")}.` : "",
    s.fuentes.length ? `Contactos por fuente (30 días): ${s.fuentes.slice(0, 5).map((f) => `${f.fuente} ${f.contactos} contactos de ${f.visitas} visitas`).join("; ")}.` : "",
    `Publicar (30 días): abrieron el formulario ${s.publicar.abrieronElFormulario}, enviaron ${s.publicar.enviados}, aprobados ${s.publicar.aprobados}${s.publicar.horasHastaAprobar !== null ? `, horas hasta aprobar (mediana) ${Math.round(s.publicar.horasHastaAprobar)}` : ""}.`,
    `Se busca: ${s.seBusca.pedidosNuevos} pedidos nuevos en 30 días; ${s.seBusca.publicadosHaceMasDe7Dias} publicados hace más de 7 días (revisar si apareció algo para ellos).`,
  ] : [];
  return [
    ...saludTxt,
    `Visitas (persona-día; quien vuelve otro día cuenta de nuevo): ${t.personas}${cambio(t.personas, ant?.personas)}. Avisos abiertos: ${t.vistas}${cambio(t.vistas, ant?.vistas)}. Contactos por WhatsApp: ${t.contactos}${cambio(t.contactos, ant?.contactos)}.`,
    r.portada.entran ? `Entraron por la portada ${r.portada.entran} y siguieron a otra pantalla ${pct(r.portada.siguen, r.portada.entran)}.` : "",
    portada("a"), portada("b"),
    ev("b", (k) => k === "ve") > 0 ? "Nota: hoy la portada B solo la ven quienes entran con el link de prueba; la comparación vale recién cuando se reparta al azar." : "",
    r.novedades.ven ? `Pastilla de novedades: la vieron ${r.novedades.ven}, la abrieron ${pct(r.novedades.abren, r.novedades.ven)}.` : "",
    r.avisos.length ? `Avisos que más rinden: ${r.avisos.slice(0, 5).map((a) => `«${a.titulo}» (${a.vistas} vistas, ${a.contactos} contactos)`).join("; ")}.` : "",
    r.origenes.length ? `De dónde vienen: ${r.origenes.slice(0, 5).map((o) => `${o.nombre} ${o.n}`).join(", ")}.` : "",
    r.busquedas.length ? `Lo que buscaron: ${r.busquedas.slice(0, 8).map((b) => b.texto).join(", ")}.` : "",
    r.sinResultados.length ? `Buscaron y no encontraron: ${r.sinResultados.slice(0, 8).map((b) => b.texto).join(", ")}.` : "",
  ].filter(Boolean).join("\n");
}

export const SISTEMA_INFORME = `Sos el analista de Vidriera Chabás (vidrierachabas.ar), un tablón de avisos gratis de Chabás y la zona. Le mandás a Felipe, el dueño, un RESUMEN CORTO de la semana por Telegram: castellano rioplatense, voseo, sin tecnicismos.
Formato exacto, nada más:
- Una línea con cómo fue la semana: visitas, contactos por WhatsApp y si subieron o bajaron respecto de la anterior.
- Una línea con la métrica principal (avisos que recibieron un WhatsApp en su primera semana), con el número bruto ("6 de 10").
- Hasta 2 observaciones cortas, una por línea, que empiecen con 👉 (lo más llamativo: un aviso que rinde mucho o nada, algo que buscaron y no encontraron, de dónde vino la gente).
Reglas: máximo 70 palabras en total. Sin listas largas, sin recomendaciones de diseño, sin explicar cómo se mide, sin markdown ni asteriscos. Usá SOLO los números que te paso. Si hubo menos de 100 visitas, no saques conclusiones de subas o bajas: decí solo los números.`;

/** Resumen cortito sin IA (si no hay clave o la IA falla). */
export function resumenCorto(r: ResumenEstadisticas): string {
  const t = r.total, ant = r.anterior;
  const flecha = (a: number, b?: number) => (b ? (a > b ? " ▲" : a < b ? " ▼" : "") : "");
  const lineas = [`${t.personas} visitas${flecha(t.personas, ant?.personas)} · ${t.vistas} avisos abiertos · ${t.contactos} WhatsApp${flecha(t.contactos, ant?.contactos)}`];
  const s = r.salud;
  if (s?.avisosEvaluados) lineas.push(`Avisos con WhatsApp en su primera semana: ${s.conContactoEn7Dias} de ${s.avisosEvaluados}`);
  if (r.avisos[0]) lineas.push(`👉 El que más rindió: ${r.avisos[0].titulo} (${r.avisos[0].contactos} WhatsApp)`);
  if (r.sinResultados[0]) lineas.push(`👉 Buscaron y no encontraron: ${r.sinResultados.slice(0, 3).map((b) => b.texto).join(", ")}`);
  return lineas.join("\n");
}

/** El texto del informe: con IA si hay, si no solo los números. Nunca tira error: si la IA falla, manda los números. */
export async function armarInforme(semana: ResumenEstadisticas, ia: PedirIA | null): Promise<string> {
  const numeros = numerosDeLaSemana(semana);
  const titulo = "📊 Tu semana en Vidriera";
  if (!semana.total.personas) return `${titulo}\n\nTodavía no hay visitas medidas en la semana.`;
  if (ia) {
    try {
      const t = (await ia(SISTEMA_INFORME, `Números de los últimos 7 días:\n${numeros}`)).trim();
      // Si igual se fue de largo, queda el resumen cortito.
      if (t && t.split(/\s+/).length <= 110) return `${titulo}\n\n${t}`;
    } catch { /* sigue con los números */ }
  }
  return `${titulo}\n\n${resumenCorto(semana)}`;
}

/** Pide un texto a OpenRouter (mismo modelo barato del bot, con respaldo). */
export function crearIAInforme(clave: string, modelo: string, respaldo: string, base = "https://openrouter.ai/api/v1", f: typeof fetch = fetch): PedirIA {
  return async (sistema, usuario) => {
    const r = await f(`${base}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${clave}`, "content-type": "application/json" },
      body: JSON.stringify({ model: modelo, models: [modelo, respaldo].filter(Boolean), max_tokens: 250, messages: [{ role: "system", content: sistema }, { role: "user", content: usuario }] }),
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
