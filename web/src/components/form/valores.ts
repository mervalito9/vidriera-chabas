// Los datos del formulario de aviso tal como los escribe la persona, y cómo se convierten en un aviso.
import { CONDICIONES_VACIAS, renglonesCondiciones, limpiarCondiciones, type CondicionesAlquiler } from "../../../../shared/alquiler.ts";
import { OTRO_PUEBLO, RUBROS } from "../../../../shared/config.ts";
import { fmtNum, soloDigitos } from "../../../../shared/texto.ts";
import type { Calendario } from "../../../../shared/vacaciones.ts";
import type { Alcance } from "../../../../shared/zonas.ts";
import type { Foco, Quien, RubroId } from "../../../../shared/tipos.ts";

export interface ValoresForm {
  rubro: RubroId | "";
  tipo: string;
  operacion: "venta" | "alquiler";
  titulo: string;
  precio: string;
  moneda: "USD" | "ARS";
  /** true si la moneda la eligió la persona (o ya venía guardada): entonces no se la cambiamos sola */
  monedaElegida?: boolean;
  permuta: boolean;
  financia: boolean;
  descripcion: string;
  nombre: string;
  telefono: string;
  fotos: string[];
  /** ¿Dónde está? Uno de PUEBLOS, "otro" (y entonces vale puebloOtro) o "" si todavía no eligió */
  pueblo: string;
  puebloOtro: string;
  /** Solo el panel los usa: barrio o zona, y datos destacados separados por coma */
  zona: string;
  datos: string;
  /** Solo el panel: nombre del negocio que publica (se ve en el aviso) */
  anunciante: string;
  /** Dueño, inmobiliaria o agencia */
  quien: Quien;
  /** Solo alquileres: garantía, depósito, contrato… */
  condiciones: CondicionesAlquiler;
  /** Ubicación exacta (se marca tocando el mapa) */
  lat: number | null;
  lng: number | null;
  /** Encuadre de la foto de tapa (solo se elige en el panel) */
  foco: Foco | null;
  /** Vacaciones: días ocupados */
  calendario: Calendario | null;
  /** Quién lo ve: solo su zona o también la otra */
  alcance?: Alcance;
}

const base = (rubro: RubroId | ""): ValoresForm => ({
  rubro, tipo: "", operacion: "venta", titulo: "", precio: "", moneda: "USD", permuta: false, financia: false, descripcion: "", nombre: "", telefono: "", fotos: [], pueblo: "", puebloOtro: "", zona: "", datos: "", anunciante: "", quien: "dueno", condiciones: CONDICIONES_VACIAS, lat: null, lng: null, foco: null, calendario: null, alcance: "zona",
});
export const valoresIniciales = (rubro: RubroId | ""): ValoresForm => {
  const v = base(rubro);
  // Vacaciones: siempre alquiler, en pesos, y el lugar se escribe (es un destino, no un pueblo de la zona).
  if (rubro === "vacaciones") return { ...v, operacion: "alquiler", moneda: "ARS", pueblo: OTRO_PUEBLO };
  return { ...v, moneda: monedaSugerida(rubro, "venta", v) };
};


/** Moneda que se usa en la zona para cada cosa (casas en venta y maquinaria en dólares; autos y alquileres en pesos).
 * Si la eligió la persona, no se la cambiamos. */
export function monedaSugerida(rubro: RubroId | "", operacion: "venta" | "alquiler", v: Pick<ValoresForm, "moneda" | "monedaElegida">): "USD" | "ARS" {
  if (v.monedaElegida) return v.moneda;
  return (rubro === "inmuebles" && operacion === "venta") || rubro === "agro" ? "USD" : "ARS"; // vacaciones: pesos
}

export const listaDatos = (texto: string) => texto.split(",").map((d) => d.trim()).filter(Boolean);

/** El pueblo que quedó elegido (el de la lista o el que escribió en "Otro"). */
export const puebloElegido = (v: ValoresForm): string => (v.pueblo === OTRO_PUEBLO ? v.puebloOtro.trim() : v.pueblo);

/** Tipos de inmueble donde no se pregunta por mascotas ni muebles. */
export const NO_VIVIENDA = ["Galpón o local", "Terreno"];

export const aNuevoAviso = (v: ValoresForm): unknown => ({
  ...v, pueblo: puebloElegido(v), precio: v.precio, datos: listaDatos(v.datos), zona: v.zona,
  // Si pasó de casa a terreno, lo de mascotas y muebles ya no va (en pantalla tampoco se ve).
  condiciones: NO_VIVIENDA.includes(v.tipo) ? { ...v.condiciones, mascotas: null, amoblado: null } : v.condiciones,
});

/** Mensaje de WhatsApp con todos los datos (se usa cuando no hay servidor o si la persona prefiere mandarlo así). */
export function mensajeWhatsApp(v: ValoresForm): string {
  const r = v.rubro ? RUBROS[v.rubro] : null;
  const L = ["Hola! Quiero publicar un aviso en Vidriera Chabás.", ""];
  L.push(`Rubro: ${r?.nombre ?? "-"}`, `Tipo: ${v.tipo || "-"}`);
  if (v.rubro === "inmuebles") L.push(`Operación: ${v.operacion === "alquiler" ? "Alquiler" : "Venta"}`);
  L.push(`Título: ${v.titulo.trim() || "-"}`, `Dónde está: ${puebloElegido(v) || "-"}`);
  if (v.alcance === "todas") L.push("Que lo vea también la otra zona: Sí");
  const p = soloDigitos(v.precio);
  L.push(`Precio: ${p ? `${fmtNum(Number(p))} ${v.moneda === "ARS" ? "Pesos ($)" : "Dólares (USD)"}${v.operacion === "alquiler" && v.rubro === "inmuebles" ? " por mes" : ""}` : "A consultar"}`);
  if (v.datos.trim()) L.push(`Datos: ${listaDatos(v.datos).join(", ")}`);
  if (v.permuta) L.push("Acepta permuta: Sí");
  if (v.financia) L.push("Financia: Sí");
  const cond = v.operacion === "alquiler" ? limpiarCondiciones(v.condiciones) : null;
  if (v.lat !== null && v.lng !== null) L.push(`Ubicación: https://www.google.com/maps?q=${v.lat},${v.lng}`);
  if (cond) L.push("Condiciones:", ...renglonesCondiciones(cond).map(([q, c]) => `- ${q}: ${c}`));
  L.push(`Descripción: ${v.descripcion.trim() || "-"}`, `Nombre: ${v.nombre.trim() || "-"}`, `WhatsApp para que me contacten: ${soloDigitos(v.telefono) || "-"}`, "", "Ahora te mando las fotos por acá.");
  return L.join("\n");
}
