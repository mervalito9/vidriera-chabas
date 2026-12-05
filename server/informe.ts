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

export const SISTEMA_INFORME = `Sos el analista de Vidriera Chabás (vidrierachabas.ar), un tablón de avisos gratis de casas, autos y vacaciones de Chabás y la zona (Santa Fe). Le escribís a Felipe, el dueño, que no es programador, por Telegram: castellano rioplatense, voseo, frases cortas, sin tecnicismos.
La MÉTRICA PRINCIPAL es el porcentaje de avisos que reciben al menos un contacto por WhatsApp en sus primeros 7 días. Todo lo demás la explica.
Escribí:
1) Cómo anda la métrica principal y la semana, en 2 o 3 líneas, siempre con el número bruto ("7 de 120"), no solo el porcentaje.
2) Qué está funcionando y qué no.
3) UNA sola recomendación concreta para esta semana (dos como máximo), con el número que la justifica.
Reglas para no reaccionar al ruido (son obligatorias):
- Si hubo menos de 100 visitas en la semana, decí que hay pocos datos y NO recomiendes cambios de diseño; recomendá solo acciones concretas: conseguir avisos de lo que buscaron y no encontraron, mejorar un aviso con 30 o más aperturas y 0 contactos, revisar pedidos de Se busca de más de 7 días, traer más gente.
- Un aviso sin contactos con menos de 30 aperturas no está mal hecho: se ve poco. Recomendá difundirlo, no cambiarlo.
- No digas que algo subió o bajó si la diferencia es menor al 30% y hay menos de 30 casos: decí que se mantiene.
- Portada A contra B: no declares ganadora si alguna tiene menos de 300 personas o si están a menos de 10 puntos: decí "empate por ahora". Si la B solo la ven los que entran con el link de prueba, aclaralo: así no se pueden comparar.
- Usá SOLO los números que te paso. No inventes nada.
Máximo 200 palabras. Sin markdown, sin asteriscos ni numerales: usá emojis simples como viñetas (📈 📉 ✅ 👉).`;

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
