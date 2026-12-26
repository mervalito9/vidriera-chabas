// «Para hacer hoy»: una sola lista, ordenada por lo que más le sirve a la gente que busca, con el mensaje de WhatsApp ya escrito.
// No usa IA ni manda nada: propone, y Felipe toca. Lo que ya se hizo (o se dejó para después) queda anotado en
// «gestiones» (server/gestiones.ts), así nada se propone ni se manda dos veces.
import { DIAS_SE_BUSCAN, WA_NUMERO, diasDeVigencia } from "./config.ts";
import { mensajeParaQuienBusca } from "./coincidencias.ts";
import { claveDemanda, contarDemanda, type ClaveDemanda } from "./demanda.ts";
import { faltan, type Pregunta } from "./preguntas.ts";
import { plural, slug } from "./texto.ts";
import type { AvisoAdmin, Busqueda, Gestion, PedidoPorAvisar } from "./tipos.ts";
import { linkWA, numeroWA } from "./whatsapp.ts";

const DIA = 864e5;

// ---------- calidad de un aviso ----------
export interface Falta {
  /** En pocas palabras, para el panel: «precio», «más fotos». */
  que: string;
  /** Cómo pedírselo a quien publicó. "" = no hay a quién pedírselo. */
  pedir: string;
  peso: 1 | 2 | 4;
}
export interface Calidad { nivel: "bien" | "regular" | "flojo"; faltas: Falta[] }

const DATO: Partial<Record<Pregunta, [string, string]>> = {
  anio: ["año", "de qué año es"], km: ["km", "cuántos km tiene"], horas: ["horas de uso", "cuántas horas de uso tiene"],
  dormitorios: ["dormitorios", "cuántos dormitorios tiene"], medidas: ["medidas", "qué medidas tiene"], personas: ["para cuántos", "para cuántas personas es"],
};
const FOTOS: Record<string, string> = {
  vehiculos: "3 o 4 fotos: de frente, de atrás, de costado y del interior", agro: "3 o 4 fotos: de los dos costados, de cerca y del tablero",
  inmuebles: "4 o 5 fotos: el frente, la cocina, los dormitorios, el baño y el patio", vacaciones: "4 o 5 fotos: el frente, los dormitorios, la cocina y lo que hay cerca", usados: "1 o 2 fotos",
};

/** Qué le falta a un aviso para que alguien se anime a escribir, de más a menos importante. */
export function calidad(a: AvisoAdmin): Calidad {
  const f: Falta[] = [], n = a.fotos.length, tipo = slug(a.tipo);
  if (!numeroWA(a.telefono)) f.push({ que: "WhatsApp", pedir: "", peso: 4 });
  const fotos = a.rubro === "inmuebles" && tipo === "terreno" ? "2 o 3 fotos: el frente y el terreno entero" : a.rubro === "inmuebles" && tipo === "galpon-o-local" ? "3 o 4 fotos: el frente y el interior" : FOTOS[a.rubro]!;
  if (!n) f.push({ que: "fotos", pedir: fotos, peso: 4 });
  else if (n < (a.rubro === "usados" ? 1 : tipo === "terreno" ? 2 : 3)) f.push({ que: `más fotos (tiene ${n})`, pedir: `más fotos (lo ideal, ${fotos})`, peso: 2 });
  if (!a.precio) f.push({ que: "precio", pedir: a.operacion === "alquiler" ? "el precio del alquiler" : "el precio", peso: 2 });
  for (const p of faltan(a)) { const d = DATO[p]; if (d && !(tipo === "camion-o-acoplado" && p === "km")) f.push({ que: d[0], pedir: d[1], peso: 1 }); }
  if (a.rubro === "inmuebles" && a.operacion === "alquiler" && !a.condiciones) f.push({ que: "requisitos", pedir: "qué pedís para alquilar: garantía, depósito y si aceptás mascotas", peso: 1 });
  if (a.descripcion.trim().length < 20) f.push({ que: "descripción", pedir: a.rubro === "inmuebles" ? "un poco más de información: en qué estado está y en qué barrio" : "un poco más de información: en qué estado está y si hay algo para arreglar", peso: 1 });
  const peso = f.reduce((s, x) => s + x.peso, 0);
  return { nivel: peso >= 4 ? "flojo" : peso >= 2 ? "regular" : "bien", faltas: f };
}

/** Palabras de un aviso pendiente que conviene mirar dos veces antes de aprobar. */
export function paraMirar(a: AvisoAdmin): string {
  const t = slug([a.titulo, a.descripcion, ...a.datos].join(" "));
  const m = /(?:^|-)(rifle|escopeta|pistola|revolver|carabina|municion(?:es)?|balas?|cachorr[oa]s?|gatitos?|sin-papeles|sin-documentacion|sin-transferir|robad[oa])(?:-|$)/.exec(t);
  return m ? m[1]!.replace(/-/g, " ") : "";
}

const palabras = (a: AvisoAdmin) => new Set(slug(a.titulo).split("-").filter((x) => x.length > 1));
/** ¿Son el mismo aviso cargado dos veces? Mismo WhatsApp, mismo tipo, mismo precio y casi el mismo título. */
export function mismoAviso(a: AvisoAdmin, b: AvisoAdmin): boolean {
  if (a.id === b.id || !numeroWA(a.telefono) || numeroWA(a.telefono) !== numeroWA(b.telefono) || a.rubro !== b.rubro || a.tipo !== b.tipo || a.operacion !== b.operacion) return false;
  if (a.precio !== b.precio || a.moneda !== b.moneda) return false;
  const duro = (x: AvisoAdmin) => x.datos.filter((d) => /\d/.test(d)).map(slug).sort().join("|"); // año, km, metros
  if (a.datos.length && b.datos.length && duro(a) !== duro(b)) return false;
  const x = slug(a.titulo).replace(/-/g, ""), y = slug(b.titulo).replace(/-/g, "");
  if (x === y) return true;
  const p = palabras(a), q = palabras(b), juntas = [...p].filter((w) => q.has(w)).length;
  return juntas / new Set([...p, ...q]).size >= 0.8;
}

// ---------- mensajes ----------
const nombre = (n: string) => n.trim().split(/\s+/)[0] ?? "";
const hola = (n: string, vez: number) => `Hola${nombre(n) ? ` ${nombre(n)}` : ""}! ${vez ? "Soy Felipe, de Vidriera Chabás, te escribo de nuevo." : "Soy Felipe, de Vidriera Chabás."}`;
const lista = (l: string[]) => l.map((x) => `• ${x}`).join("\n");
const vencido = (a: AvisoAdmin, ahora: number) => Date.parse(a.venceEn) <= ahora;
const diasQue = (iso: string, ahora: number) => Math.ceil((Date.parse(iso) - ahora) / DIA);

/** ¿Lo vendiste? Para uno o varios avisos de la misma persona. */
export function mensajeSigue(avisos: AvisoAdmin[], ahora: number, vez = 0): string {
  const a = avisos[0]!, h = hola(a.nombre, vez);
  if (avisos.length > 1)
    return `${h} ¿Me decís cuáles de estos avisos siguen disponibles?\n\n${lista(avisos.map((x) => x.titulo + (vencido(x, ahora) ? " (venció, ahora no se ve)" : "")))}\n\nLos que ya no estén, los saco. Los demás quedan publicados.`;
  const ido = a.operacion === "alquiler" ? "alquilaste" : "vendiste";
  const estado = vencido(a, ahora) ? "venció y ahora no se ve en el sitio" : diasQue(a.venceEn, ahora) <= 1 ? "vence hoy" : diasQue(a.venceEn, ahora) <= 7 ? `vence en ${diasQue(a.venceEn, ahora)} días` : "sigue publicado";
  return `${h} Tu aviso «${a.titulo}» ${estado}. ¿Sigue disponible o ya lo ${ido}?\n\nSi sigue, lo ${vencido(a, ahora) ? "vuelvo a publicar" : "dejo publicado"}. Si ya no, lo saco así no te escriben.`;
}

/** Pedirle a quien publicó lo que le falta a su aviso (o a sus avisos). */
export function mensajeFalta(avisos: AvisoAdmin[], vez = 0): string {
  const a = avisos[0]!, pide = (x: AvisoAdmin) => calidad(x).faltas.map((f) => f.pedir).filter(Boolean);
  if (avisos.length === 1) return `${hola(a.nombre, vez)} Para completar tu aviso «${a.titulo}» me falta:\n\n${lista(pide(a))}\n\nMandame lo que tengas por acá y lo sumo yo.`;
  // Con varios avisos, el pedido genérico de «más información» solo va si es lo único que falta: si no, el mensaje se hace largo.
  const corto = (x: AvisoAdmin) => { const f = calidad(x).faltas.filter((y) => y.pedir); return (f.length > 1 ? f.filter((y) => y.que !== "descripción") : f).map((y) => y.pedir); };
  return `${hola(a.nombre, vez)} Para completar tus avisos me falta:\n\n${avisos.map((x) => `*${x.titulo}*\n${lista(corto(x))}`).join("\n\n")}\n\nMandame lo que tengas por acá y lo sumo yo.`;
}

/** Lo abrió mucha gente y nadie escribió. */
export function mensajeInteres(a: AvisoAdmin, vez = 0): string {
  const f = calidad(a).faltas.map((x) => x.pedir).filter(Boolean).slice(0, 3);
  return `${hola(a.nombre, vez)} Tu aviso «${a.titulo}» lo abrieron ${a.vistas} veces, pero nadie tocó el botón de WhatsApp.\n\n${f.length
    ? `Puede ser que falte información. ¿Me pasás esto y lo sumo?\n\n${lista(f)}` : "Puede ser el precio. ¿Lo dejamos como está o querés cambiarlo?"}`;
}

export const mensajePermiso = (b: Busqueda): string => `Hola ${nombre(b.nombre)}! Soy Felipe, de Vidriera Chabás. ¿Te parece si publico tu búsqueda en el sitio, sin tu nombre ni tu teléfono? Así los dueños que tengan algo me escriben y te paso el dato.`;
export const mensajeSigueBuscando = (b: Busqueda): string => `Hola ${nombre(b.nombre)}! Soy Felipe, de Vidriera Chabás. ¿Seguís buscando «${b.titulo || b.que}» o ya conseguiste? Si seguís, dejo tu pedido publicado otros ${DIAS_SE_BUSCAN} días.`;

/** Lo que más se pide y casi no hay: lo que conviene salir a conseguir. */
const OFERTA: Partial<Record<ClaveDemanda, string>> = {
  "alquiler-vivienda": "casa o departamento para alquilar", "alquiler-local": "local o galpón para alquilar", "venta-vivienda": "casa para comprar", terreno: "terreno para comprar", moto: "moto",
};

// ---------- la lista ----------
export type ClaseTarea = "pendiente" | "contacto" | "avisar" | "oferta" | "publicar" | "vence" | "salir" | "permiso" | "repetido" | "interes" | "falta" | "nadie" | "sigue";
export interface Tarea {
  id: string;
  clase: ClaseTarea;
  puntos: number;
  titulo: string;
  porque: string;
  avisos: AvisoAdmin[];
  pedido?: Busqueda;
  avisar?: PedidoPorAvisar;
  /** Link de WhatsApp con el mensaje escrito. "" = no hay a quién escribirle. */
  wa: string;
  /** Lo que queda anotado al hacerla o saltearla (ver server/gestiones.ts). */
  claves: string[];
  /** Ya le escribió y espera respuesta: cuándo. */
  espera?: string;
  /** Para «repetido»: el que conviene sacar. */
  sobra?: AvisoAdmin;
}
export interface Datos { avisos: AvisoAdmin[]; busquedas: Busqueda[]; porAvisar: PedidoPorAvisar[]; gestiones: Gestion[]; sitio: string; ahora?: number }

const PUNTOS: Record<ClaseTarea, number> = { pendiente: 100, contacto: 95, avisar: 90, oferta: 84, publicar: 80, vence: 65, salir: 66, permiso: 60, repetido: 58, interes: 55, falta: 40, nadie: 35, sigue: 30 };
/** Días que se espera la respuesta antes de volver a proponerlo. */
const ESPERA = 5;
/** Días que desaparece una tarea con «Ahora no». */
const LUEGO = 7;
/** Días sin volver a escribirle a la misma persona por algo que no apura. */
const DESCANSO = 7;

export function tareas(d: Datos): { hacer: Tarea[]; esperando: Tarea[] } {
  const ahora = d.ahora ?? Date.now(), anotado = new Map(d.gestiones.map((g) => [g.clave, g]));
  const reales = d.avisos.filter((a) => !a.ejemplo), pub = reales.filter((a) => a.estado === "publicado"), vivos = pub.filter((a) => !vencido(a, ahora));
  const mio = numeroWA(WA_NUMERO);
  const tel = (a: AvisoAdmin) => { const n = numeroWA(a.telefono); return n === mio ? "" : n; };
  const desde = (a: AvisoAdmin) => Date.parse(a.venceEn) - diasDeVigencia(a.rubro) * DIA; // última vez que se publicó o se renovó
  const edad = (iso: string) => (ahora - Date.parse(iso)) / DIA;
  const vez = (l: string[]) => Math.max(0, ...l.map((k) => { const g = anotado.get(k); return g?.accion === "mandado" && edad(g.fecha) < 45 ? g.veces : 0; }));
  const res: Tarea[] = [];
  const poner = (t: Omit<Tarea, "puntos"> & { puntos?: number }) => res.push({ puntos: PUNTOS[t.clase], ...t });
  /** Junta los avisos de la misma persona: un solo mensaje, no uno por aviso. */
  const porPersona = (l: AvisoAdmin[]) => { const m = new Map<string, AvisoAdmin[]>(); for (const a of l) { const k = tel(a) || `solo-${a.id}`; m.set(k, [...(m.get(k) ?? []), a]); } return [...m.values()]; };
  const deQuien = (l: AvisoAdmin[]) => (l.length === 1 ? l[0]!.titulo : `${l.length} avisos de ${l.find((a) => a.anunciante)?.anunciante || nombre(l[0]!.nombre) || "la misma persona"}`);

  for (const a of reales.filter((x) => x.estado === "pendiente")) {
    const doble = pub.find((x) => mismoAviso(a, x)), ojo = paraMirar(a), c = calidad(a);
    poner({ id: `pendiente:${a.id}`, clase: "pendiente", titulo: a.titulo, avisos: [a], claves: [], wa: tel(a) && c.faltas.some((f) => f.pedir) ? linkWA(a.telefono, mensajeFalta([a])) : "",
      porque: a.confirmacionWA === "desconocido por el contacto" ? "El contacto dijo que este aviso no es suyo" : ojo ? `Miralo antes: dice «${ojo}»` : doble ? `Parece repetido: ya está publicado (n.º ${doble.id})` : c.faltas.length ? `Falta ${c.faltas.map((f) => f.que).join(", ")}` : "Está completo" });
  }
  for (const a of vivos.filter((x) => !numeroWA(x.telefono)))
    poner({ id: `contacto:${a.id}`, clase: "contacto", titulo: a.titulo, porque: "No tiene WhatsApp: nadie puede escribir por este aviso", avisos: [a], wa: "", claves: [`contacto:${a.id}`] });

  // Gente que busca y tiene algo publicado que le sirve.
  for (const p of d.porAvisar) {
    const van = p.avisos.filter((a) => a.nivel === "alto"), clave = `avisar:${p.id}`, g = anotado.get(clave);
    if (!van.length && g?.accion === "mandado" && edad(g.fecha) < DESCANSO) continue; // recién le escribiste: los dudosos, otro día
    const busca = [p.busca, p.presupuesto && !p.busca.includes(p.presupuesto) ? `(${p.presupuesto})` : ""].filter(Boolean).join(" ");
    poner({ id: clave, clase: "avisar", puntos: van.length ? 90 : 57, titulo: `${p.telefono ? nombre(p.nombre) : "Alguien"} busca ${p.busca}`, avisar: p, avisos: [], claves: [clave],
      porque: van.length ? `${van.length === 1 ? "Hay un aviso que le sirve" : `Hay ${van.length} avisos que le sirven`}: ${van.map((a) => a.titulo).join(", ")}` : `${plural(p.avisos.length, "aviso podría servirle", "avisos podrían servirle")}. Fijate vos`,
      wa: van.length ? linkWA(p.telefono, mensajeParaQuienBusca(nombre(p.nombre), busca, van, d.sitio)) : "" });
  }

  // Pedidos: publicarlos, renovarlos, y salir a buscar lo que nadie ofrece.
  const vista = (b: Busqueda) => (b.publicaDesde ? diasQue(new Date(Date.parse(b.publicaDesde) + DIAS_SE_BUSCAN * DIA).toISOString(), ahora) : null);
  for (const b of d.busquedas) {
    const q = vista(b), que = b.titulo || b.que, pie = [b.presupuesto, b.telefono ? b.nombre : ""].filter(Boolean).join(" · ");
    if (q === null) {
      if (!b.permiso && edad(b.creadoEn) > 30) continue;
      if (b.permiso) poner({ id: `publicar:${b.id}`, clase: "publicar", titulo: que, porque: `Pedido nuevo, dio permiso para mostrarlo${pie ? ` · ${pie}` : ""}`, avisos: [], pedido: b, wa: "", claves: [`publicar:${b.id}`] });
      else poner({ id: `permiso:${b.id}`, clase: "permiso", titulo: que, porque: `Pedido nuevo: falta que te dé permiso para mostrarlo${pie ? ` · ${pie}` : ""}`, avisos: [], pedido: b, wa: linkWA(b.telefono, mensajePermiso(b)), claves: [`permiso:${b.id}`] });
    } else if (q <= 5 && q > -15)
      poner({ id: `salir:${b.id}`, clase: "salir", titulo: que, porque: `Pedido que ${q <= 0 ? "ya no se ve" : q === 1 ? "sale mañana" : `sale en ${q} días`}${pie ? ` · ${pie}` : ""}`, avisos: [], pedido: b, wa: b.telefono ? linkWA(b.telefono, mensajeSigueBuscando(b)) : "", claves: [`salir:${b.id}`] });
  }
  const demanda = contarDemanda(d.busquedas.filter((b) => (vista(b) ?? 0) > 0).map((b) => ({ rubro: b.rubro, titulo: b.titulo, que: b.que, detalle: b.detalle, presupuesto: b.presupuesto, telefono: numeroWA(b.telefono), texto: "" })));
  for (const [k, que] of Object.entries(OFERTA) as [ClaveDemanda, string][]) {
    const n = demanda[k]?.personas ?? 0, hay = vivos.filter((a) => !a.reservado && claveDemanda(a.rubro, a.tipo, a.operacion) === k).length;
    if (n < 2 || hay * 3 > n) continue;
    const texto = `En Vidriera Chabás hay ${n} pedidos de gente de la zona que busca ${que}. Si tenés o sabés de alguien que tenga, escribime y lo publico.\n\nLos pedidos están acá: ${d.sitio}/#se-buscan`;
    poner({ id: `oferta:${k}`, clase: "oferta", titulo: `${n} pedidos de ${que}`, porque: hay ? `Y hay ${hay} para ofrecerles. Mandalo a un grupo o a tu estado` : "Y no hay ninguno publicado. Mandalo a un grupo o a tu estado", avisos: [], wa: `https://wa.me/?text=${encodeURIComponent(texto)}`, claves: [`oferta:${k}`] });
  }

  // Vencidos y por vencer. Un vencido de hace más de dos meses ya no se persigue.
  for (const l of porPersona(pub.filter((a) => { const q = diasQue(a.venceEn, ahora); return q <= 7 && q > -60; }))) {
    const no = l.filter((a) => vencido(a, ahora)).length, si = l.length - no, claves = l.map((a) => `sigue:${a.id}`), q = diasQue(l[0]!.venceEn, ahora);
    poner({ id: `vence:${l[0]!.id}`, clase: "vence", puntos: no ? 75 : 65, titulo: deQuien(l), avisos: l, claves, wa: tel(l[0]!) ? linkWA(l[0]!.telefono, mensajeSigue(l, ahora, vez(claves))) : "",
      porque: l.length === 1 ? (no ? `Venció${q < 0 ? ` hace ${plural(-q, "día", "días")}` : ""}: ya no se ve` : q <= 1 ? "Vence hoy" : `Vence en ${q} días`) : [no ? `${no} ${no === 1 ? "venció y no se ve" : "vencieron y no se ven"}` : "", si ? `${si} ${si === 1 ? "vence" : "vencen"} esta semana` : ""].filter(Boolean).join(" y ") });
  }

  // Repetidos: se propone sacar el que tiene menos fotos y, a igualdad, el que tuvo menos consultas.
  const vistos = new Set<number>();
  for (const a of vivos) for (const b of vivos) {
    if (a.id >= b.id || vistos.has(a.id) || vistos.has(b.id) || !mismoAviso(a, b)) continue;
    vistos.add(a.id).add(b.id);
    const [queda, sobra] = [a, b].sort((x, y) => y.fotos.length - x.fotos.length || y.contactos - x.contactos || y.vistas - x.vistas) as [AvisoAdmin, AvisoAdmin];
    poner({ id: `repetido:${a.id}x${b.id}`, clase: "repetido", titulo: a.titulo, porque: `Parece cargado dos veces (n.º ${a.id} y n.º ${b.id}). Conviene dejar el n.º ${queda.id}`, avisos: [queda, sobra], sobra, wa: "", claves: [`repetido:${a.id}x${b.id}`] });
  }

  // Lo que no apura: no se le escribe dos veces en la misma semana a la misma persona.
  const PREFIJOS = ["sigue", "falta", "interes"];
  const reciente = (a: AvisoAdmin, menos: string) => pub.some((x) => tel(x) && tel(x) === tel(a) && PREFIJOS.some((p) => { const g = anotado.get(`${p}:${x.id}`); return p !== menos && g?.accion === "mandado" && edad(g.fecha) < DESCANSO; }));
  const ocupados = new Set<number>(res.filter((t) => ["vence", "contacto", "repetido"].includes(t.clase)).flatMap((t) => (t.sobra ? [t.sobra.id] : t.avisos.map((a) => a.id))));
  const libres = vivos.filter((a) => !ocupados.has(a.id) && !a.reservado);
  const usado = new Set<number>();
  for (const a of libres.filter((x) => x.vistas >= 30 && x.contactos === 0 && edad(x.publicadoEn) >= 7).sort((x, y) => y.vistas - x.vistas)) {
    if (reciente(a, "interes")) continue;
    usado.add(a.id);
    const f = calidad(a).faltas, claves = [`interes:${a.id}`];
    poner({ id: claves[0]!, clase: "interes", puntos: 50 + Math.min(6, a.vistas / 40), titulo: a.titulo, porque: `Lo abrieron ${a.vistas} veces y nadie escribió. ${f.length ? `Le falta ${f.map((x) => x.que).join(", ")}` : "Puede ser el precio"}`, avisos: [a], claves, wa: tel(a) ? linkWA(a.telefono, mensajeInteres(a, vez(claves))) : "" });
  }
  for (const l of porPersona(libres.filter((a) => !usado.has(a.id) && calidad(a).nivel !== "bien" && !reciente(a, "falta")))) {
    const cinco = l.sort((x, y) => peso(y) - peso(x)).slice(0, 5), claves = cinco.map((a) => `falta:${a.id}`), flojo = cinco.some((a) => calidad(a).nivel === "flojo");
    cinco.forEach((a) => usado.add(a.id));
    const que = [...new Set(cinco.flatMap((a) => calidad(a).faltas.map((f) => f.que.replace(/ \(.*/, ""))))];
    poner({ id: `falta:${cinco[0]!.id}`, clase: "falta", puntos: flojo ? 52 : 40, titulo: deQuien(cinco), porque: `${cinco.length === 1 ? "Le falta" : "Les falta"} ${que.join(", ")}`, avisos: cinco, claves, wa: tel(cinco[0]!) ? linkWA(cinco[0]!.telefono, mensajeFalta(cinco, vez(claves))) : "" });
  }
  for (const a of libres.filter((x) => !usado.has(x.id) && x.fotos.length && x.rubro !== "usados" && edad(x.publicadoEn) >= 10 && x.vistas < 8 && x.contactos === 0)) {
    usado.add(a.id);
    poner({ id: `nadie:${a.id}`, clase: "nadie", titulo: a.titulo, porque: `Casi nadie lo vio: ${plural(a.vistas, "vez", "veces")} en ${Math.floor(edad(a.publicadoEn))} días`, avisos: [a], wa: "", claves: [`nadie:${a.id}`] });
  }
  for (const l of porPersona(libres.filter((a) => !usado.has(a.id) && tel(a) && a.rubro !== "usados" && ahora - desde(a) >= 30 * DIA && !reciente(a, "sigue")))) {
    const claves = l.map((a) => `sigue:${a.id}`), dias = Math.floor((ahora - Math.min(...l.map(desde))) / DIA);
    poner({ id: `sigue:${l[0]!.id}`, clase: "sigue", titulo: deQuien(l), porque: `Hace ${dias} días que no sabés si ${l.length === 1 ? "sigue disponible" : "siguen disponibles"}`, avisos: l, claves, wa: linkWA(l[0]!.telefono, mensajeSigue(l, ahora, vez(claves))) });
  }

  // Lo ya anotado: lo saltado se esconde unos días; lo mandado espera respuesta y, si no llega, vuelve.
  const hacer: Tarea[] = [], esperando: Tarea[] = [];
  for (const t of res) {
    const g = t.claves.map((k) => anotado.get(k)).filter((x): x is Gestion => !!x)
      // Si después de escribirle se renovó (el aviso o el pedido), esa charla ya terminó.
      .filter((x) => !(t.avisos.some((a) => x.clave === `sigue:${a.id}` && desde(a) > Date.parse(x.fecha)) || (t.clase === "salir" && Date.parse(t.pedido!.publicaDesde!) > Date.parse(x.fecha))));
    const todas = t.claves.length > 0 && g.length === t.claves.length; // si entró un aviso nuevo en el grupo, se muestra
    const ultima = g.map((x) => x.fecha).sort().at(-1) ?? "";
    if (t.clase === "avisar" || !todas) { if (!(todas && g.every((x) => x.accion !== "mandado" && edad(x.fecha) < LUEGO)) && !(todas && g.some((x) => x.accion === "nunca"))) hacer.push(t); continue; }
    if (g.some((x) => x.accion === "nunca")) continue;
    if (g.every((x) => x.accion === "luego")) { if (edad(ultima) >= LUEGO) hacer.push(t); continue; }
    if (t.clase === "oferta" || t.clase === "nadie") { if (edad(ultima) >= (t.clase === "oferta" ? LUEGO : 14)) hacer.push(t); continue; }
    if (edad(ultima) < ESPERA) esperando.push({ ...t, espera: ultima });
    else if ((t.clase === "falta" || t.clase === "interes" || t.clase === "sigue") && vez(t.claves) >= 2) continue; // dos veces alcanza: no cansar (vuelve a los 45 días)
    else hacer.push({ ...t, porque: `${t.porque}. Le escribiste hace ${Math.floor(edad(ultima))} días` });
  }
  return { hacer: hacer.sort((x, y) => y.puntos - x.puntos), esperando: esperando.sort((x, y) => Date.parse(x.espera!) - Date.parse(y.espera!)) };
}
const peso = (a: AvisoAdmin) => calidad(a).faltas.reduce((s, f) => s + f.peso, 0);
