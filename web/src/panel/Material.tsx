// «Material para anuncios»: la página privada para quienes arman las campañas. Entran con un link (no con la clave
// del panel) y de acá sacan, por cada aviso, la imagen hecha para publicidad (posteo o historia), el texto y el
// link ya marcado para medir ese anuncio (?de=an<número>). Solo usa datos públicos: no ve teléfonos ni el panel.
import { useEffect, useState } from "react";
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { listarAvisos } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { fotoSegura, precioTexto } from "../formato.ts";
import { useTitulo } from "../hooks.ts";
import { RedesDialogo } from "./Redes.tsx";

const linkAnuncio = (id: number) => `${window.location.origin}/a/${id}?de=an${id}`;

export function Material() {
  useTitulo("Material para anuncios");
  const [avisos, setAvisos] = useState<AvisoPublico[] | null>(null);
  const [error, setError] = useState(false);
  const [abierto, setAbierto] = useState<AvisoPublico | null>(null);
  const [copiado, setCopiado] = useState(0);

  useEffect(() => {
    listarAvisos({}, 60).then((l) => setAvisos(l.soloEjemplos ? [] : l.avisos), () => setError(true));
  }, []);
  const copiar = (id: number) => void navigator.clipboard?.writeText(linkAnuncio(id)).then(() => { setCopiado(id); window.setTimeout(() => setCopiado(0), 2500); }, () => undefined);

  return (
    <div className="wrap pn-material">
      <h1>Material para anuncios</h1>
      <ol className="pn-material-pasos">
        <li>Elegí el aviso y tocá <b>Imagen y texto</b>: bajá el <b>posteo</b> (feed) o la <b>historia</b> y copiá el texto.</li>
        <li>En el anuncio usá el <b>link de ese aviso</b> (botón Copiar link). Ya viene marcado para saber cuántas consultas trae.</li>
        <li>Nada de capturas de la página ni fotos sueltas: siempre la imagen de acá.</li>
      </ol>
      {error ? <p className="err">No se pudieron traer los avisos. Recargá la página.</p> : avisos === null ? <Cargando /> : avisos.length === 0 ? <p>Todavía no hay avisos publicados.</p> : (
        <ul className="pn-material-lista">
          {avisos.map((a) => {
            const foto = fotoSegura(a.fotos[0] ?? "");
            return (
              <li key={a.id}>
                {foto ? <img src={foto} alt="" width={72} height={54} loading="lazy" /> : <span className="pn-sinfoto" />}
                <div>
                  <b>{a.titulo}</b>
                  <span>{precioTexto(a)} · {a.pueblo} · n.º {a.id}</span>
                  <div className="pn-material-acc">
                    <button type="button" className="pn-btn pn-btn-main pn-btn-chico" onClick={() => setAbierto(a)}>Imagen y texto</button>
                    <button type="button" className="pn-btn pn-btn-chico" onClick={() => copiar(a.id)}>{copiado === a.id ? "✓ Copiado" : "Copiar link"}</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {abierto && <RedesDialogo key={abierto.id} a={abierto} link={linkAnuncio(abierto.id)} onCerrar={() => setAbierto(null)} />}
    </div>
  );
}
