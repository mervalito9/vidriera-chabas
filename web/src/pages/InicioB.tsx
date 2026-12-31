// Portada B ("como en el video"): buscador siempre a mano, categorías que se tocan, avisos de a dos por fila
// con foto, operación, precio, dato clave y pueblo, en un orden al azar para cada visita (las novedades con más chance).
// En prueba: solo la ve quien entró con ?portadab=1 (ver pruebas.ts).
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { alternarFavorito, leerActividad, useActividad } from "../actividad.ts";
import { useContacto } from "../contacto.ts";
import { enPesos } from "../../../shared/filtrar.ts";
import { prepararBusqueda } from "./Busco.tsx";
import { FeriaFranja } from "./Feria.tsx";
import { FICHA_NUEVA, MEJORAS, NUEVO, PRIMERA_VISITA, USADOS_VISIBLE } from "../pruebas.ts";
import { MARCA_ANUNCIO, VISITA_ANTERIOR } from "../visita.ts";
import { TarjetaNueva } from "../components/TarjetaNueva.tsx";
import { avisosDeMarca, categoriaDeMarca, primeroLosDelAnuncio } from "../../../shared/anuncio.ts";
import type { AvisoPublico, SeBusca } from "../../../shared/tipos.ts";
import { NOVEDAD_MS, mezclar } from "../../../shared/rotacion.ts";
import { slug } from "../../../shared/texto.ts";
import { datosVisibles, enTemporada } from "../../../shared/vacaciones.ts";
import { listaDeEntrada, listarAvisos, listarTodos, pedirDemanda, queEra, seBuscan } from "../api.ts";
import { MINIMO_ROSARIO, propiosPrimero } from "../../../shared/zonas.ts";
import { zonaActual } from "../zona.ts";
import { PocosDeRosario } from "../components/BarraZona.tsx";
import { Reintentar } from "../components/Reintentar.tsx";
import { TiraAvisos } from "../components/TiraAvisos.tsx";
import type { ReactNode } from "react";
import { IconoBuscar, IconoMas } from "../components/Iconos.tsx";
import { posicionFoco } from "../components/form/Encuadre.tsx";
import { partirDetalle } from "../components/SeBuscan.tsx";
import { Cargando, Vacio } from "../components/Tarjeta.tsx";
import { fotoTarjeta, diasDeCalendario, fotoSegura, precioTexto, sufijo } from "../formato.ts";
import { useCarga, useTitulo } from "../hooks.ts";
import { ir, irAviso } from "../router.ts";
import { buscarDesdePortada } from "./Listado.tsx";
import { medirEvento, medirPrimero } from "../medir.ts";

const p = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const ICONOS = {
  todos: <svg {...p}><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></svg>,
  casa: <svg {...p}><path d="M3.5 11 12 4l8.5 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></svg>,
  llave: <svg {...p}><circle cx="8" cy="15" r="4" /><path d="m11 12 8-8M16 7l2 2M14 9l2 2" /></svg>,
  terreno: <svg {...p}><path d="M3 19h18" /><path d="M5 19v-7M9.5 19v-7M14.5 19v-7M19 19v-7" /><path d="M5 14h14M5 16.5h14" /><path d="M12 12V5l4 2-4 2" /></svg>,
  auto: <svg {...p}><path d="M4 16v-3.5l2-4.5h12l2 4.5V16" /><path d="M3 16h18v2H3z" /><circle cx="7.5" cy="16.5" r="1.8" /><circle cx="16.5" cy="16.5" r="1.8" /><path d="M6.5 12h11" /></svg>,
  camioneta: <svg {...p}><path d="M3 16v-4h9V8h5l3 4v4" /><path d="M3 16h18v2H3z" /><path d="M14 12h6" /><circle cx="7" cy="16.5" r="1.8" /><circle cx="17" cy="16.5" r="1.8" /></svg>,
  moto: <svg {...p}><circle cx="5.5" cy="16" r="3.5" /><circle cx="18.5" cy="16" r="3.5" /><path d="M5.5 16 9 11h5l4.5 5M14 11l-1.5-4H15M9 11l1.5 3" /></svg>,
  sol: <svg {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>,
  pin: <svg {...p} width="14" height="14" strokeWidth={2.4}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></svg>,
  megafono: <svg {...p} width="18" height="18"><path d="M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1Z" /><path d="M16 9a4 4 0 0 1 0 6" /></svg>,
};

type Cat = "todos" | "casa" | "alquiler" | "terreno" | "vehiculos" | "moto" | "auto" | "camioneta";
const CATS: [Cat, string, keyof typeof ICONOS, (a: AvisoPublico) => boolean][] = [
  ["todos", "Todos", "todos", () => true],
  ["casa", "Casas", "casa", (a) => a.rubro === "inmuebles" && slug(a.tipo) === "casa"],
  ["alquiler", "Alquileres", "llave", (a) => a.rubro === "inmuebles" && a.operacion === "alquiler"],
  ["terreno", "Terrenos", "terreno", (a) => a.rubro === "inmuebles" && slug(a.tipo) === "terreno"],
  ["vehiculos", "Vehículos", "auto", (a) => a.rubro === "vehiculos"],
  ["moto", "Motos", "moto", (a) => a.rubro === "vehiculos" && slug(a.tipo) === "moto"],
];
/** En prueba (MEJORAS): las categorías según lo que hay; casi todo son autos, así que van primero y separados. */
const cat = (id: Cat) => CATS.find((c) => c[0] === id)!;
const CATS_MEJORAS: typeof CATS = [
  cat("todos"),
  ["auto", "Autos", "auto", (a) => a.rubro === "vehiculos" && slug(a.tipo) === "auto"],
  ["camioneta", "Camionetas", "camioneta", (a) => a.rubro === "vehiculos" && slug(a.tipo) === "camioneta-o-utilitario"],
  cat("moto"), cat("casa"), cat("alquiler"), cat("terreno"),
];
const LAS_CATS = MEJORAS ? CATS_MEJORAS : CATS;
/** En revisión: Alquileres se ve siempre, en el 4.º lugar (es lo que más se pide). Si no hay, lo dice y toma el pedido. */
const alquilerCuarto = <T extends { id: Cat }>(l: T[]): T[] => { const x = l.find((c) => c.id === "alquiler"), otras = l.filter((c) => c !== x); return x ? [...otras.slice(0, 3), x, ...otras.slice(3)] : l; };

/** "hoy", "ayer", "hace 5 días" (hasta 2 meses; después no se muestra). */
export const haceCuanto = (iso: string, ahora = Date.now()): string => {
  const d = diasDeCalendario(iso, ahora);
  return d <= 0 ? "hoy" : d === 1 ? "ayer" : d <= 60 ? `hace ${d} días` : "";
};

/** Sin el año ni los km al principio o al final: van en la línea de abajo. */
export const tituloCorto = (t: string): string =>
  t.replace(/^(19|20)\d{2}\s+/, "").replace(/\s*·\s*[\d.]+\s*km\s*$/i, "").replace(/\s*·\s*(año\s*)?(19|20)\d{2}\s*$/i, "").trim() || t;

/** El dato que más ayuda a decidir: año y km en vehículos; dormitorios, baños o m² en inmuebles; el estado en usados. */
export function datoClave(a: Pick<AvisoPublico, "rubro" | "titulo" | "datos">): string {
  const todo = [a.titulo, ...a.datos].join(" · ");
  if (a.rubro === "vehiculos" || a.rubro === "agro") {
    const anio = /\b(19[4-9]\d|20[0-4]\d)\b/.exec(todo)?.[0];
    const km = /(\d{1,3}(?:\.\d{3})+|\d+)\s?km\b/i.exec(todo);
    const horas = /(\d[\d.]*)\s?(hs|horas)\b/i.exec(todo);
    return [anio, km ? `${km[1]} km` : horas ? `${horas[1]} h` : ""].filter(Boolean).join(" · ");
  }
  if (a.rubro === "usados") return a.datos[0] ?? "";
  if (a.rubro === "vacaciones") return datosVisibles(a).filter((d) => /personas|dormitorio/i.test(d)).slice(0, 2).join(" · ");
  const d = a.datos.find((x) => /^\d+\s+dormitorios?$/i.test(x))?.replace(/dormitorios?/i, "dorm.");
  const b = a.datos.find((x) => /^\d+\s+baños?$/i.test(x));
  const m = a.datos.find((x) => /m²$/i.test(x));
  return [d, b, m].filter(Boolean).slice(0, 2).join(" · ");
}

const GUARDADA = "vidriera-portada-cat";
/** La semilla del orden al azar: una por visita (dura mientras la pestaña está abierta), así el orden no cambia al navegar. */
const semillaDeLaVisita = (): number => {
  try {
    const g = Number(sessionStorage.getItem("vidriera-orden"));
    if (g > 0) return g;
    const n = 1 + Math.floor(Math.random() * 2 ** 31);
    sessionStorage.setItem("vidriera-orden", String(n));
    return n;
  } catch { return (semillaSinAlmacenamiento ||= 1 + Math.floor(Math.random() * 2 ** 31)); }
};
const leerCat = (): Cat => { const del = categoriaDeMarca(MARCA_ANUNCIO) || "todos"; try { return (sessionStorage.getItem(GUARDADA) as Cat) || del; } catch { return del; } };
export const recordarCategoria = (c: Cat): void => { try { sessionStorage.setItem(GUARDADA, c); } catch { /* sin almacenamiento */ } };
/** La categoría de la portada que corresponde a un aviso (para quien entró directo a ese aviso y vuelve). */
export function categoriaDe(a: Pick<AvisoPublico, "rubro" | "tipo" | "operacion">): Cat {
  const t = slug(a.tipo);
  if (a.rubro === "vehiculos") return t === "moto" ? "moto" : t === "auto" ? "auto" : t === "camioneta-o-utilitario" ? "camioneta" : "todos";
  if (a.rubro === "inmuebles") return a.operacion === "alquiler" ? "alquiler" : t === "casa" ? "casa" : t === "terreno" ? "terreno" : "todos";
  return "todos";
}
/** Algo de la portada que dura toda la visita (filtro, orden, cuántos avisos se ven), para encontrarlo igual al volver. */
const leerVisita = (k: string): string => { try { return sessionStorage.getItem(`vidriera-portada-${k}`) ?? ""; } catch { return ""; } };
const guardarVisita = (k: string, v: string): void => { if (!MEJORAS) return; try { sessionStorage.setItem(`vidriera-portada-${k}`, v); } catch { /* sin almacenamiento */ } };
let semillaSinAlmacenamiento = 0;

export function TarjetaB(p: { a: AvisoPublico; nuevo: boolean; i: number }) {
  return NUEVO ? <TarjetaNueva {...p} /> : <TarjetaDeSiempre {...p} />;
}
function TarjetaDeSiempre({ a, nuevo, i }: { a: AvisoPublico; nuevo: boolean; i: number }) {
  const foto = fotoSegura(a.fotos[0] ?? "");
  const suf = sufijo(a).replace(/^por /, "/");
  const alquila = a.rubro === "vacaciones" || a.operacion === "alquiler";
  const bajo = a.precioAnterior !== null && a.precio !== null && a.precio < a.precioAnterior;
  const clave = datoClave(a);
  const contenido = (
    <>
      <div className="pb-ph">
        {foto ? <img {...fotoTarjeta(foto)} alt="" width={640} height={420} loading="lazy" decoding="async" style={{ objectPosition: posicionFoco(a.foco) }} /> : <div className="sin-foto">Sin foto</div>}
        <div className="pb-tags">
          {a.rubro !== "usados" && <span className={`tag ${alquila ? "op-alq" : "op-venta"}`}>{a.rubro === "vacaciones" ? "Vacaciones" : alquila ? "Alquiler" : "Venta"}</span>}
          {a.reservado && <span className="tag tag-res">Reservado</span>}
          {!a.reservado && nuevo && <span className="tag tag-nuevo">Nuevo</span>}
          {!a.reservado && !nuevo && bajo && <span className="tag tag-baja">Bajó</span>}
        </div>
        {MEJORAS && a.fotos.length > 1 && <span className="pb-nfotos" aria-label={`${a.fotos.length} fotos`}>{a.fotos.length} fotos</span>}
      </div>
      <div className="pb-body">
        <p className="pb-precio">{precioTexto(a)}{suf && <span> {suf}</span>}</p>
        <h3 className="pb-tit">{tituloCorto(a.titulo)}</h3>
        {MEJORAS ? <p className="pb-clave">{datosFijos(a)}</p> : clave && <p className="pb-clave">{clave}</p>}
        {FICHA_NUEVA ? (
          <>
            <Extras a={a} nuevo />
            <p className="pb-pie"><span className="pb-lugar">{ICONOS.pin}{a.pueblo}</span>{!nuevo && <span className="pb-cuando">{haceCuanto(a.publicadoEn)}</span>}</p>
          </>
        ) : (
          <>
            <p className="pb-lugar">{ICONOS.pin}{a.pueblo}</p>
            {MEJORAS && <Extras a={a} nuevo={nuevo} />}
          </>
        )}
      </div>
    </>
  );
  if (!MEJORAS) return <a className="pb-card" href={irAviso(a.id)} style={{ animationDelay: `${Math.min(i, 9) * 70}ms` }}>{contenido}</a>;
  // En prueba (como Argenprop/Zonaprop): favorito y WhatsApp en la misma tarjeta, sin tener que abrir el aviso.
  return (
    <div className="pb-card pb-card-mas" style={{ animationDelay: `${Math.min(i, 9) * 70}ms` }}>
      <a className="pb-card-link" href={irAviso(a.id)}>{contenido}</a>
      <Corazon id={a.id} />
      {!a.ejemplo && <ConsultarTarjeta a={a} />}
    </div>
  );
}

export function Corazon({ id }: { id: number }) {
  const favs = useActividad("favoritos");
  const es = favs.includes(id);
  return (
    <button type="button" className={es ? "pb-fav si" : "pb-fav"} aria-pressed={es} aria-label={es ? "Sacar de favoritos" : "Guardar en favoritos"} onClick={() => alternarFavorito(id)}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" /></svg>
    </button>
  );
}

function ConsultarTarjeta({ a }: { a: AvisoPublico }) {
  const c = useContacto(a);
  const boton = (
    <button type="button" className="pb-wa" onClick={() => void c.pedir()} disabled={c.estado === "pidiendo"} data-ev="menu:wa-tarjeta">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Z" /></svg>
      {c.estado === "pidiendo" ? "Abriendo…" : "WhatsApp"}
    </button>
  );
  // Si no se pudo abrir (sin conexión, demasiados intentos), lo dice en vez de no hacer nada.
  return c.error ? <>{boton}<p className="pb-wa-err" role="alert">{c.error}</p></> : boton;
}

/** En prueba: siempre los mismos datos en el mismo lugar (año · km en vehículos; dormitorios · m² en casas). */
export function datosFijos(a: AvisoPublico): string {
  if (a.rubro === "vehiculos" || a.rubro === "agro") {
    const todo = [a.titulo, ...a.datos].join(" · ");
    const anio = /\b(19[4-9]\d|20[0-4]\d)\b/.exec(todo)?.[0];
    const km = /(\d{1,3}(?:\.\d{3})+|\d+)\s?km\b/i.exec(todo)?.[1];
    const horas = /(\d[\d.]*)\s?(hs|horas)\b/i.exec(todo)?.[1];
    if (!anio && !km && !horas) return a.tipo;
    const uso = km ? `${km} km` : horas ? `${horas} h` : a.rubro === "agro" ? "horas s/d" : "km s/d";
    return `${anio ?? "Año s/d"} · ${uso}`;
  }
  return datoClave(a) || a.tipo;
}

/** En prueba: más motivos para abrir la tarjeta (financia, permuta, hace cuánto se publicó). */
function Extras({ a, nuevo }: { a: AvisoPublico; nuevo: boolean }) {
  // Si ya dice «Nuevo» en la foto, no repite «hoy».
  const cuando = nuevo ? "" : haceCuanto(a.publicadoEn);
  const cosas = [a.financia && "Financia", a.permuta && "Permuta"].filter(Boolean) as string[];
  if (!cosas.length && !cuando) return null;
  return (
    <p className="pb-extra">
      {cosas.map((c) => <span key={c} className="pb-ok">{c}</span>)}
      {cuando && <span className="pb-cuando">{cuando}</span>}
    </p>
  );
}

type Rapido = "" | "semana" | "10m" | "20m" | "financia" | "permuta";
/** Lo que se compra (los alquileres tienen precio por mes o por noche: no se comparan con una venta). */
const esVenta = (a: AvisoPublico) => a.rubro !== "vacaciones" && a.operacion !== "alquiler";
const hasta = (tope: number) => (a: AvisoPublico, dolar: number) => { const p = enPesos(a, dolar); return esVenta(a) && p !== null && p <= tope; };
/** Filtros de un toque (en prueba). */
const RAPIDOS: [Exclude<Rapido, "">, string, (a: AvisoPublico, dolar: number) => boolean][] = [
  ["10m", "Hasta $10 M", hasta(10_000_000)],
  ["20m", "Hasta $20 M", hasta(20_000_000)],
  ["financia", "Financia", (a) => a.financia],
  ["permuta", "Permuta", (a) => a.permuta],
  ["semana", "Nuevos esta semana", (a) => Date.now() - Date.parse(a.publicadoEn) <= 7 * 864e5],
];
type Orden = "" | "nuevos" | "barato" | "caro";
const ORDENES: [Orden, string][] = [["", "Más relevantes"], ["nuevos", "Más nuevos"], ["barato", "Menor precio"], ["caro", "Mayor precio"]];

/** Ordena por precio: primero lo que se compra, después los alquileres por mes y después los de vacaciones, cada grupo
 * por su precio; los «Consultar precio» al final de todo. */
function porPrecio(l: AvisoPublico[], dolar: number, barato: boolean): AvisoPublico[] {
  const clave = (a: AvisoPublico): [number, number] => {
    const p = enPesos(a, dolar);
    if (p === null) return [3, 0];
    return [esVenta(a) ? 0 : a.rubro === "vacaciones" ? 2 : 1, barato ? p : -p];
  };
  return [...l].sort((x, y) => { const [gx, px] = clave(x), [gy, py] = clave(y); return gx - gy || px - py; });
}

/** En prueba: «Vistos recientemente», para retomar lo que estaba mirando (guardado en el celular).
 * Al volver atrás muestra lo mismo que antes: si cambiara, la lista se correría y la persona no quedaría donde estaba. */
const VISTOS_MOSTRADOS = "vistos-mostrados";
function vistosParaMostrar(): number[] {
  const antes = leerVisita(VISTOS_MOSTRADOS);
  if (document.documentElement.dataset.nav === "atras" && antes) return antes === "-" ? [] : antes.split(",").map(Number);
  return leerActividad("vistos");
}
function VistosFranja({ todos }: { todos: AvisoPublico[] }) {
  const [ids] = useState(vistosParaMostrar);
  const porId = new Map(todos.map((a) => [a.id, a]));
  const vistos = ids.map((id) => porId.get(id)).filter(Boolean).slice(0, 10) as AvisoPublico[];
  useEffect(() => guardarVisita(VISTOS_MOSTRADOS, vistos.length >= (NUEVO ? 1 : 2) ? vistos.map((a) => a.id).join(",") : "-"), [vistos.length]);
  if (vistos.length < (NUEVO ? 1 : 2)) return null;
  return (
    <section className="pb-vistos" aria-label="Vistos recientemente">
      <h2>Vistos recientemente</h2>
      <TiraAvisos avisos={vistos} />
    </section>
  );
}

/** Una «puerta» en la grilla: lleva a una parte del sitio que mucha gente no sabe que existe. */
function Puerta({ href, ico, t, d, ev, onClick }: { href: string; ico: string; t: string; d: string; ev: string; onClick?: () => void }) {
  return (
    <a className="pb-puerta" href={href} onClick={onClick} data-ev={`menu:${ev}`}>
      <span className="pb-puerta-ico" aria-hidden="true">{ico}</span>
      <span><b>{t}</b><small>{d}</small></span>
      <span className="pb-flecha" aria-hidden="true">→</span>
    </a>
  );
}

const LEMA = <p className="pb-lema">Casas, autos y más de <em>Chabás y la zona</em>, directo con el dueño.</p>;
/** Para quien entra por primera vez: cómo se usa, en una línea, y se puede cerrar. Va en lugar del lema
 * (dicen casi lo mismo) para no empujar los avisos hacia abajo. */
function Pista() {
  const [ver, setVer] = useState(() => { try { return !localStorage.getItem("vidriera-pista"); } catch { return false; } });
  if (!ver) return LEMA;
  const cerrar = () => { setVer(false); try { localStorage.setItem("vidriera-pista", "1"); } catch { /* sin almacenamiento */ } };
  return (
    <p className="pb-pista">
      <span>Tocá un aviso para ver las fotos y escribirle <b>directo al dueño</b>.</span>
      <button type="button" aria-label="Cerrar la ayuda" onClick={cerrar}>×</button>
    </p>
  );
}

function ElegirOrden({ valor, elegir }: { valor: Orden; elegir: (o: Orden) => void }) {
  return (
    <label className="pb-ordenar"><span className="sr">Ordenar</span>
      <select value={valor} onChange={(e) => elegir(e.target.value as Orden)}>
        {ORDENES.map(([v, t]) => <option key={v} value={v}>{NUEVO && !v ? "Ordenar" : t}</option>)}
      </select>
    </label>
  );
}

/** El pedido de «Se busca» que tiene que ver con la categoría elegida (uno de autos no va entre casas). */
function pedidoPara(pedidos: SeBusca[], c: Cat, semilla: number): SeBusca | null {
  const casas = /casa|depart|alquil|terreno|lote|inmueb|galp|local/i, autos = /auto|camioneta|moto|veh[ií]c|pick|utilit/i;
  const ok = c === "todos" ? pedidos : pedidos.filter((p) => (c === "casa" || c === "alquiler" || c === "terreno" ? casas : autos).test(`${p.rubro} ${p.titulo}`));
  return ok.length ? ok[semilla % ok.length]! : null;
}

function SeBuscaTarjeta({ sb, otros }: { sb: SeBusca; otros: number }) {
  const { presupuesto, resto } = partirDetalle(sb.detalle);
  return (
    <a className="pb-sebusca" href={ir("se-buscan")} data-ev="sebusca">
      <span className="pb-sb-t">{ICONOS.megafono}Se busca</span>
      <b>{sb.titulo}{resto ? `: ${resto.charAt(0).toLowerCase()}${resto.slice(1)}` : ""}{presupuesto ? `, ${presupuesto.toLowerCase()}` : ""}</b>
      <span>{otros > 0 ? `Y ${otros} ${otros === 1 ? "pedido" : "pedidos"} más de gente de la zona. ` : ""}<span className="pb-sb-cta">¿Tenés uno? <span className="pb-flecha" aria-hidden="true">→</span></span></span>
    </a>
  );
}

/** En revisión: no hay alquileres, y es lo que más se pide. Decirlo, tomar el pedido y hablarle a quien tiene uno. */
function SinAlquileres() {
  const d = useCarga(() => pedirDemanda(), []);
  const n = d.estado === "listo" ? (d.datos["alquiler-vivienda"]?.personas ?? 0) : 0;
  return (
    <div className="empty pb-sinalq">
      <h3 className="empty-t">Hoy no hay alquileres publicados</h3>
      <p>Dejá dicho qué necesitás y te aviso por WhatsApp cuando entre uno.</p>
      <div className="empty-btns"><a className="btn btn-main" href={ir("busco")} data-ev="pedido" onClick={() => prepararBusqueda({ rubro: "Casa o departamento para alquilar" })}>Avisame cuando haya</a></div>
      <p className="small">{n > 1 ? `Hay ${n} personas buscando alquiler. ` : ""}¿Tenés uno? <a href={ir("publicar", "alquiler")} data-ev="menu:publicar-alquiler">Publicalo</a></p>
    </div>
  );
}

/** En revisión: un solo renglón arriba de los avisos, con lo que más le sirve a esta persona. */
function Renglon({ nuevos, falta }: { nuevos: number; falta: { tipo: string; vendido: boolean; operacion: string } | null }) {
  if (falta) return <p className="pb-renglon"><b>{falta.vendido ? `El del anuncio ya se ${falta.operacion === "alquiler" ? "alquiló" : "vendió"}.` : "El del anuncio ya no está."}</b> Primero van los parecidos.</p>;
  if (nuevos > 0) return <p className="pb-renglon"><b>{nuevos === 1 ? "1 aviso nuevo" : `${nuevos} avisos nuevos`}</b> desde tu última visita ({haceCuanto(new Date(VISITA_ANTERIOR).toISOString()) || "hace un tiempo"}).</p>;
  return PRIMERA_VISITA ? <p className="pb-renglon">{zonaActual() === "rosario" ? "Rosario" : "Chabás y la zona"}, <b>directo con quien publica</b>.</p> : null;
}
/** Hasta cuántos nuevos se le ponen primero a quien vuelve: con más, el orden dejaría de ser al azar. */
const NUEVOS_ARRIBA = 6;

/** Cuántos avisos se muestran de entrada en la versión en prueba (después, «Ver más»). */
const DE_A = 40;

export function InicioB() {
  useTitulo("");
  const lista = useCarga(() => (MEJORAS ? listarTodos({}, 300) : listarAvisos({}, 60)), [], () => { const l = listaDeEntrada(); return l && l.avisos.length >= l.total ? l : null; });
  const pedidos = useCarga(() => seBuscan(), []);
  const [cat, setCat] = useState<Cat>(leerCat);
  const [texto, setTexto] = useState("");
  const [rapido, setRapido] = useState<Rapido>(() => (MEJORAS ? (leerVisita("rapido") as Rapido) : ""));
  const [ordenar, setOrdenar] = useState<Orden>(() => (MEJORAS ? (leerVisita("orden") as Orden) : ""));
  const [cuantos, setCuantos] = useState(() => Math.max(DE_A, Number(leerVisita("cuantos")) || 0));
  const ahora = useMemo(() => Date.now(), []);
  const semilla = useMemo(semillaDeLaVisita, []);
  const usados = useCarga(() => (USADOS_VISIBLE ? listarAvisos({ rubro: "usados" }, 8) : Promise.resolve(null)), []);
  const feria = usados.estado === "listo" && usados.datos && !usados.datos.soloEjemplos ? usados.datos.avisos : null;
  const datos = lista.estado === "listo" ? lista.datos : null;
  const dolar = datos?.dolar ?? 0;
  const reales = datos && !datos.soloEjemplos ? datos.avisos : [];
  const cats = LAS_CATS.map(([id, nombre, ico, ok]) => ({ id, nombre, ico, n: reales.filter(ok).length })).filter((c) => c.id === "todos" || c.n > 0 || (NUEVO && c.id === "alquiler"));
  // En prueba: de más a menos avisos (Todos siempre primero).
  if (MEJORAS) cats.sort((x, y) => (x.id === "todos" ? -1 : y.id === "todos" ? 1 : y.n - x.n));
  if (NUEVO) cats.splice(0, cats.length, ...alquilerCuarto(cats));
  const actual = cats.some((c) => c.id === cat) ? cat : "todos";
  // En revisión: de qué era el anuncio con que entró, y qué se publicó desde la última vez que vino.
  const del = useMemo(() => avisosDeMarca(MARCA_ANUNCIO, reales), [datos]);
  const falto = useCarga(() => (del.falta ? queEra(del.falta).catch(() => null) : Promise.resolve(null)), [del.falta]);
  const falta = falto.estado === "listo" ? falto.datos : null;
  const desdeQueVino = useMemo(() => (VISITA_ANTERIOR ? reales.filter((a) => Date.parse(a.publicadoEn) > VISITA_ANTERIOR).sort((x, y) => y.publicadoEn.localeCompare(x.publicadoEn)).map((a) => a.id) : []), [datos]);
  const mezclados = useMemo(() => {
    const zona = zonaActual(), l = propiosPrimero(mezclar(reales.filter(LAS_CATS.find((c) => c[0] === actual)![3]), semilla, ahora, { nuevosPrimero: MEJORAS }), zona);
    if (!NUEVO) return l;
    const guia = reales.find((a) => a.id === del.ids[0]) ?? falta;
    if (guia) return primeroLosDelAnuncio(l, del.ids, (a) => a.rubro === guia.rubro && a.operacion === guia.operacion && a.tipo === guia.tipo);
    const nuevos = desdeQueVino.slice(0, NUEVOS_ARRIBA);
    return nuevos.length ? propiosPrimero(primeroLosDelAnuncio(l, nuevos, () => false), zona) : l;
  }, [reales, actual, semilla, ahora, del, falta, desdeQueVino]);
  // En prueba: filtros de un toque debajo de las categorías (solo los que cambian algo).
  const rapidos = MEJORAS ? RAPIDOS.filter(([, , ok]) => { const n = mezclados.filter((a) => ok(a, dolar)).length; return n > 0 && n < mezclados.length; }) : [];
  const elegido = rapidos.find((r) => r[0] === rapido);
  const orden = useMemo(() => {
    const l = elegido ? mezclados.filter((a) => elegido[2](a, dolar)) : mezclados;
    if (ordenar === "nuevos") return [...l].sort((x, y) => Date.parse(y.publicadoEn) - Date.parse(x.publicadoEn));
    if (ordenar === "barato" || ordenar === "caro") return porPrecio(l, dolar, ordenar === "barato");
    return l;
  }, [mezclados, elegido, ordenar, dolar]);
  // Qué aviso quedó primero, solo con el orden de siempre (si la persona ordenó o filtró, no dice nada de la rotación).
  useEffect(() => { if (actual === "todos" && !elegido && !ordenar && !MARCA_ANUNCIO) medirPrimero(orden[0]?.id); }, [actual, orden, elegido, ordenar]);
  const elegir = (c: Cat) => {
    setCat(c);
    recordarCategoria(c);
    setRapido("");
    guardarVisita("rapido", "");
    setCuantos(DE_A);
    guardarVisita("cuantos", "");
  };
  const elegirRapido = (r: Rapido) => { setRapido(r); guardarVisita("rapido", r); };
  const elegirOrden = (o: Orden) => { setOrdenar(o); guardarVisita("orden", o); };
  const verMas = () => { const n = cuantos + DE_A; setCuantos(n); guardarVisita("cuantos", String(n)); };
  const buscar = (e: FormEvent) => { e.preventDefault(); medirEvento("buscar"); buscarDesdePortada(texto); };
  const listaPedidos = pedidos.estado === "listo" ? pedidos.datos : [];
  const nombre = cats.find((c) => c.id === actual)?.nombre ?? "Todos";
  const tarjeta = (a: AvisoPublico, i: number) => <TarjetaB key={`${actual}-${a.id}`} i={i} a={a} nuevo={ahora - Date.parse(a.publicadoEn) <= NOVEDAD_MS} />;
  // El aviso del anuncio va primero y grande, solo si la marca nombra uno solo: si no, no se puede asegurar cuál era.
  const elDelAnuncio = NUEVO && del.ids.length === 1 && !elegido && !ordenar ? del.ids[0] : 0;

  let grilla: ReactNode[];
  if (!MEJORAS) {
    // La portada de todos, como está publicada.
    const sb = listaPedidos.length ? listaPedidos[semilla % listaPedidos.length]! : null;
    grilla = orden.map(tarjeta);
    if (sb && orden.length > 4) grilla.splice(4, 0, <SeBuscaTarjeta key="sebusca" sb={sb} otros={listaPedidos.length - 1} />);
    if (feria && actual === "todos" && orden.length > 0) grilla.splice(Math.min(grilla.length, 9), 0, <FeriaFranja key="feria" avisos={feria} />);
  } else {
    // En prueba. Las franjas ocupan todo el ancho; la grilla las acomoda sin dejar huecos (grid-auto-flow: dense),
    // y en el celular (una columna) quedan justo después de la tarjeta n.º «tras».
    const esAuto = actual === "auto" || actual === "camioneta" || actual === "moto" || actual === "vehiculos";
    const esCasa = actual === "casa" || actual === "alquiler" || actual === "terreno";
    const sb = pedidoPara(listaPedidos, actual, semilla);
    const extras: [number, ReactNode][] = [[NUEVO && VISITA_ANTERIOR ? 2 : 4, <VistosFranja key="vistos" todos={reales} />]];
    const puesto = (casas: number, todos: number) => (actual === "todos" ? todos : casas);
    if ((esAuto || esCasa) && orden.length > 6) {
      const opcion = esAuto ? (actual === "moto" ? "Moto" : "Auto o camioneta") : actual === "alquiler" ? "Casa o departamento para alquilar" : actual === "terreno" ? "Terreno" : "Casa o departamento para comprar";
      extras.push([8, <Puerta key="p-avisame" ev="busco" href={ir("busco")} onClick={() => prepararBusqueda({ rubro: opcion })} ico="🔔" t={`¿Buscás ${esAuto ? "uno" : "algo"} en particular?`} d="Decime qué y te aviso por WhatsApp cuando entre." />]);
    }
    if (sb && orden.length > puesto(12, 8)) extras.push([puesto(12, 8), <SeBuscaTarjeta key="sebusca" sb={sb} otros={listaPedidos.length - 1} />]);
    if (feria && actual === "todos") extras.push([12, <FeriaFranja key="feria" avisos={feria} />]);
    if (actual === "todos" && enTemporada() && orden.length > 16 && (!NUEVO || reales.some((a) => a.rubro === "vacaciones"))) extras.push([16, <Puerta key="p-vac" ev="vacaciones" href={ir("vacaciones")} ico="☀️" t="Vacaciones" d="Casas de dueños para el verano, sin inmobiliaria." />]);
    if (NUEVO && actual === "todos" && orden.length > 12) extras.push([12, <Puerta key="p-avisame" ev="busco" href={ir("busco")} ico="🔔" t="¿No está lo que buscás?" d="Decime qué y te aviso por WhatsApp cuando entre." />]);
    if (actual === "todos" && orden.length > (NUEVO && MARCA_ANUNCIO ? 6 : 20)) extras.push([NUEVO && MARCA_ANUNCIO ? 6 : 20, <Puerta key="p-pub" ev="publicar" href={ir("publicar")} ico="＋" t="¿Tenés algo para vender?" d="Publicarlo es gratis y lo ve toda la zona." />]);
    // Una franja necesita al menos 3 avisos después (los que suben a llenar el hueco en la compu, de hasta 4
    // columnas); si no los hay, va al final de la lista.
    const visibles = orden.slice(0, cuantos);
    const lugar = (tras: number) => (visibles.length - tras >= 3 ? tras : visibles.length);
    grilla = [];
    visibles.forEach((a, i) => {
      grilla.push(a.id === elDelAnuncio && i === 0 ? <TarjetaNueva key={`${actual}-${a.id}`} i={0} a={a} nuevo={false} rotulo="El del anuncio" /> : tarjeta(a, i));
      for (const [tras, el] of extras) if (lugar(tras) === i + 1) grilla.push(el);
    });
  }
  const faltan = MEJORAS ? orden.length - Math.min(cuantos, orden.length) : 0;

  return (
    <div className="portada-b">
      <div className="pb-fija">
        <form className="buscador wrap" role="search" onSubmit={buscar}>
          <label className="sr" htmlFor="buscar-home">¿Qué buscás?</label>
          <input id="buscar-home" type="search" maxLength={60} enterKeyHint="search" placeholder={MEJORAS ? "¿Qué buscás? Amarok, Gol, casa en alquiler…" : "¿Qué buscás? Casa, terreno, Hilux…"} autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} />
          <button type="submit" className="btn btn-dark" aria-label="Buscar"><IconoBuscar /><span>Buscar</span></button>
        </form>
      </div>
      <section className="wrap pb-intro">
        {NUEVO ? null : MEJORAS ? <Pista /> : LEMA}
        {/* En revisión: a quien vino por un anuncio el botón le aparece más abajo, entre los avisos. */}
        {!(NUEVO && MARCA_ANUNCIO) && <a className="btn btn-main pb-publicar" href={ir("publicar")} data-ev="publicar:portada"><IconoMas />Publicar gratis</a>}
      </section>
      <nav className="pb-cats" aria-label="Categorías">
        {cats.map((c) => (
          <button key={c.id} type="button" className={`pb-cat${c.id === actual ? " activa" : ""}${MEJORAS ? " con-n" : ""}`} aria-pressed={c.id === actual} data-ev={`cat:${c.id}`} onClick={() => elegir(c.id)}>
            <span className="pb-cat-ico">{ICONOS[c.ico]}</span>{c.nombre}{MEJORAS && c.id !== "todos" && c.n > 0 && <small className="pb-cat-n" aria-label={`${c.n} avisos`}>{c.n}</small>}
          </button>
        ))}
        {enTemporada() && <a className={`pb-cat pb-cat-vac${MEJORAS ? " con-n" : ""}`} href={ir("vacaciones")} data-ev="cat:vacaciones"><span className="pb-cat-ico">{ICONOS.sol}</span>Vacaciones</a>}
      </nav>
      {(NUEVO ? !(MARCA_ANUNCIO && actual === "todos") && (rapidos.length > 0 || orden.length > 4) : rapidos.length > 0) && (
        <nav className="pb-rapidos" aria-label="Filtrar">
          {NUEVO && orden.length > 1 && <ElegirOrden valor={ordenar} elegir={elegirOrden} />}
          {rapidos.map(([id, t]) => (
            <button key={id} type="button" className={id === rapido ? "activa" : undefined} aria-pressed={id === rapido} onClick={() => elegirRapido(id === rapido ? "" : id)}>{t}{NUEVO && id === rapido && ` · ${orden.length}`}</button>
          ))}
        </nav>
      )}
      <section className="wrap" aria-labelledby="pb-titulo">
        <div className={MEJORAS ? "pb-res pb-res-mas" : "pb-res"}>
          {MEJORAS ? (
            <>
              <div><h2 id="pb-titulo">{actual === "todos" ? "En la vidriera" : nombre}</h2>{datos && !datos.soloEjemplos && <span>{orden.length === 1 ? "1 aviso" : `${orden.length} avisos`}</span>}</div>
              {!NUEVO && orden.length > 1 && <ElegirOrden valor={ordenar} elegir={elegirOrden} />}
            </>
          ) : <><h2 id="pb-titulo">{actual === "todos" ? "En la vidriera" : nombre}</h2>{datos && !datos.soloEjemplos && <span>{orden.length === 1 ? "1 aviso" : `${orden.length} avisos`}</span>}</>}
        </div>
        {NUEVO && datos && !datos.soloEjemplos && actual === "todos" && !elegido && !elDelAnuncio && <Renglon nuevos={desdeQueVino.length} falta={falta} />}
        {datos && zonaActual() === "rosario" && (datos.deRosario ?? 0) < MINIMO_ROSARIO && <PocosDeRosario />}
        {lista.estado === "cargando" ? <Cargando /> : MEJORAS && lista.estado === "error" ? <Reintentar mensaje="No se pudieron cargar los avisos. Revisá la conexión." reintentar={lista.reintentar} /> : NUEVO && actual === "alquiler" && orden.length === 0 ? <SinAlquileres /> : orden.length === 0 ? <Vacio texto="Todavía no hay avisos." /> : <div className={MEJORAS ? "pb-grid pb-lista" : "pb-grid"}>{grilla}</div>}
        {faltan > 0 && <p className="pb-mas"><button type="button" className="btn btn-line" onClick={verMas}>Ver {Math.min(faltan, DE_A)} avisos más</button></p>}
        {datos && datos.total > reales.length && faltan === 0 && <p className="pb-mas"><a className="btn btn-line" href={ir("buscar")}>Ver los {datos.total} avisos</a></p>}
        {/* Aparece recién con los avisos: si no, salta cuando llegan. */}
        {(!MEJORAS || lista.estado !== "cargando") && <a className="pb-pedido" href={ir("busco")} data-ev="pedido"><b>¿No encontrás lo que buscás?</b><span>Dejá tu pedido y te aviso cuando aparezca <span className="pb-flecha" aria-hidden="true">→</span></span></a>}
      </section>
    </div>
  );
}
