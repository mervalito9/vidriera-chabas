// En revisión (?nuevo=1): la ficha pensada para quien llega de un anuncio. En la primera pantalla: foto, precio, qué es,
// los datos y cómo escribir. Los datos que faltan son preguntas de un toque, y al volver de WhatsApp la ficha sigue la charla.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { fmtNum } from "../../../shared/texto.ts";
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { PREGUNTAS, faltan, preguntasPara } from "../../../shared/preguntas.ts";
import { comparables, diferencia } from "../../../shared/parecidos.ts";
import { formatearTelefono, linkAppWA } from "../../../shared/whatsapp.ts";
import { datosVisibles } from "../../../shared/vacaciones.ts";
import { alternarFavorito, useActividad } from "../actividad.ts";
import { paraOtraZona } from "../zona.ts";
import { hrefWA, useContactoFicha, type ContactoFicha } from "../contacto.ts";
import { fotoSegura, mini, precioTexto, sufijo } from "../formato.ts";
import { medirEvento } from "../medir.ts";
import { ir, irAviso } from "../router.ts";
import { posicionFoco } from "./form/Encuadre.tsx";
import { Galeria } from "./Galeria.tsx";
import { Corazon, datoClave, haceCuanto, tituloCorto } from "../pages/InicioB.tsx";

interface Props {
  a: AvisoPublico;
  /** Los demás avisos del rubro (null = todavía no llegaron). */
  otros: { avisos: AvisoPublico[]; dolar: number } | null;
  volver: () => void;
  /** Un consejo corto para antes de verlo o de pagar, según lo que es. */
  consejo: string;
  quien: string;
  /** Piezas que ya existían y se muestran igual. */
  confianza: ReactNode; vacaciones: ReactNode; condiciones: ReactNode; consejos: ReactNode; mapa: ReactNode; seguir: ReactNode; pie: ReactNode;
}

export function FichaNueva(p: Props) {
  const { a } = p;
  const c = useContactoFicha(a);
  const caja = useRef<HTMLDivElement>(null);
  const fotos = a.fotos.map(fotoSegura).filter(Boolean);
  const bajo = a.precioAnterior !== null && a.precio !== null && a.precio < a.precioAnterior;
  const huecos = a.ejemplo || a.reservado ? [] : faltan(a);
  const cuando = haceCuanto(a.publicadoEn);
  const suf = sufijo(a);
  // Si tocó desde la barra de abajo o desde la foto, lo que sigue está más arriba: se lo acerca.
  useEffect(() => {
    if (c.fase !== "no-abrio" && c.fase !== "volvio") return;
    const r = caja.current?.getBoundingClientRect();
    if (r && (r.top < 0 || r.bottom > window.innerHeight)) caja.current?.scrollIntoView({ block: "center" });
  }, [c.fase]);
  const similares = p.otros && <Comparables a={a} otros={p.otros} />;
  const masFotos = !a.ejemplo && !a.reservado && fotos.length > 0 && fotos.length < 6;
  return (
    <>
      <div className="aviso-grid ficha-b">
        {fotos.length > 0 ? (
          <Galeria fotos={fotos} titulo={a.titulo} foco={posicionFoco(a.foco)}
            final={masFotos && <><b>{fotos.length === 1 ? "Hay una sola foto" : `Esas son las ${fotos.length} fotos`}</b><button type="button" className="btn btn-wa" onClick={() => void c.pedir("fotos")}>{PREGUNTAS.fotos[0]}</button></>}
            pie={(cerrar) => <><b>{precioTexto(a)}</b>{!a.ejemplo && <button type="button" className="btn btn-wa" onClick={() => { cerrar(); void c.pedir(); }}>Consultar</button>}</>}>
            <SobreLaFoto a={a} volver={p.volver} />
          </Galeria>
        ) : (
          <div className="galeria"><div className="foto-main sin"><SobreLaFoto a={a} volver={p.volver} />
            <div className="sin-foto">{a.ejemplo ? "Sin foto" : <button type="button" onClick={() => void c.pedir("fotos")}>Todavía no tiene fotos. <u>Pedíselas</u></button>}</div>
          </div></div>
        )}
        <div className="aviso-info">
          <p className="price big">{precioTexto(a)}{suf && <span> {suf}</span>}{bajo && a.precioAnterior !== null && <small className="f-antes">Bajó. Antes {a.moneda === "ARS" ? "$" : "USD"} {fmtNum(a.precioAnterior)}</small>}</p>
          <h1>{a.titulo}</h1>
          <p className="meta"><span className="lugar">{a.pueblo}</span> · {[a.tipo, a.operacion === "alquiler" ? "Alquiler" : "Venta", a.zona].filter(Boolean).join(" · ")}{cuando && <> · <span className="f-cuando">publicado {cuando}</span></>}</p>
          {!!a.condiciones?.expensas && <p className="small expensas">+ $ {fmtNum(a.condiciones.expensas)} de expensas por mes</p>}
          {a.reservado && <p className="reservado"><b>Reservado.</b> Ya hay alguien que lo señó. Escribile igual si querés quedar anotado por si se cae.</p>}
          <ul className="datos">
            {datosVisibles(a).map((d) => <li key={d}>{d}</li>)}
            {a.permuta && <li className="ok">Acepta permuta</li>}
            {a.financia && <li className="ok">Financia</li>}
            {huecos.map((k) => <li key={k} className="falta"><button type="button" onClick={() => void c.pedir(k)}>No dice {PREGUNTAS[k][0]}. <u>Preguntale</u></button></li>)}
          </ul>
          {p.confianza}
          <div className="contacto" ref={caja}>{a.ejemplo ? (
            <><button type="button" className="btn btn-wa" disabled>Consultar por WhatsApp</button><p className="nota-ej">Aviso de ejemplo: está para que veas cómo se ve. No tiene un dueño real para contactar.</p></>
          ) : <Escribir a={a} c={c} consejo={p.consejo} />}</div>
          {p.vacaciones}
          {a.reservado && similares}
          {a.publica && <p className="publica"><span className="publica-ini" aria-hidden="true">{a.publica.charAt(0).toUpperCase()}</span><span>Publica <b>{a.publica}</b><small>{p.quien}</small></span></p>}
          {a.descripcion && <p className="desc">{a.descripcion}</p>}
          {p.condiciones}
          {!a.ejemplo && <NoEsHoy a={a} />}
          {p.consejos}
          {p.mapa}
          {!a.reservado && similares}
          {p.seguir}
          {p.pie}
        </div>
      </div>
      {!a.ejemplo && <Barra a={a} c={c} caja={caja} />}
    </>
  );
}

function SobreLaFoto({ a, volver }: { a: AvisoPublico; volver: () => void }) {
  return (
    <>
      <button type="button" className="pb-volver" aria-label="Volver" onClick={volver}>←</button>
      {!a.ejemplo && <Corazon id={a.id} />}
      {a.ejemplo && <span className="tag tag-ej big">Aviso de ejemplo</span>}
    </>
  );
}

const DE_QUIEN: Record<AvisoPublico["quien"], string> = { dueno: "el dueño", agencia: "la agencia", inmobiliaria: "la inmobiliaria", "": "quien publicó" };

function Escribir({ a, c, consejo }: { a: AvisoPublico; c: ContactoFicha; consejo: string }) {
  if (c.fase === "no-abrio" || c.fase === "volvio" || c.fase === "escribio") return <Despues a={a} c={c} consejo={consejo} />;
  const ocupado = c.fase === "pidiendo" || c.fase === "abriendo", otra = paraOtraZona(a);
  return (
    <>
      {otra && <p className="zona-otra">Este aviso es para gente de {otra}.</p>}
      <button type="button" className="btn btn-wa" disabled={ocupado} onClick={() => void c.pedir()}>{ocupado ? "Abriendo WhatsApp…" : a.reservado ? "Escribile por si se cae" : "Consultar por WhatsApp"}</button>
      {c.error && <p className="err" role="alert">{c.error}</p>}
      {!a.reservado && (
        <div className="preguntas" role="group" aria-label="O preguntale algo puntual">
          {preguntasPara(a).map((k) => <button key={k} type="button" disabled={ocupado} onClick={() => void c.pedir(k)}>{PREGUNTAS[k][0]}</button>)}
        </div>
      )}
      <p className="small">Se abre WhatsApp con el mensaje escrito: lo cambiás si querés y lo mandás. Hablás directo con {DE_QUIEN[a.quien]}; Vidriera no cobra comisión.</p>
    </>
  );
}

/** Al volver de WhatsApp: ¿pudiste? Si no, otros caminos para el mismo mensaje. Si sí, qué mirar mientras contesta. */
function Despues({ a, c, consejo }: { a: AvisoPublico; c: ContactoFicha; consejo: string }) {
  const [copiado, setCopiado] = useState("");
  const m = /wa\.me\/(\d+)\?text=(.*)$/.exec(c.url);
  const copiar = async (que: "mensaje" | "número", texto: string) => {
    medirEvento("menu:wa-copiar");
    const ok = await navigator.clipboard?.writeText(texto).then(() => true, () => false);
    setCopiado(ok ? `Listo, ${que} copiado.` : "No se pudo copiar solo: mantené el dedo sobre el texto.");
  };
  if (c.fase === "volvio")
    return (
      <div className="despues" role="status">
        <b>¿Le pudiste escribir?</b>
        <div className="despues-btns"><button type="button" className="btn btn-wa sin-ico" onClick={() => c.responder(true)}>Sí</button><button type="button" className="btn btn-line" onClick={() => c.responder(false)}>No se abrió</button></div>
      </div>
    );
  if (c.fase === "escribio")
    return (
      <div className="despues" role="status">
        <b>Bien. Ahora queda esperar que conteste {DE_QUIEN[a.quien]}.</b>
        <p>{consejo}</p>
        <p className="small">Este aviso te queda en <a href={ir("actividad")}>Tus guardados</a>, en Consultados. <button type="button" className="f-link" onClick={() => void c.pedir()}>Escribirle de nuevo</button></p>
      </div>
    );
  const numero = formatearTelefono(m?.[1] ?? ""), mensaje = decodeURIComponent(m?.[2] ?? "");
  // Un link de verdad (no uno que abre la página): es lo que más chances tiene de pasar a la aplicación.
  const app = linkAppWA(c.url), primero = hrefWA(c.url);
  return (
    <div className="despues" role="status">
      <b>¿No se abrió WhatsApp?</b>
      <a className="btn btn-wa" href={app} data-ev="menu:wa-app">Abrir la aplicación</a>
      <p>Si tampoco, escribile vos al <b className="f-num">{numero}</b>. El mensaje:</p>
      <p className="f-mensaje">{mensaje}</p>
      <div className="despues-btns"><button type="button" className="btn btn-line" onClick={() => void copiar("número", numero)}>Copiar número</button><button type="button" className="btn btn-line" onClick={() => void copiar("mensaje", mensaje)}>Copiar mensaje</button></div>
      {copiado && <p className="small">{copiado}</p>}
      <p className="small"><button type="button" className="f-link" onClick={() => c.responder(true)}>Ya le escribí</button>{primero === app && <> · <a href={c.url} data-ev="menu:wa-web">Probar por la web de WhatsApp</a></>}</p>
    </div>
  );
}

/** Para quien no va a escribir hoy: guardarlo o mandárselo a quien decide con él. */
function NoEsHoy({ a }: { a: AvisoPublico }) {
  const si = useActividad("favoritos").includes(a.id);
  const texto = `${a.titulo} · ${precioTexto(a)}${sufijo(a) ? ` ${sufijo(a)}` : ""} — ${window.location.origin}/a/${a.id}?de=wa`;
  return (
    <section className="no-es-hoy" aria-labelledby="noEsHoyT">
      <h2 id="noEsHoyT">¿Lo querés pensar?</h2>
      <div className="despues-btns">
        <button type="button" className="btn btn-line" aria-pressed={si} onClick={() => { alternarFavorito(a.id); medirEvento("menu:ficha-guardar"); }}>{si ? "♥ Guardado" : "♡ Guardarlo"}</button>
        <a className="btn btn-line" href={hrefWA(`https://wa.me/?text=${encodeURIComponent(texto)}`)} data-ev="menu:ficha-compartir">Compartirlo</a>
      </div>
      <p className="small">{si ? <>Está en <a href={ir("actividad")}>Tus guardados</a>, en este celular. Si baja de precio, ahí lo ves marcado.</> : "Si lo guardás, te queda en este celular y, si baja de precio, lo ves marcado."}</p>
    </section>
  );
}

function Comparables({ a, otros }: { a: AvisoPublico; otros: { avisos: AvisoPublico[]; dolar: number } }) {
  const { clase, avisos } = comparables(a, otros.avisos, otros.dolar);
  if (!avisos.length) return null;
  return (
    <section className="parecidos comparables" aria-labelledby="parecidosT">
      <h2 id="parecidosT">{clase === "comparables" ? "Comparalo con estos" : clase === "tipo" ? "Otros del mismo tipo" : a.rubro === "inmuebles" && a.operacion === "alquiler" ? "Otros alquileres" : "Otros avisos"}</h2>
      <TiraComparables a={a} avisos={avisos} />
    </section>
  );
}
export function TiraComparables({ a, avisos }: { a: Pick<AvisoPublico, "precio" | "moneda">; avisos: AvisoPublico[] }) {
  return (
    <div className="pb-feria-tira">
      {avisos.map((x) => {
        const f = fotoSegura(x.fotos[0] ?? ""), dif = diferencia(a, x);
        return (
          <a key={x.id} className="pb-feria-item" href={irAviso(x.id)} data-ev="menu:ficha-parecido">
            {f ? <img src={mini(f, 400)} alt="" width={150} height={112} loading="lazy" decoding="async" style={{ objectPosition: posicionFoco(x.foco) }} /> : <div className="sin-foto">Sin foto</div>}
            <b>{precioTexto(x)}</b>
            {dif && <small className={/menos$/.test(dif) ? "f-dif menos" : "f-dif"}>{dif}</small>}
            <span>{tituloCorto(x.titulo)}</span>
            <span className="f-clave">{[datoClave(x), x.pueblo].filter(Boolean).join(" · ")}</span>
          </a>
        );
      })}
    </div>
  );
}

/** En el celular: precio y WhatsApp a mano mientras el botón grande no se ve. */
function Barra({ a, c, caja }: { a: AvisoPublico; c: ContactoFicha; caja: RefObject<HTMLDivElement | null> }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = caja.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // Alcanza con que asome medio botón: si no, en una pantalla baja quedaba el botón cortado y ninguna barra.
    const o = new IntersectionObserver(([e]) => setVisible(!e!.isIntersecting), { rootMargin: "0px 0px -44px 0px" });
    o.observe(el);
    return () => o.disconnect();
  }, [caja]);
  const ocupado = c.fase === "pidiendo" || c.fase === "abriendo";
  return (
    <div className={`barra-wa${visible ? " visible" : ""}`} aria-hidden={!visible} inert={!visible}>
      <span className="barra-wa-precio"><b>{precioTexto(a)}</b>{sufijo(a) && <small> {sufijo(a)}</small>}{paraOtraZona(a) && <><br /><small>Para gente de {paraOtraZona(a)}</small></>}</span>
      <button type="button" className="btn btn-wa" disabled={ocupado} onClick={() => void c.pedir()}>{ocupado ? "Abriendo…" : "Consultar"}</button>
    </div>
  );
}
