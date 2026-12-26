// Cartel de abajo después de cada cambio: «Rechazado · Deshacer». Se va solo a los 9 segundos de estar a la vista:
// no corre mientras Felipe está en WhatsApp ni con la ventana de redes abierta (que lo tapa).
import { useEffect, useRef } from "react";

export interface Hecho { texto: string; claves: string[]; n: number }
const SEGUNDOS = 9;

export function CartelDeshacer({ h, onDeshacer, onCerrar }: { h: Hecho; onDeshacer: () => void; onCerrar: () => void }) {
  const queda = useRef(h.claves.length ? SEGUNDOS : 3), cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState !== "visible" || document.querySelector("dialog[open]")) return;
      if (--queda.current <= 0) cerrar.current();
    }, 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="pn-hecho" role="status">
      <span>✓ {h.texto}</span>
      {h.claves.length > 0 && <button type="button" onClick={onDeshacer}>Deshacer</button>}
      <button type="button" className="pn-hecho-x" aria-label="Cerrar" onClick={onCerrar}>×</button>
    </div>
  );
}
