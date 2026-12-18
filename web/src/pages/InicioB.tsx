// Portada B ("como en el video"): buscador siempre a mano, categorías que se tocan, avisos de a dos por fila
// con foto, operación, precio, dato clave y pueblo, en un orden al azar para cada visita (las novedades con más chance).
// En prueba: solo la ve quien entró con ?portadab=1 (ver pruebas.ts).
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { alternarFavorito, useActividad } from "../actividad.ts";
import { useContacto } from "../contacto.ts";
import { DOLAR_VISTA_PREVIA, enPesos } from "../../../shared/filtrar.ts";
import { prepararBusqueda } from "./Busco.tsx";
import { FeriaFranja } from "./Feria.tsx";
import { MEJORAS, USADOS_VISIBLE } from "../pruebas.ts";
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { NOVEDAD_MS, mezclar } from "../../../shared/rotacion.ts";
import { slug } from "../../../shared/texto.ts";
import { datosVisibles, enTemporada } from "../../../shared/vacaciones.ts";
import { listarAvisos, seBuscan } from "../api.ts";
import { IconoBuscar, IconoMas } from "../components/Iconos.tsx";
import { posicionFoco } from "../components/form/Encuadre.tsx";
import { partirDetalle } from "../components/SeBuscan.tsx";
import { Cargando, Vacio } from "../components/Tarjeta.tsx";
import { fotoSegura, precioTexto, sufijo } from "../formato.ts";
import { useCarga, useTitulo } from "../hooks.ts";
import { ir } from "../router.ts";
import { buscarDesdePortada } from "./Listado.tsx";
import { medirEvento, medirPrimero } from "../medir.ts";

const p = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const ICONOS = {
  todos: <svg {...p}><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></svg>,
  casa: <svg {...p}><path d="M3.5 11 12 4l8.5 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></svg>,
  llave: <svg {...p}><circle cx="8" cy="15" r="4" /><path d="m11 12 8-8M16 7l2 2M14 9l2 2" /></svg>,
  terreno: <svg {...p}><path d="M3 19h18" /><path d="M5 19v-7M9.5 19v-7M14.5 19v-7M19 19v-7" /><path d="M5 14h14M5 16.5h14" /><path d="M12 12V5l4 2-4 2" /></svg>,
  auto: <svg {...p}><path d="M4 16v-3.5l2-4.5h12l2 4.5V16" /><path d="M3 16h18v2H3z" /><circle cx="7.5" cy="16.5" r="1.8" /><circle cx="16.5" cy="16.5" r="1.8" /><path d="M6.5 12h11" /></svg>,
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
const CATS_MEJORAS: typeof CATS = [
  CATS[0]!,
  ["auto", "Autos", "auto", (a) => a.rubro === "vehiculos" && slug(a.tipo) === "auto"],
  ["camioneta", "Camionetas", "auto", (a) => a.rubro === "vehiculos" && slug(a.tipo) === "camioneta-o-utilitario"],
  CATS[5]!, CATS[1]!, CATS[2]!, CATS[3]!,
];
const LAS_CATS = MEJORAS ? CATS_MEJORAS : CATS;

/** "hoy", "ayer", "hace 5 días" (hasta 2 meses; después no se muestra). */
export const haceCuanto = (iso: string, ahora = Date.now()): string => {
  const d = Math.floor((ahora - Date.parse(iso)) / 864e5);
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
  } catch { return 1 + Math.floor(Math.random() * 2 ** 31); }
};
const leerCat = (): Cat => { try { return (sessionStorage.getItem(GUARDADA) as Cat) || "todos"; } catch { return "todos"; } };

export function TarjetaB({ a, nuevo, i }: { a: AvisoPublico; nuevo: boolean; i: number }) {
  const foto = fotoSegura(a.fotos[0] ?? "");
  const suf = sufijo(a).replace(/^por /, "/");
  const alquila = a.rubro === "vacaciones" || a.operacion === "alquiler";
  const bajo = a.precioAnterior !== null && a.precio !== null && a.precio < a.precioAnterior;
  const clave = datoClave(a);
  const contenido = (
    <>
      <div className="pb-ph">
        {foto ? <img src={foto} alt="" width={640} height={420} loading="lazy" decoding="async" style={{ objectPosition: posicionFoco(a.foco) }} /> : <div className="sin-foto">Sin foto</div>}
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
        <p className="pb-lugar">{ICONOS.pin}{a.pueblo}</p>
        {MEJORAS && <Extras a={a} />}
      </div>
    </>
  );
  if (!MEJORAS) return <a className="pb-card" href={ir("aviso", a.id)} style={{ animationDelay: `${Math.min(i, 9) * 70}ms` }}>{contenido}</a>;
  // En prueba (como Argenprop/Zonaprop): favorito y WhatsApp en la misma tarjeta, sin tener que abrir el aviso.
  return (
    <div className="pb-card pb-card-mas" style={{ animationDelay: `${Math.min(i, 9) * 70}ms` }}>
      <a className="pb-card-link" href={ir("aviso", a.id)}>{contenido}</a>
      <Corazon id={a.id} />
      {!a.ejemplo && <ConsultarTarjeta a={a} />}
    </div>
  );
}

function Corazon({ id }: { id: number }) {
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
  return (
    <button type="button" className="pb-wa" onClick={() => void c.pedir()} disabled={c.estado === "pidiendo"} data-ev="menu:wa-tarjeta">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Z" /></svg>
      {c.estado === "pidiendo" ? "Abriendo…" : "WhatsApp"}
    </button>
  );
}

/** En prueba: siempre los mismos datos en el mismo lugar (año · km en vehículos; dormitorios · m² en casas). */
export function datosFijos(a: AvisoPublico): string {
  if (a.rubro === "vehiculos" || a.rubro === "agro") {
    const [anio, km] = datoClave(a).split(" · ");
    const pareceAnio = anio && /^\d{4}$/.test(anio);
    return `${pareceAnio ? anio : "Año s/d"} · ${pareceAnio ? (km ?? "km s/d") : (anio ?? "km s/d")}`;
  }
  return datoClave(a) || (a.rubro === "inmuebles" ? "Medidas s/d" : "");
}

/** En prueba: más motivos para abrir la tarjeta (financia, permuta, hace cuánto se publicó). */
function Extras({ a }: { a: AvisoPublico }) {
  const cuando = haceCuanto(a.publicadoEn);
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
/** Filtros de un toque (en prueba). */
const RAPIDOS: [Exclude<Rapido, "">, string, (a: AvisoPublico) => boolean][] = [
  ["10m", "Hasta $10 M", (a) => { const p = enPesos(a, DOLAR_VISTA_PREVIA); return p !== null && p <= 10_000_000; }],
  ["20m", "Hasta $20 M", (a) => { const p = enPesos(a, DOLAR_VISTA_PREVIA); return p !== null && p <= 20_000_000; }],
  ["financia", "Financia", (a) => a.financia],
  ["permuta", "Permuta", (a) => a.permuta],
  ["semana", "Nuevos esta semana", (a) => Date.now() - Date.parse(a.publicadoEn) <= 7 * 864e5],
];
type Orden = "" | "nuevos" | "barato" | "caro";

/** En prueba: «Vistos recientemente», para retomar lo que estaba mirando (guardado en el celular). */
function VistosFranja({ todos }: { todos: AvisoPublico[] }) {
  const ids = useActividad("vistos");
  const porId = new Map(todos.map((a) => [a.id, a]));
  const vistos = ids.map((id) => porId.get(id)).filter(Boolean).slice(0, 10) as AvisoPublico[];
  if (vistos.length < 2) return null;
  return (
    <section className="wrap pb-vistos" aria-label="Vistos recientemente">
      <h2>Vistos recientemente</h2>
      <div className="pb-feria-tira">
        {vistos.map((x) => {
          const f = fotoSegura(x.fotos[0] ?? "");
          return (
            <a key={x.id} className="pb-feria-item" href={ir("aviso", x.id)}>
              {f ? <img src={f} alt="" width={120} height={120} loading="lazy" decoding="async" /> : <span className="sin-foto" />}
              <b>{precioTexto(x)}</b>
              <span>{x.titulo}</span>
            </a>
          );
        })}
      </div>
    </section>
  );
}

/** Una «puerta» en la grilla: lleva a una parte del sitio que mucha gente no sabe que existe. */
function Puerta({ href, ico, t, d, onClick }: { href: string; ico: string; t: string; d: string; onClick?: () => void }) {
  return (
    <a className="pb-puerta" href={href} onClick={onClick} data-ev={`menu:${href.replace(/^#/, "").slice(0, 20)}`}>
      <span className="pb-puerta-ico" aria-hidden="true">{ico}</span>
      <span><b>{t}</b><small>{d}</small></span>
      <span className="pb-flecha" aria-hidden="true">→</span>
    </a>
  );
}

/** Para quien entra por primera vez: cómo se usa, en una línea, y se puede cerrar. */
function Pista() {
  const [ver, setVer] = useState(() => { try { return !localStorage.getItem("vidriera-pista"); } catch { return false; } });
  if (!ver) return null;
  const cerrar = () => { setVer(false); try { localStorage.setItem("vidriera-pista", "1"); } catch { /* sin almacenamiento */ } };
  return (
    <p className="pb-pista">
      <span>👆 Tocá un aviso para ver todas las fotos y escribirle <b>directo al dueño por WhatsApp</b>.</span>
      <button type="button" aria-label="Entendido" onClick={cerrar}>Entendido</button>
    </p>
  );
}

export function InicioB() {
  useTitulo("");
  const lista = useCarga(() => listarAvisos({}, 60), []);
  const pedidos = useCarga(() => seBuscan(), []);
  const [cat, setCat] = useState<Cat>(leerCat);
  const [texto, setTexto] = useState("");
  const [rapido, setRapido] = useState<Rapido>("");
  const [ordenar, setOrdenar] = useState<Orden>("");
  const ahora = useMemo(() => Date.now(), []);
  const semilla = useMemo(semillaDeLaVisita, []);
  const usados = useCarga(() => (USADOS_VISIBLE ? listarAvisos({ rubro: "usados" }, 8) : Promise.resolve(null)), []);
  const feria = usados.estado === "listo" && usados.datos && !usados.datos.soloEjemplos ? usados.datos.avisos : null;
  const datos = lista.estado === "listo" ? lista.datos : null;
  const reales = datos && !datos.soloEjemplos ? datos.avisos : [];
  const cats = LAS_CATS.map(([id, nombre, ico, ok]) => ({ id, nombre, ico, n: reales.filter(ok).length })).filter((c) => c.id === "todos" || c.n > 0);
  // En prueba: de más a menos avisos (Todos siempre primero).
  if (MEJORAS) cats.sort((x, y) => (x.id === "todos" ? -1 : y.id === "todos" ? 1 : y.n - x.n));
  const actual = cats.some((c) => c.id === cat) ? cat : "todos";
  const mezclados = useMemo(() => mezclar(reales.filter(LAS_CATS.find((c) => c[0] === actual)![3]), semilla, ahora, { nuevosPrimero: MEJORAS }), [reales, actual, semilla, ahora]);
  // En prueba: filtros de un toque debajo de las categorías (solo los que cambian algo).
  const rapidos = MEJORAS ? RAPIDOS.filter(([, , ok]) => { const n = mezclados.filter(ok).length; return n > 0 && n < mezclados.length; }) : [];
  const elegido = rapidos.find((r) => r[0] === rapido);
  const orden = useMemo(() => {
    const l = elegido ? mezclados.filter(elegido[2]) : mezclados;
    const pesos = (x: AvisoPublico) => enPesos(x, DOLAR_VISTA_PREVIA);
    if (ordenar === "nuevos") return [...l].sort((x, y) => Date.parse(y.publicadoEn) - Date.parse(x.publicadoEn));
    if (ordenar === "barato") return [...l].sort((x, y) => (pesos(x) ?? Infinity) - (pesos(y) ?? Infinity));
    if (ordenar === "caro") return [...l].sort((x, y) => (pesos(y) ?? -Infinity) - (pesos(x) ?? -Infinity));
    return l;
  }, [mezclados, elegido, ordenar]);
  useEffect(() => { if (actual === "todos") medirPrimero(orden[0]?.id); }, [actual, orden]);
  const elegir = (c: Cat) => { setCat(c); setRapido(""); try { sessionStorage.setItem(GUARDADA, c); } catch { /* sin almacenamiento */ } };
  const buscar = (e: FormEvent) => { e.preventDefault(); medirEvento("buscar"); buscarDesdePortada(texto); };
  const sb = pedidos.estado === "listo" && pedidos.datos.length ? pedidos.datos[semilla % pedidos.datos.length] : null;
  const nombre = cats.find((c) => c.id === actual)?.nombre ?? "Todos";

  const tarjetas = orden.map((a, i) => <TarjetaB key={`${actual}-${a.id}`} i={i} a={a} nuevo={ahora - Date.parse(a.publicadoEn) <= NOVEDAD_MS} />);
  if (sb && orden.length > 4) {
    const { presupuesto, resto } = partirDetalle(sb.detalle);
    const otros = pedidos.estado === "listo" ? pedidos.datos.length - 1 : 0;
    tarjetas.splice(4, 0, (
      <a key="sebusca" className="pb-sebusca" href={ir("se-buscan")} data-ev="sebusca">
        <span className="pb-sb-t">{ICONOS.megafono}Se busca</span>
        <b>{sb.titulo}{resto ? `: ${resto.charAt(0).toLowerCase()}${resto.slice(1)}` : ""}{presupuesto ? `, ${presupuesto.toLowerCase()}` : ""}</b>
        <span>{otros > 0 ? `Y ${otros} ${otros === 1 ? "pedido" : "pedidos"} más de gente de la zona. ` : ""}<span className="pb-sb-cta">¿Tenés uno? <span className="pb-flecha" aria-hidden="true">→</span></span></span>
      </a>
    ));
  }

  // En prueba: «puertas» dentro de la grilla que llevan a lugares que la gente no sabe que existen.
  if (MEJORAS) {
    // Las franjas ocupan todo el ancho: se meten después de un número par de tarjetas para no dejar huecos.
    const trasTarjetas = (n: number) => {
      let vistas = 0;
      for (let i = 0; i < tarjetas.length; i++) {
        if (String(tarjetas[i]!.key).startsWith(`${actual}-`)) vistas++;
        if (vistas === n) return i + 1;
      }
      return tarjetas.length;
    };
    const esAuto = actual === "auto" || actual === "camioneta" || actual === "moto" || actual === "vehiculos";
    const esCasa = actual === "casa" || actual === "alquiler" || actual === "terreno";
    if ((esAuto || esCasa) && orden.length > 6) {
      const opcion = esAuto ? (actual === "moto" ? "Moto" : "Auto o camioneta") : actual === "alquiler" ? "Casa o departamento para alquilar" : actual === "terreno" ? "Terreno" : "Casa o departamento para comprar";
      tarjetas.splice(trasTarjetas(6), 0, <Puerta key="p-avisame" href={ir("busco")} onClick={() => prepararBusqueda({ rubro: opcion })} ico="🔔" t={`¿Buscás ${esAuto ? "uno" : "algo"} en particular?`} d="Decime qué y te aviso por WhatsApp cuando entre." />);
    }
    if (actual === "todos" && enTemporada() && orden.length > 12) tarjetas.splice(trasTarjetas(12), 0, <Puerta key="p-vac" href={ir("vacaciones")} ico="☀️" t="Vacaciones" d="Casas de dueños para el verano, sin inmobiliaria." />);
    if (actual === "todos" && orden.length > 16) tarjetas.splice(trasTarjetas(16), 0, <Puerta key="p-pub" href={ir("publicar")} ico="＋" t="¿Tenés algo para vender?" d="Publicarlo es gratis y lo ve toda la zona." />);
  }

  // Feria de usados (en prueba): una franja después de los primeros avisos, solo en «Todos».
  if (feria && actual === "todos" && orden.length > 0) tarjetas.splice(Math.min(tarjetas.length, 9), 0, <FeriaFranja key="feria" avisos={feria} />);

  return (
    <div className="portada-b">
      <div className="pb-fija">
        <form className="buscador wrap" role="search" onSubmit={buscar}>
          <label className="sr" htmlFor="buscar-home">¿Qué buscás?</label>
          <input id="buscar-home" type="search" maxLength={60} enterKeyHint="search" placeholder={MEJORAS ? "¿Qué buscás? Amarok, Gol, casa en alquiler…" : "¿Qué buscás? Casa, terreno, Hilux…"} autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} />
          <button type="submit" className="btn btn-dark"><IconoBuscar /><span>Buscar</span></button>
        </form>
      </div>
      <section className="wrap pb-intro">
        <p className="pb-lema">Casas, autos y más de <em>Chabás y la zona</em>, directo con el dueño.</p>
        <a className="btn btn-main pb-publicar" href={ir("publicar")} data-ev="publicar:portada"><IconoMas />Publicar gratis</a>
        {MEJORAS && <Pista />}
      </section>
      <nav className="pb-cats" aria-label="Categorías">
        {cats.map((c) => (
          <button key={c.id} type="button" className={c.id === actual ? "pb-cat activa" : "pb-cat"} aria-pressed={c.id === actual} data-ev={`cat:${c.id}`} onClick={() => elegir(c.id)}>
            <span className="pb-cat-ico">{ICONOS[c.ico]}</span>{c.nombre}{MEJORAS && c.id !== "todos" && <small className="pb-cat-n">{c.n}</small>}
          </button>
        ))}
        {enTemporada() && <a className="pb-cat pb-cat-vac" href={ir("vacaciones")} data-ev="cat:vacaciones"><span className="pb-cat-ico">{ICONOS.sol}</span>Vacaciones</a>}
      </nav>
      {rapidos.length > 0 && (
        <nav className="pb-rapidos" aria-label="Filtrar">
          {rapidos.map(([id, t]) => (
            <button key={id} type="button" className={id === rapido ? "activa" : undefined} aria-pressed={id === rapido} onClick={() => setRapido(id === rapido ? "" : id)}>{t}</button>
          ))}
        </nav>
      )}
      {MEJORAS && <VistosFranja todos={reales} />}
      <section className="wrap" aria-labelledby="pb-titulo">
        <div className="pb-res"><h2 id="pb-titulo">{actual === "todos" ? "En la vidriera" : nombre}</h2>{datos && !datos.soloEjemplos && <span>{orden.length === 1 ? "1 aviso" : `${orden.length} avisos`}</span>}</div>
        {MEJORAS && orden.length > 1 && (
          <label className="pb-ordenar">Ordenar:
            <select value={ordenar} onChange={(e) => setOrdenar(e.target.value as Orden)}>
              <option value="">Destacados</option>
              <option value="nuevos">Más nuevos</option>
              <option value="barato">Menor precio</option>
              <option value="caro">Mayor precio</option>
            </select>
          </label>
        )}
        {lista.estado === "cargando" ? <Cargando /> : orden.length === 0 ? <Vacio texto="Todavía no hay avisos." /> : <div className={MEJORAS ? "pb-grid pb-lista" : "pb-grid"}>{tarjetas}</div>}
        {datos && datos.total > reales.length && <p className="pb-mas"><a className="btn btn-line" href={ir("buscar")}>Ver los {datos.total} avisos</a></p>}
        <a className="pb-pedido" href={ir("busco")} data-ev="pedido"><b>¿No encontrás lo que buscás?</b><span>Dejá tu pedido y te aviso cuando aparezca <span className="pb-flecha" aria-hidden="true">→</span></span></a>
      </section>
    </div>
  );
}
