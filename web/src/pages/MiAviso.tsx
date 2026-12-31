// «Mi aviso»: lo que ve el dueño con su link privado (server/mio.ts). Sin cuenta ni clave; la llave no queda en la dirección (router.ts).
import { Alcance } from "../components/form/Alcance.tsx";
import { NUEVO } from "../pruebas.ts";
import { linkParaCompartir } from "../../../shared/avisoPublicado.ts";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { WA_NUMERO, diasDeVigencia } from "../../../shared/config.ts";
import { fmtFecha, fmtNum, soloDigitos } from "../../../shared/texto.ts";
import type { AccionDueno, MiAviso as Datos } from "../../../shared/tipos.ts";
import { linkWA } from "../../../shared/whatsapp.ts";
import { ErrorApi, mio } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { fotoSegura, mini, precioTexto } from "../formato.ts";
import { useCarga, useTitulo } from "../hooks.ts";
import { irAviso, llaveDueno } from "../router.ts";

const fallo = (e: unknown) => (e instanceof Error ? e.message : "Algo salió mal.");

export function MiAviso() {
  useTitulo("Mi aviso");
  const [llave] = useState(llaveDueno);
  const carga = useCarga<Datos | null>(async () => {
    if (!llave) return null;
    try { return await mio.ver(llave); } catch (e) { if (e instanceof ErrorApi && e.status === 404) return null; throw e; }
  }, [llave]);
  const wa = (t: string) => linkWA(WA_NUMERO, t);
  if (carga.estado === "cargando") return <Cargando />;
  if (carga.estado === "error") return <div className="wrap mio"><h1>Mi aviso</h1><p className="form-err" role="alert">{carga.mensaje}</p><button type="button" className="btn btn-main" onClick={carga.reintentar}>Probar de nuevo</button></div>;
  if (!carga.datos) return (
    <div className="wrap mio">
      <h1>{llave ? "Este link ya no anda" : "Abrí tu link de nuevo"}</h1>
      <p>{llave ? "Puede ser que tengas uno más nuevo. Si no, pedime otro." : "Entrá tocando el link donde lo guardaste o en tu WhatsApp. Si no lo encontrás, pedime otro."}</p>
      <a className="btn btn-wa" href={wa("Hola Felipe! Necesito el link para manejar mi aviso en Vidriera Chabás.")} target="_blank" rel="noopener noreferrer">Escribirle a Felipe</a>
    </div>
  );
  return <Manejar llave={llave} inicial={carga.datos} wa={wa} />;
}

function Manejar({ llave, inicial, wa }: { llave: string; inicial: Datos; wa: (t: string) => string }) {
  const [a, setA] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [ok, setOk] = useState("");
  const [error, setError] = useState("");
  const [seguro, setSeguro] = useState(false);
  const mensaje = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ok || error) mensaje.current?.scrollIntoView({ block: "nearest" }); }, [ok, error]);

  const cambiar = async (accion: AccionDueno, valor: unknown, listo: string, confirmo = false): Promise<unknown> => {
    setOcupado(true); setOk(""); setError("");
    try { setA(await mio.cambiar(llave, accion, valor, confirmo)); setOk(listo); setSeguro(false); return null; }
    catch (e) { if (!(e instanceof ErrorApi && e.campos.length)) setError(fallo(e)); return e; }
    finally { setOcupado(false); }
  };

  const alq = a.operacion === "alquiler", cerrado = alq ? "alquilado" : "vendido";
  const foto = fotoSegura(a.foto);
  const visible = a.estado === "publicado" && !a.pausado && !a.vencido;
  const [texto, ojo] =
    a.estado === "vendido" ? [`Figura como ${cerrado}. Ya no se ve en el sitio.`, true]
    : a.estado === "revision" ? ["Todavía no está publicado: lo estoy revisando.", true]
    : a.vencido ? ["Se venció y ya no se ve.", true]
    : a.pausado ? ["Está en pausa: nadie lo ve hasta que lo actives.", true]
    : [`${a.reservado ? "Se ve como reservado" : "Está a la vista"} hasta el ${fmtFecha(new Date(a.venceEn!))}.`, false];

  return (
    <div className="wrap mio">
      <h1>Mi aviso</h1>
      <section>
        <div className={`mio-cabeza${foto ? "" : " sin-foto"}`}>
          {foto && <img src={mini(foto, 200)} alt="" width={104} height={84} />}
          <div><p><b>{a.titulo}</b></p><p className="mio-precio">{precioTexto(a)}</p>{visible && <><a href={irAviso(a.id)}>Ver cómo se ve</a><br /><a href={`https://wa.me/?text=${encodeURIComponent(linkParaCompartir(window.location.origin, a.id))}`} target="_blank" rel="noopener noreferrer">Compartirlo por WhatsApp</a></>}</div>
        </div>
        <p className={`mio-estado${ojo ? " ojo" : ""}`}>{texto}</p>
        {a.puedeRenovar && <button type="button" className="btn btn-main" disabled={ocupado} onClick={() => void cambiar("renovar", undefined, "Listo, renovado.")}>{alq ? "Sigue en alquiler" : "Sigue en venta"}: renovar {diasDeVigencia(a.rubro)} días</button>}
        {a.puedeVolver && <button type="button" className="btn btn-line" disabled={ocupado} onClick={() => void cambiar("volver", undefined, "Listo, tu aviso está publicado otra vez.")}>Se cayó: volver a publicarlo</button>}
        {a.estado === "publicado" && a.pausado && <button type="button" className="btn btn-main" disabled={ocupado} onClick={() => void cambiar("pausado", false, a.vencido ? "Listo. Ahora falta renovarlo." : "Listo, ya se ve otra vez.")}>Volver a mostrarlo</button>}
        <div ref={mensaje} aria-live="polite">
          {ok && <p className="mio-ok">{ok}</p>}
          {error && <p className="form-err">{error}</p>}
        </div>
      </section>

      <section>
        <h2>Cómo le va</h2>
        <div className="mio-nums">
          <p><b>{fmtNum(a.vistas)}</b>{a.vistas === 1 ? "visita" : "visitas"}<br /><span className="small">{fmtNum(a.semana.vistas)} en los últimos 7 días</span></p>
          <p><b>{fmtNum(a.contactos)}</b>{a.contactos === 1 ? "tocó para escribirte" : "tocaron para escribirte"}<br /><span className="small">{fmtNum(a.semana.contactos)} en los últimos 7 días</span></p>
        </div>
        <p className="small">Cada persona cuenta una vez por día.</p>
      </section>

      {a.estado === "publicado" && <Precio key={a.precio ?? 0} a={a} ocupado={ocupado} cambiar={cambiar} />}

      {a.estado === "publicado" && (
        <section>
          <h2>¿Cambió algo?</h2>
          {seguro ? (
            <>
              <p>El aviso deja de verse. ¿Lo marco como {cerrado}?</p>
              <div className="mio-fila">
                <button type="button" className="btn btn-main" disabled={ocupado} onClick={() => void cambiar("vendido", undefined, `Listo, quedó como ${cerrado}.`)}>Sí, ya está {cerrado}</button>
                <button type="button" className="btn btn-line" onClick={() => setSeguro(false)}>No</button>
              </div>
            </>
          ) : <button type="button" className="btn btn-dark" disabled={ocupado} onClick={() => setSeguro(true)}>{alq ? "Ya lo alquilé" : "Ya lo vendí"}</button>}
          <div className="mio-fila">
            <button type="button" className="btn btn-line" disabled={ocupado} onClick={() => void cambiar("reservado", !a.reservado, a.reservado ? "Listo, figura disponible." : "Listo, figura reservado.")}>{a.reservado ? "Ya no está reservado" : "Está reservado"}</button>
            {!a.pausado && <button type="button" className="btn btn-line" disabled={ocupado} onClick={() => void cambiar("pausado", true, "Listo, quedó en pausa.")}>Pausarlo</button>}
          </div>
          <p className="small">En pausa no se ve, y lo activás cuando quieras. La fecha de vencimiento no se corre.</p>
        </section>
      )}

      {NUEVO && a.estado === "publicado" && a.rubro !== "vacaciones" && <section><Alcance valor={a.alcance} pueblo={a.pueblo} ocupado={ocupado} onCambio={(x) => void cambiar("alcance", x, x === "todas" ? "Listo, ahora lo ven en las dos zonas." : "Listo, ahora lo ve solo tu zona.")} /></section>}

      <Pedido a={a} ocupado={ocupado} cambiar={cambiar} wa={wa} />
      <p className="small">Este link es solo tuyo: quien lo tenga puede cambiar el aviso. Para que otros lo vean, usá «Compartirlo por WhatsApp». Para volver a entrar, tocalo donde lo guardaste.</p>
    </div>
  );
}

type Cambiar = (accion: AccionDueno, valor: unknown, listo: string, confirmo?: boolean) => Promise<unknown>;

function Precio({ a, ocupado, cambiar }: { a: Datos; ocupado: boolean; cambiar: Cambiar }) {
  const [v, setV] = useState("");
  const [dudoso, setDudoso] = useState("");
  const n = Number(v);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!n || ocupado) return;
    const r = await cambiar("precio", n, `Listo: ${precioTexto({ precio: n, moneda: a.moneda })}.`, dudoso !== "");
    setDudoso(r instanceof ErrorApi && r.campos.length ? r.message : "");
  };
  return (
    <section>
      <h2>Precio</h2>
      {a.quedanPrecios > 0 ? (
        <form className="mio-fila" onSubmit={(e) => void enviar(e)}>
          <label style={{ flex: "2 1 200px" }}>Precio nuevo en {a.moneda === "ARS" ? "pesos" : "dólares"}
            <input inputMode="numeric" autoComplete="off" placeholder={a.precio ? fmtNum(a.precio) : ""} value={v ? fmtNum(n) : ""} onChange={(e) => { setV(soloDigitos(e.target.value).slice(0, 12)); setDudoso(""); }} />
          </label>
          {dudoso && <p className="form-err" role="alert">{dudoso}</p>}
          <button className="btn btn-main" disabled={ocupado || !n || n === a.precio}>{dudoso ? `Está bien: ${precioTexto({ precio: n, moneda: a.moneda })}` : "Cambiar el precio"}</button>
        </form>
      ) : <p>Ya lo cambiaste varias veces hoy. Mañana podés de nuevo.</p>}
      {a.precios.length > 1 && <ul className="small">{a.precios.map((p) => <li key={p.fecha}>{fmtFecha(new Date(p.fecha))}: {precioTexto(p)}</li>)}</ul>}
    </section>
  );
}

function Pedido({ a, ocupado, cambiar, wa }: { a: Datos; ocupado: boolean; cambiar: Cambiar; wa: (t: string) => string }) {
  const [t, setT] = useState("");
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if ((await cambiar("pedido", t, "Recibido. Lo miro y lo cambio yo.")) === null) setT("");
  };
  return (
    <section>
      <h2>Cambiar el texto o las fotos</h2>
      <p>Decime qué hay que cambiar y lo hago yo.</p>
      {a.pedidos.length > 0 && <div><p className="small">Ya me pediste:</p><ul className="small">{a.pedidos.map((p) => <li key={p.fecha}>{p.texto}</li>)}</ul></div>}
      {a.quedanPedidos > 0 && (
        <form onSubmit={(e) => void enviar(e)} style={{ display: "grid", gap: 12 }}>
          <label>Qué cambio<textarea maxLength={600} value={t} onChange={(e) => setT(e.target.value)} placeholder="Ej.: tiene 92.000 km, no 82.000" /></label>
          <button className="btn btn-line" disabled={ocupado || t.trim().length < 5}>Mandar el pedido</button>
        </form>
      )}
      <a href={wa(`Hola Felipe! Te mando fotos nuevas para mi aviso «${a.titulo}» (n.° ${a.id}).`)} target="_blank" rel="noopener noreferrer">Mandar fotos por WhatsApp</a>
    </section>
  );
}
