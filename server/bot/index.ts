// Conecta el asistente de Telegram con el sitio. Corre dentro del mismo servidor: publica directo en la base,
// sin un acceso nuevo al panel. Si falta alguna variable, no arranca y el sitio funciona igual.
import { WA_NUMERO } from "../../shared/config.ts";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { crearAgente, crearModeloOpenRouter, crearTranscriptorOpenRouter } from "./agente.ts";
import { crearAsistente } from "./asistente.ts";
import { crearAccesoSitio } from "./sitio.ts";
import { crearClaude, crearOpenRouter } from "./claude.ts";
import { crearConsultasClaude, crearConsultasOpenRouter } from "./consultas.ts";
import { fotoDelSitio } from "./datosSitio.ts";
import { manejarAprobacion } from "./aprobarBusqueda.ts";
import { aprobarBusquedaTelegram, crearAviso, DATA_DIR } from "../db.ts";
import { guardarFotos } from "../imagenes.ts";
import { motor } from "./motor.ts";
import { crearReceptor } from "./recibir.ts";
import * as estad from "../estad.ts";
import { armarInforme, iniciarInformeSemanal } from "../informe.ts";

export function iniciarBot(): boolean {
  const m = motor();
  if (!m) return false; // el bot es opcional: hacen falta TELEGRAM_BOT_TOKEN y TELEGRAM_USER_ID
  const { tg, base, salida } = m;
  const permitidos = new Set(m.destinos);
  // OpenRouter (la misma clave que el asistente del panel) o la API de Claude directa.
  const claveOR = (process.env.OPENROUTER_API_KEY ?? "").trim();
  const clave = (process.env.ANTHROPIC_API_KEY ?? "").trim();
  const urlSitio = (process.env.SITE_URL ?? "https://vidrierachabas.ar").replace(/\/$/, "");
  const propio = { nombre: process.env.BOT_NOMBRE_PROPIO || "Felipe", telefono: process.env.BOT_TELEFONO_PROPIO || WA_NUMERO };
  // Con OpenRouter: el agente completo (charla con memoria y herramientas). Solo con la clave de Claude: el asistente simple.
  const agente = claveOR
    ? crearAgente({
        tg,
        modelo: crearModeloOpenRouter(claveOR, process.env.BOT_MODEL || process.env.OPENROUTER_MODEL || "anthropic/claude-haiku-5.5", fetch, process.env.OPENROUTER_BASE_URL || undefined, process.env.OPENROUTER_RESPALDO ?? "deepseek/deepseek-v4.1-flash"),
        transcribir: crearTranscriptorOpenRouter(claveOR, process.env.BOT_STT_MODEL || "openai/whisper-large-v3", fetch, process.env.OPENROUTER_BASE_URL || undefined),
        sitio: crearAccesoSitio(urlSitio),
        permitidos,
        propio,
        urlSitio,
        dir: join(DATA_DIR, "bot"),
      })
    : null;

  // Informe semanal (lunes 9 h) y a pedido con /informe.
  iniciarInformeSemanal({
    archivo: join(DATA_DIR, "informe-ultimo.txt"),
    enviar: (texto, fecha) => { for (const id of permitidos) salida.encolar(id, texto, undefined, `informe:${fecha}:${id}`); },
    resumen: () => estad.resumen(7),
  });
  const asistente = agente ?? (clave ? crearAsistente({
    tg,
    armar: claveOR
      ? crearOpenRouter(claveOR, process.env.OPENROUTER_MODEL || "anthropic/claude-haiku-5.5", fetch, process.env.OPENROUTER_BASE_URL || undefined)
      : crearClaude(clave, process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5"),
    publicar: (aviso) => crearAviso(aviso, guardarFotos(aviso.fotos), { estado: "publicado" }),
    permitidos,
    propio: { nombre: process.env.BOT_NOMBRE_PROPIO || "Felipe", telefono: process.env.BOT_TELEFONO_PROPIO || WA_NUMERO },
    urlSitio: (process.env.SITE_URL ?? "").replace(/\/$/, ""),
    consultar: claveOR
      ? crearConsultasOpenRouter(claveOR, process.env.OPENROUTER_MODEL || "anthropic/claude-haiku-5.5", fetch, process.env.OPENROUTER_BASE_URL || undefined)
      : crearConsultasClaude(clave, process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5"),
    datosSitio: fotoDelSitio,
    esperaAutoMs: 6000,
  }) : null);

  const receptor = crearReceptor({
    tg,
    base,
    dueno: randomUUID(),
    async manejar(u) {
      if (await manejarAprobacion(u, tg, permitidos, Number(m.token.split(":")[0]), aprobarBusquedaTelegram)) return;
      const men = u.message;
      if (men?.chat.type === "private" && men.from && permitidos.has(men.from.id) && /^\/informe\b/i.test(men.text?.trim() ?? "")) {
        return tg.sendMessage(men.chat.id, armarInforme(estad.resumen(7)));
      }
      await asistente?.manejar(u);
    },
    alFallar: (u) => { const id = u.message?.from?.id; if (id && permitidos.has(id)) void tg.sendMessage(id, "Tuve un problema con lo último que me mandaste y no lo pude tomar. ¿Me lo mandás de nuevo?"); },
    alTomar: () => { base.limpiar(); agente?.retomar(); },
    alSoltar: () => agente?.soltar(),
    alVolver: () => void salida.apurar(),
  });
  process.once("exit", () => receptor.parar()); // al apagarse deja el turno libre: el servidor nuevo atiende enseguida
  void receptor.iniciar();

  console.log(`Bot de Telegram activo para ${permitidos.size} usuario(s).`);
  return true;
}
