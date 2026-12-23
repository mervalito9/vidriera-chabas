// «Feria de usados»: lo que la gente de Chabás y la zona ya no usa (pedido de la gente, 14/12/2026).
// Va aparte de los avisos grandes: no se mezcla con la portada ni con el buscador. En la portada aparece como una
// franja con fotos chicas; acá es una grilla de fotos de a dos con chips de categoría, sin filtros.
// Mientras USADOS_PUBLICO sea false, solo se ve con el link de prueba (ver pruebas.ts).
import { useMemo, useState } from "react";
import { RUBROS } from "../../../shared/config.ts";
import { NOVEDAD_MS } from "../../../shared/rotacion.ts";
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { listarTodos } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { mini, fotoSegura, precioTexto } from "../formato.ts";
import { useCarga, useTitulo } from "../hooks.ts";
import { ir, irAviso } from "../router.ts";
import { Reintentar } from "../components/Reintentar.tsx";
import { TarjetaB } from "./InicioB.tsx";

const CORTO: Record<string, string> = { "Hogar y muebles": "Casa", "Electrodomésticos": "Electro", "Repuestos y cubiertas": "Repuestos", "Bicis y deportes": "Bicis", "Bebés y chicos": "Chicos", "Ropa y calzado": "Ropa" };
export const nombreCorto = (tipo: string): string => CORTO[tipo] ?? tipo;

export function Feria() {
  useTitulo("Feria de usados");
  const lista = useCarga(() => listarTodos({ rubro: "usados" }, 300), []);
  const [cat, setCat] = useState("");
  const todos = lista.estado === "listo" && !lista.datos.soloEjemplos ? lista.datos.avisos : [];
  // Solo las categorías que tienen algo (así no hay chips que llevan a una lista vacía).
  const cats = useMemo(() => RUBROS.usados.tipos.filter((t) => todos.some((a) => a.tipo === t)), [todos]);
  const ver = cat ? todos.filter((a) => a.tipo === cat) : todos;
  const ahora = Date.now();

  return (
    <div className="wrap feria">
      <div className="feria-h">
        <h1>Feria de usados</h1>
        <p>Lo que la gente de Chabás y la zona ya no usa. Hablás directo con quien vende.</p>
        <a className="btn btn-main feria-vender" href={ir("publicar", "usados")}>Vender algo</a>
      </div>
      {cats.length > 1 && (
        <nav className="feria-cats" aria-label="Categorías">
          {["", ...cats].map((c) => (
            <button key={c || "todo"} type="button" className={c === cat ? "activa" : undefined} aria-pressed={c === cat} onClick={() => setCat(c)}>{c ? nombreCorto(c) : "Todo"}</button>
          ))}
        </nav>
      )}
      {lista.estado === "cargando" ? <Cargando /> : lista.estado === "error" ? <Reintentar mensaje="No se pudo cargar la feria. Revisá la conexión." reintentar={lista.reintentar} /> : ver.length === 0 ? (
        <div className="feria-vacia">
          <b>Todavía no hay nada en la feria.</b>
          <p>¿Tenés algo que no usás? Sacale una foto y publicalo gratis en un minuto.</p>
          <a className="btn btn-main" href={ir("publicar", "usados")}>Publicar algo</a>
        </div>
      ) : (
        <div className="pb-grid">{ver.map((a, i) => <TarjetaB key={a.id} a={a} i={i} nuevo={ahora - Date.parse(a.publicadoEn) <= NOVEDAD_MS} />)}</div>
      )}
    </div>
  );
}

/** La franja de la portada: unas fotos chicas de la feria y el acceso. Sin nada publicado, invita a vender. */
export function FeriaFranja({ avisos }: { avisos: AvisoPublico[] }) {
  return (
    <section className="pb-feria" aria-label="Feria de usados">
      <a className="pb-feria-h" href={ir("usados")} data-ev="menu:feria">
        <span>Feria de usados</span>
        <b>{avisos.length ? "Lo que la gente de la zona ya no usa" : "¿Tenés algo que no usás? Vendelo acá"}</b>
      </a>
      {avisos.length > 0 ? (
        <div className="pb-feria-tira">
          {avisos.slice(0, 8).map((a) => {
            const foto = fotoSegura(a.fotos[0] ?? "");
            return (
              <a key={a.id} className="pb-feria-item" href={irAviso(a.id)}>
                {foto ? <img src={mini(foto, 400)} alt="" width={120} height={120} loading="lazy" decoding="async" /> : <span className="sin-foto" />}
                <b>{precioTexto(a)}</b>
                <span>{a.titulo}</span>
              </a>
            );
          })}
          <a className="pb-feria-mas" href={ir("usados")}>Ver toda la feria <span aria-hidden="true">→</span></a>
        </div>
      ) : (
        <a className="pb-feria-pub" href={ir("publicar", "usados")}>Publicar algo gratis <span aria-hidden="true">→</span></a>
      )}
    </section>
  );
}
