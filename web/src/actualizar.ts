// Si se publicó una versión nueva mientras la página estaba abierta (pasa mucho con el panel, que queda abierto
// en el celular), la web se actualiza sola en el próximo cambio de pantalla, sin perder nada. El panel además
// lo avisa con un cartel para tocar y actualizar ya.
declare const __VISTA_PREVIA__: boolean;

const mia = (() => {
  const s = document.querySelector<HTMLScriptElement>('script[src*="app.js"]')?.src ?? "";
  return /[?&]v=([\w-]+)/.exec(s)?.[1] ?? "";
})();
let hayNueva = false;
const avisar = new Set<() => void>();

async function revisar(): Promise<void> {
  if (__VISTA_PREVIA__ || !mia || hayNueva || document.visibilityState !== "visible") return;
  try {
    const r = await fetch("/api/salud", { headers: { "x-vidriera": "1" }, cache: "no-store" });
    const v = ((await r.json()) as { version?: string }).version ?? "";
    if (v && v !== mia) { hayNueva = true; avisar.forEach((f) => f()); }
  } catch { /* sin conexión: se prueba después */ }
}

if (!__VISTA_PREVIA__) {
  window.setInterval(() => void revisar(), 5 * 60_000);
  document.addEventListener("visibilitychange", () => void revisar());
  // En el próximo cambio de pantalla, si hay versión nueva, se recarga (la persona ni lo nota).
  window.addEventListener("hashchange", () => { if (hayNueva) window.location.reload(); });
}

export const hayVersionNueva = (): boolean => hayNueva;
export function alHaberVersionNueva(f: () => void): () => void {
  avisar.add(f);
  return () => avisar.delete(f);
}
