// La revisión automática de cada aviso (server/revision.ts): el semáforo de los pendientes, el detalle y la página del panel.
// Aconseja: publicar, rechazar o sacar fotos lo hace siempre Felipe.
import { useEffect, useState } from "react";
import { conFotos, NOMBRE_PASO, principales, puntosDe, VEREDICTO } from "../../../shared/revision.ts";
import type { AvisoAdmin, EstadoRevision, PasoRevision, Revision } from "../../../shared/tipos.ts";
import { admin } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { fotoSegura, hace, mini } from "../formato.ts";
import { ir } from "../router.ts";
import { mensajeError } from "./comunes.tsx";

const RESULTADO: Record<PasoRevision["resultado"], [string, string]> = { bien: ["✓", "bien"], mirar: ["!", "mirar"], problema: ["✕", "problema"], "no se pudo": ["?", "no se pudo"] };
const SIGNO: Record<Revision["color"], string> = { verde: "✓", amarillo: "!", rojo: "✕" };
/** ¿La tapa se marcó como chocante? Se muestra borrosa. */
export const taparTapa = (a: AvisoAdmin): boolean => !!a.revision && puntosDe(a.revision).some((p) => p.tapar && p.fotos?.some((f) => a.fotos[0]?.endsWith(`/${f}`)));

export function Semaforo({ a, abierto = false }: { a: AvisoAdmin; abierto?: boolean }) {
  const [r, setR] = useState(a.revision);
  const [error, setError] = useState("");
  useEffect(() => setR(a.revision), [a.revision]);
  const enCurso = r?.estado === "en curso";
  useEffect(() => {
    if (!enCurso) return;
    const t = window.setInterval(() => { if (document.visibilityState === "visible") admin.revision(a.id).then((x) => setR(x.revision), () => {}); }, 4000);
    return () => window.clearInterval(t);
  }, [a.id, enCurso]);
  const deNuevo = () => { setError(""); admin.revisarDeNuevo(a.id).then((x) => setR(x.revision), (e: unknown) => setError(mensajeError(e))); };
  const boton = <button type="button" className="pn-btn pn-btn-line pn-btn-chico" onClick={deNuevo}>{r ? "Revisar de nuevo" : "Revisar este aviso"}</button>;
  const falla = error && <p className="form-err" role="alert">{error}</p>;
  if (!r) return <div className="rv">{boton}{falla}</div>;
  if (enCurso) return <div className="rv"><p className="rv-linea" role="status">Revisando… {r.pasos.length} de 4</p></div>;
  const motivos = principales(r, a.fotos), marcadas = a.fotos.flatMap((f) => {
    const p = puntosDe(r).filter((x) => x.fotos?.some((y) => f.endsWith(`/${y}`)));
    return p.length ? [{ f, p }] : [];
  });
  return (
    <div className={`rv rv-${r.vieja ? "vieja" : r.color}`}>
      <div className="rv-linea"><i aria-hidden="true">{SIGNO[r.color]}</i><b>{VEREDICTO[r.color]}</b></div>
      {motivos.length > 0 && <ul className="rv-motivos">{motivos.map((m) => <li key={m}>{m}</li>)}</ul>}
      {r.vieja && <p className="rv-aviso">Es de antes del último cambio: revisalo de nuevo.</p>}
      <details open={abierto}>
        <summary>Qué se revisó</summary>
        <ul className="rv-pasos">
          {r.pasos.map((p) => (
            <li key={p.clave} className={`rv-p-${p.resultado.replace(/ /g, "-")}`}>
              <span><i aria-hidden="true">{RESULTADO[p.resultado][0]}</i>{NOMBRE_PASO[p.clave]}: <b>{RESULTADO[p.resultado][1]}</b></span>
              {/* Los de una foto van abajo, al lado de la foto. */}
              {p.puntos.filter((x) => !x.fotos?.some((f) => marcadas.some((m) => m.f.endsWith(`/${f}`)))).map((x) => <small key={x.texto}>{conFotos(x, a.fotos)}</small>)}
            </li>
          ))}
        </ul>
        {marcadas.length > 0 && (
          <ul className="rv-fotos">
            {marcadas.map(({ f, p }) => (
              <li key={f}>
                {fotoSegura(f) && <a href={f} target="_blank" rel="noopener"><img className={p.some((x) => x.tapar) ? "rv-tapada" : undefined} src={mini(f, 200)} loading="lazy" alt={`Foto ${a.fotos.indexOf(f) + 1}`} width={72} height={72} /></a>}
                <small><b>Foto {a.fotos.indexOf(f) + 1}</b>{p.map((x) => <span key={x.texto}>{x.texto}</span>)}</small>
              </li>
            ))}
          </ul>
        )}
        <p className="pn-gris">{hace(r.cuando)}. La IA se puede equivocar: es una ayuda, decidís vos.</p>
        {boton}
      </details>
      {falla}
    </div>
  );
}

/** Panel → Revisión automática. */
export function RevisionAutomatica() {
  const [e, setE] = useState<EstadoRevision | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { admin.estadoRevision().then(setE, (x: unknown) => setError(mensajeError(x))); }, []);
  if (!e) return error ? <p className="form-err" role="alert">{error}</p> : <Cargando />;
  return (
    <>
      <section className="pn-caja rv-pagina">
        <p>Cuando alguien confirma su número por WhatsApp, su aviso pasa por cuatro revisiones: datos y teléfono, fotos repetidas y calidad, qué se ve en cada foto, y si el texto coincide con las fotos. Te llega un Telegram con el resultado. <b>Nada se publica sin tu OK.</b></p>
        {e.iaActiva
          ? <p className="pn-gris">Hoy se usó la IA {e.llamadas} {e.llamadas === 1 ? "vez" : "veces"}, de {e.tope} como máximo. Cada aviso la usa tres.</p>
          : <p className="form-err">La IA está apagada: falta la clave OPENROUTER_API_KEY en Railway. Se revisan los datos y las fotos repetidas, pero ningún aviso va a salir en verde.</p>}
      </section>
      <section className="pn-caja rv-pagina">
        <h2>Últimas revisiones</h2>
        {e.ultimas.length === 0 ? <p className="pn-gris">Todavía no hay. Aparecen cuando alguien manda un aviso.</p> : (
          <ul className="rv-lista">
            {e.ultimas.map((u) => (
              <li key={u.id}><a href={ir("admin", `editar-${u.id}`)}>{u.titulo}</a><span className={`rv-t-${u.color}`}><b>{VEREDICTO[u.color]}</b> · {hace(u.cuando).toLowerCase()}</span>{u.motivo && <small>{u.motivo}</small>}</li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
