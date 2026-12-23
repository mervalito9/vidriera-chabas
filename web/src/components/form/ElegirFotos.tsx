import { useRef, useState, type ReactNode } from "react";
import { LIMITES } from "../../../../shared/config.ts";
import { achicarFoto } from "../../fotos.ts";

interface Props {
  fotos: string[];
  exigir: boolean;
  /** Error que viene de la validación del aviso (por ejemplo, "Subí al menos una foto") */
  error: string;
  onCambio: (fotos: string[]) => void;
  /** Avisa mientras se achican las fotos, para no dejar enviar a medias */
  onProcesando: (si: boolean) => void;
  /** Otro título para el bloque (la Feria pide la foto primero) */
  titulo?: ReactNode;
}

/** Elegir, sacar y ordenar las fotos. La primera es la de tapa. */
export function ElegirFotos({ fotos, exigir, error, onCambio, onProcesando, titulo }: Props) {
  /** "3 de 10" mientras se preparan */
  const [avance, setAvance] = useState("");
  const procesando = avance !== "";
  // Mientras se preparan las nuevas, la persona puede sacar u ordenar las que ya estaban.
  const ultimas = useRef(fotos);
  ultimas.current = fotos;
  const [errFoto, setErrFoto] = useState("");

  const agregar = async (lista: File[] | null) => {
    if (!lista?.length) return;
    setErrFoto("");
    onProcesando(true);
    const nuevas: string[] = [];
    const entran = lista.slice(0, LIMITES.fotos - ultimas.current.length);
    for (const [i, archivo] of entran.entries()) {
      setAvance(entran.length > 1 ? `${i + 1} de ${entran.length}` : "…");
      try {
        nuevas.push(await achicarFoto(archivo));
      } catch (e) {
        setErrFoto(e instanceof Error ? e.message : "No se pudo agregar una foto.");
      }
    }
    if (lista.length > entran.length) setErrFoto(`Entran hasta ${LIMITES.fotos} fotos: las últimas ${lista.length - entran.length} no se agregaron.`);
    setAvance("");
    onProcesando(false);
    onCambio([...ultimas.current, ...nuevas].slice(0, LIMITES.fotos));
  };

  const mover = (i: number, a: number) => {
    if (a < 0 || a >= fotos.length) return;
    const lista = [...fotos];
    const [f] = lista.splice(i, 1);
    if (f !== undefined) lista.splice(a, 0, f);
    onCambio(lista);
  };

  return (
    <fieldset>
      <legend>{titulo ?? <>3. Fotos {exigir ? "" : <span className="opc">(opcional)</span>}</>}</legend>
      <div className="fotos-pick">
        {fotos.map((f, i) => (
          <div key={i} className="foto-mini">
            <img src={f} alt={`Foto ${i + 1}`} />
            <button type="button" aria-label={`Sacar foto ${i + 1}`} onClick={() => onCambio(fotos.filter((_, j) => j !== i))}>×</button>
            {i === 0 && <span className="foto-tapa">Tapa</span>}
            {fotos.length > 1 && (
              <span className="foto-mover">
                <button type="button" aria-label={`Mover la foto ${i + 1} a la izquierda`} disabled={i === 0} onClick={() => mover(i, i - 1)}>‹</button>
                <button type="button" aria-label={`Mover la foto ${i + 1} a la derecha`} disabled={i === fotos.length - 1} onClick={() => mover(i, i + 1)}>›</button>
              </span>
            )}
          </div>
        ))}
        {fotos.length < LIMITES.fotos && (
          <label className="foto-add" htmlFor="f-fotos">
            <span aria-hidden="true">+</span>{procesando ? `Preparando ${avance}` : fotos.length ? "Agregar más" : "Agregar fotos"}
          </label>
        )}
      </div>
      <input id="f-fotos" className="sr" type="file" accept="image/*" multiple onChange={(e) => { void agregar(e.target.files ? Array.from(e.target.files) : null); e.target.value = ""; }} />
      <p className="small">Hasta {LIMITES.fotos} fotos, con luz de día. La primera es la de tapa; con las flechas ‹ › cambiás el orden.</p>
      {(error || errFoto) && <p className="err">{error || errFoto}</p>}
    </fieldset>
  );
}
