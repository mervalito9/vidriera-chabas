import { MAPA_ACTIVO } from "../mapa/activo.ts";
import { useContacto } from "../contacto.ts";
import { marcarVisto } from "../actividad.ts";
import { Mapa } from "../mapa/Mapa.tsx";
import { renglonesCondiciones } from "../../../shared/alquiler.ts";
import { useEffect, useRef, useState, type PointerEvent as PE, type RefObject } from "react";
import { ATAJOS, RUBROS, WA_NUMERO } from "../../../shared/config.ts";
import { prepararBusqueda } from "./Busco.tsx";
import { posicionFoco } from "../components/form/Encuadre.tsx";
import { fmtFecha, fmtNum } from "../../../shared/texto.ts";
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { queEra, avisoConocido, listarAvisos, obtenerAviso } from "../api.ts";
import { Cargando, Tarjeta } from "../components/Tarjeta.tsx";
import { datosVisibles, duenosDe, tieneCalendario } from "../../../shared/vacaciones.ts";
import { CalendarioAviso } from "../components/Calendario.tsx";
import { mini, fotoSegura, precioTexto, sufijo } from "../formato.ts";
import { useCarga, useTitulo } from "../hooks.ts";
import { hayPantallaAnterior, ir, salirDePantalla } from "../router.ts";
import { olvidarPueblo } from "./Listado.tsx";
import { useAtrasCierra } from "../atras.ts";
import { Reintentar } from "../components/Reintentar.tsx";
import { TiraAvisos } from "../components/TiraAvisos.tsx";
import { linkWA } from "../../../shared/whatsapp.ts";
import { Corazon, categoriaDe, recordarCategoria, tituloCorto } from "./InicioB.tsx";
import { FICHA_NUEVA, MEJORAS, NUEVO, PORTADA_B } from "../pruebas.ts";
import { guiaParaAviso } from "../../../shared/guiaDeAviso.ts";
import { FichaNueva, TiraComparables } from "../components/FichaNueva.tsx";
import { comparables } from "../../../shared/parecidos.ts";
import { enPesos } from "../../../shared/filtrar.ts";
import { tituloAviso } from "../../../shared/categorias.ts";
import { slug } from "../../../shared/texto.ts";

declare const __VISTA_PREVIA__: boolean;

/** La única página de aviso: se llena con los datos que devuelve el backend para ese id. */
export function Aviso({ id }: { id: number }) {
  const carga = useCarga(() => obtenerAviso(id), [id]);
  // Si venía de una tarjeta, ya tenemos el aviso: se muestra enseguida y se actualiza cuando llegan los datos.
  // Y si justo se cortó la señal, sigue a la vista con lo que ya había.
  const conocido = carga.estado !== "listo" ? avisoConocido(id) : null;
  const aviso = carga.estado === "listo" ? carga.datos : conocido;
  useTitulo(aviso ? tituloAviso(aviso, precioTexto(aviso)) : carga.estado === "cargando" ? "Aviso" : "Aviso no encontrado");

  if (conocido) return <FichaAviso a={conocido} />;
  if (carga.estado === "cargando") return <div className="wrap"><Cargando /></div>;
  if (carga.estado === "error") return <div className="wrap prose"><Reintentar mensaje={carga.mensaje} reintentar={carga.reintentar} /></div>;
  if (!aviso) return <AvisoQueNoEsta id={id} />;
  return <FichaAviso a={aviso} />;
}

/** El link llegó por WhatsApp o Instagram pero el aviso ya no está: en vez de un callejón sin salida, otros avisos. */
function AvisoQueNoEsta({ id }: { id: number }) {
  const otros = useCarga(async () => {
    const era = await queEra(id).catch(() => null);
    const l = await listarAvisos(era ? { rubro: era.rubro } : {}, era ? 60 : 4);
    // Primero los del mismo tipo (un auto con autos) y la misma operación (un alquiler con alquileres).
    const cerca = (a: AvisoPublico) => (era ? (a.operacion === era.operacion ? 0 : 2) + (a.tipo === era.tipo ? 0 : 1) : 0);
    if (NUEVO && era && !l.soloEjemplos) return { era, avisos: comparables({ id, tipo: era.tipo, operacion: era.operacion, precio: era.precio ?? null, moneda: era.moneda ?? "ARS", titulo: era.titulo }, l.avisos, l.dolar).avisos };
    return { era, avisos: l.soloEjemplos ? [] : [...l.avisos].sort((x, y) => cerca(x) - cerca(y)).slice(0, 4) };
  }, [id]);
  const era = otros.estado === "listo" ? otros.datos.era : null;
  const lista = otros.estado === "listo" ? otros.datos.avisos : [];
  return (
    <div className="wrap">
      <div className="prose">
        <h1>{NUEVO && era?.titulo ? `«${tituloCorto(era.titulo).replace(/^(.{36}\S*?)[,.]?\s.+$/, "$1…")}» ya se ${era.operacion === "alquiler" ? "alquiló" : "vendió"}.` : era?.vendido ? (era.operacion === "alquiler" ? "Este ya se alquiló." : "Este ya se vendió.") : "Este aviso ya no está."}</h1>
        <p>{era?.vendido ? "Llegaste un poquito tarde, pero hay más." : "Puede que se haya vendido, que lo hayan bajado o que haya vencido."}{era ? " Mirá los parecidos o dejame dicho qué buscás y te aviso." : ""}</p>
        <p className="botones"><a className="btn btn-main" href={ir("buscar")}>Ver todos los avisos</a> <a className="btn btn-line" href={ir("busco")} onClick={() => { if (NUEVO && era) prepararBusqueda(pedidoDe(era)); }}>Avisame si aparece algo parecido</a></p>
      </div>
      {lista.length > 0 && (
        <section className="relacionados" aria-labelledby="otrosT">
          <h2 id="otrosT">{era ? "Parecidos" : "Mirá estos otros"}</h2>
          {NUEVO && era ? <div className="comparables"><TiraComparables a={{ precio: era.precio ?? null, moneda: era.moneda ?? "ARS" }} avisos={lista} /></div>
            : <div className="grid mini reales">{lista.map((x) => <Tarjeta key={x.id} aviso={x} />)}</div>}
        </section>
      )}
    </div>
  );
}

function FichaAviso({ a }: { a: AvisoPublico }) {
  const R = RUBROS[a.rubro];
  const fotos = a.fotos.map(fotoSegura).filter(Boolean);
  const [foto, setFoto] = useState(0);
  // Deslizar la foto con el dedo (sin abrir el visor): si el gesto fue un deslizamiento, el toque no abre la foto grande.
  const gesto = useRef<{ x: number; y: number } | null>(null);
  const deslizo = useRef(false);
  const desliza = {
    onPointerDown: (e: PE<HTMLDivElement>) => { gesto.current = { x: e.clientX, y: e.clientY }; deslizo.current = false; },
    onPointerUp: (e: PE<HTMLDivElement>) => {
      const g = gesto.current; gesto.current = null;
      if (!g || fotos.length < 2) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        deslizo.current = true;
        setFoto((f) => (f + (dx < 0 ? 1 : -1) + fotos.length) % fotos.length);
      }
    },
  };
  const [grande, setGrande] = useState(false);
  const contacto = useContacto(a);
  useEffect(() => {
    if (!MEJORAS) return;
    if (!a.ejemplo) marcarVisto(a.id);
    // Entró directo (un anuncio, un link compartido): al volver, la portada ya muestra lo de este tipo.
    if (!hayPantallaAnterior()) recordarCategoria(categoriaDe(a));
  }, [a.id]);
  // «Compartir» del navegador (Chrome y Safari) manda el link canónico, no el de la barra: sin esto compartían la portada.
  useEffect(() => {
    const canonico = document.querySelector<HTMLLinkElement>("link[rel=canonical]");
    if (!canonico || a.ejemplo) return;
    const antes = canonico.href;
    canonico.href = `${window.location.origin}/a/${a.id}`;
    return () => { canonico.href = antes; };
  }, [a.id, a.ejemplo]);
  const refBoton = useRef<HTMLDivElement>(null);
  const otros = useCarga(() => listarAvisos({ rubro: a.rubro }, MEJORAS ? 60 : 5), [a.id]);
  const parecidos = MEJORAS && otros.estado === "listo" && !otros.datos.soloEjemplos ? parecidosA(a, otros.datos.avisos, otros.datos.dolar) : [];
  const meta = [a.tipo, a.operacion === "alquiler" ? "Alquiler" : "Venta", a.zona].filter(Boolean).join(" · ");
  const bajo = a.precioAnterior !== null && a.precio !== null && a.precio < a.precioAnterior;

  const volver = () => { const irse = () => { if (hayPantallaAnterior()) window.history.back(); else window.location.hash = ir("inicio"); }; if (!salirDePantalla("atras", irse)) irse(); };
  const confianza = duenosDe(a) && (
    <p className="confianza">
      <span className="confianza-ico" aria-hidden="true">🤝</span>
      <span><b>Los dueños son de {duenosDe(a)}</b><small>Según quien publica. Hablás directo por WhatsApp; antes de señar, mirá los consejos.</small></span>
    </p>
  );
  const deVacaciones = <>
    {tieneCalendario(a) && <CalendarioAviso a={a} />}
    {a.rubro === "vacaciones" && <p className="seguro-linea"><span aria-hidden="true">🔒</span> Transferí solo a nombre del dueño y nunca el total antes de entrar.</p>}
  </>;
  const condiciones = a.operacion === "alquiler" && a.rubro !== "vacaciones" && <Condiciones a={a} />;
  const consejos = a.rubro === "vacaciones" ? <AntesDeSenar /> : !a.ejemplo && <AntesDePagar a={a} />;
  const mapa = MAPA_ACTIVO && a.lat !== null && a.lng !== null && (
    <section className="ubicacion" aria-labelledby="ubi-t">
      <h2 id="ubi-t">Ubicación</h2>
      <Mapa lat={a.lat} lng={a.lng} zoom={15} titulo={`Ubicación de ${a.titulo}`} puntos={[{ id: a.id, lat: a.lat, lng: a.lng }]} />
      <a className="small" href={`https://www.google.com/maps/search/?api=1&query=${a.lat},${a.lng}`} target="_blank" rel="noopener noreferrer">Abrir en Google Maps para ir</a>
    </section>
  );
  const pie = <>
    <p className="small">Publicado el {fmtFecha(new Date(a.publicadoEn))}. Se muestra hasta el {fmtFecha(new Date(a.venceEn))}.</p>
    {!a.ejemplo && <p className="small"><a className="raro" target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, `Hola Felipe! Quiero avisarte de un problema con el aviso n.º ${a.id} («${a.titulo}»): `)}>¿Ves algo raro en este aviso? Avisame</a></p>}
  </>;

  const datosLista = (
    <ul className="datos">
      {datosVisibles(a).map((d) => <li key={d}>{d}</li>)}
      {a.permuta && <li className="ok">Acepta permuta</li>}
      {a.financia && <li className="ok">Financia</li>}
    </ul>
  );
  if (NUEVO)
    return (
      <div className="wrap">
        <FichaNueva a={a} otros={otros.estado === "listo" && !otros.datos.soloEjemplos ? otros.datos : null} volver={volver} consejo={PARA_IR[cualConsejo(a)]} quien={QUIEN_TEXTO[a.quien]}
          confianza={confianza} vacaciones={deVacaciones} condiciones={condiciones} consejos={consejos} mapa={mapa} seguir={!a.ejemplo && <YAhora a={a} />} pie={pie} />
      </div>
    );
  return (
    <div className="wrap">
      <nav className="crumbs" aria-label="Estás en">
        <a href={ir("inicio")}>Inicio</a> › <a href={ir(R.ruta)}>{R.nombre}</a> › <span>{a.tipo}</span>
      </nav>
      <div className="aviso-grid">
        <div className="galeria">
          <div className="foto-main" {...desliza}>
            {PORTADA_B && <button type="button" className="pb-volver" aria-label="Volver" onClick={volver}>←</button>}
            {MEJORAS && !a.ejemplo && <Corazon id={a.id} />}
            {fotos[foto] ? (
              <>
                <button type="button" className="foto-abrir" aria-label="Ver la foto en grande" onClick={() => { if (deslizo.current) { deslizo.current = false; return; } setGrande(true); }}>
                  <img src={mini(fotos[foto]!, 800)} srcSet={/^\/fotos\//.test(fotos[foto]!) ? `${mini(fotos[foto]!, 800)} 800w, ${mini(fotos[foto]!, 1200)} 1200w` : undefined} sizes="(max-width: 640px) 260px, 640px" fetchPriority="high" alt={`Foto ${foto + 1} de ${fotos.length}: ${a.titulo}`} style={foto === 0 ? { objectPosition: posicionFoco(a.foco) } : undefined}
                    onError={(e) => { e.currentTarget.closest(".foto-main")?.classList.add("foto-rota"); }} onLoad={(e) => { e.currentTarget.closest(".foto-main")?.classList.remove("foto-rota"); }} />
                </button>
                <span className="foto-lupa" aria-hidden="true">Tocá para verla entera</span>
                {fotos.length > 1 && <>
                  <button type="button" className="foto-flecha izq" aria-label="Foto anterior" onClick={() => setFoto((foto - 1 + fotos.length) % fotos.length)}>‹</button>
                  <button type="button" className="foto-flecha der" aria-label="Foto siguiente" onClick={() => setFoto((foto + 1) % fotos.length)}>›</button>
                  <span className="foto-num">{foto + 1} / {fotos.length}</span>
                </>}
              </>
            ) : <div className="sin-foto">Sin foto</div>}
            {a.ejemplo && <span className="tag tag-ej big">Aviso de ejemplo</span>}
          </div>
          {grande && fotos.length > 0 && <Visor fotos={fotos} inicial={foto} onCerrar={(i) => { setFoto(i); setGrande(false); }} />}
          {fotos.length > 1 && (
            <div className="thumbs">
              {fotos.map((f, i) => (
                <button key={f} type="button" aria-label={`Ver foto ${i + 1}`} aria-current={i === foto} onClick={() => setFoto(i)}>
                  <img src={mini(f, 200)} alt="" width={120} height={80} loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="aviso-info">
          <p className="meta"><span className="lugar">{a.pueblo}</span> · {meta}</p>
          <h1>{a.titulo}</h1>
          {a.reservado && <p className="reservado"><b>Reservado.</b> Ya hay alguien que lo señó. Si querés quedar anotado por si se cae, escribile igual.</p>}
          <p className="price big">
            {precioTexto(a)}
            {sufijo(a) && <span> {sufijo(a)}</span>}
          </p>
          {confianza}
          {!!a.condiciones?.expensas && <p className="small expensas">+ $ {fmtNum(a.condiciones.expensas)} de expensas por mes</p>}
          {bajo && a.precioAnterior !== null && (
            <p className="baja">Bajó de precio: antes {a.moneda === "ARS" ? "$" : "USD"} {fmtNum(a.precioAnterior)}</p>
          )}
          {MEJORAS && !FICHA_NUEVA && !a.ejemplo && <Compartir a={a} arriba />}
          {deVacaciones}
          {FICHA_NUEVA && datosLista}
          <Contacto a={a} c={contacto} refBoton={refBoton} />
          {a.publica && (
            <p className="publica">
              <span className="publica-ini" aria-hidden="true">{a.publica.charAt(0).toUpperCase()}</span>
              <span>Publica <b>{a.publica}</b><small>{QUIEN_TEXTO[a.quien]}</small></span>
            </p>
          )}
          {!FICHA_NUEVA && datosLista}
          {condiciones}
          {a.descripcion && <p className="desc">{a.descripcion}</p>}
          {FICHA_NUEVA && !a.ejemplo && <Compartir a={a} arriba />}
          {consejos}
          {mapa}
          {parecidos.length > 0 && <Parecidos avisos={parecidos} />}
          {MEJORAS && !a.ejemplo && <YAhora a={a} />}
          {pie}
          {!MEJORAS && !a.ejemplo && <Compartir a={a} />}
        </div>
      </div>
      <BarraContacto a={a} c={contacto} refBoton={refBoton} />
      {!MEJORAS && otros.estado === "listo" && otros.datos.avisos.some((x) => x.id !== a.id) && (
        <>
          <div className="sec-h"><h2>Más avisos de {R.nombre.toLowerCase()}</h2><a href={ir(R.ruta)}>Ver todos</a></div>
          <div className="grid mini reales">{otros.datos.avisos.filter((x) => x.id !== a.id).slice(0, 4).map((x) => <Tarjeta key={x.id} aviso={x} />)}</div>
        </>
      )}
    </div>
  );
}

/** El teléfono del dueño lo da el backend recién cuando tocan el botón. Lo usan el botón grande y la barra fija del celular. */
/** Garantía, depósito, contrato… lo que más pregunta quien quiere alquilar. */
const QUIEN_TEXTO: Record<AvisoPublico["quien"], string> = { dueno: "Dueño directo", inmobiliaria: "Inmobiliaria", agencia: "Agencia", "": "" };

function Condiciones({ a }: { a: AvisoPublico }) {
  const renglones = a.condiciones ? renglonesCondiciones(a.condiciones) : [];
  return (
    <section className="condiciones" aria-labelledby="cond-t">
      <h2 id="cond-t">Condiciones del alquiler</h2>
      {renglones.length ? (
        <dl>{renglones.map(([que, como]) => <div key={que}><dt>{que}</dt><dd>{como}</dd></div>)}</dl>
      ) : (
        <p className="small">{a.quien === "dueno" || !a.anunciante ? "El dueño no cargó" : "No cargaron"} las condiciones (garantía, depósito, contrato). Preguntá por WhatsApp.</p>
      )}
    </section>
  );
}

type EstadoContacto = ReturnType<typeof useContacto>;

/** "con el dueño", "con la agencia"… según quién publica. */
const conQuien = (q: AvisoPublico["quien"]): string => (q === "agencia" ? "con la agencia" : q === "inmobiliaria" ? "con la inmobiliaria" : q === "dueno" ? "con el dueño" : "");

function BotonWA({ c, corto, quien }: { c: EstadoContacto; corto?: boolean; quien: AvisoPublico["quien"] }) {
  return c.estado === "listo" ? (
    <a className="btn btn-wa" href={c.url} target="_blank" rel="noopener noreferrer">{corto ? "Abrir" : `Abrir WhatsApp ${conQuien(quien)}`.trim()}</a>
  ) : (
    <button type="button" className="btn btn-wa" onClick={() => void c.pedir()} disabled={c.estado === "pidiendo"}>
      {c.estado === "pidiendo" ? "Un segundo…" : corto ? "Consultar" : "Consultar por WhatsApp"}
    </button>
  );
}

/** En revisión: preguntas de un toque para quien no sabe cómo arrancar. Las claves las conoce el servidor. */
const preguntasDe = (a: AvisoPublico): [string, string][] => {
  const l: [string, string][] = [["ver", "¿Cuándo se puede ver?"]];
  if (a.operacion === "venta" && (a.rubro === "vehiculos" || a.rubro === "agro")) l.push(["papeles", "¿Papeles al día?"], ["permuta", a.permuta ? "Tengo para permutar" : "¿Tomás permuta?"]);
  if (a.operacion === "alquiler" && a.rubro !== "vacaciones") l.push(["requisitos", "¿Qué piden para alquilar?"]);
  return l;
};

function Contacto({ a, c, refBoton }: { a: AvisoPublico; c: EstadoContacto; refBoton: RefObject<HTMLDivElement | null> }) {
  if (a.ejemplo)
    return (
      <div className="contacto">
        <button type="button" className="btn btn-wa" disabled>Consultar por WhatsApp</button>
        <p className="nota-ej">Aviso de ejemplo: está para que veas cómo se ve. No tiene un dueño real para contactar.</p>
      </div>
    );
  return (
    <div className="contacto" ref={refBoton}>
      <BotonWA c={c} quien={a.quien} />
      {c.error && <p className="err" role="alert">{c.error}</p>}
      {FICHA_NUEVA && !a.reservado && c.estado !== "listo" && (
        <div className="preguntas" role="group" aria-label="O preguntale algo puntual">
          {preguntasDe(a).map(([k, t]) => <button key={k} type="button" onClick={() => void c.pedir(k)} disabled={c.estado === "pidiendo"}>{t}</button>)}
        </div>
      )}
      <p className="small">Hablás directo con quien publicó. Vidriera Chabás no cobra comisión ni participa de la operación.</p>
    </div>
  );
}

/** En el celular: precio y WhatsApp siempre a mano, mientras el botón grande no está a la vista. */
function BarraContacto({ a, c, refBoton }: { a: AvisoPublico; c: EstadoContacto; refBoton: RefObject<HTMLDivElement | null> }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = refBoton.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver(([e]) => setVisible(!e!.isIntersecting), { threshold: 0 });
    o.observe(el);
    return () => o.disconnect();
  }, [refBoton]);
  if (a.ejemplo) return null;
  return (
    <div className={`barra-wa${visible ? " visible" : ""}`} aria-hidden={!visible} inert={!visible}>
      <span className="barra-wa-precio"><b>{precioTexto(a)}</b>{sufijo(a) && <small> {sufijo(a)}</small>}</span>
      <BotonWA c={c} quien={a.quien} corto />
    </div>
  );
}

/** Link para compartir el aviso por WhatsApp (con foto y título en la vista previa). */
function Compartir({ a, arriba = false }: { a: AvisoPublico; arriba?: boolean }) {
  const link = `${window.location.origin}/a/${a.id}?de=wa`;
  const texto = `${a.titulo} · ${precioTexto(a)}${sufijo(a) ? ` ${sufijo(a)}` : ""} — ${link}`;
  const href = `https://wa.me/?text=${encodeURIComponent(texto)}`;
  // En prueba: al lado del precio, chico, pensado para mandárselo a alguien que anda buscando.
  if (arriba) return <p className="compartir-arriba"><a href={href} target="_blank" rel="noopener noreferrer">↗ Mandáselo a alguien que busca</a></p>;
  return (
    <p className="compartir">
      <a className="btn btn-line" href={href} target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a>
    </p>
  );
}

/** En prueba: hasta 8 avisos parecidos: la misma operación (un alquiler con alquileres), el mismo tipo primero
 * (una moto con motos) y después el precio más cercano. */
function parecidosA(a: AvisoPublico, lista: AvisoPublico[], dolar: number): AvisoPublico[] {
  const p = enPesos(a, dolar);
  const dist = (x: AvisoPublico) => {
    const px = enPesos(x, dolar);
    const precio = p && px ? Math.min(2, Math.abs(Math.log(px / p))) : 2;
    return (slug(x.tipo) === slug(a.tipo) ? 0 : 3) + precio;
  };
  return lista.filter((x) => x.id !== a.id && x.operacion === a.operacion).sort((x, y) => dist(x) - dist(y)).slice(0, 8);
}

/** El pedido de «Avisame» ya completado con lo que estaba mirando. */
function pedidoDe(a: Pick<AvisoPublico, "rubro" | "tipo" | "operacion"> & Partial<Pick<AvisoPublico, "titulo" | "precio" | "moneda">>, suf = ""): Parameters<typeof prepararBusqueda>[0] {
  const tipo = slug(a.tipo), alquiler = a.rubro === "inmuebles" && a.operacion === "alquiler";
  const rubro =
    a.rubro === "vehiculos" ? (tipo === "moto" ? "Moto" : tipo === "auto" || tipo === "camioneta-o-utilitario" ? "Auto o camioneta" : "Otra cosa")
    : a.rubro === "inmuebles" ? (alquiler ? "Casa o departamento para alquilar" : tipo === "terreno" ? "Terreno" : tipo === "galpon-o-local" ? "Galpón o local" : "Casa o departamento para comprar")
    : a.rubro === "agro" ? "Maquinaria agro o herramientas"
    : a.rubro === "vacaciones" ? "Alquiler para vacaciones" : "Otra cosa";
  // Lo que busca, más preciso que el tipo: "Toyota Hilux SRV" en vez de "Camioneta".
  const que = a.titulo && (a.rubro === "vehiculos" || a.rubro === "agro" || a.rubro === "usados") ? tituloCorto(a.titulo).slice(0, 60) : a.tipo;
  return { rubro, que, presupuesto: a.precio ? `hasta ${a.moneda === "USD" ? "USD" : "$"} ${fmtNum(a.precio)}${suf ? ` ${suf}` : ""}` : "" };
}

/** En prueba: tres caminos después del WhatsApp, para no quedarse sin saber qué hacer. */
function YAhora({ a }: { a: AvisoPublico }) {
  const R = RUBROS[a.rubro];
  const tipo = slug(a.tipo);
  const alquiler = a.rubro === "inmuebles" && a.operacion === "alquiler";
  // Vacaciones no tiene filtro por tipo: va a todas.
  const atajo = a.rubro === "vacaciones" ? undefined : (ATAJOS[a.rubro] ?? []).find(([k]) => k === (alquiler ? "alquiler" : tipo));
  const tenes = a.rubro === "vacaciones" ? "¿Tenés una casa para alquilar en vacaciones?" : alquiler ? "¿Tenés uno para alquilar?" : "¿Tenés uno para vender?";
  return (
    <nav className="y-ahora" aria-label="Seguir">
      <a href={atajo ? ir(R.ruta, atajo[0]) : ir(R.ruta)} onClick={olvidarPueblo}><span aria-hidden="true">🔎</span><b>Ver {(atajo ? atajo[1] : R.nombre).toLowerCase()}</b><small>Todos los de la zona</small></a>
      <a href={ir("busco")} onClick={() => prepararBusqueda(pedidoDe(a, sufijo(a)))}><span aria-hidden="true">🔔</span><b>Avisame si entra uno así</b><small>Te escribo por WhatsApp</small></a>
      <a href={ir("publicar", a.rubro)}><span aria-hidden="true">+</span><b>{tenes}</b><small>Publicalo gratis</small></a>
    </nav>
  );
}

function Parecidos({ avisos }: { avisos: AvisoPublico[] }) {
  return (
    <section className="parecidos" aria-labelledby="parecidosT">
      <h2 id="parecidosT">Parecidos</h2>
      <TiraAvisos avisos={avisos} />
    </section>
  );
}

/** Foto a pantalla completa: entera, con flechas, deslizar, teclado y zoom (tocar o rueda; en el celular también pellizcar). */
function Visor({ fotos, inicial, onCerrar }: { fotos: string[]; inicial: number; onCerrar: (i: number) => void }) {
  const [i, setI] = useState(inicial);
  const [zoom, setZoom] = useState(1);
  const [origen, setOrigen] = useState("50% 50%");
  const toque = useRef<{ x: number; y: number } | null>(null);
  useAtrasCierra(true, () => onCerrar(i));
  const ir = (d: number) => { setZoom(1); setI((x) => (x + d + fotos.length) % fotos.length); };
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar(i);
      else if (e.key === "ArrowRight") ir(1);
      else if (e.key === "ArrowLeft") ir(-1);
    };
    window.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", tecla); document.body.style.overflow = antes; };
  });
  const punto = (e: PE<HTMLImageElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setOrigen(`${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
  };
  return (
    <div className="visor" role="dialog" aria-modal="true" aria-label="Fotos del aviso"
      onClick={(e) => { if (e.target === e.currentTarget) onCerrar(i); }}
      onPointerDown={(e) => { toque.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => {
        const t = toque.current; toque.current = null;
        // Con la página agrandada con dos dedos, deslizar mueve la foto: no pasa a la siguiente.
        if (!t || zoom > 1 || e.pointerType === "mouse" || (window.visualViewport?.scale ?? 1) > 1.05) return;
        const dx = e.clientX - t.x;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - t.y)) ir(dx < 0 ? 1 : -1);
      }}
      onWheel={(e) => setZoom((z) => Math.min(4, Math.max(1, z - e.deltaY * 0.002)))}>
      <img key={fotos[i]} src={fotos[i]} alt={`Foto ${i + 1} de ${fotos.length}`} draggable={false}
        className={zoom > 1 ? "con-zoom" : ""} style={{ transform: `scale(${zoom})`, transformOrigin: origen }}
        onPointerMove={(e) => zoom > 1 && punto(e)}
        onClick={(e) => { punto(e); setZoom((z) => (z > 1 ? 1 : 2.5)); }} />
      <button type="button" className="visor-cerrar" aria-label="Cerrar" onClick={() => onCerrar(i)}>✕</button>
      {fotos.length > 1 && <>
        <button type="button" className="visor-flecha izq" aria-label="Foto anterior" onClick={() => ir(-1)}>‹</button>
        <button type="button" className="visor-flecha der" aria-label="Foto siguiente" onClick={() => ir(1)}>›</button>
      </>}
      <p className="visor-pie">{i + 1} / {fotos.length} · {zoom > 1 ? "Tocá para alejar" : "Tocá la foto para acercar"}</p>
    </div>
  );
}

/** Consejos cortos antes de señar un alquiler de vacaciones (las estafas con señas son comunes en temporada). */
/** Consejos cortos según lo que se compra. Cerrado de entrada: está para quien lo busca, sin asustar. */
const CONSEJOS: Record<"vehiculo" | "casa" | "alquiler" | "cosa", string[]> = {
  vehiculo: [
    "Miralo en persona y de día.",
    "Pedí ver el título y el DNI: tiene que estar a nombre de quien vende.",
    "Antes de señar, pedí el informe de dominio en el Registro Automotor: dice si tiene embargos, prendas o denuncia de robo. Las deudas de patente y multas se miran aparte.",
    "Es tuyo recién cuando la transferencia queda inscripta en el Registro Automotor.",
  ],
  casa: ["Visitá el lugar: nunca señes solo por fotos.", "Antes de señar, pedile a una escribanía que mire quién es el dueño y si hay deudas.", "La escritura la hace una escribanía."],
  alquiler: ["Entrá a verlo antes de pagar.", "Pedí algo que muestre que la persona puede alquilarlo.", "Todo pago con recibo, a nombre de quien firma el contrato."],
  cosa: ["Mirala y probala antes de pagar.", "Si te la mandan, no pagues todo por adelantado."],
};
const cualConsejo = (a: AvisoPublico): keyof typeof CONSEJOS => (a.rubro === "vehiculos" ? "vehiculo" : a.rubro === "inmuebles" || a.rubro === "vacaciones" ? (a.operacion === "alquiler" ? "alquiler" : "casa") : "cosa");
/** En revisión: lo que conviene tener en cuenta apenas le escribiste. */
const PARA_IR: Record<keyof typeof CONSEJOS, string> = {
  vehiculo: "Cuando arregles para verlo, que sea de día, y pedile que tenga a mano el título y el DNI.",
  casa: "Arreglá para visitarla antes de hablar de seña.",
  alquiler: "Arreglá para verlo antes de pagar nada.",
  cosa: "Arreglá para verla y probarla antes de pagar.",
};
function AntesDePagar({ a }: { a: AvisoPublico }) {
  const cual = cualConsejo(a);
  const guia = NUEVO && !__VISTA_PREVIA__ ? guiaParaAviso(a) : null;
  return (
    <details className="antes-pagar">
      <summary>Antes de pagar, mirá esto</summary>
      <ul>
        {CONSEJOS[cual].map((c) => <li key={c}>{c}</li>)}
        <li>Desconfiá del apuro y del precio demasiado bajo.</li>
        <li>Nadie de Vidriera te va a pedir plata ni códigos.</li>
      </ul>
      {guia && <p className="small guia-link"><a href={`/guias/${guia.ruta}`}>{guia.texto} →</a></p>}
      <p className="small">Si te estafaron, avisá a tu banco y denunciá: denunciasufeci@mpf.gov.ar.</p>
    </details>
  );
}

function AntesDeSenar() {
  return (
    <aside className="antes-senar" aria-labelledby="senar-t">
      <h2 id="senar-t">Antes de señar</h2>
      <p className="small">En temporada hay estafas con fotos robadas y señas a cuentas falsas. Aunque el dueño sea de la zona, cuidate:</p>
      <ul>
        <li>Pedí una videollamada mostrando la casa.</li>
        <li>Transferí solo a una cuenta a nombre del dueño. No pagues el total antes de entrar.</li>
        <li>Pedí recibo de la seña con fechas, monto y dirección.</li>
        <li>Desconfiá del apuro y de los precios muy bajos.</li>
        <li>¿Lo conocés? Confirmá por otro lado que el número es suyo.</li>
      </ul>
      <p className="small">Acordá todo por escrito y consultá las normas del destino. Vidriera Chabás no cobra ni intermedia pagos. Si te estafan, avisá a tu banco y denunciá en UFECI: denunciasufeci@mpf.gov.ar.</p>
    </aside>
  );
}

