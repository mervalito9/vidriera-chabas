// «Publicar solo»: en qué modo está, cuántos por día y qué se decidió con los últimos avisos.
import { useEffect, useState } from "react";
import type { Autopublicar, AvisoAdmin, DecisionAuto, ModoAuto } from "../../../shared/tipos.ts";
import { admin } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { hace } from "../formato.ts";
import { ir } from "../router.ts";
import { mensajeError } from "./comunes.tsx";

const MODOS: [ModoAuto, string, string][] = [
  ["apagado", "Apagado", "Todos los avisos esperan que los apruebes vos."],
  ["prueba", "De prueba", "No publica nada: te avisa qué hubiera publicado, para que veas si acierta."],
  ["encendido", "Encendido", "Publica solo los que confirmaron su número y pasan todos los controles. El resto te espera."],
];
const DECISION: Record<DecisionAuto["decision"], string> = { publicado: "Salió solo", "hubiera publicado": "Hubiera salido solo", "a mano": "Quedó para vos" };
const TOPE = 50;

export function PublicarSolo() {
  const [c, setC] = useState<Autopublicar | null>(null);
  const [modo, setModo] = useState<ModoAuto>("apagado");
  const [tope, setTope] = useState("");
  const [seguro, setSeguro] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const traer = async () => { const x = await admin.autopublicar(); setC(x); setModo(x.modo); setTope(String(x.topeDia)); };
  useEffect(() => { traer().catch((e) => setError(mensajeError(e))); }, []);
  if (!c) return error ? <p className="form-err" role="alert">{error}</p> : <Cargando />;

  const n = Number(tope), topeMal = !/^\d+$/.test(tope.trim()) || n < 1 || n > TOPE;
  const cambio = modo !== c.modo || (!topeMal && n !== c.topeDia);
  const enciende = modo === "encendido" && c.modo !== "encendido";
  const guardar = async () => {
    setOcupado(true); setError(""); setAviso(""); setSeguro(false);
    try { await admin.guardarAutopublicar({ modo, topeDia: n }); await traer(); setAviso("Guardado."); } catch (e) { setError(mensajeError(e)); }
    setOcupado(false);
  };
  const boton = <button type="button" className="pn-btn pn-btn-main" disabled={!cambio || topeMal || ocupado} onClick={() => (enciende ? setSeguro(true) : void guardar())}>{ocupado ? "Guardando…" : "Guardar"}</button>;
  return (
    <>
      {error && <p className="form-err" role="alert">{error}</p>}
      <section className="pn-caja ps">
        <h2>Modo</h2>
        <div role="radiogroup" aria-label="Modo" className="ps-modos">
          {MODOS.map(([m, t, d]) => (
            <label key={m} className="ps-modo"><input type="radio" name="modo" checked={modo === m} onChange={() => { setModo(m); setSeguro(false); setAviso(""); }} /><span><b>{t}</b>{c.modo === m && <em> · ahora</em>}<small>{d}</small></span></label>
          ))}
        </div>
        <label className="ps-tope">Publicar solo hasta <input type="number" inputMode="numeric" min={1} max={TOPE} value={tope} onChange={(e) => { setTope(e.target.value); setSeguro(false); setAviso(""); }} /> por día</label>
        {topeMal && <p className="form-err" role="alert">Poné un número de 1 a {TOPE}.</p>}
        <p className="pn-gris">Hoy: {c.hoy} de {c.topeDia}. Pasado el tope, los demás te esperan.</p>
        {seguro ? (
          <div className="ps-seguro" role="alertdialog" aria-label="Confirmar encendido">
            <b>¿Encender?</b>
            <p>Van a salir avisos sin que los mires antes. Te llega un Telegram por cada uno, con un botón para ocultarlo.{c.whatsappListo ? "" : " Ojo: hasta que WhatsApp esté conectado no va a salir ninguno solo."}</p>
            <div><button type="button" className="pn-btn pn-btn-main" onClick={() => void guardar()}>Sí, encender</button><button type="button" className="pn-btn pn-btn-line" onClick={() => setSeguro(false)}>No</button></div>
          </div>
        ) : boton}
        {aviso && <p className="pn-ok" role="status">{aviso}</p>}
      </section>

      <section className="pn-caja ps">
        <h2>WhatsApp</h2>
        {c.whatsappListo
          ? <p className="pn-ok">✓ Conectado: el sitio sabe solo quién confirmó su número.</p>
          : <p>Falta conectarlo. Hasta entonces no sale ningún aviso solo: el mensaje de confirmación te llega a tu WhatsApp y aprobás vos.</p>}
      </section>

      <section className="pn-caja ps">
        <h2>Últimas decisiones</h2>
        {c.ultimas.length === 0 ? <p className="pn-gris">Todavía no hay. Aparecen cuando entra un aviso con el modo de prueba o encendido.</p> : (
          <ul className="ps-lista">
            {c.ultimas.map((d, i) => (
              <li key={`${d.id}-${i}`}>
                <a href={ir("admin", `editar-${d.id}`)}>{d.titulo}</a>
                <span><b className={d.decision === "a mano" ? "ps-mano" : "ps-solo"}>{DECISION[d.decision] ?? d.decision}</b> · {hace(d.cuando).toLowerCase()}</span>
                {d.motivos.length > 0 && <small>{d.motivos.join(" · ")}</small>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** En cada pendiente: si confirmó su número y por qué no salió solo. Sin datos, no muestra nada. */
export function PorQue({ a, d }: { a: AvisoAdmin; d: DecisionAuto | undefined }) {
  return (
    <>
      {a.telefonoVerificado !== undefined && <span className={a.telefonoVerificado ? "ps-solo" : undefined}>{a.telefonoVerificado ? "✓ Confirmó su número por WhatsApp" : "No confirmó su número"}</span>}
      {d?.decision === "a mano" && d.motivos.length > 0 && <span className="ps-porque">Te espera porque: {d.motivos.join(" · ")}</span>}
      {d?.decision === "hubiera publicado" && <span className="ps-porque">Hubiera salido solo (modo de prueba){d.motivos.length > 0 && `. ${d.motivos.join(" · ")}`}</span>}
    </>
  );
}
