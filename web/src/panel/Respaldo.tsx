// Copias de seguridad: bajarlas al celular, ver cómo están las del servidor y, en un sitio vacío, volver a poner una.
import { useEffect, useState } from "react";
import type { EstadoCopias } from "../../../shared/tipos.ts";
import { admin, subirCopia } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { hace } from "../formato.ts";
import { ir } from "../router.ts";
import { I, Ico, mensajeError } from "./comunes.tsx";

const peso = (b: number): string => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toLocaleString("es-AR", { maximumFractionDigits: b < 1e7 ? 1 : 0 })} MB`);
const cuando = (f: string): string => new Date(f).toLocaleString("es-AR", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
const separado = { display: "grid", gap: 12 } as const;

/** En el inicio del panel, solo si hay algo mal con las copias. */
export function AlertaRespaldo() {
  const [texto, setTexto] = useState("");
  useEffect(() => { admin.copias().then((c) => setTexto(c.alarmas[0] ?? ""), () => {}); }, []);
  return texto ? <a className="pn-tarea fuerte" href={ir("admin", "respaldo")}><b>!</b><span>{texto}</span><em>Ver →</em></a> : null;
}

export function Respaldo({ onRestaurado }: { onRestaurado: () => void }) {
  const [c, setC] = useState<EstadoCopias | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [todas, setTodas] = useState(false);
  const traer = () => admin.copias().then(setC, (e) => setError(mensajeError(e)));
  useEffect(() => { void traer(); }, []);

  // Antes de bajar se mira la sesión: si venció, el celular guardaría un archivo de error en lugar de la copia.
  const bajar = async (solo: string) => {
    setError(""); setAviso("");
    try {
      if (!(await admin.sesion()).ok) throw new Error("La sesión venció. Recargá la página y entrá de nuevo.");
      const a = document.createElement("a");
      a.href = `/api/admin/copia${solo}`;
      a.download = "";
      document.body.append(a); a.click(); a.remove();
      setAviso("Empezó la bajada. Cuando termine, guardala en un lugar tuyo (Drive, iCloud o la compu).");
      window.setTimeout(() => void traer(), 8000);
    } catch (e) { setError(mensajeError(e)); }
  };
  const copiar = async () => {
    setOcupado(true); setError(""); setAviso("");
    try { setC(await admin.copiar()); setAviso("Copia hecha y controlada."); } catch (e) { setError(mensajeError(e)); await traer(); }
    setOcupado(false);
  };

  if (!c) return error ? <p className="form-err" role="alert">{error}</p> : <Cargando />;
  const ultima = c.copias[0];
  return (
    <>
      {error && <p className="form-err" role="alert">{error}</p>}
      {aviso && <p className="pn-ok" role="status">{aviso}</p>}
      {c.alarmas.map((a) => <div key={a} className="pn-tarea fuerte"><b>!</b><span>{a}</span></div>)}
      {c.vacia && <Volver onListo={() => { void traer(); onRestaurado(); }} />}

      <section className="pn-caja" style={separado}>
        <h2 style={{ margin: 0 }}>Bajar una copia</h2>
        <p className="pn-gris">Es lo que te salva si se rompe el servidor. {c.afuera ? `Última bajada: ${hace(c.afuera).toLowerCase()}${c.afueraConFotos === c.afuera ? ", con fotos" : c.afueraConFotos ? ` (con fotos, ${hace(c.afueraConFotos).toLowerCase()})` : ", sin fotos"}.` : ""}</p>
        <button type="button" className="pn-btn pn-btn-main" onClick={() => void bajar("")}><Ico d={I.bajar} size={18} />Bajar todo · {peso(c.bytesDatos + c.bytesFotos)}</button>
        <button type="button" className="pn-btn pn-btn-line" onClick={() => void bajar("?solo=datos")}>Bajar solo los datos · {peso(c.bytesDatos)}</button>
        <p className="pn-gris">Todo: una vez por mes, con wifi. Solo los datos (sin fotos): una vez por semana. Tienen teléfonos de la gente: no las compartas.</p>
      </section>

      <section className="pn-caja" style={separado}>
        <h2 style={{ margin: 0 }}>Copias en el servidor</h2>
        <p className="pn-gris">Se hace una sola por día, sin fotos. Sirven si se borra algo o se rompe la base. No sirven si se pierde el servidor.</p>
        {ultima ? <p className="pn-ok">✓ {hace(ultima.fecha)} · {ultima.avisos} avisos y {ultima.pedidos} pedidos · controlada</p> : <p className="pn-gris">Todavía no hay ninguna. La primera sale sola a los pocos minutos de arrancar.</p>}
        {todas && <ul style={{ margin: 0, paddingLeft: 18 }}>{c.copias.map((x) => <li key={x.fecha} className="pn-gris">{cuando(x.fecha)} · {x.avisos} avisos · {peso(x.bytes)}</li>)}</ul>}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
          <button type="button" className="pn-btn pn-btn-line pn-btn-chico" disabled={ocupado} onClick={() => void copiar()}>{ocupado ? "Copiando…" : "Hacer una ahora"}</button>
          {c.copias.length > 1 && <button type="button" className="pn-linkbtn" onClick={() => setTodas(!todas)}>{todas ? "Ver menos" : `Ver las ${c.copias.length}`}</button>}
        </div>
      </section>
    </>
  );
}

/** Solo aparece en un sitio sin avisos: se elige el .zip que se había bajado y queda todo como estaba. */
function Volver({ onListo }: { onListo: () => void }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [paso, setPaso] = useState("");
  const [error, setError] = useState("");
  const [hecho, setHecho] = useState("");
  const poner = async () => {
    if (!archivo) return;
    setError("");
    try {
      setPaso("Subiendo… 0 %");
      await subirCopia(archivo, (x) => setPaso(`Subiendo… ${Math.round(x * 100)} %`));
      setPaso("Controlando y poniendo los datos…");
      const r = await admin.restaurarCopia();
      setHecho(`Listo: volvieron ${r.avisos} avisos, ${r.pedidos} pedidos y ${r.fotos} fotos.${r.fotosQueFaltan ? ` Faltan ${r.fotosQueFaltan} fotos que no estaban en esa copia.` : ""}`);
      window.setTimeout(onListo, 4000);
    } catch (e) { setError(mensajeError(e)); }
    setPaso("");
  };
  return (
    <section className="pn-caja" style={separado}>
      <h2 style={{ margin: 0 }}>Volver a poner una copia</h2>
      <p className="pn-gris">El sitio está vacío. Si tenés una copia bajada, elegí el .zip (no hace falta descomprimirlo) y dejá la pantalla abierta hasta que termine.</p>
      {hecho ? <p className="pn-ok" role="status">{hecho}</p> : (
        <>
          <input type="file" aria-label="Archivo de la copia" accept=".zip,.db,application/zip" disabled={!!paso} onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} style={{ maxWidth: "100%" }} />
          <button type="button" className="pn-btn pn-btn-main" disabled={!archivo || !!paso} onClick={() => void poner()}>{paso || "Poner esta copia"}</button>
          {error && <p className="form-err" role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
