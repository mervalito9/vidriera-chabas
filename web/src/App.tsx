import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { CLAVE_MATERIAL, PUEBLOS, RUBROS } from "../../shared/config.ts";
import { slug } from "../../shared/texto.ts";
import type { RubroId } from "../../shared/tipos.ts";
import { listarAvisos } from "./api.ts";
import { useZona } from "./zona.ts";
import { ConfirmarPorLink, LinkDeFelipe, RetomarAviso } from "./components/ConfirmarAviso.tsx";
import { Marco } from "./components/Marco.tsx";
import { SeBuscanPagina } from "./components/SeBuscan.tsx";
import { Aviso } from "./pages/Aviso.tsx";
import { Busco } from "./pages/Busco.tsx";
import { Inicio } from "./pages/Inicio.tsx";
import { Listado } from "./pages/Listado.tsx";
import { Vacaciones } from "./pages/Vacaciones.tsx";
import { Feria } from "./pages/Feria.tsx";
import { Actividad } from "./pages/Actividad.tsx";
import { Publicar } from "./pages/Publicar.tsx";
import { ComoFunciona, NoEncontrado, PreguntasFrecuentes, Privacidad, Terminos } from "./pages/Textos.tsx";
import { leerRuta, llaveDueno, salirDePantalla, useRuta, type Ruta } from "./router.ts";
import { medirPagina } from "./medir.ts";
import { Cargando } from "./components/Tarjeta.tsx";
import { SE_BUSCAN_ACTIVO } from "./seBuscan.ts";
import { MEJORAS, USADOS_VISIBLE } from "./pruebas.ts";

declare const __PANEL_CSS__: string;
declare const __MIO_CSS__: string;

/** Agrega una hoja de estilos y espera a que esté lista (así el panel no aparece un instante sin diseño). */
function cargarEstilos(href: string): Promise<void> {
  if (document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
  return new Promise((listo) => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href });
    link.onload = link.onerror = () => listo();
    document.head.append(link);
  });
}

// El panel solo lo usa Felipe: su código y sus estilos se bajan aparte, así los visitantes no los cargan.
const Admin = lazy(() =>
  Promise.all([import("./panel/index.tsx"), cargarEstilos(__PANEL_CSS__)]).then(
    ([m]) => ({ default: m.Admin }),
    (err: unknown) => {
      // Si se publicó una versión nueva con la página abierta, el pedazo viejo del panel ya no existe (404): se recarga una sola vez.
      if (!sessionStorage.getItem("vidriera-recargado")) { sessionStorage.setItem("vidriera-recargado", "1"); window.location.reload(); }
      throw err;
    },
  ),
);

// La página del equipo de anuncios usa piezas del panel ("Para redes"): se baja aparte, igual que el panel.
const Material = lazy(() => Promise.all([import("./panel/Material.tsx"), cargarEstilos(__PANEL_CSS__)]).then(([m]) => ({ default: m.Material })));

// El link privado del dueño de un aviso: lo abren pocos, se baja aparte.
const MiAviso = lazy(() => Promise.all([import("./pages/MiAviso.tsx"), cargarEstilos(__MIO_CSS__)]).then(([m]) => ({ default: m.MiAviso })));

function Pagina({ ruta }: { ruta: Ruta }) {
  const { nombre, param } = ruta;
  if (nombre === "inicio") return <Inicio />;
  if (nombre === "buscar") return <Listado key="todo" rubro="" atajo={param} />;
  if (nombre === "vacaciones") return <Vacaciones />;
  if (nombre === "usados") return USADOS_VISIBLE ? <Feria /> : <NoEncontrado />;
  if (Object.hasOwn(RUBROS, nombre)) return <Listado key={nombre} rubro={nombre as RubroId} atajo={param} />;
  if (nombre === "aviso" && /^\d+$/.test(param)) return <Aviso key={param} id={Number(param)} />;
  if (nombre === "publicar") return <Publicar key={param} rubro={param === "usados" && !USADOS_VISIBLE ? "" : param} />;
  if (nombre === "confirmo") return <ConfirmarPorLink seguimiento={param} />;
  if (nombre === "confirmar") return <LinkDeFelipe codigo={param} />;
  if (nombre === "actividad") return MEJORAS ? <Actividad /> : <NoEncontrado />;
  if (nombre === "busco") return <Busco />;
  if (nombre === "se-buscan" && SE_BUSCAN_ACTIVO) return <SeBuscanPagina />;
  if (nombre === "como-funciona") return <ComoFunciona />;
  if (nombre === "preguntas") return <PreguntasFrecuentes />;
  if (nombre === "terminos") return <Terminos />;
  if (nombre === "privacidad") return <Privacidad />;
  // #pueblo--sanford: el listado de toda la zona con el filtro de ese pueblo puesto (#pueblo--otro = pueblos fuera de la lista)
  if (nombre === "pueblo") {
    const p = param === "otro" ? "otro" : (PUEBLOS.find((x) => slug(x) === param) ?? "");
    return <Listado key={`pueblo-${p}`} rubro="" atajo="" pueblo={p} />;
  }
  if (nombre === "mi-aviso") return <Suspense fallback={<Cargando />}><MiAviso key={llaveDueno()} /></Suspense>;
  if (nombre === "material" && param === CLAVE_MATERIAL) return <Suspense fallback={<Cargando />}><Material /></Suspense>;
  if (nombre === "admin") return <Suspense fallback={<div className="pn-centro"><Cargando /></div>}><Admin param={param} /></Suspense>;
  return <NoEncontrado />;
}

const claveDePantalla = ({ nombre, param }: Ruta): string =>
  nombre === "admin" ? "admin" : Object.hasOwn(RUBROS, nombre) || nombre === "buscar" ? nombre : `${nombre}--${param}`;

export function App() {
  const ruta = useRuta(), zona = useZona();
  const [soloEjemplos, setSoloEjemplos] = useState(false);
  useEffect(() => medirPagina(ruta.nombre, ruta.param), [ruta.nombre, ruta.param]);
  useEffect(() => {
    listarAvisos({}, 60).then((l) => setSoloEjemplos(l.soloEjemplos && l.total > 0), () => setSoloEjemplos(false));
  }, []);
  // Al tocar un link a otra pantalla: la actual se va hacia la izquierda y recién ahí se cambia (como en una app).
  const clave = useRef("");
  clave.current = claveDePantalla(ruta);
  useEffect(() => {
    const alTocar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href^='#'], a[href^='/a/']");
      const destino = link?.getAttribute("href")?.replace(/^\/a\/(\d+)$/, "#aviso--$1");
      const deAviso = !!destino && link?.getAttribute("href") !== destino;
      if (!link || !destino || link.getAttribute("target")) return;
      if (claveDePantalla(leerRuta(destino)) === clave.current) return void (deAviso && e.preventDefault());
      if (salirDePantalla("adelante", () => { window.location.hash = destino; })) e.preventDefault();
      else if (deAviso) { e.preventDefault(); window.location.hash = destino; }
    };
    document.addEventListener("click", alTocar);
    return () => document.removeEventListener("click", alTocar);
  }, []);
  return (
    <Marco ruta={ruta.nombre} soloEjemplos={soloEjemplos}>
      {/* Cada pantalla nueva entra con un fundido corto (la clave cambia → se vuelve a animar).
          Un listado mantiene su clave al cambiar de atajo, para no perder los filtros. */}
      <div className="pantalla" key={`${claveDePantalla(ruta)}${zona}`}>
        {ruta.nombre === "inicio" && <RetomarAviso enPortada />}
        <Pagina ruta={ruta} />
      </div>
    </Marco>
  );
}
