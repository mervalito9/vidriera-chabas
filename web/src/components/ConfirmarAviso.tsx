// Pantalla final de Publicar: quien mandó el aviso confirma por WhatsApp que el número es suyo. Sin eso el aviso no avanza.
// La usan los dos formularios y el link que Felipe manda para recordarlo (/#confirmo--…).
import { Cargando } from "./Tarjeta.tsx";
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { WA_NUMERO } from "../../../shared/config.ts";
import type { EstadoPublicacion } from "../../../shared/tipos.ts";
import { formatearTelefono, linkAppWA, linkWA } from "../../../shared/whatsapp.ts";
import { ErrorApi, admin, estadoPublicacion, pedirLinkDueno, yaMandeElMensaje } from "../api.ts";
import { hrefWA, useSalidaWA } from "../contacto.ts";
import { ir } from "../router.ts";
import { armarSeguimiento, borrarSeguimiento, esLinkDueno, faltaConfirmar, guardarSeguimiento, leerSeguimiento, proximaConsulta, rutaPublicada, type Seguimiento } from "../seguimiento.ts";

const EN_COMPU = !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) && !("ontouchstart" in window && window.innerWidth < 800);

type Estado = EstadoPublicacion["estado"] | "no_esta";

/** Pregunta cómo va: al volver a la página y, mientras `seguido`, cada vez más espaciado hasta cortar. */
function useEstado(s: Seguimiento, seguido: boolean, alInicio: boolean) {
  const [r, setR] = useState<Omit<EstadoPublicacion, "estado"> & { estado: Estado }>({ estado: s.estado === "publicado" && !s.link ? "esperando" : s.estado, id: s.id });
  const [cortado, setCortado] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [preguntando, setPreguntando] = useState(false);
  const hechas = useRef(0), reloj = useRef(0), ultima = useRef(0), enCurso = useRef(false), viva = useRef(true);
  const fin = r.estado === "publicado";
  const sigue = seguido && !fin && r.estado === "esperando";

  const consultar = useCallback(async () => {
    if (enCurso.current) return;
    enCurso.current = true;
    ultima.current = Date.now();
    setPreguntando(true);
    try {
      const n = await estadoPublicacion(s.seguimiento);
      if (!viva.current) return;
      setFallo(false);
      setR(n);
      const g = leerSeguimiento();
      if (g?.id === s.id) guardarSeguimiento({ ...g, estado: n.estado, ...(n.estado === "publicado" ? { salio: undefined } : {}) });
    } catch (e) {
      if (!viva.current) return;
      if (e instanceof ErrorApi && e.status === 404) { borrarSeguimiento(); setR({ estado: "no_esta", id: s.id }); } else setFallo(true);
    } finally {
      enCurso.current = false;
      if (viva.current) setPreguntando(false);
    }
  }, [s.id, s.seguimiento]);

  const programar = useCallback(() => {
    window.clearTimeout(reloj.current);
    const ms = proximaConsulta(hechas.current);
    if (ms === null) return setCortado(true);
    reloj.current = window.setTimeout(() => {
      if (document.visibilityState === "hidden") return; // al volver se pregunta y se programa de nuevo
      hechas.current++;
      void consultar().then(() => { if (viva.current) programar(); });
    }, ms);
  }, [consultar]);

  useEffect(() => {
    if (!sigue) return;
    hechas.current = 0;
    setCortado(false);
    programar();
    return () => window.clearTimeout(reloj.current);
  }, [sigue, programar]);
  useEffect(() => { viva.current = true; if (alInicio) void consultar(); return () => { viva.current = false; }; }, []);
  /** Volvió a la página (o tocó «Fijarse ahora»): pregunta ya y arranca la espera de nuevo. */
  const yaMismo = useCallback(() => {
    if (sigue) { hechas.current = 0; setCortado(false); programar(); }
    void consultar();
  }, [sigue, programar, consultar]);
  useEffect(() => {
    if (fin) return;
    const volvio = () => { if (document.visibilityState === "visible" && Date.now() - ultima.current > 1500) yaMismo(); };
    const eventos = [[document, "visibilitychange"], [window, "pageshow"], [window, "focus"], [window, "online"]] as const;
    for (const [d, e] of eventos) d.addEventListener(e, volvio);
    return () => { for (const [d, e] of eventos) d.removeEventListener(e, volvio); };
  }, [fin, yaMismo]);
  return { r, cortado, fallo, preguntando, yaMismo };
}

export function ConfirmarAviso({ s, telefono, retomado, onOtro }: { s: Seguimiento; telefono: string; retomado: boolean; onOtro: () => void }) {
  const volviendo = retomado && !!s.salio;
  const wa = useSalidaWA(volviendo ? "volvio" : "");
  const [aMano, setAMano] = useState(EN_COMPU); // el código y el número a la vista
  const [mando, setMando] = useState(!!s.mando);
  const auto = s.verificar.automatico;
  // Se pregunta solo cuando hay algo que esperar: ya tocó WhatsApp o está mandando el código desde otro teléfono.
  const e = useEstado(s, auto && (wa.fase !== "" || aMano), retomado);
  const estado: Estado | "mandado" = e.r.estado === "esperando" && mando && !e.r.otroNumero ? "mandado" : e.r.estado;
  const cabeza = useRef<HTMLHeadingElement>(null);
  const antes = useRef(estado);
  useEffect(() => { if (antes.current !== estado) { antes.current = estado; cabeza.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); } }, [estado]);
  const fin = e.r.fin ?? s.fin; // Felipe pudo corregir el número
  const quien = telefono.replace(/\D/g, "").endsWith(fin) && telefono ? <b className="cv-num">{formatearTelefono(telefono)}</b> : <>número terminado en <b>{fin}</b></>;
  const yaLoMande = () => { setMando(true); void yaMandeElMensaje(s.seguimiento).catch(() => {}); void e.yaMismo(); guardarSeguimiento({ ...(leerSeguimiento() ?? s), mando: true }); };
  const alSalir = () => { guardarSeguimiento({ ...(leerSeguimiento() ?? s), salio: Date.now() }); wa.salir(); };
  const ficha = (falta: string) => <p className="listo-aviso"><b>{s.titulo}</b><span>Aviso n.º {s.id} · {falta}</span></p>;
  const pie = <>
    <p><button type="button" className="btn btn-line" onClick={onOtro}>Publicar otro aviso</button></p>
    <p><a className="linkbtn" href={ir("inicio")}>Volver al inicio</a></p>
  </>;

  if (estado === "publicado") return <Publicado s={s} telefono={telefono} ruta={rutaPublicada(e.r.link, s.id)} cabeza={cabeza} pie={pie} />;
  if (estado === "no_esta")
    return (
      <div className="wrap prose listo cv">
        <h1 ref={cabeza} tabIndex={-1}>Este aviso <em>ya no está.</em></h1>
        <p>Si todavía lo querés publicar, cargalo de nuevo o <a target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, `Hola Felipe! Te escribo por mi aviso n.º ${s.id} en Vidriera Chabás.`)}>escribime</a>.</p>
        {pie}
      </div>
    );
  if (estado === "revisando" || estado === "a_mano")
    return (
      <div className="wrap prose listo cv" aria-live="polite">
        <h1 ref={cabeza} tabIndex={-1}>{estado === "revisando" ? <>Listo, <em>sos vos.</em></> : <>Ya tengo <em>tu aviso.</em></>}</h1>
        {ficha("lo reviso yo")}
        <p>{estado === "revisando" && "Tu número ya está confirmado. "}Miro el aviso y, si está todo bien, lo publico, normalmente en el día. Te aviso por WhatsApp al {quien}, con el link para que lo compartas.</p>
        <p><a className="btn btn-wa" target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, `Hola Felipe! Te escribo por mi aviso n.º ${s.id} en Vidriera Chabás.`)}>Mandarme más fotos o un cambio</a></p>
        {pie}
      </div>
    );
  if (estado === "mandado")
    return (
      <div className="wrap prose listo cv" aria-live="polite">
        <h1 ref={cabeza} tabIndex={-1}>Gracias. <em>Ahora sigo yo.</em></h1>
        {ficha("miro tu mensaje")}
        <p>Cuando veo tu mensaje, reviso el aviso y lo publico, normalmente en el día. Te aviso por WhatsApp al {quien}, con el link para que lo compartas.</p>
        <p className="small">Si el mensaje no salió, el aviso no avanza. <a href={hrefWA(s.verificar.link)} onClick={alSalir}>Mandarlo de nuevo</a>.</p>
        {pie}
      </div>
    );

  const abrir = (texto: string) => <a className="btn btn-wa btn-xl" href={hrefWA(s.verificar.link)} {...(EN_COMPU ? { target: "_blank", rel: "noopener noreferrer" } : {})} onClick={alSalir}>{texto}</a>;
  return (
    <div className="wrap prose listo cv">
      <h1 ref={cabeza} tabIndex={-1}>Confirmá que <em>sos vos.</em></h1>
      {ficha("falta este paso")}
      <p><b>Tu aviso está guardado, pero no avanza hasta que mandes este mensaje.</b> Lo pido para que nadie publique con un número ajeno.</p>
      {e.r.otroNumero && <div className="cv-caja cv-ojo" role="alert"><span>Me llegó el código desde otro número. Tiene que salir del {quien}, que es el que pusiste en el aviso.</span></div>}
      {aMano ? <Codigo s={s} quien={quien} /> : <p>Tocá el botón: se abre WhatsApp con el mensaje escrito. Mandalo como está, desde el {quien}.</p>}
      {wa.fase === "" && !aMano && abrir("Confirmar por WhatsApp")}
      {wa.fase === "abriendo" && !aMano && abrir("Abriendo WhatsApp…")}
      {(wa.fase === "volvio" || aMano) && (auto
        ? <Espera e={e} texto="Esperando tu mensaje…" corte="Todavía no me llegó. Fijate que lo hayas mandado, y desde el mismo número que pusiste en el aviso." />
        : <div className="cv-caja" role="status"><b>¿Mandaste el mensaje?</b><button type="button" className="btn btn-wa cv-sin-ico" onClick={yaLoMande}>Sí, ya lo mandé</button></div>)}
      {wa.fase === "volvio" && !aMano && <p><a className="btn btn-line" href={hrefWA(s.verificar.link)} onClick={alSalir}>Abrir WhatsApp otra vez</a></p>}
      {wa.fase === "no-abrio" && !aMano && <div className="cv-caja" role="status"><b>¿No se abrió WhatsApp?</b><a className="btn btn-wa" href={linkAppWA(s.verificar.link)} onClick={alSalir}>Probar de nuevo</a></div>}
      {aMano
        ? EN_COMPU && <p>¿Usás WhatsApp en esta compu con ese número? <a href={s.verificar.link} target="_blank" rel="noopener noreferrer" onClick={alSalir}>Abrilo acá</a>.</p>
        : <p><button type="button" className="linkbtn" onClick={() => setAMano(true)}>{wa.fase === "" ? "Estoy en una compu o no se me abre" : "No se me abre: mandarlo a mano"}</button></p>}
      <p className="small">Después reviso el aviso y, cuando sale, te aviso por WhatsApp. La próxima vez, con este celular y este número, no te lo pido de nuevo por 90 días.</p>
      <p className="small">¿Pusiste mal el número? <a target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, `Hola Felipe! En mi aviso n.º ${s.id} de Vidriera Chabás puse mal el número de WhatsApp.`)}>Escribime y lo corrijo</a>.</p>
      {pie}
    </div>
  );
}

function Espera({ e, texto, corte }: { e: ReturnType<typeof useEstado>; texto: string; corte: string }) {
  return (
    <div className="cv-caja" role="status">
      {e.cortado ? <span>{corte}</span> : <span className="cv-espera"><i aria-hidden="true" />{texto}</span>}
      {e.fallo && <span className="small">No pude consultar. Fijate la conexión.</span>}
      {(e.cortado || e.fallo) && <button type="button" className="btn btn-line" disabled={e.preguntando} onClick={e.yaMismo}>Fijarse ahora</button>}
    </div>
  );
}

/** El mensaje y el número a la vista, para mandarlo desde el teléfono. */
function Codigo({ s, quien }: { s: Seguimiento; quien: ReactNode }) {
  const [copiado, setCopiado] = useState("");
  const m = /wa\.me\/(\d+)\?text=(.*)$/.exec(s.verificar.link);
  const numero = formatearTelefono(m?.[1] ?? "");
  let mensaje = s.verificar.codigo;
  try { mensaje = decodeURIComponent(m?.[2] ?? "") || mensaje; } catch { /* queda el código solo */ }
  const copiar = async (que: string, texto: string) => {
    const ok = await navigator.clipboard?.writeText(texto).then(() => true, () => false);
    setCopiado(ok ? `Listo, ${que} copiado.` : "No se pudo copiar solo: mantené el dedo sobre el texto.");
  };
  return (
    <div className="cv-caja">
      <span>Desde el WhatsApp del {quien}, mandale este código al <b className="cv-num">{numero}</b>:</span>
      <b className="cv-codigo">{s.verificar.codigo}</b>
      <div className="cv-btns">
        <button type="button" className="btn btn-line" onClick={() => void copiar("mensaje", mensaje)}>Copiar mensaje</button>
        <button type="button" className="btn btn-line" onClick={() => void copiar("número", numero)}>Copiar número</button>
      </div>
      {copiado && <span className="small" role="status">{copiado}</span>}
    </div>
  );
}

function Publicado({ s, telefono, ruta, cabeza, pie }: { s: Seguimiento; telefono: string; ruta: string; cabeza: RefObject<HTMLHeadingElement | null>; pie: ReactNode }) {
  const url = `${window.location.origin}${ruta}?de=wa`;
  const [mio, setMio] = useState<string | null | "falla" | "perdido" | undefined>(s.link); // undefined = pidiéndolo; null = no hay
  const pidiendo = useRef(false);
  const traer = useCallback(async () => {
    if (pidiendo.current) return;
    pidiendo.current = true;
    const g = leerSeguimiento(), propio = g?.id === s.id ? g : null;
    if (propio) guardarSeguimiento({ ...propio, pidio: true });
    try {
      const { link } = await pedirLinkDueno(s.seguimiento);
      // Queda en este celular (3 días) por si toca «Ver mi aviso» antes de guardarlo.
      if (esLinkDueno(link)) { if (propio) guardarSeguimiento({ ...propio, estado: "publicado", link }); setMio(link); }
      else { if (propio) borrarSeguimiento(); setMio(propio?.pidio ? "perdido" : null); }
    } catch (e) { setMio(e instanceof ErrorApi && e.status === 404 ? null : "falla"); }
    pidiendo.current = false;
  }, [s.id, s.seguimiento]);
  useEffect(() => { if (!s.link) void traer(); }, []);
  const compartir = (e: MouseEvent) => {
    if (typeof navigator.share !== "function") return; // sigue el link a WhatsApp
    e.preventDefault();
    navigator.share({ title: s.titulo, url }).catch((x: unknown) => { if ((x as Error)?.name !== "AbortError") window.location.assign(hrefWA(waCompartir)); });
  };
  const waCompartir = `https://wa.me/?text=${encodeURIComponent(`${s.titulo}\n${url}`)}`;
  return (
    <div className="wrap prose listo cv" aria-live="polite">
      <h1 ref={cabeza} tabIndex={-1}>Tu aviso <em>ya está publicado.</em></h1>
      <p className="listo-aviso"><b>{s.titulo}</b><span>Aviso n.º {s.id} · {window.location.host}{ruta}</span></p>
      <div className="cv-btns"><a className="btn btn-main" href={ruta}>Ver mi aviso</a><a className="btn btn-line" href={hrefWA(waCompartir)} onClick={compartir}>Compartirlo</a></div>
      {esLinkDueno(mio) && <LinkDueno link={mio} titulo={s.titulo} telefono={telefono} />}
      {mio === "falla" && <div className="cv-caja"><span>No pude traer el link para manejar tu aviso. Fijate la conexión.</span><button type="button" className="btn btn-line" onClick={() => void traer()}>Probar de nuevo</button></div>}
      {mio === "perdido" && <div className="cv-caja"><span>El link para manejar tu aviso se entrega una sola vez y puede no haber llegado.</span><a className="btn btn-wa" href={linkWA(WA_NUMERO, `Hola Felipe! Necesito el link para manejar mi aviso n.º ${s.id} en Vidriera Chabás.`)} target="_blank" rel="noopener noreferrer">Pedírmelo</a></div>}
      <p>Te escriben directo a tu WhatsApp.{!esLinkDueno(mio) && " Si se vende o se alquila, avisame y lo bajo. Guardate el link para compartirlo cuando quieras."}</p>
      {pie}
    </div>
  );
}

/** El link privado, para que se lo guarde. Con su número a mano, WhatsApp abre el chat con uno mismo. */
function LinkDueno({ link, titulo, telefono }: { link: string; titulo: string; telefono: string }) {
  const [dice, setDice] = useState("");
  const texto = `Mi link privado para manejar «${titulo}» en Vidriera Chabás (no reenviar):\n${link}`;
  const wa = linkWA(telefono, texto) || `https://wa.me/?text=${encodeURIComponent(texto)}`;
  const copiar = async () => setDice((await navigator.clipboard?.writeText(link).then(() => true, () => false)) ? "Listo, copiado." : "No se pudo copiar solo: mantené el dedo sobre el link.");
  return (
    <div className="cv-caja">
      <b>Tu link privado</b>
      <span>Guardalo: con este link cambiás el precio o avisás que lo vendiste.</span>
      <a className="cv-link" href={link}>{link.replace(/^https?:\/\//, "")}</a>
      <div className="cv-btns">
        <a className="btn btn-wa" href={hrefWA(wa)} {...(EN_COMPU ? { target: "_blank", rel: "noopener noreferrer" } : {})}>Mandármelo</a>
        <button type="button" className="btn btn-line" onClick={() => void copiar()}>Copiar link</button>
      </div>
      {dice && <span className="small" role="status">{dice}</span>}
      <span className="small">No lo reenvíes: quien lo tenga puede cambiar tu aviso.</span>
    </div>
  );
}

/** En la portada y en Publicar: quedó un aviso por confirmar en este celular. */
export function RetomarAviso({ enPortada }: { enPortada?: boolean }) {
  const [s, setS] = useState(leerSeguimiento);
  if (!s || (enPortada && !faltaConfirmar(s))) return null;
  const falta = faltaConfirmar(s);
  return (
    <div className={enPortada ? "wrap cv-retomar" : undefined}>
      <p className="borrador-aviso" role="status">
        <span>{falta ? "Te falta un paso para publicar" : "Tu último aviso:"} <b>{s.titulo}</b>.</span>
        <span className="cv-acc"><a className="linkbtn" href={ir("publicar", "confirmar")}>{falta ? "Confirmar mi número" : "Ver cómo va"}</a><button type="button" className="linkbtn" onClick={() => { borrarSeguimiento(); setS(null); }}>Quitar</button></span>
      </p>
    </div>
  );
}

/** /#confirmo--<seguimiento>: el link que manda Felipe para recordarlo. Anda en cualquier celular. */
export function ConfirmarPorLink({ seguimiento }: { seguimiento: string }) {
  const [s, setS] = useState<Seguimiento | "no" | "falla" | null>(null);
  const traer = useCallback(async () => {
    setS(null);
    try {
      const r = await estadoPublicacion(seguimiento), n = armarSeguimiento({ id: r.id, seguimiento, verificar: r.verificar }, r.titulo ?? "", r.fin ?? "");
      if (!n) return setS("no");
      const ya = leerSeguimiento(), este = ya?.id === n.id ? { ...ya, estado: r.estado } : { ...n, estado: r.estado };
      guardarSeguimiento(este);
      // Desde acá es la pantalla de siempre: el link no queda a la vista ni se comparte sin querer.
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${ir("publicar", "confirmar")}`);
      setS(este);
    } catch (e) { setS(e instanceof ErrorApi && e.status === 404 ? "no" : "falla"); }
  }, [seguimiento]);
  useEffect(() => { void traer(); }, [traer]);
  if (s === null) return <Cargando />;
  if (s === "no") return <div className="wrap prose listo"><h1>No encuentro <em>ese aviso.</em></h1><p>Puede que ya no esté. <a target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, "Hola Felipe! Te escribo por mi aviso en Vidriera Chabás.")}>Escribime</a> y lo vemos.</p></div>;
  if (s === "falla") return <div className="wrap prose listo"><h1>No pude abrir <em>tu aviso.</em></h1><p>Fijate la conexión.</p><button type="button" className="btn btn-main" onClick={() => void traer()}>Probar de nuevo</button></div>;
  return <ConfirmarAviso s={s} telefono="" retomado onOtro={() => { window.location.hash = ir("publicar"); window.location.reload(); }} />;
}

/** /#confirmar--CODIGO va en el mensaje que le llega a Felipe. Quien no entró al panel no se entera de nada, ni de si el código existe. */
export function LinkDeFelipe({ codigo }: { codigo: string }) {
  const [no, setNo] = useState(false);
  const panel = ir("admin", /^VC-[A-Z0-9]{6}$/i.test(codigo) ? `confirmar-${codigo.toUpperCase()}` : "avisos");
  useEffect(() => { admin.sesion().then((r) => (r.ok ? window.location.replace(panel) : setNo(true)), () => setNo(true)); }, [panel]);
  if (!no) return <Cargando />;
  return (
    <div className="wrap prose listo">
      <h1>Este link es <em>para Felipe.</em></h1>
      <p>Si mandaste el mensaje, ya está: no tenés que tocar nada más. Reviso tu aviso y te aviso por WhatsApp.</p>
      <p><a className="btn btn-main" href={ir("inicio")}>Ver los avisos</a></p>
      <p className="small"><a href={panel}>Entrar al panel</a></p>
    </div>
  );
}
