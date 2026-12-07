// "Lo que veo": el análisis de los números en 4 o 5 puntos de una oración cada uno.
// Es el mismo para el panel (Inicio y Estadísticas) y para el informe de los lunes por Telegram,
// así nunca aparece un texto largo. Sin IA: reglas fijas, siempre con el número que las apoya.
import type { ResumenEstadisticas } from "./tipos.ts";

const MAX = 5;
const pct = (n: number, de: number) => Math.round((n / de) * 100);

export function observaciones(r: ResumenEstadisticas): string[] {
  const t = r.total;
  const s = r.salud;
  const plazo = r.dias === 7 ? "esta semana" : `en ${r.dias} días`;
  const puntos: (string | false | null | undefined)[] = [];

  // 1. Cuánta gente entró y si subió o bajó (con poca gente no se compara: no dice nada).
  if (t.personas) {
    const ant = r.anterior?.personas;
    const cambio = ant && t.personas >= 30 ? `, ${t.personas >= ant ? `${pct(t.personas - ant, ant)}% más` : `${pct(ant - t.personas, ant)}% menos`} que antes` : "";
    puntos.push(`Entraron ${t.personas} personas ${plazo}${cambio}.`);
  }

  // 2. Consultas por WhatsApp y el aviso que más rindió.
  const top = r.avisos.find((a) => a.contactos > 0);
  if (t.contactos) puntos.push(`Hubo ${t.contactos} consultas por WhatsApp${top ? `; la que más, «${top.titulo}» (${top.contactos})` : ""}.`);
  else if (t.personas) puntos.push(`Nadie consultó por WhatsApp ${plazo}.`);

  // 3. La métrica principal: avisos con al menos una consulta en su primera semana.
  if (s?.avisosEvaluados) puntos.push(`${s.conContactoEn7Dias} de ${s.avisosEvaluados} avisos recibieron una consulta en su primera semana.`);

  // 4. Un aviso que no funciona y qué hacer.
  const flojo = s?.sinContacto[0];
  if (flojo) puntos.push(flojo.problema === "mejorar el aviso"
    ? `«${flojo.titulo}» lo abren pero nadie consulta: revisá precio y fotos.`
    : `«${flojo.titulo}» casi no se ve: movelo en redes.`);

  // 5. Lo que buscaron y no hay: avisos para salir a conseguir.
  if (r.sinResultados.length) puntos.push(`Buscaron y no encontraron: ${r.sinResultados.slice(0, 3).map((b) => b.texto).join(", ")}.`);

  // 6. Pedidos de Se busca esperando.
  if (s?.seBusca.pedidosNuevos) puntos.push(`Llegaron ${s.seBusca.pedidosNuevos} pedidos de Se busca en el mes.`);

  // 7. Formulario de publicar abandonado.
  const p = s?.publicar;
  if (p && p.abrieronElFormulario >= 5 && p.enviados < p.abrieronElFormulario / 2) puntos.push(`${p.abrieronElFormulario} abrieron el formulario de publicar y solo ${p.enviados} lo mandaron.`);

  return puntos.filter((x): x is string => !!x).slice(0, MAX);
}
