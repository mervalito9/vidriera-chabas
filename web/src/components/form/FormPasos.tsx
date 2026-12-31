// Publicar, de a un paso por pantalla (en prueba con ?nuevo=1): qué es, cómo es, fotos, precio, tus datos y revisar.
// Casi todo se contesta tocando. Usa los mismos datos, borrador y control que el formulario de siempre (FormAviso, que
// sigue en el panel). El «atrás» del celular vuelve al paso anterior.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { renglonesCondiciones } from "../../../../shared/alquiler.ts";
import { DESTINOS, LIMITES, OTRO_PUEBLO, WA_NUMERO } from "../../../../shared/config.ts";
import { CAMPOS_GUIADOS, escribirGuiado, leerGuiados, type CampoGuiado } from "../../../../shared/datosGuiados.ts";
import { claveDemanda, type ClaveDemanda, type Demanda } from "../../../../shared/demanda.ts";
import { fmtNum, soloDigitos, tieneTelefono } from "../../../../shared/texto.ts";
import type { ErrorCampo, NuevoAviso, RubroId } from "../../../../shared/tipos.ts";
import { formatearTelefono, linkWA, numeroWA, telefonoArgentino } from "../../../../shared/whatsapp.ts";
import { guardarPaso, leerPaso } from "../../borrador.ts";
import { MAPA_ACTIVO } from "../../mapa/activo.ts";
import { MarcarUbicacion } from "../../mapa/MarcarUbicacion.tsx";
import { medirEvento } from "../../medir.ts";
import { USADOS_VISIBLE } from "../../pruebas.ts";
import { EditorCalendario } from "../Calendario.tsx";
import { IconoRubro } from "../Iconos.tsx";
import { Tarjeta } from "../Tarjeta.tsx";
import { CampoPrecio } from "./CampoPrecio.tsx";
import { CondicionesAlquiler } from "./CondicionesAlquiler.tsx";
import { Alcance, pueblosParaElegir } from "./Alcance.tsx";
import { ElegirFotos } from "./ElegirFotos.tsx";
import {
  OPCIONES, PASOS, anioDelTitulo, conTitulo, elegir, escribeTitulo, faltaEn, fichaDe, fraseDemanda, guiaFotos, mensajeParaFelipe, opcionDe,
  pasoDe, primerPaso, quienes, revisar, sugerencias, telefonoCompleto, tituloSugerido, vistaDelAviso, type OpcionId,
} from "./asistente.ts";
import { sinEnter } from "./FormAviso.tsx";
import { NO_VIVIENDA, listaDatos, puebloElegido, type ValoresForm } from "./valores.ts";

interface Props {
  valores: ValoresForm;
  onCambio: (v: ValoresForm) => void;
  onEnviar: (a: NuevoAviso) => void;
  exigirFotos: boolean;
  enviando: boolean;
  /** Hoy los avisos pueden salir solos (cambia lo que se promete). */
  automatica: boolean;
  erroresServidor: ErrorCampo[];
  demanda: Demanda;
  /** Con qué se entró: "alquiler" o un rubro (de un link). Con "inmuebles" se pregunta si alquila o vende. */
  entrada: string;
  /** Hay un borrador guardado: sigue en el paso donde estaba */
  retoma: boolean;
  aviso?: ReactNode;
  pie: ReactNode;
}

const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={onClick}>{children}</button>
);
const Fila = ({ titulo, nota, children }: { titulo: string; nota?: string; children: ReactNode }) => (
  <div className="cond-fila" role="group" aria-label={titulo}>
    <span className="lbl">{titulo}{nota && <span className="opc"> {nota}</span>}</span>
    <div className="cond-chips">{children}</div>
  </div>
);
const Err = ({ msg }: { msg: string }) => (msg ? <p className="err">{msg}</p> : null);

/** Cuánta gente busca lo que se está por publicar, y qué pide (lo mismo que se ve en «Se busca»). */
export function Buscan({ demanda, clave }: { demanda: Demanda; clave: ClaveDemanda | "" }) {
  const d = clave ? demanda[clave] : undefined;
  if (!clave || !d?.personas) return null;
  return (
    <div className="pp-buscan">
      <p><b>{fraseDemanda(d.personas, clave)}</b>.</p>
      {d.pedidos.length > 0 && <details><summary>Ver qué piden</summary><ul>{d.pedidos.map((p) => <li key={p}>{p}</li>)}</ul></details>}
    </div>
  );
}

const estadoHistorial = () => (window.history.state ?? {}) as { paso?: number; hondo?: number };

export function FormPasos({ valores: v, onCambio, onEnviar, exigirFotos, enviando, automatica, erroresServidor, demanda, entrada, retoma, aviso, pie }: Props) {
  const [paso, setPaso] = useState(() => {
    const p = retoma ? (estadoHistorial().paso ?? Math.min(leerPaso(), Math.max(primerPaso(v, false), 1))) : 0;
    window.history.replaceState({ ...estadoHistorial(), paso: p, hondo: retoma ? (estadoHistorial().hondo ?? 0) : 0 }, "");
    return p;
  });
  const [inicial, setInicial] = useState(true); // «Seguís con el aviso…» se ve solo al volver, no en todos los pasos
  const [abierta, setAbierta] = useState<OpcionId | "">(() => (entrada === "inmuebles" && !v.tipo ? "" : opcionDe(v)?.id ?? ""));
  const [errores, setErrores] = useState<ErrorCampo[]>([]);
  const [procesando, setProcesando] = useState(false);
  const [editaTitulo, setEditaTitulo] = useState(false);
  const cabeza = useRef<HTMLHeadingElement>(null);
  const ultimo = useRef(v);
  ultimo.current = v;
  const poner = (c: Partial<ValoresForm>) => {
    ultimo.current = { ...ultimo.current, ...c };
    onCambio(ultimo.current);
    if (errores.length) setErrores(errores.filter((e) => !(e.campo in c) && !(e.campo === "pueblo" && "puebloOtro" in c)));
  };
  const set = <K extends keyof ValoresForm>(k: K, valor: ValoresForm[K]) => poner({ [k]: valor } as Partial<ValoresForm>);
  const err = (c: string) => [...errores, ...erroresServidor].find((e) => e.campo === c)?.msg ?? "";

  // ---------- ir y volver ----------
  const primera = useRef(true);
  useEffect(() => {
    guardarPaso(paso);
    if (primera.current) { primera.current = false; return; }
    setInicial(false);
    window.scrollTo(0, 0);
    cabeza.current?.focus({ preventScroll: true });
    if (paso > 0) medirEvento(`form:${PASOS[paso]}`);
  }, [paso]);
  useEffect(() => {
    const al = () => {
      // «Volver» de arriba anima la salida de la pantalla: acá solo cambia el paso, así que se deshace.
      document.querySelector(".pantalla")?.classList.remove("sale-izq", "sale-der");
      if (window.location.hash.startsWith("#publicar")) { setErrores([]); setPaso(estadoHistorial().paso ?? 0); }
    };
    window.addEventListener("popstate", al);
    return () => window.removeEventListener("popstate", al);
  }, []);
  const irA = (n: number) => {
    setErrores([]);
    const h = estadoHistorial();
    window.history.pushState({ ...h, paso: n, hondo: (h.hondo ?? 0) + 1 }, "");
    setPaso(n);
  };
  const atras = () => {
    if (estadoHistorial().hondo) return window.history.back();
    window.history.replaceState({ ...estadoHistorial(), paso: paso - 1 }, "");
    setPaso(paso - 1);
  };
  // El servidor marcó algo: va al paso donde se corrige, con el error a la vista.
  useEffect(() => { if (erroresServidor[0]) { irA(pasoDe(erroresServidor[0].campo)); setErrores(erroresServidor); } }, [erroresServidor]);

  const seguir = (e: FormEvent) => {
    e.preventDefault();
    if (PASOS[paso] !== "revisar") {
      const f = faltaEn(paso, v, exigirFotos);
      if (!f.length) {
        // Si vino de «Revisar» a cambiar algo y no falta nada, vuelve ahí en vez de pasar por todo de nuevo.
        const n = revisado.current && revisar(v, exigirFotos).ok ? PASOS.length - 1 : paso + 1;
        return irA(n);
      }
      setErrores(f);
      const c = f[0]!.campo;
      window.setTimeout(() => {
        const el = document.getElementById(c === "pueblo" ? (v.pueblo === OTRO_PUEBLO ? "f-pueblo-otro" : "f-pueblo") : `f-${c}`);
        el?.focus();
        document.querySelector(".pp .err")?.scrollIntoView({ block: "center" });
      }, 0);
      return;
    }
    const r = revisar(v, exigirFotos);
    if (!r.ok) { const c = r.errores[0]!; irA(pasoDe(c.campo)); setErrores(r.errores); return; }
    onEnviar(r.valor);
  };
  const revisado = useRef(false);
  if (PASOS[paso] === "revisar") revisado.current = true;

  const rubro = v.rubro as RubroId;
  const alquilerInmueble = v.rubro === "inmuebles" && v.operacion === "alquiler";
  const clave = claveDemanda(v.rubro, v.tipo, v.operacion);
  const waLink = numeroWA(WA_NUMERO) ? linkWA(WA_NUMERO, mensajeParaFelipe(v)) : "";
  const TITULOS = ["¿Qué querés publicar?", v.rubro === "inmuebles" ? "¿Cómo es?" : v.rubro === "vacaciones" ? "¿Cómo es el lugar?" : "¿Cómo está?", "Las fotos", alquilerInmueble ? "¿Cuánto y qué pedís?" : "¿Cuánto pedís?", "¿A quién le escriben?", "Así va a salir"];

  return (
    <div data-clarity-mask="True" className={`pp${paso > 0 ? " en-curso" : ""}`}>
      {inicial && aviso}
      <div className="pp-cab">
        <p className="pp-paso">Paso {paso + 1} de {PASOS.length}{paso > 0 && v.tipo && <span> · {v.tipo}{v.rubro === "inmuebles" ? (v.operacion === "alquiler" ? " en alquiler" : " en venta") : ""}</span>}</p>
        <div className="pp-barra" aria-hidden="true"><i style={{ width: `${((paso + 1) / PASOS.length) * 100}%` }} /></div>
        <h1 ref={cabeza} tabIndex={-1}>{TITULOS[paso]}</h1>
        {paso === 0 && <p>Lo completás en unos minutos, casi todo tocando. Al final confirmás tu número con un mensaje de WhatsApp. {automatica ? "Pasa una revisión y, cuando sale, tenés el link para compartirlo." : "Lo reviso y te aviso por WhatsApp cuando sale."} Te escriben directo a vos.</p>}
        {PASOS[paso] === "datos" && <p>Lo que no sepas, dejalo sin completar.</p>}
      </div>

      {PASOS[paso] === "que" ? (
        <QueEs v={v} abierta={abierta} soloInmuebles={entrada === "inmuebles" || entrada === "alquiler"} demanda={demanda}
          onAbrir={(id) => { setAbierta(id); const o = OPCIONES.find((x) => x.id === id)!; if (opcionDe(v)?.id !== id || o.id === "usados") poner(elegir(v, o)); }}
          onTipo={(tipo, etiqueta) => { const o = OPCIONES.find((x) => x.id === abierta)!; poner(elegir(v, o, tipo, etiqueta)); irA(revisado.current && revisar(ultimo.current, exigirFotos).ok ? PASOS.length - 1 : 1); }} />
      ) : (
        <form className="form" noValidate onSubmit={seguir} onKeyDown={sinEnter}>
          {PASOS[paso] === "datos" && <>
            {escribeTitulo(v.rubro) && (
              <div>
                <label className="lbl" htmlFor="f-titulo">Marca y modelo</label>
                <input id="f-titulo" type="text" maxLength={LIMITES.titulo} autoComplete="off" autoCapitalize="words" placeholder={v.rubro === "agro" ? "Ej: Tractor Pauny 230" : v.tipo === "Moto" ? "Ej: Honda Wave 110" : "Ej: Volkswagen Gol Trend 1.6"} value={v.titulo}
                  aria-invalid={!!err("titulo") || undefined} onChange={(e) => set("titulo", e.target.value)}
                  onBlur={() => { const y = anioDelTitulo(v.titulo); if (y && !leerGuiados(rubro, listaDatos(v.datos)).valores.anio) set("datos", escribirGuiado(rubro, listaDatos(v.datos), "anio", y).join(", ")); }} />
                <Err msg={err("titulo")} />
              </div>
            )}
            {v.rubro !== "vehiculos" && v.rubro !== "agro" && <Donde v={v} poner={poner} error={err("pueblo")} />}
            <Datos v={v} onCambio={(d) => set("datos", d)} />
            {(v.rubro === "vehiculos" || v.rubro === "agro") && <Donde v={v} poner={poner} error={err("pueblo")} />}
            {v.rubro === "vacaciones" && <details className="pp-mas"><summary>Marcar los días ocupados</summary><EditorCalendario valor={v.calendario} onCambio={(c) => set("calendario", c)} /></details>}
            {MAPA_ACTIVO && v.rubro === "inmuebles" && <MarcarUbicacion lat={v.lat} lng={v.lng} pueblo={v.pueblo} onCambio={(lat, lng) => poner({ lat, lng })} />}
          </>}

          {PASOS[paso] === "fotos" && <>
            <div className="pp-guia">
              <p><b>Lo que más quieren ver:</b></p>
              <ul>{guiaFotos(v.rubro, v.tipo).map((f) => <li key={f}>{f}</li>)}</ul>
              <p className="small">De día y con el celular acostado. Con una alcanza para seguir.</p>
            </div>
            <ElegirFotos titulo={<span className="sr">Tus fotos</span>} fotos={v.fotos} exigir={exigirFotos} error={err("fotos")} onCambio={(f) => set("fotos", f)} onProcesando={setProcesando} />
            {!v.fotos.length && waLink && <p className="small pp-sinfotos">¿No las tenés ahora? <a href={waLink} target="_blank" rel="noopener noreferrer" onClick={() => medirEvento("form:wa")}>Mandame por WhatsApp lo que cargaste</a> y me pasás las fotos después.</p>}
          </>}

          {PASOS[paso] === "precio" && <>
            <div>
              <label className="lbl" htmlFor="f-precio">{alquilerInmueble ? "Precio por mes" : "Precio"} <span className="opc">(opcional)</span></label>
              <div className="pp-precio">
                <div className="seg dos" role="radiogroup" aria-label="Moneda">
                  {([["ARS", "Pesos"], ["USD", "Dólares"]] as const).map(([m, t]) => <label key={m}><input type="radio" name="moneda" checked={v.moneda === m} onChange={() => poner({ moneda: m, monedaElegida: true })} /><span>{t}</span></label>)}
                </div>
                <CampoPrecio valor={v.precio} moneda={v.moneda} alquiler={v.operacion === "alquiler"} placeholder={alquilerInmueble ? "Ej: 350.000" : "Ej: 15.000"} error={err("precio")} onCambio={(d) => set("precio", d)} />
              </div>
              <Buscan demanda={demanda} clave={clave} />
            </div>
            {v.rubro === "vacaciones" && <Guiado campo="por" v={v} onCambio={(d) => set("datos", d)} />}
            {alquilerInmueble && <>
              <CondicionesAlquiler partes="principal" valor={v.condiciones} esVivienda={!NO_VIVIENDA.includes(v.tipo)} onCambio={(c) => set("condiciones", c)} />
              <details className="pp-mas"><summary>Depósito, contrato y ajuste <span className="opc">(opcional)</span></summary>
                <CondicionesAlquiler partes="resto" valor={v.condiciones} esVivienda={false} onCambio={(c) => set("condiciones", c)} />
              </details>
            </>}
            {v.operacion === "venta" && <Fila titulo="¿Aceptás otra forma de pago?" nota="(opcional)">
              <Chip on={v.permuta} onClick={() => set("permuta", !v.permuta)}>Acepto permuta</Chip>
              <Chip on={v.financia} onClick={() => set("financia", !v.financia)}>Ofrezco financiación</Chip>
            </Fila>}
          </>}

          {PASOS[paso] === "vos" && <TusDatos v={v} poner={poner} err={err} />}

          {PASOS[paso] === "revisar" && <>
            <div className="pp-previa grid"><Tarjeta aviso={vistaDelAviso(v)} previa /></div>
            {editaTitulo ? (
              <div>
                <label className="lbl" htmlFor="f-titulo">Título del aviso</label>
                <input id="f-titulo" type="text" maxLength={LIMITES.titulo} autoComplete="off" autoFocus value={v.titulo} placeholder={tituloSugerido(v)} onChange={(e) => set("titulo", e.target.value)} />
              </div>
            ) : <button type="button" className="linkbtn pp-titulo" onClick={() => { set("titulo", conTitulo(v).titulo); setEditaTitulo(true); }}>Cambiar el título</button>}
            <Resumen v={v} irA={irA} />
            {sugerencias(v).length > 0 && (
              <div className="pp-sumar"><p><b>Si querés, sumale esto:</b></p>
                <ul>{sugerencias(v).map((s) => <li key={s.texto}><span>{s.texto}</span><button type="button" className="linkbtn" onClick={() => irA(s.paso)}>Agregar</button></li>)}</ul>
              </div>
            )}
            <div>
              <label className="lbl" htmlFor="f-descripcion">¿Querés contar algo más? <span className="opc">(opcional)</span></label>
              <textarea id="f-descripcion" maxLength={LIMITES.descripcion} value={v.descripcion} onChange={(e) => set("descripcion", e.target.value)}
                placeholder={v.rubro === "inmuebles" ? "Ej: Recién pintada, a tres cuadras de la plaza." : v.rubro === "vacaciones" ? "Ej: Entrada a las 14, salida a las 10. Se pide seña." : "Ej: Cubiertas nuevas, service al día."} />
              {tieneTelefono(v.descripcion) && <p className="small consejo">Parece que pusiste un teléfono: lo va a ver todo el mundo. No hace falta, te escriben con el botón de WhatsApp.</p>}
            </div>
          </>}

          {errores.length > 0 && PASOS[paso] !== "revisar" && <p className="form-err" role="alert">{errores.length === 1 ? errores[0]!.msg : "Falta completar lo que está en rojo."}</p>}
          {PASOS[paso] === "revisar" && pie}
          <div className="pp-pie">
            <button type="button" className="btn btn-line" onClick={atras}>Atrás</button>
            <button type="submit" className="btn btn-main" disabled={enviando || procesando}>{procesando ? "Preparando fotos…" : enviando ? "Enviando…" : PASOS[paso] === "revisar" ? (exigirFotos ? "Publicar mi aviso" : "Seguir") : "Seguir"}</button>
          </div>
        </form>
      )}
      {waLink && <p className="pp-wa"><a href={waLink} target="_blank" rel="noopener noreferrer" onClick={() => medirEvento("form:wa")}>{paso === 0 ? "Prefiero mandarte fotos y datos por WhatsApp" : "Prefiero mandártelo por WhatsApp"}</a><span>{paso === 0 ? "Lo cargo yo." : "Se abre con lo que ya cargaste."}</span></p>}
    </div>
  );
}

function QueEs({ v, abierta, soloInmuebles, demanda, onAbrir, onTipo }: { v: ValoresForm; abierta: OpcionId | ""; soloInmuebles: boolean; demanda: Demanda; onAbrir: (id: OpcionId) => void; onTipo: (tipo: string, etiqueta?: string) => void }) {
  const [todas, setTodas] = useState(!soloInmuebles);
  const lista = OPCIONES.filter((o) => (o.id !== "usados" || USADOS_VISIBLE) && (todas || o.rubro === "inmuebles" || o.id === abierta));
  return (
    <div className="pp-que">
      {lista.map((o) => {
        const n = o.demanda ? (demanda[o.demanda]?.personas ?? 0) : 0;
        const on = abierta === o.id;
        return (
          <div key={o.id} className={`pp-op${on ? " on" : ""}`}>
            <button type="button" className="pp-op-b" aria-expanded={o.tipos.length ? on : undefined} onClick={() => onAbrir(o.id)}>
              <IconoRubro rubro={o.rubro} color={on ? "#F2ECDF" : "#2E3A27"} />
              <span><b>{o.texto}</b><small>{o.ayuda}</small>{n > 0 && o.demanda && <em>{fraseDemanda(n, o.demanda)}</em>}</span>
            </button>
            {on && o.tipos.length > 0 && (
              <div className="pp-tipos" role="group" aria-label="¿Qué es?">
                {o.tipos.map(([t, tipo, e]) => <Chip key={t} on={v.tipo === tipo && (!e || listaDatos(v.datos).includes(e))} onClick={() => onTipo(tipo, e)}>{t}</Chip>)}
              </div>
            )}
          </div>
        );
      })}
      {!todas && <button type="button" className="linkbtn" onClick={() => setTodas(true)}>Es otra cosa (auto, maquinaria…)</button>}
    </div>
  );
}

function Donde({ v, poner, error }: { v: ValoresForm; poner: (c: Partial<ValoresForm>) => void; error: string }) {
  if (v.rubro === "vacaciones") return (
    <div>
      <label className="lbl" htmlFor="f-pueblo-otro">¿Dónde queda?</label>
      <input id="f-pueblo-otro" type="text" maxLength={40} autoComplete="off" list="destinos" placeholder="Ej: Villa Gesell" value={v.puebloOtro} aria-invalid={!!error || undefined} onChange={(e) => poner({ pueblo: OTRO_PUEBLO, puebloOtro: e.target.value })} />
      <datalist id="destinos">{DESTINOS.map((d) => <option key={d} value={d} />)}</datalist>
      <Err msg={error} />
    </div>
  );
  return (
    <>
    <fieldset className="donde">
      <legend id="puebloL">¿Dónde está?</legend>
      <div className="pueblo-pick" role="radiogroup" aria-labelledby="puebloL">
        {pueblosParaElegir().map((p, i) => (
          <label key={p}><input type="radio" name="pueblo" id={i === 0 ? "f-pueblo" : undefined} checked={v.pueblo === p} onChange={() => poner({ pueblo: p })} /><span>{p === OTRO_PUEBLO ? "Otro" : p}</span></label>
        ))}
      </div>
      {v.pueblo === OTRO_PUEBLO && (
        <div className="pueblo-otro">
          <label className="lbl" htmlFor="f-pueblo-otro">Nombre del pueblo</label>
          <input id="f-pueblo-otro" type="text" maxLength={40} autoComplete="off" placeholder="Ej: Arequito" value={v.puebloOtro} aria-invalid={!!error || undefined} onChange={(e) => poner({ puebloOtro: e.target.value })} />
        </div>
      )}
      <Err msg={error} />
    </fieldset>
    <Alcance valor={v.alcance} pueblo={puebloElegido(v)} onCambio={(alcance) => poner({ alcance })} />
    </>
  );
}

const MAX_CHIPS: Record<string, string> = { "dorm:5": "5 o más", "banos:4": "4 o más" };
/** Un dato guiado: con opciones se toca; un número se escribe. */
function Guiado({ campo, v, onCambio }: { campo: string; v: ValoresForm; onCambio: (d: string) => void }) {
  const [crudo, setCrudo] = useState<string | null>(null);
  const c: CampoGuiado | undefined = v.rubro ? CAMPOS_GUIADOS[v.rubro].find((x) => x.id === campo) : undefined;
  if (!c || !v.rubro) return null;
  const lista = listaDatos(v.datos);
  const valor = leerGuiados(v.rubro, lista).valores[c.id] ?? "";
  const poner = (x: string) => onCambio(escribirGuiado(v.rubro, lista, c.id, x).join(", "));
  if (c.tipo === "opciones") return (
    <Fila titulo={c.etiqueta}>{c.opciones?.map((o) => <Chip key={o} on={valor === o} onClick={() => poner(valor === o ? "" : o)}>{MAX_CHIPS[`${c.id}:${o}`] ?? o}</Chip>)}</Fila>
  );
  const t = crudo ?? valor, n = Number(t);
  return (
    <div>
      <label className="lbl" htmlFor={`g-${c.id}`}>{c.etiqueta}</label>
      <input id={`g-${c.id}`} type="text" inputMode="numeric" maxLength={9} autoComplete="off" placeholder={c.placeholder} value={t}
        onChange={(e) => { const d = soloDigitos(e.target.value); setCrudo(d); poner(d); }} onBlur={() => { if (valor || !t) setCrudo(null); }} />
      {c.id === "km" && n >= 1000 && <p className="small">{fmtNum(n)} km</p>}
      {c.id === "km" && crudo === null && n >= 10 && n < 1000 && v.tipo !== "Moto" && <p className="small">¿Son <button type="button" className="linkbtn pp-corto" onClick={() => poner(String(n * 1000))}>{fmtNum(n * 1000)} km</button>?</p>}
      {c.id === "anio" && t.length >= 4 && !valor && <p className="err">Revisá el año.</p>}
    </div>
  );
}

function Datos({ v, onCambio }: { v: ValoresForm; onCambio: (d: string) => void }) {
  if (!v.rubro) return null;
  const { campos, extras } = fichaDe(v.rubro, v.tipo);
  const todos = CAMPOS_GUIADOS[v.rubro].filter((c) => campos.includes(c.id) && c.id !== "por");
  const lista = listaDatos(v.datos), { valores } = leerGuiados(v.rubro, lista);
  const si = todos.filter((c) => c.tipo === "si" && !c.etiqueta.startsWith("Libre"));
  const numeros = todos.filter((c) => c.tipo === "numero");
  const vivienda = v.rubro === "inmuebles" && !NO_VIVIENDA.includes(v.tipo);
  return (
    <>
      {!vivienda && numeros.length > 0 && <div className="pp-numeros">{numeros.map((c) => <Guiado key={c.id} campo={c.id} v={v} onCambio={onCambio} />)}</div>}
      {todos.filter((c) => c.tipo === "opciones").map((c) => <Guiado key={c.id} campo={c.id} v={v} onCambio={onCambio} />)}
      {(si.length > 0 || extras.length > 0) && (
        <Fila titulo={v.rubro === "vehiculos" ? "Papeles y estado" : "¿Qué tiene?"} nota="(tocá lo que corresponda)">
          {extras.filter((e) => e !== "Local" && e !== "Galpón").map((e) => <Chip key={e} on={lista.includes(e)} onClick={() => onCambio((lista.includes(e) ? lista.filter((d) => d !== e) : [...lista, e]).join(", "))}>{e}</Chip>)}
          {si.map((c) => <Chip key={c.id} on={valores[c.id] === "si"} onClick={() => onCambio(escribirGuiado(v.rubro, lista, c.id, valores[c.id] === "si" ? "" : "si").join(", "))}>{c.etiqueta}</Chip>)}
        </Fila>
      )}
      {vivienda && numeros.map((c) => <Guiado key={c.id} campo={c.id} v={v} onCambio={onCambio} />)}
    </>
  );
}

function TusDatos({ v, poner, err }: { v: ValoresForm; poner: (c: Partial<ValoresForm>) => void; err: (c: string) => string }) {
  const propuesto = telefonoCompleto(v.telefono, v.pueblo);
  const bueno = telefonoArgentino(v.telefono);
  return (
    <>
      <div className="seg dos" role="radiogroup" aria-label="¿Quién publica?">
        {quienes(v.rubro).map(([q, t]) => <label key={q}><input type="radio" name="quien" checked={v.quien === q} onChange={() => poner({ quien: q })} /><span>{t}</span></label>)}
      </div>
      {v.quien && v.quien !== "dueno" && (
        <div>
          <label className="lbl" htmlFor="f-anunciante">Nombre {v.quien === "agencia" ? "de la agencia" : "de la inmobiliaria"}</label>
          <input id="f-anunciante" type="text" maxLength={60} autoComplete="organization" value={v.anunciante} onChange={(e) => poner({ anunciante: e.target.value })} />
        </div>
      )}
      <div>
        <label className="lbl" htmlFor="f-nombre">Tu nombre</label>
        <input id="f-nombre" type="text" maxLength={LIMITES.nombre} autoComplete="given-name" value={v.nombre} aria-invalid={!!err("nombre") || undefined} onChange={(e) => poner({ nombre: e.target.value })} />
        <Err msg={err("nombre")} />
        <p className="small">{v.quien === "dueno" ? "En el aviso se ve solo el primero." : "En el aviso se ve el nombre del negocio."}</p>
      </div>
      <div>
        <label className="lbl" htmlFor="f-telefono">Tu WhatsApp</label>
        <input id="f-telefono" type="tel" inputMode="tel" maxLength={22} placeholder="Ej: 3464 40-1234" autoComplete="tel" value={v.telefono} aria-invalid={!!err("telefono") || undefined} onChange={(e) => poner({ telefono: e.target.value.replace(/[^\d\s()+-]/g, "") })} />
        {propuesto ? <p className="small pp-tel">¿Es este? <button type="button" className="chip" onClick={() => poner({ telefono: propuesto })}>{propuesto}</button></p> : <Err msg={err("telefono")} />}
        <p className="small">{bueno ? <>Te van a escribir al <b>{formatearTelefono(v.telefono)}</b>. No aparece escrito en el aviso: lo ve quien toca «Consultar por WhatsApp».</> : "Con código de área. No aparece escrito en el aviso: lo ve quien toca «Consultar por WhatsApp»."}</p>
      </div>
    </>
  );
}

/** Lo que va adentro del aviso y no se ve en la tarjeta, con un toque para corregirlo. */
function Resumen({ v, irA }: { v: ValoresForm; irA: (n: number) => void }) {
  const a = vistaDelAviso(v);
  const filas: [string, string, number][] = [
    ["Datos", [...a.datos, a.pueblo].filter(Boolean).join(" · "), 1],
    ["Fotos", v.fotos.length === 1 ? "1 foto" : `${v.fotos.length} fotos`, 2],
    [a.condiciones ? "Condiciones" : "Precio", a.condiciones ? renglonesCondiciones(a.condiciones).map(([q, t]) => `${q}: ${t}`).join(" · ") : [a.precio ? `${a.moneda === "USD" ? "USD" : "$"} ${fmtNum(a.precio)}` : "Consultar precio", a.permuta && "Acepta permuta", a.financia && "Financia"].filter(Boolean).join(" · "), 3],
    ["Contacto", `${v.nombre.trim() || "Sin nombre"} · ${formatearTelefono(v.telefono) || "sin WhatsApp"}`, 4],
  ];
  return <dl className="pp-resumen">{filas.map(([q, t, n]) => <div key={q}><dt>{q}</dt><dd>{t}</dd><button type="button" className="linkbtn" aria-label={`Cambiar ${q.toLowerCase()}`} onClick={() => irA(n)}>Cambiar</button></div>)}</dl>;
}
