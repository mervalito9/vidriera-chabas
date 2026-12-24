// ¿Cuántas personas buscan cada cosa? Se cuenta sobre los pedidos que ya se ven en «Se busca», así el número
// siempre se puede comprobar ahí. Nunca salen nombres ni teléfonos: solo la cantidad y lo que dice el pedido público.
import { interpretar, type PedidoTexto } from "./coincidencias.ts";
import type { Operacion, RubroId } from "./tipos.ts";

export type ClaveDemanda = "alquiler-vivienda" | "alquiler-local" | "venta-vivienda" | "terreno" | "auto" | "moto" | "agro" | "vacaciones";
export type Demanda = Partial<Record<ClaveDemanda, { personas: number; pedidos: string[] }>>;

/** Dónde cae un aviso (o lo que alguien está por publicar). "" = no se cuenta. */
export function claveDemanda(rubro: RubroId | "", tipo: string, operacion: Operacion | ""): ClaveDemanda | "" {
  if (rubro === "agro" || rubro === "vacaciones") return rubro;
  if (rubro === "vehiculos") return tipo === "Moto" ? "moto" : tipo === "Auto" || tipo === "Camioneta o utilitario" ? "auto" : "";
  if (rubro !== "inmuebles") return "";
  if (tipo === "Terreno") return operacion === "alquiler" ? "" : "terreno";
  if (tipo === "Galpón o local") return operacion === "alquiler" ? "alquiler-local" : "";
  if (tipo !== "Casa" && tipo !== "Departamento") return "";
  return operacion === "alquiler" ? "alquiler-vivienda" : operacion === "venta" ? "venta-vivienda" : "";
}

/** Junta los pedidos por tipo. La misma persona (mismo teléfono) cuenta una vez; si no se entiende qué busca, no cuenta. */
export function contarDemanda(pedidos: (PedidoTexto & { telefono: string; texto: string })[]): Demanda {
  const quienes = new Map<ClaveDemanda, Set<string>>();
  const res: Demanda = {};
  pedidos.forEach((p, i) => {
    const c = interpretar(p);
    const k = claveDemanda(c.rubro, c.tipos[0] ?? "", c.op);
    if (!k) return;
    const s = quienes.get(k) ?? new Set<string>();
    quienes.set(k, s.add(p.telefono || `sin-telefono-${i}`)); // los que carga Felipe a mano no tienen teléfono: uno por pedido
    const d = (res[k] ??= { personas: 0, pedidos: [] });
    d.personas = s.size;
    if (p.texto && !d.pedidos.includes(p.texto) && d.pedidos.length < 8) d.pedidos.push(p.texto);
  });
  return res;
}
