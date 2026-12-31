// En revisión: la barra «¿De dónde sos?», arriba de las listas, y lo que se dice cuando en Rosario hay pocos avisos.
import { MINIMO_ROSARIO, ZONAS } from "../../../shared/zonas.ts";
import type { ZonaId } from "../../../shared/zonas.ts";
import { listaDeEntrada, listarAvisos } from "../api.ts";
import { useCarga } from "../hooks.ts";
import { medirEvento } from "../medir.ts";
import { ir } from "../router.ts";
import { elegirZona, useZona } from "../zona.ts";

/** Rosario se ofrece cuando ya tiene avisos; quien llegó con el link la ve igual, para poder volver. */
export function BarraZona() {
  const zona = useZona();
  const lista = useCarga(() => listarAvisos({}, 60), [zona], listaDeEntrada);
  const n = lista.estado === "listo" ? lista.datos.deRosario ?? 0 : 0;
  if (zona !== "rosario" && n < MINIMO_ROSARIO) return null;
  return (
    <div className="zona-barra" role="group" aria-label="¿De dónde sos?">
      <span>¿De dónde sos?</span>
      {(Object.keys(ZONAS) as ZonaId[]).map((z) => (
        <button key={z} type="button" aria-pressed={z === zona} onClick={() => { if (z !== zona) { medirEvento(`menu:zona-${z}`); elegirZona(z); } }}>{ZONAS[z].nombre}</button>
      ))}
    </div>
  );
}

export function PocosDeRosario() {
  return (
    <div className="zona-pocos">
      <p><b>Todavía hay pocos avisos de Rosario.</b></p>
      <p><a className="btn btn-line" href={ir("busco")} data-ev="pedido">Dejá tu pedido</a> <a className="btn btn-main" href={ir("publicar")} data-ev="menu:zona-publicar">Publicá en Rosario</a></p>
    </div>
  );
}
