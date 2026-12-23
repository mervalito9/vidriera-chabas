// Precios como los escribe la gente: "15.000.000", "15.000,50", "1,5 millones", "8 palos", "450 mil".
import { fmtNum, soloDigitos } from "./texto.ts";

/** Lo que se escribió o se pegó en el campo → solo los dígitos del precio ("" = sin precio). */
export function leerPrecio(texto: string): string {
  const t = texto.trim().toLowerCase();
  const m = /(\d[\d.,]*)\s*(millon(?:es)?|millón|palos?|mil|lucas?)(?![a-z])/.exec(t);
  if (m) {
    // En "1,5 millones" o "1.5 millones" la coma o el punto separa decimales.
    const n = Number(m[1]!.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", "."));
    if (Number.isFinite(n)) return sinCeros(String(Math.round(n * (/^(mil$|luca)/.test(m[2]!) ? 1_000 : 1_000_000))));
  }
  // Los centavos no cuentan: "15.000,50" son quince mil.
  return sinCeros(soloDigitos(t.replace(/,\d{0,2}(?=\D*$)/, "")));
}
const sinCeros = (d: string): string => d.replace(/^0+/, "").slice(0, 12);

/** "8500000" → "8.500.000" (para mostrar mientras se escribe). */
export const precioConPuntos = (digitos: string): string => (digitos ? fmtNum(Number(digitos)) : "");

/** "8500000" → "8 millones 500 mil". "" si es un número chico o con cifras que no se leen de corrido. */
export function precioEnPalabras(digitos: string): string {
  const n = Number(digitos);
  if (!Number.isFinite(n) || n < 10_000 || n % 1000 !== 0) return "";
  const millones = Math.floor(n / 1e6), miles = (n % 1e6) / 1000;
  return [millones ? `${fmtNum(millones)} ${millones === 1 ? "millón" : "millones"}` : "", miles ? `${miles} mil` : ""].filter(Boolean).join(" ");
}
