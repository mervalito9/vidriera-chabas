// «Avisarles a los que buscan»: cada persona que dejó un pedido, con los avisos publicados que le pueden servir.
// Felipe tilda los que van, toca WhatsApp (sale con el mensaje escrito) y confirma que lo mandó. Nada sale solo.
import { useCallback, useEffect, useState } from "react";
import { mensajeParaQuienBusca } from "../../../shared/coincidencias.ts";
import type { PedidoPorAvisar } from "../../../shared/tipos.ts";
import { linkWA } from "../../../shared/whatsapp.ts";
import { admin } from "../api.ts";
import { mini, fotoSegura, hace, precioTexto } from "../formato.ts";
import { ir } from "../router.ts";
import { mensajeError } from "./comunes.tsx";

const A_LA_VISTA = 3;

export function PorAvisar() {
  const [lista, setLista] = useState<PedidoPorAvisar[]>([]);
  const [todos, setTodos] = useState(false);
  const [error, setError] = useState("");
  const traer = useCallback(() => admin.porAvisar().then(setLista, (e) => setError(mensajeError(e))), []);
  useEffect(() => { void traer(); }, [traer]);
  const marcar = async (id: number, avisos: number[], accion: "avisado" | "descartado") => {
    setError("");
    try { await admin.marcarAvisado(id, avisos, accion); await traer(); } catch (e) { setError(mensajeError(e)); }
  };
  if (!lista.length) return error ? <p className="form-err" role="alert">{error}</p> : null;
  const ver = todos ? lista : lista.slice(0, A_LA_VISTA);
  return (
    <section className="pn-caja pn-avisar" aria-labelledby="avisar-t">
      <div className="pn-caja-h"><h2 id="avisar-t">Avisarles a los que buscan</h2><span>{lista.length === 1 ? "1 persona" : `${lista.length} personas`}</span></div>
      <p className="pn-gris">Dejaron un pedido y hay algo publicado que les puede servir. Fijate, sacá lo que no va y escribiles.</p>
      {error && <p className="form-err" role="alert">{error}</p>}
      {ver.map((p) => <Persona key={`${p.id}:${p.avisos.map((a) => a.id).join(",")}`} p={p} marcar={marcar} />)}
      {lista.length > A_LA_VISTA && <button type="button" className="pn-linkbtn" onClick={() => setTodos(!todos)}>{todos ? "Ver menos" : `Ver ${lista.length - A_LA_VISTA} más`}</button>}
    </section>
  );
}

export function Persona({ p, marcar }: { p: PedidoPorAvisar; marcar: (id: number, avisos: number[], accion: "avisado" | "descartado") => Promise<void> }) {
  // De entrada, tildados solo los que cumplen todo; los que tienen dudas los elige Felipe.
  const [si, setSi] = useState(() => new Set(p.avisos.filter((a) => a.nivel === "alto").map((a) => a.id)));
  const [abierto, setAbierto] = useState(false);
  const elegidos = p.avisos.filter((a) => si.has(a.id));
  const busca = [p.busca, p.presupuesto && !p.busca.includes(p.presupuesto) ? `(${p.presupuesto})` : ""].filter(Boolean).join(" ");
  const link = p.telefono && elegidos.length ? linkWA(p.telefono, mensajeParaQuienBusca(p.nombre.split(/\s+/)[0] ?? "", busca, elegidos, window.location.origin)) : "";
  const cambiar = (id: number) => setSi((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <article className="pn-av">
      <p className="pn-av-quien"><b>{p.telefono ? p.nombre : "Pedido cargado a mano"}</b> busca <strong>{p.busca}</strong>{p.detalle && !p.busca.includes(p.detalle) ? ` · ${p.detalle}` : ""}{p.presupuesto ? ` · ${p.presupuesto}` : ""} <small>{hace(p.creadoEn).toLowerCase()}</small></p>
      <ul>
        {p.avisos.map((a) => {
          const foto = fotoSegura(a.foto);
          return (
            <li key={a.id}>
              <label>
                <input type="checkbox" checked={si.has(a.id)} onChange={() => cambiar(a.id)} />
                {foto ? <img src={mini(foto, 200)} loading="lazy" alt="" width={64} height={52} /> : <span className="pn-sinfoto" />}
                <span className="pn-av-txt">
                  <b>{a.titulo}</b>
                  <span>{precioTexto(a)} · {a.pueblo}{a.despues ? " · entró después del pedido" : ""} · <a href={ir("aviso", a.id)} target="_blank" rel="noopener" aria-label={`Ver ${a.titulo}`}>Ver</a></span>
                  <span className="pn-av-chips">
                    {a.motivos.map((m) => <i key={m} className="ok">{m}</i>)}
                    {a.dudas.map((d) => <i key={d} className="duda">{d}</i>)}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="pn-tarea-acc">
        {abierto ? (
          <>
            <span className="pn-av-preg">¿Se lo mandaste?</span>
            <button type="button" className="pn-btn pn-btn-main pn-btn-chico" onClick={() => void marcar(p.id, elegidos.map((a) => a.id), "avisado")}>Sí, listo</button>
            <button type="button" className="pn-btn pn-btn-chico" onClick={() => setAbierto(false)}>Todavía no</button>
          </>
        ) : (
          <>
            {link ? <a className="pn-btn pn-btn-wa pn-btn-chico" href={link} target="_blank" rel="noopener noreferrer" onClick={() => setAbierto(true)}>Escribirle ({elegidos.length})</a>
              : p.telefono ? <span className="pn-gris">Tildá al menos uno para escribirle.</span>
              : <><span className="pn-gris">Sin número guardado: escribile vos.</span>{elegidos.length > 0 && <button type="button" className="pn-btn pn-btn-chico" onClick={() => void marcar(p.id, elegidos.map((a) => a.id), "avisado")}>Ya le avisé</button>}</>}
            <button type="button" className="pn-linkbtn" onClick={() => void marcar(p.id, p.avisos.map((a) => a.id), "descartado")}>Ninguno le sirve</button>
          </>
        )}
      </div>
    </article>
  );
}
