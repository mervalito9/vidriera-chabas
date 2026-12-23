import { useEffect, useRef, useState } from "react";
import { esLinkAca, useAtrasCierra } from "../atras.ts";
import { MEJORAS, USADOS_VISIBLE } from "../pruebas.ts";
import { WA_NUMERO } from "../../../shared/config.ts";
import { linkWA } from "../../../shared/whatsapp.ts";
import { ir } from "../router.ts";
import type { RubroId } from "../../../shared/tipos.ts";
import { IconoRubro } from "./Iconos.tsx";
import { PORTADA_B } from "../pruebas.ts";
import { slug } from "../../../shared/texto.ts";

/** Accesos con ícono: lo que más se busca, a un toque. */
const ACCESOS: [string, string, RubroId | "todo"][] = [
  ["inmuebles--alquiler", "Alquileres", "inmuebles"],
  ["inmuebles--venta", "Casas y terrenos", "inmuebles"],
  ["vehiculos", "Vehículos", "vehiculos"],
  ["vacaciones", "Vacaciones", "vacaciones"],
  ["agro", "Maquinaria agro", "agro"],
  ["buscar", "Ver todo", "todo"],
];

/** Botón ☰ y menú lateral con todas las secciones (el clásico de cualquier sitio en el celular). */
export function Menu({ ruta }: { ruta: string }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [abierto, setAbierto] = useState(false);
  const abrir = () => { dialogo.current?.showModal(); setAbierto(true); };
  const cerrar = () => dialogo.current?.close();
  useAtrasCierra(abierto, cerrar);
  // Al ir a otra pantalla (tocando una opción, o con "atrás"), el menú se cierra.
  useEffect(() => {
    const cambio = () => cerrar();
    window.addEventListener("hashchange", cambio);
    return () => window.removeEventListener("hashchange", cambio);
  }, []);
  const actual = (k: string) => (k === ruta ? "page" : undefined);

  return (
    <>
      <button type="button" className="menu-btn" aria-label="Abrir el menú" aria-haspopup="dialog" onClick={abrir}>
        <span className="menu-rayas" aria-hidden="true"><span /><span /><span /></span>
        <span className="menu-etq">Menú</span>
      </button>
      {/* Tocar afuera del panel (el fondo oscuro) también cierra */}
      <dialog ref={dialogo} className="menu" aria-label="Menú" onClose={() => setAbierto(false)} onClick={(e) => { if (e.target === dialogo.current || esLinkAca(e)) cerrar(); }}>
        <div className="menu-in" tabIndex={-1} autoFocus>
          <div className="menu-cab">
            <a href={ir("inicio")} className="menu-inicio" aria-current={actual("inicio")}><img src="assets/img/icono-app.svg" alt="" width="28" height="28" />Inicio</a>
            <button type="button" className="menu-x" aria-label="Cerrar el menú" onClick={cerrar}>×</button>
          </div>
          <a className="btn btn-main menu-publicar" href={ir("publicar")} data-ev="publicar:menu">Publicar gratis</a>
          {PORTADA_B ? <MenuSecciones /> : <>
          <nav aria-label="Buscar avisos">
            <p className="menu-t2">¿Qué buscás?</p>
            <div className="menu-tiles">
              {ACCESOS.map(([k, t, ico]) => (
                <a key={k} href={`#${k}`} aria-current={actual(k)}>
                  <span className="menu-ico" aria-hidden="true">{ico === "todo" ? <span className="menu-todo">⋯</span> : <IconoRubro rubro={ico} color="#17150F" />}</span>
                  {t}
                </a>
              ))}
            </div>
          </nav>
          <nav aria-label="Se busca" className="menu-sb">
            <a href={ir("se-buscan")} aria-current={actual("se-buscan")}><b>Se busca</b><span>Lo que anda buscando la gente</span></a>
            <a href={ir("busco")} aria-current={actual("busco")}><b>Dejar mi pedido</b><span>Te aviso cuando aparezca</span></a>
          </nav>
          <a className="btn btn-wa menu-wa" target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, "Hola Felipe! Te escribo por Vidriera Chabás.")}>Escribinos por WhatsApp</a>
          </>}
          <p className="menu-pie">{!PORTADA_B && <><a href={ir("como-funciona")}>Cómo funciona</a> · <a href={ir("preguntas")}>Preguntas</a> · </>}<a href={ir("terminos")}>Términos</a> · <a href={ir("privacidad")}>Privacidad</a></p>
        </div>
      </dialog>
    </>
  );
}

// Menú de la portada B: las categorías ya están en la portada, acá va el resto, agrupado y con íconos.
const pm = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const ICO = {
  sol: <svg {...pm}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>,
  etiqueta: <svg {...pm}><path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l8 8a1 1 0 0 1 0 1.4l-7.2 7.2a1 1 0 0 1-1.4 0Z" /><circle cx="8.3" cy="8.3" r="1.6" /></svg>,
  tractor: <svg {...pm}><circle cx="7" cy="16" r="4" /><circle cx="18" cy="17.5" r="2.5" /><path d="M11 16h4.5M9 12V6h5l2 6h3.5v3" /><path d="M5 12V9" /></svg>,
  megafono: <svg {...pm}><path d="M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1Z" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" /></svg>,
  campana: <svg {...pm}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></svg>,
  pasos: <svg {...pm}><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></svg>,
  pregunta: <svg {...pm}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17.5h.01" /></svg>,
  corazon: <svg {...pm}><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" /></svg>,
  wa: <svg {...pm}><path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.7Z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2Z" /></svg>,
};
type Fila = [href: string, ico: keyof typeof ICO, titulo: string, bajada: string, clase?: string, afuera?: boolean];
const GRUPOS: [string, Fila[]][] = [
  ...(MEJORAS ? [["Lo tuyo", [[ir("actividad"), "corazon", "Tus guardados", "Favoritos, vistos y consultados"] as Fila]] as [string, Fila[]]] : []),
  ["Más secciones", [[ir("vacaciones"), "sol", "Vacaciones", "Casas de dueños de la zona", "pl-vac"],
    ...(USADOS_VISIBLE ? [[ir("usados"), "etiqueta", "Feria de usados", "Lo que la gente de la zona ya no usa"] as Fila] : []),
    [ir("agro"), "tractor", "Maquinaria agro", "Tractores, cosechadoras y más"]]],
  ["Lo que busca la gente", [[ir("se-buscan"), "megafono", "Se busca", "Pedidos de gente de la zona"], [ir("busco"), "campana", "Dejar mi pedido", "Te aviso cuando aparezca"]]],
  ["Ayuda", [[ir("como-funciona"), "pasos", "Cómo funciona", "Publicá gratis en 3 pasos"], [ir("preguntas"), "pregunta", "Preguntas frecuentes", "Lo que más nos consultan"],
    [linkWA(WA_NUMERO, "Hola Felipe! Te escribo por Vidriera Chabás."), "wa", "Escribinos por WhatsApp", "Te responde Felipe", "pl-wa", true]]],
];
function MenuSecciones() {
  return (
    <>
      {GRUPOS.map(([t, filas]) => (
        <div key={t}>
          <p className="pl-t">{t}</p>
          <div className="pl-lista">
            {filas.map(([href, ico, titulo, bajada, clase, afuera]) => (
              <a key={titulo} href={href} data-ev={`menu:${slug(titulo)}`} {...(afuera ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                <span className={clase ? `pl-ico ${clase}` : "pl-ico"}>{ICO[ico]}</span>
                <span className="pl-txt"><b>{titulo}</b><small>{bajada}</small></span>
              </a>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
