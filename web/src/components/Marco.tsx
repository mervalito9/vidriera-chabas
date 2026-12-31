import { CATEGORIAS } from "../../../shared/categorias.ts";
import { enTemporada } from "../../../shared/vacaciones.ts";
import { MEJORAS, NUEVO } from "../pruebas.ts";
import { BarraAbajo, conBarraAbajo } from "./BarraAbajo.tsx";
import { useRef, type ReactNode } from "react";
import { hayPantallaAnterior, ir, navegar, salirDePantalla } from "../router.ts";
import { useZona } from "../zona.ts";
import { BarraZona } from "./BarraZona.tsx";
import { Menu } from "./Menu.tsx";
import { Novedades } from "./Novedades.tsx";

const NAV = [
  ["inmuebles", "Inmuebles"],
  ["vehiculos", "Vehículos"],
  ["vacaciones", "Vacaciones"],
  ["se-buscan", "Se busca"],
  ["como-funciona", "Cómo funciona"],
] as const;

/** Las pantallas con lista: ahí se pregunta de dónde es. En un aviso no: lo que vino a ver va primero. */
const CON_ZONA = ["inicio", "buscar", "inmuebles", "vehiculos", "agro"];

declare const __VISTA_PREVIA__: boolean;

/** Encabezado, botón Volver y pie: lo que comparten todas las páginas. */
export function Marco({ ruta, soloEjemplos, children }: { ruta: string; soloEjemplos: boolean; children: ReactNode }) {
  const zona = useZona();
  const main = useRef<HTMLElement>(null);
  const esInicio = ruta === "inicio";
  const volver = () => {
    // Si se entró directo (por ejemplo desde un anuncio), "Volver" va a la portada en vez de salir del sitio.
    const irAtras = () => ((MEJORAS ? hayPantallaAnterior() : window.history.length > 1) ? window.history.back() : navegar(ir("inicio")));
    if (!salirDePantalla("atras", irAtras)) irAtras();
  };

  // El panel tiene su propio menú: sin el encabezado ni el pie del sitio.
  if (ruta === "admin") return <main ref={main} id="contenido" tabIndex={-1} className="pn-main">{children}</main>;

  return (
    <div className={conBarraAbajo(ruta) ? "con-barra" : undefined}>
      <button type="button" className="skip" onClick={() => main.current?.focus()}>Saltar al contenido</button>
      <header className="top">
        <div className="wrap">
          <a className="logo" href={ir("inicio")}>
            <img src="assets/img/logo-horizontal-claro.svg" alt="Vidriera Chabás, ir al inicio" width={188} height={40} />
            <span className="firma">por Felipe Sancho</span>
          </a>
          <nav className="nav" aria-label="Principal">
            {NAV.map(([k, t]) => (
              <a key={k} href={ir(k)} aria-current={ruta === k ? "page" : undefined}>{t}</a>
            ))}
          </nav>
          <span className="spacer" />
          <a className="btn btn-main" href={ir("publicar")}>Publicar gratis</a>
          <Menu ruta={ruta} />
        </div>
        {!esInicio && (
          <nav className="subnav wrap" aria-label="Accesos rápidos">
            <a href={ir("inicio")}>Inicio</a>
            <a href={ir("buscar")} aria-current={ruta === "buscar" ? "page" : undefined}>Buscar</a>
            {enTemporada() && <a href={ir("vacaciones")} aria-current={ruta === "vacaciones" ? "page" : undefined}>☀️ Vacaciones</a>}
            <a href={ir("se-buscan")} aria-current={ruta === "se-buscan" ? "page" : undefined}>Se busca</a>
            <a href={ir("publicar")} aria-current={ruta === "publicar" ? "page" : undefined}>Publicar gratis</a>
          </nav>
        )}
      </header>
      {NUEVO && CON_ZONA.includes(ruta) && <BarraZona />}
      <main id="contenido" ref={main} tabIndex={-1}>
        {!esInicio && (
          <div className="wrap volver-row">
            <button type="button" className="volver" onClick={volver}>← Volver</button>
          </div>
        )}
        {children}
      </main>
      <Novedades key={zona} ruta={ruta} />
      <footer>
        <div className="wrap">
          <a href={ir("inicio")}><img src="assets/img/logo-horizontal-oscuro.svg" alt="Vidriera Chabás" width={178} height={38} /></a>
          <div>
            <p className="firma-pie">Hecho en Chabás por Felipe Sancho.</p>
            <p>Vidriera Chabás es un tablón de avisos clasificados de Chabás y la zona. No intermedia en las operaciones ni cobra comisión sobre ventas o alquileres. Cada aviso es responsabilidad de quien lo publica.</p>
            <nav aria-label="Pie de página">
              <a href={ir("publicar")}>Publicar gratis</a>
              <a href={ir("se-buscan")}>Se busca</a>
              <a href={ir("busco")}>Dejar un pedido</a>
              <a href={ir("como-funciona")}>Cómo funciona</a>
              {!__VISTA_PREVIA__ && <a href="/sobre">Quiénes somos</a>}
              <a href={ir("preguntas")}>Preguntas frecuentes</a>
              {NUEVO && !__VISTA_PREVIA__ && <a href="/guias">Guías</a>}
              <a href={ir("terminos")}>Términos</a>
              <a href={ir("privacidad")}>Privacidad</a>
            </nav>
            {!__VISTA_PREVIA__ && (
              <details className="pie-cats">
                <summary>Avisos por tipo</summary>
                <nav aria-label="Avisos por tipo">{CATEGORIAS.map((c) => <a key={c.ruta} href={`/${c.ruta}`}>{c.nombre}</a>)}</nav>
              </details>
            )}
          </div>
          {soloEjemplos && <p className="legal">Sitio recién lanzado: los avisos marcados "Ejemplo" son de muestra.</p>}
        </div>
      </footer>
      <BarraAbajo ruta={ruta} />
    </div>
  );
}
