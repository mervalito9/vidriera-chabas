// Inicio del panel. Arriba: el vistazo (en vivo, hoy, semana y visitas por día). Después: para hacer hoy,
// lo que más rinde, «Lo que veo» (el análisis corto) y abajo de todo avisos y disco.
import { useEffect, useState } from "react";
import { fmtNum } from "../../../shared/texto.ts";
import type { AvisoAdmin, Busqueda, ResumenActividad, ResumenEstadisticas } from "../../../shared/tipos.ts";
import { grupoDe } from "../../../shared/confirmacion.ts";
import { linkWA } from "../../../shared/whatsapp.ts";
import { admin } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { mini, fotoSegura, precioTexto } from "../formato.ts";
import { useCarga } from "../hooks.ts";
import { ir } from "../router.ts";
import { DIAS_SE_BUSCAN } from "../../../shared/config.ts";
import { CambiosDuenos, FaltaAvisarles, LinkDueno } from "./Dueno.tsx";
import { PorAvisar } from "./PorAvisar.tsx";
import { Confirmar, I, Ico, LoQueVeo, diasHasta, esNueva, type Accion } from "./comunes.tsx";

export function Inicio({ avisos, busquedas, accion }: { avisos: AvisoAdmin[] | null; busquedas: Busqueda[] | null; accion: Accion }) {
  const est = useCarga<ResumenEstadisticas>(() => admin.estadisticas(7), []);
  const [act, setAct] = useState<ResumenActividad | null>(null);
  useEffect(() => {
    const traer = () => { if (document.visibilityState === "visible") admin.actividad("24h").then(setAct, () => {}); };
    traer();
    const t = window.setInterval(traer, 15_000);
    return () => window.clearInterval(t);
  }, []);
  const [paraDueno, setParaDueno] = useState<AvisoAdmin | null>(null);
  const hoy = new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
  const pend = avisos?.filter((a) => a.estado === "pendiente" && grupoDe(a) === "publicar") ?? [];
  const publicados = avisos?.filter((a) => a.estado === "publicado") ?? [];
  const aLaVista = publicados.filter((a) => Date.parse(a.venceEn) > Date.now());
  const vencen = publicados.filter((a) => diasHasta(a.venceEn) <= 7).sort((a, b) => Date.parse(a.venceEn) - Date.parse(b.venceEn));
  // Pedidos de Se busca que llegaron y todavía no se muestran: se publican desde acá mismo.
  const nuevas = busquedas?.filter((b) => !b.publicaDesde && (esNueva(b.creadoEn) || b.permiso)) ?? [];
  // Pedidos que se muestran en Se busca y están por salir (duran DIAS_SE_BUSCAN días).
  const quedan = (b: Busqueda) => diasHasta(new Date(Date.parse(b.publicaDesde!) + DIAS_SE_BUSCAN * 864e5).toISOString());
  const porSalir = busquedas?.filter((b) => b.publicaDesde && quedan(b) <= 5 && quedan(b) > -15).sort((x, y) => quedan(x) - quedan(y)) ?? [];
  const e = est.estado === "listo" ? est.datos : null;
  const sinHacer = pend.length === 0 && nuevas.length === 0 && vencen.length === 0 && porSalir.length === 0;

  return (
    <>
      <div className="pn-titulo">
        <div><p className="pn-fecha">{hoy}</p><h1>Hola, Felipe</h1></div>
        <a className="pn-btn pn-btn-line pn-solo-compu" href={ir("inicio")} target="_blank" rel="noopener">Ver el sitio <Ico d={I.afuera} size={16} /></a>
        <a className="pn-btn pn-btn-main" href={ir("admin", "cargar")}><Ico d={I.mas} size={18} />Cargar aviso</a>
      </div>

      <Vistazo e={e} vivo={act?.enVivo.total ?? null} paginas={act?.enVivo.paginas ?? []} />

      <section className="pn-caja">
        <h2>Para hacer hoy</h2>
        {avisos === null ? <Cargando /> : sinHacer ? <p className="pn-ok">✓ Nada pendiente. Buen momento para salir a conseguir avisos.</p> : (
          <div className="pn-tareas">
            {pend.length > 0 && <a className="pn-tarea fuerte" href={ir("admin", "avisos")}><b>{pend.length}</b><span>{pend.length === 1 ? "aviso para publicar" : "avisos para publicar"}</span><em>Revisar →</em></a>}
            {nuevas.slice(0, 4).map((b) => (
              <div key={b.id} className="pn-tarea pn-tarea-busq">
                <span><small>Se busca{b.permiso ? " · dio permiso" : " · sin permiso todavía"}</small><strong>{b.titulo || b.que}</strong>{b.presupuesto ? ` · ${b.presupuesto}` : ""} ({b.nombre})</span>
                <span className="pn-tarea-acc">
                  {b.permiso
                    ? <button type="button" className="pn-btn pn-btn-main pn-btn-chico" onClick={() => void accion(() => admin.cambiarBusqueda(b.id, { publica: true }))}>Publicar</button>
                    : <Confirmar texto="Me dijo que sí · Publicar" clase="pn-btn pn-btn-main pn-btn-chico" pregunta="¿Te dijo que sí?" onSi={() => void accion(() => admin.cambiarBusqueda(b.id, { publica: true, conPermiso: true }))} />}
                  {b.telefono && <a className="pn-btn pn-btn-chico" target="_blank" rel="noopener noreferrer" href={linkWA(b.telefono, b.permiso ? `Hola ${b.nombre}! Te escribo de Vidriera Chabás por lo que estabas buscando.` : `Hola ${b.nombre}! Soy Felipe, de Vidriera Chabás. ¿Te parece si publico tu búsqueda en el sitio, sin tu nombre ni tu teléfono? Así los dueños que tengan algo me escriben y te paso el dato.`)}>{b.permiso ? "WhatsApp" : "Pedirle permiso"}</a>}
                </span>
              </div>
            ))}
            {nuevas.length > 4 && <a className="pn-tarea" href={ir("admin", "busquedas")}><b>{nuevas.length - 4}</b><span>búsquedas más esperando</span><em>Ver →</em></a>}
            {porSalir.map((b) => (
              <div key={`s${b.id}`} className="pn-tarea">
                <b>!</b><span>Se busca: <strong>{b.titulo || b.que}</strong> {quedan(b) <= 0 ? "ya no se ve" : quedan(b) === 1 ? "sale mañana" : `sale en ${quedan(b)} días`}</span>
                <span className="pn-tarea-acc">
                  <button type="button" className="pn-btn pn-btn-main pn-btn-chico" onClick={() => void accion(() => admin.cambiarBusqueda(b.id, { publica: true }))}>Sigue buscando</button>
                  <Confirmar texto="Ya consiguió" clase="pn-btn pn-btn-chico" pregunta="¿Borrar el pedido?" onSi={() => void accion(() => admin.borrarBusqueda(b.id))} />
                </span>
              </div>
            ))}
            {vencen.slice(0, 3).map((a) => (
              <div key={a.id} className="pn-tarea pn-tarea-vence">
                <b>!</b><span>{Date.parse(a.venceEn) < Date.now() ? "vencido, ya no se ve" : diasHasta(a.venceEn) <= 1 ? "vence hoy" : `vence en ${diasHasta(a.venceEn)} días`}: <strong>{a.titulo}</strong></span>
                <span className="pn-tarea-acc">
                  <button type="button" className="pn-btn pn-btn-main pn-btn-chico" onClick={() => void accion(() => admin.cambiar(a.id, { renovar: true }))}>Renovar</button>
                  {a.telefono && !a.ejemplo && <button type="button" className="pn-btn pn-btn-chico" onClick={() => setParaDueno(a)}>Que lo renueve el dueño</button>}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {paraDueno && <LinkDueno a={paraDueno} vence onCerrar={() => setParaDueno(null)} />}
      {avisos && <FaltaAvisarles avisos={avisos} accion={accion} />}
      <CambiosDuenos accion={accion} />

      <PorAvisar />

      <section className="pn-caja">
        <div className="pn-caja-h"><h2>Los que más rinden</h2><span>7 días</span></div>
        {!e ? <Cargando /> : e.avisos.length === 0 ? <p className="pn-gris">Todavía sin datos de esta semana.</p> : (
          <ul className="pn-top">
            {e.avisos.slice(0, 4).map((x) => {
              const a = avisos?.find((y) => y.id === x.id);
              const foto = a ? fotoSegura(a.fotos[0] ?? "") : "";
              return (
                <li key={x.id}>
                  {foto ? <img src={mini(foto, 200)} loading="lazy" alt="" width={64} height={44} /> : <span className="pn-sinfoto" />}
                  <a href={ir("admin", `editar-${x.id}`)}><b>{x.titulo}</b><span>{a ? `${precioTexto(a)} · ${a.pueblo}` : ""}</span></a>
                  <span className="pn-top-n"><b>{x.contactos}</b> {x.contactos === 1 ? "contacto" : "contactos"}<br />{x.vistas} {x.vistas === 1 ? "vista" : "vistas"}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {e && <LoQueVeo r={e} />}

      <div className="pn-nums">
        <Num t="Avisos publicados" v={fmtNum(aLaVista.length)} pie={`${aLaVista.filter((a) => a.rubro === "vehiculos").length} vehículos · ${aLaVista.filter((a) => a.rubro === "inmuebles").length} inmuebles`} />
        <Num t="Disco" v={act ? `${Math.round(act.salud.baseMB + act.salud.fotosMB)} MB` : "–"} pie={act ? `de ${act.salud.limiteMB} MB` : ""} barra={act ? (act.salud.baseMB + act.salud.fotosMB) / act.salud.limiteMB : undefined} />
      </div>
    </>
  );
}

function Num({ t, v, pie, barra }: { t: string; v: string; pie: string; barra?: number }) {
  return (
    <div className="pn-num-caja">
      <span>{t}</span>
      <b>{v}</b>
      {barra !== undefined && <span className="pn-disco"><i style={{ width: `${Math.min(100, Math.max(2, barra * 100))}%` }} className={barra > 0.8 ? "alto" : ""} /></span>}
      <small>{pie}</small>
    </div>
  );
}

/** "vie 20": día de la semana y número, para el eje del gráfico. */
function diaSemana(fecha: string): string {
  const [a, m, d] = fecha.split("-").map(Number);
  const dia = new Date(a ?? 2026, (m ?? 1) - 1, d ?? 1).getDay();
  return `${["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][dia]} ${d}`;
}

/** Lo primero que se ve: quién está ahora, cómo va hoy y la semana, y las visitas de cada día en barritas. */
function Vistazo({ e, vivo, paginas }: { e: ResumenEstadisticas | null; vivo: number | null; paginas: { nombre: string; n: number }[] }) {
  const hoy = e?.serie.at(-1)?.personas ?? 0;
  const max = Math.max(1, ...(e?.serie.map((s) => s.personas) ?? [1]));
  const pct = e?.anterior?.personas ? Math.round(((e.total.personas - e.anterior.personas) / e.anterior.personas) * 100) : null;
  return (
    <section className="pn-vistazo" aria-label="Visitas">
      <div className="pn-vz-linea">
        <span className={vivo ? "pn-vz-vivo on" : "pn-vz-vivo"}><i />{vivo ?? "–"} ahora</span>
        <span>Hoy <b>{e ? fmtNum(hoy) : "–"}</b></span>
        <span>7 días <b>{e ? fmtNum(e.total.personas) : "–"}</b>{pct !== null && <em className={pct >= 0 ? "sube" : "baja"}>{pct >= 0 ? "▲" : "▼"}{Math.abs(pct)}%</em>}</span>
        <span>WhatsApp <b>{e ? fmtNum(e.total.contactos) : "–"}</b></span>
      </div>
      {e && (
        <div className="pn-vz-barras" role="img" aria-label={`Visitas por día: ${e.serie.map((s) => s.personas).join(", ")}`}>
          {e.serie.map((s, k) => (
            <div key={s.fecha} className={k === e.serie.length - 1 ? "hoy" : undefined}>
              <small>{s.personas}</small>
              <i style={{ height: `${Math.max(4, (s.personas / max) * 100)}%` }} />
              <span>{k === e.serie.length - 1 ? "hoy" : diaSemana(s.fecha)}</span>
            </div>
          ))}
        </div>
      )}
      {vivo ? <p className="pn-vz-donde">Ahora: {paginas.slice(0, 3).map((p) => `${p.nombre.replace(/^Aviso: /, "")}${p.n > 1 ? ` (${p.n})` : ""}`).join(" · ")}</p> : null}
    </section>
  );
}
