// «Actividad» (en prueba): favoritos, vistos y contactados de esta persona, guardados en su celular.
// Una razón para volver: retomar lo que estaba mirando.
import { useState } from "react";
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { useActividad } from "../actividad.ts";
import { listarAvisos } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { useCarga, useTitulo } from "../hooks.ts";
import { ir } from "../router.ts";
import { TarjetaB } from "./InicioB.tsx";

const PESTANAS = [["favoritos", "Favoritos", "Tocá el ♡ de un aviso para guardarlo acá."], ["vistos", "Vistos", "Acá aparecen los últimos avisos que abriste."], ["contactados", "Consultados", "Acá quedan los avisos a los que les escribiste por WhatsApp."]] as const;

export function Actividad() {
  useTitulo("Tu actividad");
  const [p, setP] = useState<(typeof PESTANAS)[number][0]>("favoritos");
  const ids = { favoritos: useActividad("favoritos"), vistos: useActividad("vistos"), contactados: useActividad("contactados") };
  const lista = useCarga(async () => {
    const [a, b] = await Promise.all([listarAvisos({}, 60), listarAvisos({ rubro: "usados" }, 60)]);
    return [...a.avisos, ...b.avisos];
  }, []);
  const porId = new Map<number, AvisoPublico>(lista.estado === "listo" ? lista.datos.map((a) => [a.id, a]) : []);
  const ver = ids[p].map((id) => porId.get(id)).filter(Boolean) as AvisoPublico[];
  const pest = PESTANAS.find((x) => x[0] === p)!;
  return (
    <div className="wrap actividad">
      <h1>Tu actividad</h1>
      <p className="small">Se guarda solo en este celular.</p>
      <nav className="act-pest" role="tablist">
        {PESTANAS.map(([k, t]) => (
          <button key={k} type="button" role="tab" aria-selected={k === p} className={k === p ? "activa" : undefined} onClick={() => setP(k)}>
            {t}{ids[k].length > 0 && <span>{ids[k].length}</span>}
          </button>
        ))}
      </nav>
      {lista.estado === "cargando" ? <Cargando /> : ver.length === 0 ? (
        <div className="feria-vacia"><b>{pest[2]}</b><a className="btn btn-main" href={ir("inicio")}>Ver avisos</a></div>
      ) : (
        <div className="pb-grid">{ver.map((a, i) => <TarjetaB key={a.id} a={a} i={i} nuevo={false} />)}</div>
      )}
    </div>
  );
}
