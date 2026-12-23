// «Tus guardados» (en prueba): favoritos, vistos y consultados de esta persona, guardados en su celular.
// Una razón para volver: retomar lo que estaba mirando.
import { useState } from "react";
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { useActividad } from "../actividad.ts";
import { listarTodos } from "../api.ts";
import { Reintentar } from "../components/Reintentar.tsx";
import { Cargando } from "../components/Tarjeta.tsx";
import { useCarga, useTitulo } from "../hooks.ts";
import { ir } from "../router.ts";
import { TarjetaB } from "./InicioB.tsx";

const PESTANAS = [
  ["favoritos", "Favoritos", "Tocá el ♡ de un aviso para guardarlo acá."],
  ["vistos", "Vistos", "Acá aparecen los últimos avisos que abriste."],
  ["contactados", "Consultados", "Acá quedan los avisos a los que les escribiste por WhatsApp."],
] as const;

export function Actividad() {
  useTitulo("Tus guardados");
  const [p, setP] = useState<(typeof PESTANAS)[number][0]>("favoritos");
  const ids = { favoritos: useActividad("favoritos"), vistos: useActividad("vistos"), contactados: useActividad("contactados") };
  // Todos los avisos vigentes (los guardados pueden ser de cualquier parte de la lista, no solo de los más nuevos).
  const lista = useCarga(async () => {
    const [a, b] = await Promise.all([listarTodos({}, 600), listarTodos({ rubro: "usados" }, 300)]);
    return [...a.avisos, ...b.avisos];
  }, []);
  const porId = new Map<number, AvisoPublico>(lista.estado === "listo" ? lista.datos.map((a) => [a.id, a]) : []);
  // Lo que se muestra es lo que sigue publicado: un guardado que ya venció o se bajó no cuenta.
  const de = (k: (typeof PESTANAS)[number][0]) => ids[k].map((id) => porId.get(id)).filter(Boolean) as AvisoPublico[];
  const ver = de(p);
  const pest = PESTANAS.find((x) => x[0] === p)!;
  return (
    <div className="wrap actividad">
      <h1>Tus guardados</h1>
      <p className="small">Se guardan solo en este celular.</p>
      <div className="act-pest">
        {PESTANAS.map(([k, t]) => {
          const n = lista.estado === "listo" ? de(k).length : 0;
          return (
            <button key={k} type="button" aria-pressed={k === p} className={k === p ? "activa" : undefined} onClick={() => setP(k)}>
              {t}{n > 0 && <span aria-label={`(${n})`}>{n}</span>}
            </button>
          );
        })}
      </div>
      {lista.estado === "cargando" ? <Cargando /> : lista.estado === "error" ? (
        <Reintentar mensaje="No se pudieron cargar los avisos. Revisá la conexión." reintentar={lista.reintentar} />
      ) : ver.length === 0 ? (
        <div className="feria-vacia"><b>{pest[2]}</b><a className="btn btn-main" href={ir("inicio")}>Ver avisos</a></div>
      ) : (
        <div className="pb-grid pb-lista">{ver.map((a, i) => <TarjetaB key={a.id} a={a} i={i} nuevo={false} />)}</div>
      )}
    </div>
  );
}
