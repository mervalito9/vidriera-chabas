// «Para hacer hoy»: una sola lista, lo que más rinde primero, y cada cosa se resuelve ahí mismo (qué va y en qué orden: shared/tareas.ts).
// Los botones de WhatsApp abren el mensaje ya escrito y anotan solos que se mandó; si no se mandó, está «Deshacer».
import { useMemo, useState, type ReactNode } from "react";
import { fmtNum } from "../../../shared/texto.ts";
import { RUBROS } from "../../../shared/config.ts";
import { tareas, type ClaseTarea, type Tarea } from "../../../shared/tareas.ts";
import type { AvisoAdmin, Busqueda, Gestion, PedidoPorAvisar } from "../../../shared/tipos.ts";
import { admin } from "../api.ts";
import { fotoSegura, hace, mini, precioTexto } from "../formato.ts";
import { ir } from "../router.ts";
import { type Accion } from "./comunes.tsx";
import { Persona } from "./PorAvisar.tsx";
import { RedesDialogo } from "./Redes.tsx";

const A_LA_VISTA = 5;
const QUE: Record<ClaseTarea, string> = {
  pendiente: "Aprobar", contacto: "Sin WhatsApp", avisar: "Avisarle a quien busca", oferta: "Salir a conseguir", publicar: "Se busca", vence: "Preguntar si sigue", salir: "Se busca",
  permiso: "Se busca", repetido: "Repetido", interes: "Mucha gente, cero consultas", falta: "Le falta información", nadie: "Casi sin visitas", sigue: "Preguntar si sigue",
};
const ido = (a: AvisoAdmin) => (a.operacion === "alquiler" ? "Ya se alquiló" : "Ya se vendió");
/** Corre lo mismo para varios avisos y junta cómo deshacerlo todo de una. */
export async function paraTodos(l: { id: number; titulo: string }[], fn: (id: number) => Promise<unknown>): Promise<{ deshacer: string[]; fallaron: typeof l }> {
  const deshacer: string[] = [], fallaron: typeof l = [];
  for (const a of l) try { const r = (await fn(a.id)) as { deshacer?: string }; if (r.deshacer) deshacer.push(r.deshacer); } catch { fallaron.push(a); }
  return { deshacer, fallaron };
}

export function Hoy({ avisos, busquedas, porAvisar, gestiones, accion }: { avisos: AvisoAdmin[]; busquedas: Busqueda[]; porAvisar: PedidoPorAvisar[]; gestiones: Gestion[]; accion: Accion }) {
  const { hacer, esperando } = useMemo(() => tareas({ avisos, busquedas, porAvisar, gestiones, sitio: window.location.origin }), [avisos, busquedas, porAvisar, gestiones]);
  const [todas, setTodas] = useState(false);
  const [redes, setRedes] = useState<AvisoAdmin | null>(null);
  const [ocupada, setOcupada] = useState(""); // la tarea que se está guardando: mientras tanto no se puede tocar dos veces
  const una = (id: string): Accion => async (fn, hecho) => {
    if (ocupada) return false;
    setOcupada(id);
    try { return await accion(fn, hecho); } finally { setOcupada(""); }
  };
  const ver = todas ? hacer : hacer.slice(0, A_LA_VISTA);
  const ficha = (t: Tarea, primera = false) => <Ficha key={t.id} t={t} primera={primera} ocupada={ocupada === t.id} accion={una(t.id)} onRedes={setRedes} />;
  return (
    <section className="pn-hoy" aria-labelledby="hoy-t">
      <div className="pn-caja-h"><h2 id="hoy-t">Para hacer hoy</h2><span>{hacer.length ? `${hacer.length} ${hacer.length === 1 ? "cosa" : "cosas"}` : ""}</span></div>
      {hacer.length === 0 && <p className="pn-ok">✓ Nada pendiente. Buen momento para salir a conseguir avisos.</p>}
      {ver.map((t, i) => ficha(t, i === 0))}
      {hacer.length > A_LA_VISTA && <button type="button" className="pn-btn pn-btn-line" onClick={() => setTodas(!todas)}>{todas ? "Ver menos" : `Ver las otras ${hacer.length - A_LA_VISTA}`}</button>}
      {esperando.length > 0 && (
        <details className="pn-espera">
          <summary>Esperando respuesta <b>{esperando.length}</b></summary>
          {esperando.map((t) => ficha(t))}
        </details>
      )}
      {redes && <RedesDialogo a={redes} onCerrar={() => setRedes(null)} />}
    </section>
  );
}

function Ficha({ t, primera, ocupada, accion, onRedes }: { t: Tarea; primera: boolean; ocupada: boolean; accion: Accion; onRedes: (a: AvisoAdmin) => void }) {
  const [abierta, setAbierta] = useState(false);
  const a = t.avisos[0], b = t.pedido, foto = a ? fotoSegura(a.fotos[0] ?? "") : t.avisar ? fotoSegura(t.avisar.avisos[0]?.foto ?? "") : "";
  const varios = t.avisos.length > 1 && t.clase !== "repetido";

  // ---------- botones ----------
  const boton = (texto: string, hecho: string, fn: () => Promise<unknown>, tipo = "line") => <button key={texto} type="button" disabled={ocupada} className={`pn-btn pn-btn-${tipo}`} onClick={() => void accion(fn, hecho)}>{texto}</button>;
  /** Abre WhatsApp con el mensaje escrito y, en el mismo toque, queda anotado. */
  const whatsapp = (texto: string, hecho = `Anotado que le escribiste${a?.nombre ? ` a ${a.nombre.split(/\s+/)[0]}` : ""}`, fn: () => Promise<unknown> = () => admin.anotar(t.claves, "mandado")) =>
    t.wa ? <a key="wa" className="pn-btn pn-btn-wa" href={t.wa} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (ocupada) e.preventDefault(); else void accion(fn, hecho); }}>{texto}</a> : null;
  const editar = (texto: string, tipo = "line") => a && <a key="ed" className={`pn-btn pn-btn-${tipo}`} href={ir("admin", `editar-${a.id}`)}>{texto}</a>;
  const cambiar = (l: AvisoAdmin[], c: Record<string, unknown>) => async () => {
    const r = await paraTodos(l, (id) => admin.cambiar(id, c));
    if (r.fallaron.length) throw new Error(`No se pudo con: ${r.fallaron.map((x) => x.titulo).join(", ")}. Probá de nuevo.`);
    return r;
  };
  const renovar = (l: AvisoAdmin[], tipo = "line") => boton(l.length > 1 ? `Siguen todos: renovar ${l.length}` : "Sigue: renovar", l.length > 1 ? `${l.length} renovados` : "Renovado", cambiar(l, { renovar: true }), tipo);
  const espera = !!t.espera, ver = <button key="ver" type="button" className="pn-btn pn-btn-line" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>{abierta ? "Cerrar" : "Uno por uno"}</button>;

  const botones: Record<ClaseTarea, () => ReactNode> = {
    pendiente: () => a && <>
      {a.mejora?.estado === "lista" ? <>{editar("Ver ordenado", "ok")}{boton("Aprobar el original", "Publicado", cambiar([a], { estado: "publicado" }))}</> : <>{boton("Aprobar", "Publicado", cambiar([a], { estado: "publicado" }), "ok")}{editar("Revisar")}</>}
    </>,
    contacto: () => editar("Cargarle el número", "main"),
    avisar: () => <>
      {t.avisar && whatsapp("Escribirle", `Anotado que le escribiste a ${t.avisar.nombre.split(/\s+/)[0]}`, async () => {
        const van = t.avisar!.avisos.filter((x) => x.nivel === "alto").map((x) => x.id);
        const [r, g] = [await admin.marcarAvisado(t.avisar!.id, van, "avisado"), await admin.anotar(t.claves, "mandado")];
        return { deshacer: [r.deshacer, g.deshacer].filter((x) => !!x) };
      })}
      <button type="button" className={`pn-btn pn-btn-${t.wa ? "line" : "main"}`} aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>{abierta ? "Cerrar" : t.wa ? "Elegir avisos" : "Ver y elegir"}</button>
    </>,
    oferta: () => whatsapp("Mandar por WhatsApp", "Anotado. Te lo recuerdo en una semana"),
    publicar: () => b && boton("Publicar", "Publicado en Se busca", () => admin.cambiarBusqueda(b.id, { publica: true }), "main"),
    permiso: () => b && <>{whatsapp(espera ? "Escribirle de nuevo" : "Pedirle permiso", `Anotado que le escribiste a ${b.nombre.split(/\s+/)[0]}`)}{boton("Dijo que sí: publicar", "Publicado en Se busca", () => admin.cambiarBusqueda(b.id, { publica: true, conPermiso: true }), espera ? "main" : "line")}</>,
    salir: () => b && <>{!espera && whatsapp("Preguntarle", `Anotado que le escribiste a ${b.nombre.split(/\s+/)[0]}`)}{boton("Sigue buscando", "Queda publicado 30 días más", () => admin.cambiarBusqueda(b.id, { publica: true }), espera || !t.wa ? "main" : "line")}{boton("Ya consiguió", "Pedido borrado", () => admin.borrarBusqueda(b.id))}</>,
    vence: () => a && <>{!espera && whatsapp("Preguntarle")}{renovar(t.avisos, espera || !t.wa ? "main" : "line")}{varios ? ver : boton(ido(a), "Sacado del sitio", cambiar([a], { estado: "vendido" }))}</>,
    sigue: () => botones.vence(),
    repetido: () => t.sobra && boton(`Sacar el n.º ${t.sobra.id}`, `Se sacó el n.º ${t.sobra.id}`, cambiar([t.sobra], { estado: "rechazado" }), "main"),
    interes: () => <>{!espera && whatsapp("Escribirle")}{editar(espera ? "Cargar lo que mandó" : "Completarlo yo", espera || !t.wa ? "main" : "line")}</>,
    falta: () => <>{!espera && whatsapp("Pedírselo")}{varios ? ver : editar(espera ? "Cargar lo que mandó" : "Completarlo yo", espera || !t.wa ? "main" : "line")}</>,
    nadie: () => a && <><button type="button" className="pn-btn pn-btn-main" onClick={() => onRedes(a)}>Hacer la historia</button>{boton("Ya la subí", "Anotado", () => admin.anotar(t.claves, "mandado"))}</>,
  };
  /** Por qué no, con un toque: se va por una semana, o para siempre si no corresponde. */
  const saltar = (texto: string, accionG: Gestion["accion"], hecho: string) => <button type="button" disabled={ocupada} className="pn-linkbtn" onClick={() => void accion(() => admin.anotar(t.claves, accionG), hecho)}>{texto}</button>;

  return (
    <article className={`pn-hoy-t c-${t.clase}${primera ? " primera" : ""}`} aria-busy={ocupada}>
      <div className="pn-hoy-c">
        {foto ? <img src={mini(foto, 200)} loading="lazy" alt="" width={64} height={64} /> : a ? <span className="pn-sinfoto">Sin foto</span> : null}
        <div>
          <div className="pn-hoy-k"><small>{QUE[t.clase]}</small>{t.clase !== "pendiente" && !espera && saltar("Ahora no", "luego", "Vuelve en una semana")}</div>
          <h3>{t.titulo}</h3>
          {a && t.clase === "pendiente" && <p><b>{precioTexto(a)}</b> · {a.pueblo} · {RUBROS[a.rubro].nombre}</p>}
          <p>{t.porque}</p>
          {t.espera && <p><b>Le escribiste {hace(t.espera).toLowerCase()}</b></p>}
        </div>
      </div>
      <div className="pn-hoy-b">{botones[t.clase]()}</div>
      {abierta && t.avisar && <Persona p={t.avisar} marcar={async (id, ids, que) => { await accion(() => admin.marcarAvisado(id, ids, que), que === "avisado" ? "Anotado que le escribiste" : "Listo, no te lo muestro más"); }} />}
      {abierta && varios && (
        <ul className="pn-hoy-uno">
          {t.avisos.map((x) => (
            <li key={x.id}><a href={ir("admin", `editar-${x.id}`)}><b>{x.titulo}</b><span>{precioTexto(x)} · abierto {fmtNum(x.vistas)} veces</span></a>
              {t.clase === "falta" ? <a className="pn-btn pn-btn-line pn-btn-chico" href={ir("admin", `editar-${x.id}`)}>Completar</a> : <button type="button" disabled={ocupada} className="pn-btn pn-btn-line pn-btn-chico" onClick={() => void accion(cambiar([x], { estado: "vendido" }), "Sacado del sitio")}>{ido(x)}</button>}</li>
          ))}
        </ul>
      )}
      <div className="pn-hoy-m">
        {t.clase === "pendiente" && a && <>
          {t.wa && <a className="pn-linkbtn" href={t.wa} target="_blank" rel="noopener noreferrer">Pedirle lo que falta</a>}
          <button type="button" disabled={ocupada} className="pn-linkbtn" onClick={() => void accion(cambiar([a], { estado: "rechazado" }), "Rechazado")}>Rechazar</button>
        </>}
        {t.clase === "publicar" || t.clase === "permiso" ? saltar(t.clase === "permiso" ? "Dijo que no" : "No publicarlo", "nunca", "Listo, no te lo muestro más") : null}
        {t.clase === "repetido" && saltar("Son distintos", "nunca", "Anotado: son distintos")}
      </div>
    </article>
  );
}
