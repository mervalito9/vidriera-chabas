// Pedir el link de WhatsApp de un aviso (cuenta la consulta) y abrirlo. Lo usan la ficha y, en prueba, la tarjeta.
import { useState } from "react";
import type { AvisoPublico } from "../../shared/tipos.ts";
import { marcarContactado } from "./actividad.ts";
import { ErrorApi, linkContacto } from "./api.ts";
import { origenVisita } from "./medir.ts";
import { MEJORAS } from "./pruebas.ts";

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
