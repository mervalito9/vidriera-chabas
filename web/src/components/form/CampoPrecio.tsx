import { useLayoutEffect, useRef } from "react";
import { leerPrecio, precioConPuntos, precioEnPalabras } from "../../../../shared/precio.ts";

/** Precio con los puntos puestos mientras se escribe y leído en palabras abajo, para no errarle a los ceros. */
export function CampoPrecio({ valor, moneda, onCambio, error, placeholder, alquiler }: { valor: string; moneda: "USD" | "ARS"; onCambio: (digitos: string) => void; error: string; placeholder: string; alquiler?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  /** Cuántos dígitos quedan a la derecha del cursor: así no salta al final al corregir un número del medio. */
  const derecha = useRef<number | null>(null);
  const texto = precioConPuntos(valor);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || derecha.current === null || document.activeElement !== el) return;
    let i = el.value.length;
    for (let n = derecha.current; n > 0 && i > 0; i--) if (/\d/.test(el.value[i - 1]!)) n--;
    el.setSelectionRange(i, i);
    derecha.current = null;
  });
  const palabras = precioEnPalabras(valor);
  const raro = moneda === "USD" && Number(valor) >= (alquiler ? 5_000 : 2_000_000);
  return (
    <>
      <input ref={ref} id="f-precio" type="text" inputMode="numeric" maxLength={24} placeholder={placeholder} autoComplete="off" value={texto}
        aria-invalid={!!error || undefined} aria-describedby="f-precio-ayuda"
        onChange={(e) => {
          const t = e.target.value;
          derecha.current = t.slice(e.target.selectionStart ?? t.length).replace(/\D/g, "").length;
          onCambio(leerPrecio(t));
        }} />
      {error && <p className="err">{error}</p>}
      <p className="small" id="f-precio-ayuda" aria-live="polite">
        {raro ? <b>¿Son dólares? {moneda} {texto}{palabras && ` (${palabras})`}. Si es en pesos, cambiá la moneda.</b>
          : valor ? <>{moneda === "USD" ? "USD" : "$"} {texto}{palabras && ` · ${palabras}`}</>
          : "Si lo dejás vacío, el aviso dice «Consultar precio»."}
      </p>
    </>
  );
}
