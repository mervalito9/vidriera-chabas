// El link privado de cada dueño: crearlo y pasárselo por WhatsApp, y ver (o deshacer) lo que cambiaron con él.
import { useEffect, useRef, useState } from "react";
import type { AccionDueno, AvisoAdmin, PanelDuenos } from "../../../shared/tipos.ts";
import { admin } from "../api.ts";
import { hace } from "../formato.ts";
import { ir } from "../router.ts";
import { Confirmar, mensajeError, type Accion } from "./comunes.tsx";

export function LinkDueno({ a, vence = false, nuevo = false, onCerrar }: { a: AvisoAdmin; vence?: boolean; nuevo?: boolean; onCerrar: () => void }) {
  const caja = useRef<HTMLDialogElement>(null);
  const [previo, setPrevio] = useState<{ creado: string; usado: string | null } | null | "?">("?");
  const [link, setLink] = useState<{ url: string; wa: string } | null>(null);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    caja.current?.showModal();
    admin.duenos().then((d) => setPrevio(d.links[a.id] ?? null), (e: unknown) => { setPrevio(null); setError(mensajeError(e)); });
  }, [a.id]);
  const probar = async (fn: () => Promise<void>) => { setError(""); try { await fn(); } catch (e) { setError(mensajeError(e)); } };
  const crear = () => probar(async () => { setLink(await admin.crearLinkDueno(a.id, vence, nuevo)); });
  const anular = () => probar(async () => { await admin.anularLinkDueno(a.id); setPrevio(null); setLink(null); setAviso("Listo: ese link ya no anda."); });
  const copiar = async () => setAviso((await navigator.clipboard?.writeText(link?.url ?? "").then(() => true, () => false)) ? "Link copiado" : "No se pudo copiar");
  return (
    <dialog ref={caja} className="pn-dueno" onClose={onCerrar} aria-label="Link del dueño">
      <h2>Link del dueño</h2>
      <p><b>{a.titulo}</b></p>
      {nuevo && <p>El mensaje le avisa que ya salió y le pasa su link.</p>}
      <p>Con su link, el dueño cambia el precio, lo marca reservado o {a.operacion === "alquiler" ? "alquilado" : "vendido"}, lo pausa y lo renueva. Te aviso cada cambio y lo podés deshacer.</p>
      {previo !== "?" && previo && !link && <p className="pn-gris">Ya tiene uno ({hace(previo.creado).toLowerCase()}{previo.usado ? `, lo abrió ${hace(previo.usado).toLowerCase()}` : ", todavía no lo abrió"}). Si hacés otro, el anterior deja de andar.</p>}
      {link ? (
        <>
          {link.wa && <a className="pn-btn pn-btn-wa" href={link.wa} target="_blank" rel="noopener noreferrer">Mandárselo por WhatsApp</a>}
          <button type="button" className="pn-btn" onClick={() => void copiar()}>Copiar el link</button>
          <p className="pn-gris">Mandáselo ahora: por seguridad, el link no se vuelve a mostrar.</p>
        </>
      ) : <button type="button" className="pn-btn pn-btn-main" disabled={previo === "?"} onClick={() => void crear()}>{previo && previo !== "?" ? "Hacer un link nuevo" : "Hacer el link"}</button>}
      {aviso && <p role="status">{aviso}</p>}
      {error && <p className="form-err" role="alert">{error}</p>}
      <div className="pn-tarea-acc">
        <button type="button" className="pn-btn pn-btn-chico" onClick={() => caja.current?.close()}>Cerrar</button>
        {(link || (previo && previo !== "?")) && <Confirmar texto="Anular el link" pregunta="¿Que deje de andar?" onSi={() => void anular()} />}
      </div>
    </dialog>
  );
}

const QUE: Record<AccionDueno, string> = { precio: "Precio", reservado: "Reserva", pausado: "Pausa", vendido: "Cerró", volver: "Volvió a publicar", renovar: "Renovó", pedido: "Te pide" };

/** En Inicio: pedidos sin resolver y lo que cambiaron los dueños. Si no hay nada, no aparece. */
export function CambiosDuenos({ accion }: { accion: Accion }) {
  const [d, setD] = useState<PanelDuenos | null>(null);
  const [todos, setTodos] = useState(false);
  const traer = () => admin.duenos().then(setD, () => {});
  useEffect(() => { void traer(); }, []);
  const lista = d?.cambios ?? [];
  if (!lista.length) return null;
  const resolver = (id: number, que: "deshacer" | "listo") => void accion(() => admin.resolverDueno(id, que)).then(traer);
  return (
    <section className="pn-caja">
      <h2>Cambios de los dueños</h2>
      <div className="pn-tareas">
        {(todos ? lista : lista.slice(0, 5)).map((c) => (
          <div key={c.id} className="pn-tarea pn-tarea-busq">
            <span>
              <small>{QUE[c.accion]} · {hace(c.fecha)}</small>
              <strong>{c.titulo}</strong>
              <span className="pn-dueno-que">{c.pendiente ? `«${c.ahora}»` : <>{c.antes} → <b>{c.ahora}</b></>}</span>
            </span>
            <span className="pn-tarea-acc">
              {c.deshecho ? <span className="pn-gris">Deshecho</span> : c.pendiente ? (
                <>
                  <a className="pn-btn pn-btn-main pn-btn-chico" href={ir("admin", `editar-${c.avisoId}`)}>Editar</a>
                  <button type="button" className="pn-btn pn-btn-chico" onClick={() => resolver(c.id, "listo")}>Ya está</button>
                </>
              ) : (
                <>
                  <button type="button" className="pn-btn pn-btn-chico" onClick={() => resolver(c.id, "listo")}>Visto</button>
                  <Confirmar texto="Deshacer" pregunta="¿Volver a como estaba?" onSi={() => resolver(c.id, "deshacer")} />
                </>
              )}
            </span>
          </div>
        ))}
      </div>
      {lista.length > 5 && <button type="button" className="pn-linkbtn" onClick={() => setTodos(!todos)}>{todos ? "Ver menos" : `Ver ${lista.length - 5} más`}</button>}
    </section>
  );
}
