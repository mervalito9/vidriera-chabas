// Pantalla final de Publicar cuando se puede confirmar por WhatsApp (el servidor mandó `verificar`). La usan los dos formularios.
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { WA_NUMERO } from "../../../shared/config.ts";
import type { EstadoPublicacion } from "../../../shared/tipos.ts";
import { formatearTelefono, linkAppWA, linkWA } from "../../../shared/whatsapp.ts";
import { ErrorApi, estadoPublicacion, pedirLinkDueno } from "../api.ts";
import { hrefWA, useSalidaWA } from "../contacto.ts";
import { ir } from "../router.ts";
import { borrarSeguimiento, esLinkDueno, faltaConfirmar, guardarSeguimiento, leerSeguimiento, proximaConsulta, rutaPublicada, type Seguimiento } from "../seguimiento.ts";

const EN_COMPU = !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) && !("ontouchstart" in window && window.innerWidth < 800);

/** Pregunta cómo va: al volver a la página y, mientras `seguido`, cada vez más espaciado hasta cortar. */
function useEstado(s: Seguimiento, seguido: boolean, alInicio: boolean) {
  const [r, setR] = useState<EstadoPublicacion>({ estado: s.estado === "publicado" && !s.link ? "esperando" : s.estado, id: s.id });
  const [cortado, setCortado] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [preguntando, setPreguntando] = useState(false);
  const hechas = useRef(0), reloj = useRef(0), ultima = useRef(0), enCurso = useRef(false), viva = useRef(true);
  const fin = r.estado === "publicado";
  const sigue = seguido && !fin && r.estado !== "a_mano";

  const consultar = useCallback(async () => {
    if (enCurso.current) return;
    enCurso.current = true;
    ultima.current = Date.now();
    setPreguntando(true);
    try {
      let n = await estadoPublicacion(s.seguimiento);
      // Si el sitio no puede confirmar solo, el servidor dice «a mano» desde el principio: todavía hay que preguntarle si lo mandó.
      if (!s.verificar.automatico && n.estado === "a_mano") n = { ...n, estado: "esperando" };
      if (!viva.current) return;
      setFallo(false);
      setR(n);
      const g = leerSeguimiento();
      if (g?.id === s.id) guardarSeguimiento({ ...g, estado: n.estado, ...(n.estado === "publicado" ? { salio: undefined } : {}) });
    } catch (e) {
      if (!viva.current) return;
      // El servidor ya no lo sigue (venció o no lo conoce): el aviso queda en manos de Felipe.
      if (e instanceof ErrorApi && e.status === 404) { borrarSeguimiento(); setR({ estado: "a_mano", id: s.id }); } else setFallo(true);
    } finally {
      enCurso.current = false;
      if (viva.current) setPreguntando(false);
    }
  }, [s.id, s.seguimiento, s.verificar.automatico]);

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
  const estado: EstadoPublicacion["estado"] = e.r.estado === "esperando" && mando ? "a_mano" : e.r.estado;
  const cabeza = useRef<HTMLHeadingElement>(null);
  const antes = useRef(estado);
  useEffect(() => { if (antes.current !== estado) { antes.current = estado; cabeza.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); } }, [estado]);
  const quien = telefono ? <b className="cv-num">{formatearTelefono(telefono)}</b> : <>número terminado en <b>{s.fin}</b></>;
  const yaLoMande = () => { setMando(true); guardarSeguimiento({ ...(leerSeguimiento() ?? s), mando: true }); };
  const alSalir = () => { guardarSeguimiento({ ...(leerSeguimiento() ?? s), salio: Date.now() }); wa.salir(); };
  const ficha = (falta: string) => <p className="listo-aviso"><b>{s.titulo}</b><span>Aviso n.º {s.id} · {falta}</span></p>;
  const pie = <>
    <p><button type="button" className="btn btn-line" onClick={onOtro}>Publicar otro aviso</button></p>
    <p><a className="linkbtn" href={ir("inicio")}>Volver al inicio</a></p>
  </>;

  if (estado === "publicado") return <Publicado s={s} telefono={telefono} ruta={rutaPublicada(e.r.link, s.id)} cabeza={cabeza} pie={pie} />;
  if (estado === "revisando")
    return (
      <div className="wrap prose listo cv" aria-live="polite">
        <h1 ref={cabeza} tabIndex={-1}>Listo, <em>sos vos.</em></h1>
        {ficha("en revisión")}
        <p>Me llegó tu mensaje. {auto ? "Ahora el aviso pasa una revisión automática. Si está todo bien, sale solo; si algo no queda claro, lo miro yo." : "Ahora falta la revisión. Cuando sale, te aviso por WhatsApp."}</p>
        {auto && <Espera e={e} texto="Revisando el aviso…" corte="Está tardando más de lo normal. No hace falta que esperes acá: el aviso no se pierde." />}
        {pie}
      </div>
    );
  if (estado === "a_mano")
    return (
      <div className="wrap prose listo cv" aria-live="polite">
        <h1 ref={cabeza} tabIndex={-1}>Ya tengo <em>tu aviso.</em></h1>
        {ficha("lo reviso yo")}
        <p>Lo miro y, si está todo bien, lo publico, normalmente en el día. Te aviso por WhatsApp al {quien}, con el link para que lo compartas.</p>
        <p><a className="btn btn-wa" target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, `Hola Felipe! Te escribo por mi aviso n.º ${s.id} en Vidriera Chabás.`)}>Mandarme más fotos o un cambio</a></p>
        {pie}
      </div>
    );

  const abrir = (texto: string) => <a className="btn btn-wa btn-xl" href={hrefWA(s.verificar.link)} {...(EN_COMPU ? { target: "_blank", rel: "noopener noreferrer" } : {})} onClick={alSalir}>{texto}</a>;
  return (
    <div className="wrap prose listo cv">
      <h1 ref={cabeza} tabIndex={-1}>Confirmá que <em>sos vos.</em></h1>
      {ficha("falta que lo confirmes")}
      {aMano ? <Codigo s={s} quien={quien} /> : <p>Tocá el botón: se abre WhatsApp con un mensaje escrito. <b>Mandalo como está</b>, desde el {quien}.</p>}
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
      <p className="small">{auto ? "Así sé que el número es tuyo. Después el aviso pasa una revisión automática y, si está todo bien, sale solo. Si algo no queda claro, lo miro yo." : "Así sé que el número es tuyo. Después lo reviso y te aviso por WhatsApp cuando sale."} Si no podés confirmarlo, el aviso me llega igual y lo reviso a mano.</p>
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
        <span>{falta ? "Te falta confirmar tu aviso" : "Tu último aviso"} <b>{s.titulo}</b>.</span>
        <span className="cv-acc"><a className="linkbtn" href={ir("publicar", "confirmar")}>{falta ? "Confirmarlo" : "Ver cómo va"}</a><button type="button" className="linkbtn" onClick={() => { borrarSeguimiento(); setS(null); }}>Quitar</button></span>
      </p>
    </div>
  );
}
