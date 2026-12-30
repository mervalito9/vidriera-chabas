// Pedir el link de WhatsApp de un aviso (cuenta la consulta) y abrirlo. Lo usan la ficha y, en prueba, la tarjeta.
import { useEffect, useRef, useState } from "react";
import type { Pregunta } from "../../shared/preguntas.ts";
import type { AvisoPublico } from "../../shared/tipos.ts";
import { marcarContactado } from "./actividad.ts";
import { ErrorApi, linkContacto } from "./api.ts";
import { medirEvento, origenVisita } from "./medir.ts";
import { MEJORAS } from "./pruebas.ts";
import { linkAppWA, navegadorDe } from "../../shared/whatsapp.ts";

export function useContacto(a: AvisoPublico) {
  const [estado, setEstado] = useState<"" | "pidiendo" | "listo">("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const pedir = async (pregunta = "") => {
    setEstado("pidiendo");
    setError("");
    try {
      const r = await linkContacto(a.id, pregunta, origenVisita);
      setUrl(r.url);
      setEstado("listo");
      if (MEJORAS) marcarContactado(a.id);
      window.location.assign(r.url); // en el celular abre WhatsApp directo; si no, queda el botón
    } catch (e) {
      setEstado("");
      setError(e instanceof ErrorApi ? e.message : "No se pudo abrir el contacto. Probá de nuevo.");
    }
  };
  return { estado, url, error, pedir };
}

// ---------- En revisión (?nuevo=1): saber si WhatsApp se abrió, y qué hacer si no ----------
// En el iPhone, adentro de Instagram, los links de wa.me a veces no pasan a la aplicación: queda una página que dice que
// WhatsApp no está instalado, y el aviso se perdió. Por eso ahí se prueba primero whatsapp://, que si falla deja la ficha
// donde estaba. En todos los casos, si la persona no salió de la página o volvió, la ficha se lo pregunta y le da otro camino.
export type FaseWA = "" | "pidiendo" | "abriendo" | "no-abrio" | "volvio" | "escribio";
const INTERNO = navegadorDe(navigator.userAgent);
const PENDIENTE = "vidriera-wa";
const leerPendiente = (id: number): string => {
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDIENTE) ?? "null") as { id: number; url: string; hora: number } | null;
    return p?.id === id && Date.now() - p.hora < 30 * 60_000 && linkAppWA(p.url) ? p.url : "";
  } catch { return ""; }
};
const guardarPendiente = (p: { id: number; url: string; hora: number } | null): void => {
  try { if (p) sessionStorage.setItem(PENDIENTE, JSON.stringify(p)); else sessionStorage.removeItem(PENDIENTE); } catch { /* sin almacenamiento */ }
};
/** El link para un toque de verdad: en el navegador de Instagram o Facebook, directo a la aplicación. */
export const hrefWA = (url: string): string => (INTERNO === "ios" ? linkAppWA(url) || url : url);

/** Sigue la salida a WhatsApp: ¿se fue de la página?, ¿volvió?, ¿no se abrió nada? La usan la ficha y la confirmación del aviso. */
export function useSalidaWA(inicial: FaseWA, sinAbrir?: () => void) {
  const [fase, setFase] = useState<FaseWA>(inicial);
  const espera = useRef(0);
  const salio = useRef(false);
  const activa = fase === "abriendo" || fase === "no-abrio";
  useEffect(() => {
    if (!activa) return;
    const seFue = () => { salio.current = true; window.clearTimeout(espera.current); };
    const volvio = () => { if (salio.current) { salio.current = false; setFase("volvio"); } };
    const visible = () => (document.visibilityState === "hidden" ? seFue() : volvio());
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pagehide", seFue);
    window.addEventListener("pageshow", volvio);
    return () => { document.removeEventListener("visibilitychange", visible); window.removeEventListener("pagehide", seFue); window.removeEventListener("pageshow", volvio); };
  }, [activa]);
  useEffect(() => () => window.clearTimeout(espera.current), []);
  /** Se llama justo al abrir WhatsApp. */
  const salir = () => {
    salio.current = false;
    setFase("abriendo");
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => { sinAbrir?.(); setFase("no-abrio"); }, INTERNO === "ios" ? 2500 : 6000);
  };
  return { fase, setFase, salir };
}

export function useContactoFicha(a: AvisoPublico) {
  // Si WhatsApp se cargó encima de la ficha y la persona tocó «atrás», la página arranca de nuevo: acá se retoma.
  const [url, setUrl] = useState(() => leerPendiente(a.id));
  const { fase, setFase, salir } = useSalidaWA(url ? "volvio" : "", () => medirEvento("menu:wa-sin-abrir"));
  const [error, setError] = useState("");

  const pedir = async (pregunta: Pregunta | "" = "") => {
    if (fase === "pidiendo") return;
    setFase("pidiendo");
    setError("");
    if (pregunta) medirEvento(`menu:preg-${pregunta}`);
    try {
      const r = await linkContacto(a.id, pregunta, origenVisita);
      setUrl(r.url);
      guardarPendiente({ id: a.id, url: r.url, hora: Date.now() });
      marcarContactado(a.id);
      salir();
      window.location.assign(hrefWA(r.url));
    } catch (e) {
      setFase("");
      setError(e instanceof ErrorApi ? e.message : "No se pudo abrir el contacto. Probá de nuevo.");
    }
  };
  /** Lo que contesta la persona al volver. */
  const responder = (escribio: boolean) => {
    medirEvento(escribio ? "menu:wa-escribio" : "menu:wa-no-abrio");
    if (escribio) guardarPendiente(null);
    setFase(escribio ? "escribio" : "no-abrio");
  };
  return { fase, url, error, pedir, responder };
}
export type ContactoFicha = ReturnType<typeof useContactoFicha>;
