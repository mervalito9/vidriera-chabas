import { MAPA_ACTIVO } from "../mapa/activo.ts";
import { MapaListado } from "../mapa/MapaListado.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { ATAJOS, OTRO_PUEBLO, POR_PAGINA, PUEBLOS, RUBROS, lugarDe } from "../../../shared/config.ts";
import { fmtNum, plural, slug } from "../../../shared/texto.ts";
import type { Filtros, ListaAvisos, RubroId } from "../../../shared/tipos.ts";
import { listarAvisos, listarTodos } from "../api.ts";
import { PUEBLOS_ROSARIO } from "../../../shared/zonas.ts";
import { zonaActual } from "../zona.ts";
import { FICHA_NUEVA } from "../pruebas.ts";
import { NOVEDAD_MS } from "../../../shared/rotacion.ts";
import { TarjetaB } from "./InicioB.tsx";
import { esLinkAca, useAtrasCierra } from "../atras.ts";
import { Reintentar } from "../components/Reintentar.tsx";
import { medirBusqueda } from "../medir.ts";
import { OPCIONES, prepararBusqueda } from "./Busco.tsx";
import { Cargando, Tarjeta, Vacio } from "../components/Tarjeta.tsx";
import { useCarga, useTitulo } from "../hooks.ts";
import { ir } from "../router.ts";

const VACIOS: Filtros = { rubro: "", pueblo: "", q: "", tipo: "", op: "", max: "", moneda: "USD", permuta: false, financia: false, orden: "" };
const PESTANAS = [["buscar", "Todo"], ["inmuebles", "Inmuebles"], ["vehiculos", "Vehículos"], ["vacaciones", "Vacaciones"], ["agro", "Maquinaria"]] as const;

/** El pueblo elegido se mantiene al pasar de un rubro a otro (Inmuebles → Vehículos) mientras la página esté abierta. */
let puebloRecordado = "";
/** Si la última vez eligió ver el mapa, se mantiene al volver. */
let vistaRecordada: "lista" | "mapa" = "lista";
let textoInicial = "";
/** La usa el buscador de la portada: abre el listado con ese texto ya escrito. */
export function buscarDesdePortada(q: string): void {
  textoInicial = q.trim().slice(0, 60);
  window.location.hash = "#buscar";
}
const OPCIONES_PUEBLO: readonly (readonly [string, string])[] = [["", "Todos"], ...PUEBLOS.map((p) => [p, p] as const), [OTRO_PUEBLO, "Otro"]];
/** Los pueblos para filtrar, según de dónde es quien mira. */
const opcionesPueblo = () => (zonaActual() === "rosario" ? [["", "Todos"] as const, ...PUEBLOS_ROSARIO.map((p) => [p, p] as const)] : OPCIONES_PUEBLO);
const puebloValido = (p: string): string => (opcionesPueblo().some(([v]) => v === p) ? p : "");

/** Para links que prometen «todos los de la zona». */
export const olvidarPueblo = (): void => { puebloRecordado = ""; };

// Lo que se estaba viendo en cada pantalla del historial (ver el número en router.ts).
interface EnPantalla { f: Filtros; limite: number }
const clavePantalla = (): string => {
  const n = (window.history.state as { pantalla?: number } | null)?.pantalla;
  return n ? `vidriera-listado-${n}` : "";
};
function leerPantalla(): EnPantalla | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(clavePantalla()) ?? "null") as (EnPantalla & { h: string }) | null;
    return x && x.h === window.location.hash ? { f: x.f, limite: x.limite } : null;
  } catch { return null; }
}
function guardarPantalla(x: EnPantalla): void {
  const k = clavePantalla();
  if (k) try { sessionStorage.setItem(k, JSON.stringify({ ...x, h: window.location.hash })); } catch { /* sin almacenamiento */ }
}

/** Convierte un atajo ("alquiler", "moto", "galpon-o-local") en filtros. */
function aplicarAtajo(rubro: RubroId | "", atajo: string): Filtros {
  const f: Filtros = { ...VACIOS, rubro };
  if (atajo === "alquiler" || atajo === "venta") return { ...f, op: atajo };
  const tipos = rubro ? RUBROS[rubro].tipos : Object.values(RUBROS).flatMap((r) => r.tipos);
  const tipo = tipos.find((t) => slug(t) === atajo);
  return tipo ? { ...f, tipo } : f;
}

export function Listado({ rubro, atajo, pueblo }: { rubro: RubroId | ""; atajo: string; pueblo?: string }) {
  const R = rubro ? RUBROS[rubro] : null;
  if (pueblo !== undefined) puebloRecordado = pueblo;
  // Al volver de un aviso (o recargar), quedan la búsqueda, los filtros y cuántos se veían.
  const [guardado] = useState(() => (textoInicial ? null : leerPantalla()));
  const [f, setF] = useState<Filtros>(() => {
    const q = textoInicial;
    textoInicial = "";
    if (guardado) return { ...guardado.f, pueblo: puebloValido(guardado.f.pueblo) };
    return { ...aplicarAtajo(rubro, atajo), pueblo: puebloValido(puebloRecordado), q };
  });
  const lugar = !f.pueblo && zonaActual() === "rosario" ? "Rosario" : lugarDe(f.pueblo);

  const [qEscrito, setQEscrito] = useState(f.q);
  const [limite, setLimite] = useState(guardado?.limite ?? POR_PAGINA);
  useEffect(() => guardarPantalla({ f, limite }), [f, limite]);
  // Lista o mapa (el mapa está en prueba: ver mapa/activo.ts). Solo tiene sentido para inmuebles.
  const conMapa = MAPA_ACTIVO && (rubro === "" || rubro === "inmuebles");
  const [enMapa, setEnMapa] = useState(() => conMapa && vistaRecordada === "mapa");
  const verEnMapa = (si: boolean) => { vistaRecordada = si ? "mapa" : "lista"; setEnMapa(si); };
  const hoja = useRef<HTMLDialogElement>(null);
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const abrirHoja = () => { hoja.current?.showModal(); setHojaAbierta(true); };
  useAtrasCierra(hojaAbierta, () => hoja.current?.close());

  // Si cambia la ruta (otro rubro u otro atajo), se reinician los filtros.
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    const antes = leerPantalla();
    const nuevo = aplicarAtajo(rubro, atajo);
    setF((v) => antes?.f ?? { ...nuevo, pueblo: v.pueblo });
    setQEscrito(antes?.f.q ?? "");
    setLimite(antes?.limite ?? POR_PAGINA);
  }, [rubro, atajo]);
  // La búsqueda por palabra espera a que termines de escribir.
  useEffect(() => {
    const t = window.setTimeout(() => setF((v) => ({ ...v, q: qEscrito })), 250);
    return () => window.clearTimeout(t);
  }, [qEscrito]);

  // En el mapa van todos los que coinciden (hasta 200), no de a una página.
  const lista = useCarga(() => (enMapa ? listarTodos(f, 200) : limite > 60 ? listarTodos(f, limite) : listarAvisos(f, limite)), [JSON.stringify(f), limite, enMapa]);
  // Mientras carga, se sigue mostrando el último resultado (sin parpadeos al tocar "Ver más").
  const ultimo = useRef<ListaAvisos | null>(null);
  if (lista.estado === "listo") ultimo.current = lista.datos;
  useEffect(() => { if (lista.estado === "listo" && f.q) medirBusqueda(f.q, lista.datos.total); }, [lista.estado, f.q]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = lista.estado === "listo" ? lista.datos : lista.estado === "cargando" ? ultimo.current : null;
  const cambiar = <K extends keyof Filtros>(k: K, v: Filtros[K]) => {
    if (k === "pueblo") puebloRecordado = String(v);
    setF((x) => ({ ...x, [k]: v }));
    setLimite(POR_PAGINA);
  };
  const tipos = R ? R.tipos : Object.values(RUBROS).flatMap((r) => r.tipos);
  const atajos = ATAJOS[rubro || "todo"];
  const atajoActivo = f.op && !f.tipo ? f.op : f.tipo ? slug(f.tipo) : "";
  const hayFiltros = useMemo(() => !!(f.q || f.tipo || f.op || f.max || f.permuta || f.financia || f.pueblo), [f]);
  const etiquetaAtajo = atajos.find(([k]) => k === atajoActivo)?.[1];
  const titulo = atajoActivo === "venta" ? `Inmuebles en venta en ${lugar}` : etiquetaAtajo ? `${etiquetaAtajo} en ${lugar}` : R ? `${R.nombre} en ${lugar}` : f.pueblo ? `Avisos de ${lugar}` : "Todos los avisos de Chabás y la zona";
  useTitulo(titulo);
  useEffect(() => {
    const opcion =
      rubro === "vacaciones" ? OPCIONES[8]
      : rubro === "agro" ? OPCIONES[6]
      : f.tipo === "Terreno" ? OPCIONES[2]
      : f.tipo === "Galpón o local" ? OPCIONES[3]
      : rubro === "inmuebles" || ["Casa", "Departamento"].includes(f.tipo) ? (f.op === "alquiler" ? OPCIONES[1] : OPCIONES[0])
      : f.tipo === "Moto" ? OPCIONES[5]
      : rubro === "vehiculos" ? OPCIONES[4] : "";
    const que = [etiquetaAtajo ?? f.tipo, f.pueblo && f.pueblo !== OTRO_PUEBLO ? `en ${f.pueblo}` : "", f.q].filter(Boolean).join(" ").trim();
    prepararBusqueda({ rubro: opcion ?? "", que, presupuesto: f.max ? `hasta ${f.moneda === "ARS" ? "$" : "USD"} ${fmtNum(Number(f.max))}` : "" });
  }, [rubro, f, etiquetaAtajo]);
  const limpiar = () => { puebloRecordado = ""; setF({ ...VACIOS, rubro }); setQEscrito(""); setLimite(POR_PAGINA); };
  // Lo que está filtrando ahora, a la vista y con × para sacarlo (los atajos ya se ven marcados en su fila).
  const delAtajo = atajoActivo === "venta" || atajoActivo === "alquiler" ? "op" : atajoActivo ? "tipo" : "";
  const activos: [string, () => void][] = [
    ...(f.tipo && delAtajo !== "tipo" ? [[f.tipo, () => cambiar("tipo", "")] as [string, () => void]] : []),
    ...(f.op && delAtajo !== "op" ? [[f.op === "venta" ? "En venta" : "En alquiler", () => cambiar("op", "")] as [string, () => void]] : []),
    ...(f.max ? [[`Hasta ${f.moneda === "ARS" ? "$" : "USD"} ${fmtNum(Number(f.max))}`, () => cambiar("max", "")] as [string, () => void]] : []),
    ...(f.permuta ? [["Acepta permuta", () => cambiar("permuta", false)] as [string, () => void]] : []),
    ...(f.financia ? [["Financia", () => cambiar("financia", false)] as [string, () => void]] : []),
    ...(f.orden ? [[f.orden === "barato" ? "Más baratos primero" : "Más caros primero", () => cambiar("orden", "")] as [string, () => void]] : []),
    ...(f.q ? [[`“${f.q}”`, () => { setQEscrito(""); cambiar("q", ""); }] as [string, () => void]] : []),
  ];

  return (
    <div className="wrap">
      <div className="page-h compacto">
        <h1>{titulo}</h1>
      </div>

      {/* Arriba, solo lo esencial: buscar, un botón de filtros y una fila de atajos. Lo demás va en la hoja de filtros. */}
      <form className="busca-fila" role="search" aria-label="Buscar en estos avisos" onSubmit={(e) => e.preventDefault()}>
        <label className="busca-caja">
          <span className="sr">Buscar por palabra</span>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.6-4.6" /></svg>
          <input type="search" id="q" maxLength={60} placeholder="Buscar: patio, 4x4, pala…" autoComplete="off" value={qEscrito} onChange={(e) => setQEscrito(e.target.value)} />
        </label>
        <button type="button" className="btn-filtros" aria-haspopup="dialog" onClick={abrirHoja}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
          Filtros{activos.length + (f.pueblo ? 1 : 0) > 0 && <span className="btn-filtros-n">{activos.length + (f.pueblo ? 1 : 0)}</span>}
        </button>
      </form>

      <div className="atajos fila" role="group" aria-label="Atajos">
        <button type="button" className="atajo atajo-pueblo" aria-pressed={!!f.pueblo} aria-haspopup="dialog" onClick={abrirHoja}>
          📍 {f.pueblo ? (f.pueblo === OTRO_PUEBLO ? "Otros pueblos" : f.pueblo) : "Todos los pueblos"} <span aria-hidden="true">▾</span>
        </button>
        {atajos.map(([k, t]) => (
          <button key={k} type="button" className="atajo" aria-pressed={atajoActivo === k}
            onClick={() => { setLimite(POR_PAGINA); setF((x) => ({ ...(atajoActivo === k ? { ...VACIOS, rubro } : aplicarAtajo(rubro, k)), pueblo: x.pueblo })); setQEscrito(""); }}>
            {t}
          </button>
        ))}
      </div>

      {activos.length > 0 && (
        <div className="activos" role="group" aria-label="Filtros aplicados">
          {activos.map(([t, quitar]) => (
            <button key={t} type="button" className="activo" onClick={quitar} aria-label={`Quitar filtro: ${t}`}>{t}<span aria-hidden="true">×</span></button>
          ))}
          {activos.length > 1 && <button type="button" className="linkbtn" onClick={limpiar}>Borrar todo</button>}
        </div>
      )}

      <dialog ref={hoja} className="hoja-filtros" aria-labelledby="hf-t" onClose={() => setHojaAbierta(false)} onClick={(e) => { if (e.target === hoja.current || esLinkAca(e)) hoja.current?.close(); }}>
        <div className="hf-in" tabIndex={-1} autoFocus>
          <div className="hf-cab">
            <h2 id="hf-t">Filtros</h2>
            <button type="button" className="menu-x" aria-label="Cerrar los filtros" onClick={() => hoja.current?.close()}>×</button>
          </div>
          <fieldset>
            <legend className="lbl">Pueblo</legend>
            <div className="hf-chips">
              {opcionesPueblo().map(([v, t]) => (
                <button key={t} type="button" className="chip" aria-pressed={f.pueblo === v} onClick={() => cambiar("pueblo", v)}>{t}</button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="lbl">Qué</legend>
            <div className="hf-chips">
              {PESTANAS.map(([k, t]) => <a key={k} className="chip" href={ir(k)} aria-current={(rubro || "buscar") === k ? "page" : undefined}>{t}</a>)}
            </div>
          </fieldset>
          <div>
            <label className="lbl" htmlFor="tipo">Tipo</label>
            <select id="tipo" value={f.tipo} onChange={(e) => cambiar("tipo", e.target.value)}>
              <option value="">Todos los tipos</option>
              {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          {(rubro === "" || rubro === "inmuebles") && (
            <fieldset>
              <legend className="lbl">Venta o alquiler</legend>
              <div className="seg">
                {([["", "Todo"], ["venta", "Venta"], ["alquiler", "Alquiler"]] as const).map(([v, t]) => (
                  <label key={v}><input type="radio" name="op" value={v} checked={f.op === v} onChange={() => cambiar("op", v)} /><span>{t}</span></label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="precio-row">
            <div>
              <label className="lbl" htmlFor="max">Precio hasta</label>
              <input type="text" id="max" inputMode="numeric" maxLength={12} placeholder="Ej: 20000" value={f.max}
                onChange={(e) => cambiar("max", e.target.value.replace(/\D+/g, ""))} />
            </div>
            <div>
              <label className="lbl" htmlFor="moneda">En</label>
              <select id="moneda" value={f.moneda} onChange={(e) => cambiar("moneda", e.target.value === "ARS" ? "ARS" : "USD")}>
                <option value="USD">Dólares</option><option value="ARS">Pesos</option>
              </select>
            </div>
          </div>
          {rubro !== "vacaciones" && <>
            <label className="check"><input type="checkbox" checked={f.permuta} onChange={(e) => cambiar("permuta", e.target.checked)} /> Acepta permuta</label>
            <label className="check"><input type="checkbox" checked={f.financia} onChange={(e) => cambiar("financia", e.target.checked)} /> Financia</label>
          </>}
          <div>
            <label className="lbl" htmlFor="orden">Ordenar</label>
            <select id="orden" value={f.orden} onChange={(e) => cambiar("orden", e.target.value === "barato" || e.target.value === "caro" ? e.target.value : "")}>
              <option value="">Más nuevos primero</option>
              <option value="barato">Precio: de menor a mayor</option>
              <option value="caro">Precio: de mayor a menor</option>
            </select>
          </div>
          {d && (f.orden || f.max) && <p className="small">Para comparar precios en dólares y en pesos tomamos el dólar a ${fmtNum(d.dolar)}.</p>}
          <div className="hf-pie">
            <button type="button" className="btn btn-line" onClick={limpiar}>Borrar</button>
            <button type="button" className="btn btn-main" onClick={() => hoja.current?.close()}>{d ? `Ver ${plural(d.total, "aviso", "avisos")}` : "Ver avisos"}</button>
          </div>
        </div>
      </dialog>

      <div className="resultados">
        <div>
          {d && d.soloEjemplos && d.total > 0 && (
            <p className="banda-ej"><span className="badge">Ejemplos</span> Todavía no hay avisos reales: estos son de muestra. <a href={ir("publicar")}>Publicá el primero, es gratis</a></p>
          )}
          {(d?.total !== 0 || conMapa) && (
            <div className="res-bar">
              <strong id="count" aria-live="polite">{d ? plural(d.total, "aviso", "avisos") : ""}</strong>
              {conMapa && (
                <div className="vista-sel" role="group" aria-label="Ver como">
                  <button type="button" aria-pressed={!enMapa} onClick={() => verEnMapa(false)}>Lista</button>
                  <button type="button" aria-pressed={enMapa} onClick={() => verEnMapa(true)}>Mapa</button>
                </div>
              )}
              <a href={ir("busco")}>¿No está? Avisame cuando aparezca</a>
            </div>
          )}
          {!d && lista.estado === "cargando" && <Cargando />}
          {lista.estado === "error" && <Reintentar mensaje={lista.mensaje} reintentar={lista.reintentar} />}
          {d && (
            d.total === 0 && !enMapa ? (
              <Vacio buscando
                texto={f.pueblo && !(f.q || f.max || f.permuta || f.financia) ? `Todavía no hay ${etiquetaAtajo?.toLowerCase() ?? "avisos de esto"} en ${lugar}.` : hayFiltros ? "No hay avisos con esos filtros." : "Todavía no hay avisos de esto."}
                extra={f.pueblo ? <button type="button" className="btn btn-line" onClick={() => cambiar("pueblo", "")}>Ver en todos los pueblos</button> : hayFiltros ? <button type="button" className="btn btn-line" onClick={limpiar}>Sacar los filtros</button> : undefined} />
            ) : enMapa ? (
              <MapaListado avisos={d.avisos} pueblo={f.pueblo} texto={f.q} />
            ) : (
              <>
                {FICHA_NUEVA
                  ? <div className="pb-grid pb-lista" id="grid" aria-busy={lista.estado === "cargando"}>{d.avisos.map((a, i) => <TarjetaB key={a.id} a={a} i={i} nuevo={Date.now() - Date.parse(a.publicadoEn) <= NOVEDAD_MS} />)}</div>
                  : <div className="grid" id="grid" aria-busy={lista.estado === "cargando"}>{d.avisos.map((a) => <Tarjeta key={a.id} aviso={a} />)}</div>}
                {d.total > d.avisos.length && (
                  <div className="ver-mas"><button type="button" className="btn btn-line" onClick={() => setLimite((l) => l + POR_PAGINA)}>Ver más avisos</button></div>
                )}
                <div className="fin-lista">
                  <p><b>¿No encontraste lo que buscás?</b> Dejá tu pedido y te aviso por WhatsApp cuando aparezca.</p>
                  <a className="btn btn-line" href={ir("busco")}>Dejar mi pedido</a>
                  <p className="pub-pie">¿Tenés algo para vender o alquilar? <a href={ir("publicar", rubro)}>Publicalo gratis</a></p>
                </div>
              </>
            )
          )}
        </div>
      </div>
    </div>
  );
}
