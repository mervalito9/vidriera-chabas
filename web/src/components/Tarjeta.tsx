import type { ReactNode } from "react";
import { etiquetasCondiciones } from "../../../shared/alquiler.ts";
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { ir, irAviso } from "../router.ts";
import { posicionFoco } from "./form/Encuadre.tsx";
import { datosVisibles, duenosDe, fechaCorta, periodosLibres } from "../../../shared/vacaciones.ts";
import { fotoSegura, fotoTarjeta, hace, precioTexto, sufijo } from "../formato.ts";

/** Si la foto ya estaba bajada (por ejemplo al volver atrás), se muestra sin esperar. */
const fotoLista = (img: HTMLImageElement | null): void => {
  if (img?.complete && img.naturalWidth) img.classList.add("lista");
};

/** `previa`: vista previa en el panel (sin link y aceptando fotos recién elegidas). */
export function Tarjeta({ aviso: a, previa, nuevo }: { aviso: AvisoPublico; previa?: boolean; nuevo?: boolean }) {
  const tapa = a.fotos[0] ?? "";
  const foto = previa && /^data:image\/(jpeg|png|webp);base64,/.test(tapa) ? tapa : fotoSegura(tapa);
  const Caja = previa ? "div" : "a";
  const cond = etiquetasCondiciones(a.condiciones);
  const extras = [a.permuta && "Acepta permuta", a.financia && "Financia"].filter(Boolean).join(" · ");
  const datos = datosVisibles(a);
  const duenos = duenosDe(a);
  const suf = sufijo(a);
  return (
    <Caja className="card" {...(previa ? {} : { href: irAviso(a.id) })}>
      <div className="card-ph">
        {foto ? <img {...fotoTarjeta(foto)} alt="" width={640} height={420} loading="lazy" decoding="async" className="foto-entra" style={{ objectPosition: posicionFoco(a.foco) }} ref={fotoLista} onLoad={(e) => e.currentTarget.classList.add("lista")} /> : <div className="sin-foto">Sin foto</div>}
        {a.fotos.length > 1 && <span className="n-fotos">{a.fotos.length} fotos</span>}
        <div className="tags">
          <span className={`tag tag-operacion ${a.operacion === "alquiler" || a.rubro === "vacaciones" ? "tag-alquiler" : "tag-venta"}`}>{a.rubro === "vacaciones" ? "Vacaciones" : a.operacion === "alquiler" ? "Alquiler" : "Venta"}</span>
          {a.ejemplo && <span className="tag tag-ej">Ejemplo</span>}
          {nuevo && <span className="tag tag-nuevo">Nuevo</span>}
          {a.reservado && <span className="tag tag-res">Reservado</span>}
          {a.precioAnterior !== null && a.precio !== null && a.precio < a.precioAnterior && <span className="tag tag-baja">Bajó de precio</span>}
        </div>
      </div>
      <div className="card-body">
        <p className={a.precio === null || a.precio <= 0 ? "price consultar" : "price"}>
          {precioTexto(a)}
          {suf && <span> {suf}</span>}
        </p>
        <h3>{a.titulo}</h3>
        {duenos && <p className="duenos-de"><span aria-hidden="true">🤝</span> Dueños de {duenos}</p>}
        {periodosLibres(a).length > 0 && <p className="libres"><b>Libre:</b> {periodosLibres(a).map(fechaCorta).join(" · ")}</p>}
        {(datos.length > 0 || cond.length > 0) && (
          <ul className="chips-datos">
            {datos.slice(0, 4 - cond.length).map((d) => <li key={d}>{d}</li>)}
            {cond.map((d) => <li key={d} className="cond">{d}</li>)}
          </ul>
        )}
        {extras && <p className="perks">{extras}</p>}
        <p className="meta card-pie">
          <span className="lugar">{a.pueblo}</span>
          <span>{hace(a.publicadoEn)}</span>
        </p>
      </div>
    </Caja>
  );
}

/** Sin resultados. En un listado, quien llegó está buscando: lo primero es ofrecerle que le avisemos. */
export function Vacio({ texto, buscando = false, extra }: { texto: string; buscando?: boolean; extra?: ReactNode }) {
  const publicar = <a className={`btn ${buscando ? "btn-line" : "btn-main"}`} href={ir("publicar")}>Publicar gratis</a>;
  const avisame = <a className={`btn ${buscando ? "btn-main" : "btn-line"}`} href={ir("busco")}>Avisame cuando aparezca</a>;
  return (
    <div className="empty">
      <img src="assets/img/isotipo-claro.svg" alt="" width={64} height={73} />
      <p className="empty-t">{texto}</p>
      <p>{buscando ? "Dejanos qué buscás y te escribimos por WhatsApp cuando alguien lo publique." : "Publicá el primero, es gratis."}</p>
      <div className="empty-btns">
        {buscando ? <>{avisame}{extra}{publicar}</> : <>{publicar}{avisame}</>}
      </div>
    </div>
  );
}

export function Cargando() {
  return (
    <div className="cargando" role="status">
      <span className="punto" />
      <span className="punto" />
      <span className="punto" />
      <span className="sr">Cargando…</span>
    </div>
  );
}
