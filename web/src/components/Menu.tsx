import { useEffect, useRef } from "react";
import { WA_NUMERO } from "../../../shared/config.ts";
import { linkWA } from "../../../shared/whatsapp.ts";
import { ir } from "../router.ts";
import type { RubroId } from "../../../shared/tipos.ts";
import { IconoRubro } from "./Iconos.tsx";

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
  const abrir = () => dialogo.current?.showModal();
  const cerrar = () => dialogo.current?.close();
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
      <dialog ref={dialogo} className="menu" aria-label="Menú" onClick={(e) => { if (e.target === dialogo.current) cerrar(); }}>
        <div className="menu-in" tabIndex={-1} autoFocus>
          <div className="menu-cab">
            <a href={ir("inicio")} className="menu-inicio" aria-current={actual("inicio")}><img src="assets/img/icono-app.svg" alt="" width="28" height="28" />Inicio</a>
            <button type="button" className="menu-x" aria-label="Cerrar el menú" onClick={cerrar}>×</button>
          </div>
          <a className="btn btn-main menu-publicar" href={ir("publicar")}>Publicar gratis</a>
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
          <p className="menu-pie"><a href={ir("como-funciona")}>Cómo funciona</a> · <a href={ir("preguntas")}>Preguntas</a> · <a href={ir("terminos")}>Términos</a> · <a href={ir("privacidad")}>Privacidad</a></p>
        </div>
      </dialog>
    </>
  );
}
