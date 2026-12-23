// En segundo plano, cada vez que Felipe abre el panel: arma las imágenes "Para redes" de los avisos que todavía
// no las tienen (o que cambiaron) y las sube, para que el equipo de anuncios (persona o bot) las tenga listas en
// vidrierachabas.ar/material.json?k=… sin tocar nada. Va de a una y con pausas, para no trabar el celular.
import { firmaRedes } from "../../../shared/firmaRedes.ts";
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { imagenRedes, motivoSinRedes, textoAnuncio, textoHistoria, textoPosteo } from "./redes.ts";

const POR_VEZ = 30;
let corriendo = false;

const aDataUrl = (b: Blob) => new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => mal(r.error); r.readAsDataURL(b); });
const pausa = (ms: number) => new Promise((ok) => window.setTimeout(ok, ms));
const pedir = (url: string, init?: RequestInit) => fetch(url, { credentials: "same-origin", ...init, headers: { "x-vidriera": "1", "content-type": "application/json", ...init?.headers } });

export async function prepararMaterial(): Promise<void> {
  if (corriendo) return;
  corriendo = true;
  try {
    await pausa(4000); // que primero cargue lo que Felipe vino a ver
    const { avisos, firmas } = (await (await pedir("/api/admin/material")).json()) as { avisos: AvisoPublico[]; firmas: Record<string, string> };
    const faltan = avisos.filter((a) => firmas[a.id] !== firmaRedes(a) && !motivoSinRedes(a)).slice(0, POR_VEZ);
    for (const a of faltan) {
      try {
        const [posteo, historia] = [await imagenRedes(a, "posteo", "image/jpeg"), await imagenRedes(a, "historia", "image/jpeg")];
        await pedir(`/api/admin/material/${a.id}`, {
          method: "POST",
          body: JSON.stringify({ posteo: await aDataUrl(posteo.blob), historia: await aDataUrl(historia.blob), textoPosteo: textoPosteo(a), textoAnuncio: textoAnuncio(a), textoHistoria: textoHistoria(a, `${window.location.origin}/a/${a.id}?de=an${a.id}`) }),
        });
      } catch { /* esa foto no cargó: se reintenta la próxima vez */ }
      await pausa(1500);
    }
  } catch { /* sin conexión: la próxima vez */ } finally {
    corriendo = false;
  }
}
