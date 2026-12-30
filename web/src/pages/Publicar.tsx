import { useEffect, useRef, useState } from "react";
import { borrarBorrador, guardarFotosBorrador, guardarTexto, leerFotosBorrador, leerTexto, tieneAlgo } from "../borrador.ts";
import { RUBROS, WA_NUMERO, diasDeVigencia } from "../../../shared/config.ts";
import type { ErrorCampo, NuevoAviso, RubroId } from "../../../shared/tipos.ts";
import { linkWA, numeroWA } from "../../../shared/whatsapp.ts";
import { ErrorApi, SinServidor, comoSePublica, conServidor, pedirDemanda, publicar } from "../api.ts";
import { claveDemanda } from "../../../shared/demanda.ts";
import { formatearTelefono } from "../../../shared/whatsapp.ts";
import { conTitulo, mensajeParaFelipe } from "../components/form/asistente.ts";
import { Buscan, FormPasos } from "../components/form/FormPasos.tsx";
import { FormAviso, mensajeWhatsApp, valoresIniciales, type ValoresForm } from "../components/form/FormAviso.tsx";
import { FormUsado } from "../components/form/FormUsado.tsx";
import { ConfirmarAviso, RetomarAviso } from "../components/ConfirmarAviso.tsx";
import { FaltaWhatsApp } from "../components/Pueblos.tsx";
import { useCarga, useTitulo } from "../hooks.ts";
import { NUEVO, PORTADA_NUEVA } from "../pruebas.ts";
import { ir } from "../router.ts";
import { armarSeguimiento, equipo, guardarSeguimiento, leerSeguimiento, vuelveDeWhatsApp, type Seguimiento } from "../seguimiento.ts";

export function Publicar({ rubro }: { rubro: string }) {
  useTitulo("Publicar gratis");
  const servidor = useCarga(() => conServidor(), []);
  // Lo que promete el formulario depende de si hoy los avisos pueden salir solos. Sin respuesta: el texto de siempre.
  const comoSale = useCarga(comoSePublica, []);
  const automatica = comoSale.estado === "listo" && comoSale.datos.automatica;
  const hayServidor = servidor.estado === "listo" && servidor.datos;
  // #publicar--alquiler: link directo para quien alquila su casa.
  const alquiler = rubro === "alquiler";
  const rubroInicial = alquiler ? "inmuebles" : Object.hasOwn(RUBROS, rubro) ? (rubro as RubroId) : "";
  // Si había dejado un aviso a medias (recargó, volvió atrás), sigue donde estaba. Si ahora entró a publicar otra cosa, no.
  const [previo, setPrevio] = useState<ValoresForm | null>(() => {
    const b = leerTexto();
    return b && (!rubroInicial || !b.rubro || (b.rubro === rubroInicial && (!alquiler || b.operacion === "alquiler"))) ? b : null;
  });
  const iniciales = (): ValoresForm => ({ ...valoresIniciales(rubroInicial), ...(alquiler ? { operacion: "alquiler" as const, moneda: "ARS" as const } : {}) });
  const [v, setV] = useState<ValoresForm>(() => (previo ? { ...iniciales(), ...previo } : iniciales()));
  const demanda = useCarga(() => (NUEVO ? pedirDemanda() : Promise.resolve({})), []);
  const hayDemanda = demanda.estado === "listo" ? demanda.datos : {};
  const [vuelta, setVuelta] = useState(0); // «Empezar de cero»: el formulario por pasos vuelve al primero
  const fotosGuardadas = useRef(v.fotos);
  useEffect(() => {
    if (previo) void leerFotosBorrador().then((f) => { if (f.length) setV((x) => (x.fotos.length ? x : { ...x, fotos: (fotosGuardadas.current = f) })); });
  }, []);
  const [enviando, setEnviando] = useState(false);
  const [errores, setErrores] = useState<ErrorCampo[]>([]);
  const [error, setError] = useState("");
  const [resultado, setResultado] = useState<{ tipo: "ok"; id: number; seg?: Seguimiento | null; retomado?: boolean } | { tipo: "whatsapp" } | null>(() => {
    // Volvió a confirmar un aviso ya mandado: desde el cartel, o porque WhatsApp se cargó encima de la página.
    const s = vuelveDeWhatsApp() ?? (rubro === "confirmar" ? leerSeguimiento() : null);
    return s && { tipo: "ok", id: s.id, seg: s, retomado: true };
  });
  useEffect(() => { if (resultado?.tipo !== "ok" && tieneAlgo(v)) guardarTexto(v); }, [v, resultado]);
  useEffect(() => {
    if (v.fotos === fotosGuardadas.current) return;
    fotosGuardadas.current = v.fotos;
    guardarFotosBorrador(v.fotos);
  }, [v.fotos]);
  const cambiar = (n: ValoresForm) => { setV(n); if (errores.length) setErrores([]); };
  /** Formulario vacío. «Otro aviso» conserva nombre, WhatsApp y pueblo, que son los mismos. */
  const vaciar = (otro: boolean) => {
    borrarBorrador();
    setPrevio(null);
    if (NUEVO) window.history.replaceState({ ...(window.history.state as object | null), paso: 0, hondo: 0 }, "");
    setVuelta((x) => x + 1);
    const n = otro ? valoresIniciales("") : iniciales();
    setV(otro ? { ...n, nombre: v.nombre, telefono: v.telefono, ...(v.rubro === "vacaciones" ? {} : { pueblo: v.pueblo, puebloOtro: v.puebloOtro }) } : n);
    setErrores([]);
    setError("");
    setResultado(null);
    if (rubro === "confirmar") window.history.replaceState(window.history.state, "", ir("publicar"));
    window.scrollTo(0, 0);
  };
  // Con «¡Listo!» en pantalla, tocar «Publicar gratis» en el menú no cambia la dirección: hay que empezar de nuevo acá.
  useEffect(() => {
    if (resultado?.tipo !== "ok") return;
    const al = (e: MouseEvent) => { if (e.target instanceof Element && e.target.closest('a[href^="#publicar"]')) vaciar(true); };
    document.addEventListener("click", al);
    return () => document.removeEventListener("click", al);
  }, [resultado]);
  const linkMensaje = linkWA(WA_NUMERO, (NUEVO ? mensajeParaFelipe : mensajeWhatsApp)(v));

  const enviar = async (a: NuevoAviso) => {
    if (!hayServidor) {
      setResultado({ tipo: "whatsapp" });
      return;
    }
    setEnviando(true);
    setError("");
    setErrores([]);
    try {
      const r = await publicar(a, equipo());
      const seg = armarSeguimiento(r, (NUEVO ? conTitulo(v).titulo : v.titulo).trim(), v.telefono);
      if (seg) guardarSeguimiento(seg);
      setResultado({ tipo: "ok", id: r.id, seg });
      borrarBorrador();
      // El «atrás» del celular desde «¡Listo!» sale del formulario, no repasa los pasos.
      const pasos = NUEVO ? (window.history.state as { hondo?: number } | null)?.hondo : 0;
      if (pasos) window.history.go(-pasos);
      window.scrollTo(0, 0);
    } catch (e) {
      if (e instanceof SinServidor) setResultado({ tipo: "whatsapp" });
      else if (e instanceof ErrorApi) {
        setErrores(e.campos);
        setError(e.campos.length ? "" : e.message);
      } else setError("Algo salió mal. Probá de nuevo.");
    } finally {
      setEnviando(false);
    }
  };

  if (resultado?.tipo === "ok" && resultado.seg)
    return <ConfirmarAviso key={resultado.id} s={resultado.seg} telefono={resultado.retomado ? "" : v.telefono} retomado={!!resultado.retomado} onOtro={() => vaciar(true)} />;
  if (NUEVO && resultado?.tipo === "ok")
    return (
      <div className="wrap prose listo">
        <h1>¡Listo! Ya tengo <em>tu aviso.</em></h1>
        <p className="listo-aviso"><b>{conTitulo(v).titulo}</b><span>Aviso n.º {resultado.id} · falta que lo revise</span></p>
        <h2>Qué pasa ahora</h2>
        <ol className="pp-ahora">
          <li><b>Lo reviso y lo publico</b>, normalmente en el día.</li>
          <li><b>Te aviso por WhatsApp</b> al {formatearTelefono(v.telefono)}, con el link para que lo compartas.</li>
          <li><b>Te escriben directo a vos.</b> Queda {diasDeVigencia(v.rubro)} días. Si se vende o se alquila antes, avisame y lo bajo.</li>
        </ol>
        <Buscan demanda={hayDemanda} clave={claveDemanda(v.rubro, v.tipo, v.operacion)} />
        {numeroWA(WA_NUMERO) && <p><a className="btn btn-wa" target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, `Hola Felipe! Acabo de mandar mi aviso (n.º ${resultado.id}) en Vidriera Chabás.`)}>Mandarme más fotos o un cambio</a></p>}
        <p><button type="button" className="btn btn-line" onClick={() => vaciar(true)}>Publicar otro aviso</button></p>
        <p><a className="linkbtn" href={ir("inicio")}>Volver al inicio</a></p>
      </div>
    );
  if (resultado?.tipo === "ok")
    return (
      <div className="wrap prose listo">
        <img src="assets/img/isotipo-claro.svg" alt="" width={80} height={91} />
        <h1>¡Listo! Recibimos <em>tu aviso.</em></h1>
        <p>Lo reviso y, cuando esté publicado, te aviso por WhatsApp.</p>
        <p className="listo-aviso"><b>{v.titulo.trim()}</b><span>Aviso n.º {resultado.id} · pendiente de revisión</span></p>
        {numeroWA(WA_NUMERO) && (
          <p><a className="btn btn-wa" target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, `Hola! Acabo de mandar mi aviso (n.º ${resultado.id}) en Vidriera Chabás.`)}>Avisarle a Vidriera por WhatsApp</a></p>
        )}
        <p><button type="button" className="btn btn-main" onClick={() => vaciar(true)}>Publicar otro aviso</button></p>
        <p><a className="btn btn-line" href={ir("inicio")}>Volver al inicio</a></p>
      </div>
    );

  const terminos = <p className="small">Al publicar aceptás los <a href={ir("terminos")} target="_blank" rel="noopener">Términos</a> y la <a href={ir("privacidad")} target="_blank" rel="noopener">Privacidad</a>, confirmás que podés vender o alquilar lo que ofrecés y que te escriba por WhatsApp por este aviso. Al enviarlo te pido un mensaje de WhatsApp para confirmar que el número es tuyo: sin eso el aviso no avanza. Es gratis, dura {diasDeVigencia(v.rubro)} días y {automatica ? "pasa una revisión antes de publicarse" : "lo reviso antes de publicarlo"}.</p>;
  if (NUEVO && v.rubro !== "usados" && resultado?.tipo !== "whatsapp")
    return (
      <div className="wrap">
        <RetomarAviso />
        <FormPasos automatica={automatica} key={vuelta} valores={v} onCambio={cambiar} onEnviar={(a) => void enviar(a)} exigirFotos={!!hayServidor} enviando={enviando} erroresServidor={errores}
          demanda={hayDemanda} entrada={alquiler ? "alquiler" : rubroInicial} retoma={!!previo || tieneAlgo(v)}
          aviso={previo && <p className="borrador-aviso" role="status"><span>Seguís con el aviso que habías empezado.</span><button type="button" className="linkbtn" onClick={() => vaciar(false)}>Empezar de cero</button></p>}
          pie={<>
            {error && <div className="form-err" role="alert">{error}{numeroWA(WA_NUMERO) && <> <a href={linkMensaje} target="_blank" rel="noopener noreferrer">Mandámelo por WhatsApp</a>: lo que cargaste no se pierde.</>}</div>}
            {terminos}
          </>} />
      </div>
    );

  return (
    <div className="wrap">
      <div className="page-h">
        <h1>{v.rubro === "usados" ? <>Vendé lo que <em>no usás.</em></> : <>Publicá tu aviso <em>gratis.</em></>}</h1>
        <p>{hayServidor ? `Completá estos datos, agregá las fotos y confirmá tu número por WhatsApp: ${automatica ? "pasa una revisión" : "lo revisamos"} y queda publicado. Sin comisión.` : "Completá estos datos y tocá el botón: se abre WhatsApp con el mensaje listo. Después mandás las fotos por ahí mismo. Sin comisión."}</p>
      </div>
      {!resultado && <RetomarAviso />}
      {previo && !resultado && (
        <p className="borrador-aviso" role="status"><span>Seguís con el aviso que habías empezado.</span><button type="button" className="linkbtn" onClick={() => vaciar(false)}>Empezar de cero</button></p>
      )}
      {PORTADA_NUEVA && hayServidor && !resultado && !previo && (
        <div className="como-publicar">
          <ol>
            <li><b>Completás esto</b> desde el celular: qué es, fotos, precio y tu WhatsApp. Son 2 minutos.</li>
            <li><b>Confirmás tu número</b> con un mensaje de WhatsApp que ya va escrito.</li>
            {automatica ? <li><b>Pasa una revisión y sale</b>, normalmente en el día. Ahí tenés el link para compartirlo.</li> : <li><b>Lo reviso y lo publico</b>, normalmente en el día. Te aviso por WhatsApp.</li>}
            <li><b>Te escriben directo a vos.</b> Sin comisión.</li>
          </ol>
          {numeroWA(WA_NUMERO) && (
            <p>¿Te resulta más fácil por WhatsApp? <a target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, "Hola Felipe! Quiero publicar algo en Vidriera Chabás. Te mando fotos y datos.")}>Mandame fotos y datos, y lo cargo yo</a>.</p>
          )}
        </div>
      )}
      {resultado?.tipo === "whatsapp" ? (
        <div className="form">
          <h2>Último paso: mandalo por WhatsApp</h2>
          <p>Tocá el botón y se abre WhatsApp con tu aviso escrito. Después mandá las fotos en el mismo chat.</p>
          {numeroWA(WA_NUMERO) ? <a className="btn btn-wa btn-xl" href={linkMensaje} target="_blank" rel="noopener noreferrer">Mandar por WhatsApp</a> : <FaltaWhatsApp />}
          <details className="preview-box"><summary>Ver el mensaje</summary><pre className="preview">{(NUEVO ? mensajeParaFelipe : mensajeWhatsApp)(v)}</pre></details>
          <button type="button" className="linkbtn" onClick={() => setResultado(null)}>← Corregir datos</button>
        </div>
      ) : v.rubro === "usados" ? (
        <FormUsado valores={v} onCambio={cambiar} onEnviar={(a) => void enviar(a)} exigirFotos={!!hayServidor} enviando={enviando} erroresServidor={errores}
          pie={<>
            {error && <p className="form-err" role="alert">{error}</p>}
            <p className="small">Al publicar aceptás los <a href={ir("terminos")} target="_blank" rel="noopener">Términos</a> y la <a href={ir("privacidad")} target="_blank" rel="noopener">Privacidad</a>, confirmás que podés vender o alquilar lo que ofrecés y que te escriba por WhatsApp por este aviso. Al enviarlo te pido un mensaje de WhatsApp para confirmar que el número es tuyo: sin eso el aviso no avanza. Es gratis, dura {diasDeVigencia("usados")} días y {automatica ? "pasa una revisión antes de publicarse" : "lo reviso antes de publicarlo"}.</p>
            <button type="button" className="linkbtn" onClick={() => setV((x) => ({ ...valoresIniciales(""), titulo: x.titulo, precio: x.precio, descripcion: x.descripcion, fotos: x.fotos, nombre: x.nombre, telefono: x.telefono, pueblo: x.pueblo, puebloOtro: x.puebloOtro }))}>¿Es un auto, una casa o maquinaria? Publicalo acá</button>
          </>} />
      ) : (
        <FormAviso
          valores={v}
          onCambio={cambiar}
          onEnviar={(a) => void enviar(a)}
          exigirFotos={!!hayServidor}
          enviando={enviando}
          erroresServidor={errores}
          textoBoton={hayServidor ? "Publicar mi aviso" : "Seguir"}
          pie={
            <>
              {error && <p className="form-err" role="alert">{error}</p>}
              {hayServidor && numeroWA(WA_NUMERO) && (
                <p className="ayuda">¿Te cuesta cargarlo? <a href={linkMensaje} target="_blank" rel="noopener noreferrer">Mandanos los datos por WhatsApp</a> y lo armamos nosotros.</p>
              )}
              <p className="small">Al publicar aceptás los <a href={ir("terminos")} target="_blank" rel="noopener">Términos</a> y la <a href={ir("privacidad")} target="_blank" rel="noopener">Privacidad</a>, confirmás que podés vender o alquilar lo que ofrecés y que te escriba por WhatsApp por este aviso. Al enviarlo te pido un mensaje de WhatsApp para confirmar que el número es tuyo: sin eso el aviso no avanza. Es gratis, dura {diasDeVigencia(v.rubro)} días y {automatica ? "pasa una revisión antes de publicarse" : "lo reviso antes de publicarlo"}.</p>
            </>
          }
        />
      )}
    </div>
  );
}
