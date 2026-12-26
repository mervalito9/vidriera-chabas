// En revisión (?nuevo=1): la tarjeta de la portada y los listados. De a dos en el celular, con un botón que dice que se
// abre («Ver 4 fotos») y WhatsApp al lado, con el mismo recorrido que la ficha: si no se abrió, se ofrece otro camino.
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { linkAppWA } from "../../../shared/whatsapp.ts";
import { useContactoFicha } from "../contacto.ts";
import { fotoSegura, fotoTarjeta, precioTexto, sufijo } from "../formato.ts";
import { irAviso } from "../router.ts";
import { posicionFoco } from "./form/Encuadre.tsx";
import { Corazon, datosFijos, haceCuanto, tituloCorto } from "../pages/InicioB.tsx";

interface Props { a: AvisoPublico; nuevo: boolean; /** Lugar en la lista: las primeras fotos bajan sin esperar. */ i: number; /** Rótulo del aviso destacado («El del anuncio»): ocupa todo el ancho. */ rotulo?: string }

export function TarjetaNueva({ a, nuevo, i, rotulo }: Props) {
  const foto = fotoSegura(a.fotos[0] ?? "");
  const suf = sufijo(a).replace(/^por /, "/");
  const etiqueta = a.rubro === "vacaciones" ? "Vacaciones" : a.operacion === "alquiler" ? "Alquiler" : "";
  const bajo = a.precioAnterior !== null && a.precio !== null && a.precio < a.precioAnterior;
  const cosas = [a.financia && "Financia", a.permuta && "Permuta"].filter(Boolean).join(" · ");
  const cuando = haceCuanto(a.publicadoEn);
  const c = useContactoFicha(a);
  const ocupado = c.fase === "pidiendo" || c.fase === "abriendo";
  // En dos columnas la foto mide medio ancho: con la de 400 px alcanza y baja en la mitad de tiempo.
  const img = foto && { ...fotoTarjeta(foto), ...(rotulo ? {} : { sizes: "(max-width: 699px) 33vw, 320px" }) };
  return (
    <div className={`pb-card pb-card-mas tn${rotulo ? " tn-grande" : ""}`}>
      <a className="pb-card-link" href={irAviso(a.id)} data-ev={rotulo ? "menu:anuncio-primero" : undefined}>
        <div className="pb-ph">
          {img ? <img {...img} alt="" width={640} height={480} loading={i < 4 ? "eager" : "lazy"} fetchPriority={i < 2 ? "high" : "auto"} decoding="async" style={{ objectPosition: posicionFoco(a.foco) }} /> : <div className="sin-foto">Sin foto</div>}
          <div className="pb-tags">
            {rotulo && <span className="tag tn-rotulo">{rotulo}</span>}
            {etiqueta && <span className="tag op-alq">{etiqueta}</span>}
            {a.reservado ? <span className="tag tag-res">Reservado</span> : nuevo ? <span className="tag tag-nuevo">Nuevo</span> : bajo && <span className="tag tag-baja">Bajó</span>}
          </div>
        </div>
        <div className="pb-body">
          <p className="pb-precio">{precioTexto(a)}{suf && <span> {suf}</span>}</p>
          <h3 className="pb-tit">{tituloCorto(a.titulo)}</h3>
          <p className="pb-clave">{datosFijos(a)}</p>
          {cosas && <p className="pb-clave tn-ok">{cosas}</p>}
          <p className="pb-clave tn-donde"><b>{a.pueblo}</b>{!nuevo && cuando && ` · ${cuando}`}</p>
        </div>
      </a>
      <Corazon id={a.id} />
      <div className="tn-pie">
        {!a.ejemplo && (
          <button type="button" className="tn-wa" aria-label={`Escribir por WhatsApp por ${a.titulo}`} disabled={ocupado} onClick={() => void c.pedir()} data-ev="menu:wa-tarjeta" />
        )}
        {/* La tarjeta entera ya es el link: este es el mismo, dibujado como botón para que se note que se toca. */}
        <a className="pb-card-link tn-ver" href={irAviso(a.id)} data-ev={rotulo ? "menu:anuncio-primero" : undefined} tabIndex={-1} aria-hidden="true">{ocupado ? "Abriendo…" : a.fotos.length > 1 ? `Ver ${a.fotos.length} fotos` : "Ver aviso"}</a>
      </div>
      {c.error && <p className="tn-aviso" role="alert">{c.error}</p>}
      {c.fase === "volvio" && <p className="tn-aviso" role="status">¿Le pudiste escribir? <button type="button" onClick={() => c.responder(true)}>Sí</button> <button type="button" onClick={() => c.responder(false)}>No se abrió</button></p>}
      {c.fase === "no-abrio" && <p className="tn-aviso" role="status">¿No se abrió WhatsApp? <a href={linkAppWA(c.url)} data-ev="menu:wa-app">Probar de nuevo</a> <a href={irAviso(a.id)}>Copiar el número</a></p>}
      {c.fase === "escribio" && <p className="tn-aviso" role="status">Bien. Te queda en Tus guardados.</p>}
    </div>
  );
}
