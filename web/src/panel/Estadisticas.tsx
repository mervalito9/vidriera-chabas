import { useState } from "react";
import type { ResumenEstadisticas as Resumen } from "../../../shared/tipos.ts";
import { admin } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { useCarga } from "../hooks.ts";
import { ir } from "../router.ts";
import { fmtNum } from "../../../shared/texto.ts";
import { BUSCADORES } from "../../../shared/config.ts";
import { LoQueVeo } from "./comunes.tsx";

const PERIODOS = [7, 30, 90] as const;
const ESTADOS: Record<string, string> = { publicado: "Publicados", pendiente: "Pendientes", vendido: "Vendidos", rechazado: "Rechazados" };
export const diaCorto = (f: string) => { const [, m, d] = f.split("-"); return `${Number(d)}/${Number(m)}`; };

/** Tablero del panel: cuánta gente entra, cuántos contactos hay, qué avisos rinden y qué busca la gente. */
export function Estadisticas({ pendientes, irPendientes }: { pendientes: number; irPendientes: () => void }) {
  const [dias, setDias] = useState<number>(30);
  const r = useCarga(() => admin.estadisticas(dias), [dias]);
  if (r.estado === "error") return <p className="form-err" role="alert">{r.mensaje}</p>;
  if (r.estado !== "listo") return <Cargando />;
  const d = r.datos;
  const sinDatos = d.total.personas === 0 && d.total.contactos === 0;

  return (
    <div className="estad">
      <div className="estad-cab">
        <div className="pestanas-home" role="tablist" aria-label="Período">
          {PERIODOS.map((p) => (
            <button key={p} type="button" role="tab" aria-selected={dias === p} className={dias === p ? "activa" : ""} onClick={() => setDias(p)}>Últimos {p} días</button>
          ))}
        </div>
        {d.desde && <p className="small">Se mide desde el {diaCorto(d.desde)}.</p>}
      </div>

      {pendientes > 0 && (
        <p className="estad-alerta"><b>{pendientes} {pendientes === 1 ? "aviso espera" : "avisos esperan"} tu revisión.</b> <button type="button" className="btn btn-line" onClick={irPendientes}>Ver pendientes</button></p>
      )}

      <div className="estad-num">
        <Numero titulo="Visitas" ayuda="Personas por día (la misma persona en dos días cuenta dos veces)" valor={d.total.personas} antes={d.anterior?.personas} />
        <Numero titulo="Avisos vistos" ayuda="Una vez por persona, aviso y día" valor={d.total.vistas} antes={d.anterior?.vistas} />
        <Numero titulo="Contactos por WhatsApp" ayuda="Toques en «Consultar por WhatsApp». Una vez por persona, aviso y día" valor={d.total.contactos} antes={d.anterior?.contactos} fuerte />
        <div className="estad-tile">
          <span className="estad-t">Avisos</span>
          <b className="estad-v">{fmtNum(d.avisosEstado.publicado ?? 0)}</b>
          <span className="small">publicados</span>
        </div>
      </div>

      {sinDatos ? (
        <p className="estad-vacio">Todavía no hay visitas medidas en este período. Se empiezan a contar desde ahora: volvé en unos días.</p>
      ) : (
        <>
          <div className="estad-graf">
            <Barras titulo="Visitas por día" serie={d.serie.map((s) => ({ x: s.fecha, y: s.personas }))} color="var(--terra)" />
            <Barras titulo="Contactos por WhatsApp por día" serie={d.serie.map((s) => ({ x: s.fecha, y: s.contactos }))} color="var(--oliva)" />
          </div>

          <section className="estad-bloque">
            <h3>Avisos que más rinden</h3>
            {d.avisos.length === 0 ? <p className="small">Todavía nadie entró a un aviso en este período.</p> : (
              <table className="estad-tabla">
                <thead><tr><th>Aviso</th><th>Vistas</th><th>Contactos</th><th title="Contactos cada 100 vistas. Solo con 20 vistas o más">Cada 100</th></tr></thead>
                <tbody>
                  {d.avisos.map((a) => (
                    <tr key={a.id}>
                      <td><a href={ir("admin", `editar-${a.id}`)}>{a.titulo}</a>{a.estado !== "publicado" && <span className="small"> · {ESTADOS[a.estado]?.toLowerCase() ?? a.estado}</span>}</td>
                      <td>{a.vistas}</td>
                      <td><b>{a.contactos}</b></td>
                      <td>{a.vistas >= 20 ? Math.round((a.contactos / a.vistas) * 100) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <LoQueVeo r={d} />
          <Portada por={d.porPersona} />
          <Buscadores filas={d.salud.fuentes} />
          {d.salud.fuentes.length > 0 && <Fuentes filas={d.salud.fuentes} />}
          {d.novedades.ven > 0 && (
            <section className="estad-bloque">
              <h3>🔔 Campanita de novedades</h3>
              <p>{fmtNum(d.novedades.ven)} la vieron con novedades y {fmtNum(d.novedades.abren)} la abrieron ({Math.round((d.novedades.abren / d.novedades.ven) * 100)}%).</p>
            </section>
          )}

          <div className="estad-dos">
            <Lista titulo="Qué no encontraron" filas={d.sinResultados.map((b) => [b.texto, b.n])} vacio="Nadie se quedó sin resultados." />
            <Lista titulo="Qué busca la gente" filas={d.busquedas.map((b) => [b.texto, b.n])} vacio="Todavía nadie usó el buscador." />
            <Cruce titulo="Por rubro" filas={d.rubros.map((x) => ({ ...x, nombre: x.nombre === "inmuebles" ? "Inmuebles" : x.nombre === "vehiculos" ? "Vehículos" : x.nombre === "agro" ? "Maquinaria agro" : x.nombre === "vacaciones" ? "Vacaciones" : x.nombre === "usados" ? "Usados" : x.nombre }))} />
            <Cruce titulo="Por pueblo" filas={d.pueblos} />
          </div>
        </>
      )}
      <p className="small estad-pie">Sin cookies: no se guarda quién es cada persona. No cuentan robots ni vos en el panel.</p>
    </div>
  );
}

function Numero({ titulo, ayuda, valor, antes, fuerte }: { titulo: string; ayuda: string; valor: number; antes?: number; fuerte?: boolean }) {
  let cambio: string | null = null;
  if (antes !== undefined && antes > 0) {
    const p = Math.round(((valor - antes) / antes) * 100);
    cambio = `${p > 0 ? "▲ +" : p < 0 ? "▼ " : ""}${p}% vs. antes`;
  }
  return (
    <div className={`estad-tile${fuerte ? " fuerte" : ""}`} title={ayuda}>
      <span className="estad-t">{titulo}</span>
      <b className="estad-v">{fmtNum(valor)}</b>
      {cambio && <span className="small">{cambio}</span>}
    </div>
  );
}

/** Barras por día, una sola serie (sin doble eje). Al pasar el mouse o tocar, muestra el día y el valor. */
export function Barras({ titulo, serie, color, etiqueta = diaCorto, formato = (n: number) => fmtNum(n) }: { titulo: string; serie: { x: string; y: number }[]; color: string; etiqueta?: (x: string) => string; formato?: (n: number) => string }) {
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...serie.map((s) => s.y));
  const W = 600, H = 160, n = serie.length, paso = W / n, ancho = Math.max(2, paso - 2);
  const total = serie.reduce((s, x) => s + x.y, 0);
  const marcas = [0, Math.floor((n - 1) / 2), n - 1];
  const v = sel !== null ? serie[sel] : null;
  return (
    <figure className="estad-barras">
      <figcaption><b>{titulo}</b> <span className="small">{v ? `${etiqueta(v.x)}: ${formato(v.y)}` : `Total: ${formato(total)} · máximo: ${formato(max)}`}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${titulo}: total ${total}`} onPointerLeave={() => setSel(null)}>
        <line x1="0" x2={W} y1={H} y2={H} stroke="var(--crema-2)" strokeWidth="1" />
        {serie.map((s, i) => {
          const h = s.y === 0 ? 0 : Math.max(3, (s.y / max) * (H - 16));
          return (
            <g key={s.x} onPointerEnter={() => setSel(i)} onClick={() => setSel(i)}>
              <rect x={i * paso} y={0} width={paso} height={H} fill="transparent" />
              {h > 0 && <rect x={i * paso + 1} y={H - h} width={ancho} height={h} rx={Math.min(4, ancho / 2)} fill={color} opacity={sel === null || sel === i ? 1 : 0.45} />}
            </g>
          );
        })}
      </svg>
      {/* Las fechas van como texto común (dentro del dibujo quedaban diminutas en el celular). */}
      <div className="estad-ejes" aria-hidden="true">{marcas.map((i) => serie[i] && <span key={i}>{etiqueta(serie[i]!.x)}</span>)}</div>
      <details className="small"><summary>Ver como tabla</summary>
        <table className="estad-tabla"><tbody>{serie.filter((s) => s.y > 0).reverse().map((s) => <tr key={s.x}><td>{etiqueta(s.x)}</td><td>{formato(s.y)}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}

function Lista({ titulo, filas, vacio }: { titulo: string; filas: [string, number][]; vacio?: string }) {
  const max = Math.max(1, ...filas.map((f) => f[1]));
  return (
    <section className="estad-bloque">
      <h3>{titulo}</h3>
      {filas.length === 0 ? <p className="small">{vacio ?? "Sin datos todavía."}</p> : (
        <ul className="estad-lista">
          {filas.map(([k, n]) => (
            <li key={k}><span className="estad-lista-k">{k}</span><span className="estad-lista-b"><i style={{ width: `${(n / max) * 100}%` }} /></span><b>{n}</b></li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Cruce({ titulo, filas }: { titulo: string; filas: Resumen["rubros"] }) {
  return (
    <section className="estad-bloque">
      <h3>{titulo}</h3>
      {filas.length === 0 ? <p className="small">Sin datos todavía.</p> : (
        <table className="estad-tabla">
          <thead><tr><th></th><th>Vistas</th><th>Contactos</th></tr></thead>
          <tbody>{filas.map((f) => <tr key={f.nombre}><td>{f.nombre}</td><td>{f.vistas}</td><td><b>{f.contactos}</b></td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

/** Qué hace la gente en la portada: de cada 100 que la vieron, cuántos hicieron cada cosa. */
const FILAS_PORTADA: [string, string][] = [["Tocaron un aviso", "aviso"], ["Tocaron Publicar", "publicar"], ["Tocaron una categoría", "cat"], ["Buscaron", "buscar"], ["Tocaron Se busca", "sebusca"], ["Bajaron hasta el final", "final"]];
function Portada({ por }: { por: Record<string, number> }) {
  // Cada persona cuenta una vez por día en cada fila, aunque toque varios avisos (se mide así desde el 23/12/2026).
  const ven = por.ve ?? 0;
  if (!ven) return null;
  return (
    <section className="estad-bloque">
      <h3>🏠 Qué hace la gente en la portada</h3>
      <table className="estad-tabla">
        <thead><tr><th>La vieron {fmtNum(ven)} personas</th><th>De cada 100</th></tr></thead>
        <tbody>{FILAS_PORTADA.map(([t, k]) => <tr key={t}><td>{t}</td><td>{Math.min(100, Math.round(((por[k] ?? 0) / ven) * 100))}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

/** Google, Bing y los asistentes de IA, siempre a la vista aunque estén en cero: así se nota cuándo empiezan a mandar gente. */
function Buscadores({ filas }: { filas: NonNullable<Resumen["salud"]>["fuentes"] }) {
  const de = (n: string) => filas.find((f) => f.fuente === n);
  return (
    <section className="estad-bloque">
      <h3>Google y asistentes de IA <span className="small">· 30 días</span></h3>
      <table className="estad-tabla">
        <thead><tr><th></th><th>Visitas</th><th>Consultas</th></tr></thead>
        <tbody>{BUSCADORES.map((n) => <tr key={n}><td>{n}</td><td>{fmtNum(de(n)?.visitas ?? 0)}</td><td><b>{fmtNum(de(n)?.contactos ?? 0)}</b></td></tr>)}</tbody>
      </table>
      <p className="small">Es un mínimo: si la aplicación no dice de dónde viene la persona, cuenta como «Directo». Los resúmenes con IA de Google entran en Google.</p>
    </section>
  );
}

/** De dónde llega la gente y cuántos de cada fuente terminan consultando (últimos 30 días). */
function Fuentes({ filas }: { filas: NonNullable<Resumen["salud"]>["fuentes"] }) {
  return (
    <section className="estad-bloque">
      <h3>Qué fuente trae consultas <span className="small">· 30 días</span></h3>
      <table className="estad-tabla">
        <thead><tr><th></th><th>Visitas</th><th>Consultas</th><th>Cada 100</th></tr></thead>
        <tbody>{filas.map((f) => <tr key={f.fuente}><td>{f.fuente}</td><td>{fmtNum(f.visitas)}</td><td><b>{fmtNum(f.contactos)}</b></td><td>{f.visitas ? Math.round((f.contactos / f.visitas) * 1000) / 10 : "—"}</td></tr>)}</tbody>
      </table>
    </section>
  );
}
