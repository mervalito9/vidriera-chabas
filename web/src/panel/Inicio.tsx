// Inicio del panel. Arriba: para hacer hoy (Hoy.tsx). Después: el vistazo (en vivo, hoy, semana y visitas por día),
// lo que más rinde, «Lo que veo» (el análisis corto) y abajo de todo avisos y disco.
import { useEffect, useState } from "react";
import { fmtNum } from "../../../shared/texto.ts";
import type { AvisoAdmin, Busqueda, Gestion, PedidoPorAvisar, ResumenActividad, ResumenEstadisticas } from "../../../shared/tipos.ts";
import { admin } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { mini, fotoSegura, precioTexto } from "../formato.ts";
import { useCarga } from "../hooks.ts";
import { ir } from "../router.ts";
import { Hoy } from "./Hoy.tsx";
import { I, Ico, LoQueVeo, type Accion } from "./comunes.tsx";

export function Inicio({ avisos, busquedas, porAvisar, gestiones, accion }: { avisos: AvisoAdmin[] | null; busquedas: Busqueda[] | null; porAvisar: PedidoPorAvisar[]; gestiones: Gestion[] | null; accion: Accion }) {
  const est = useCarga<ResumenEstadisticas>(() => admin.estadisticas(7), []);
  const [act, setAct] = useState<ResumenActividad | null>(null);
  useEffect(() => {
    const traer = () => { if (document.visibilityState === "visible") admin.actividad("24h").then(setAct, () => {}); };
    traer();
    const t = window.setInterval(traer, 15_000);
    return () => window.clearInterval(t);
  }, []);
  const hoy = new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
  const publicados = avisos?.filter((a) => a.estado === "publicado") ?? [];
  const aLaVista = publicados.filter((a) => Date.parse(a.venceEn) > Date.now());
  const e = est.estado === "listo" ? est.datos : null;

  return (
    <>
      <div className="pn-titulo">
        <div><p className="pn-fecha">{hoy}</p><h1>Hola, Felipe</h1></div>
        <a className="pn-btn pn-btn-line pn-solo-compu" href={ir("inicio")} target="_blank" rel="noopener">Ver el sitio <Ico d={I.afuera} size={16} /></a>
        <a className="pn-btn pn-btn-main pn-solo-compu" href={ir("admin", "cargar")}><Ico d={I.mas} size={18} />Cargar aviso</a>
      </div>

      {avisos === null || busquedas === null || gestiones === null ? <Cargando /> : <Hoy avisos={avisos} busquedas={busquedas} porAvisar={porAvisar} gestiones={gestiones} accion={accion} />}

      <Vistazo e={e} vivo={act?.enVivo.total ?? null} paginas={act?.enVivo.paginas ?? []} />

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
