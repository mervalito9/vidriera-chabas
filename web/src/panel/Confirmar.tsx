// El número de quien manda un aviso: la pantalla que abre el link del mensaje (/#confirmar--CODIGO) y los que faltan confirmar.
import { useEffect, useState } from "react";
import { faltaNumero, mensajeRecordar } from "../../../shared/confirmacion.ts";
import type { AvisoAdmin } from "../../../shared/tipos.ts";
import { formatearTelefono, linkWA } from "../../../shared/whatsapp.ts";
import { admin } from "../api.ts";
import { Cargando } from "../components/Tarjeta.tsx";
import { fotoSegura, hace, mini, precioTexto } from "../formato.ts";
import { ir } from "../router.ts";
import { Confirmar, Titulo, type Accion } from "./comunes.tsx";

/** «Recordarle»: WhatsApp a ese número con el link para confirmar. Que conteste desde ahí también alcanza. */
export function Recordarle({ a, accion, clase = "pn-btn pn-btn-line" }: { a: AvisoAdmin; accion: Accion; clase?: string }) {
  const wa = linkWA(a.telefono, mensajeRecordar(a, window.location.origin));
  return wa ? <a className={clase} target="_blank" rel="noopener noreferrer" href={wa} onClick={() => void accion(() => admin.numero(a.id, "recordado"))}>Recordarle</a> : null;
}

/** Un renglón con lo que se sabe: hace cuánto lo mandó, si se le recordó y si llegó desde otro número. */
export function EstadoNumero({ a }: { a: AvisoAdmin }) {
  const c = a.confirmacion;
  if (!c) return null;
  if (!faltaNumero(a)) return <small className={c.cambio ? "cn-ojo" : "cn-ok"}>{c.cambio ? "Confirmó otro número: después cambiaste el teléfono" : "✓ Número confirmado"}</small>;
  return <small className="cn-ojo">{c.dijo ? "Dice que ya te mandó el mensaje: buscalo en tu WhatsApp" : c.nota || "No confirmó su número"}{c.recordado ? ` · se lo recordaste ${hace(c.recordado).toLowerCase()}` : ""}</small>;
}

/** Publicar sin que haya confirmado: solo acá, a mano, y preguntando. */
export function PublicarIgual({ a, accion, texto = "Publicar igual", clase }: { a: AvisoAdmin; accion: Accion; texto?: string; clase?: string }) {
  return <Confirmar texto={texto} chico {...(clase ? { clase } : {})} pregunta="No confirmó que el número sea suyo. ¿Publicarlo igual?" onSi={() => void accion(() => admin.cambiar(a.id, { estado: "publicado", desde: a.estado, sinConfirmar: true }))} />;
}

export function ConfirmarNumero({ codigo, avisos, accion, recargar }: { codigo: string; avisos: AvisoAdmin[] | null; accion: Accion; recargar: () => Promise<void> }) {
  // La lista puede ser de antes de que llegara este aviso: se trae de nuevo antes de decir que no está.
  const [alDia, setAlDia] = useState(false);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { let viva = true; setAlDia(false); void recargar().finally(() => { if (viva) setAlDia(true); }); return () => { viva = false; }; }, [codigo, recargar]);
  const a = avisos?.find((x) => x.confirmacion?.codigo === codigo.toUpperCase()), c = a?.confirmacion;
  if (!alDia) return <Cargando />;
  if (!a || !c) return <><Titulo t="Confirmar número" /><div className="pn-caja"><p>No encuentro ningún aviso con el código <b>{codigo}</b>. Puede que lo hayas borrado, o que el código esté mal copiado.</p><a className="pn-btn pn-btn-line" href={ir("admin", "avisos")}>Ver los avisos</a></div></>;
  const tocar = (que: "coincide" | "no") => { setEnviando(true); void accion(() => admin.numero(a.id, que, a.telefono)).finally(() => setEnviando(false)); };
  const foto = fotoSegura(a.fotos[0] ?? ""), numero = <b className="cn-numero">{formatearTelefono(a.telefono) || "sin WhatsApp"}</b>;
  const falta = faltaNumero(a);
  return (
    <>
      <Titulo t={falta ? "¿Es el mismo número?" : "Número confirmado"} />
      <section className="pn-caja cn">
        <div className="cn-aviso">
          {foto && falta && <img src={mini(foto, 200)} alt="" width={84} height={64} />}
          <span><b>{a.titulo}</b><small>{precioTexto(a)} · {a.nombre || "Sin nombre"} · {hace(a.creadoEn).toLowerCase()}</small></span>
        </div>
        {falta ? (
          <>
            <p>Puso este número en el aviso:</p>
            {numero}
            <p>Compará con el del chat que te trajo acá: en WhatsApp, tocá el nombre de arriba y se ve el número.</p>
            {c.nota && <p className="cn-ojo">{c.nota}.</p>}
            {a.estado !== "pendiente" && <p>Este aviso ya no está pendiente ({a.estado}).</p>}
            <button type="button" className="pn-btn pn-btn-ok pn-btn-xl" disabled={enviando || !a.telefono} onClick={() => tocar("coincide")}>Es el mismo número</button>
            <button type="button" className="pn-btn pn-btn-line pn-btn-xl" disabled={enviando} onClick={() => tocar("no")}>No coincide</button>
            {c.nota && <p className="pn-gris">Queda en «Sin confirmar». Si te equivocaste, tocá «Es el mismo número». <Recordarle a={a} accion={accion} clase="pn-linkbtn" /> le escribe al número del aviso.</p>}
          </>
        ) : (
          <>
            {numero}
            <p>{c.cambio ? "Confirmó, pero después cambiaste el teléfono del aviso." : `Confirmado ${hace(c.cuando).toLowerCase()}.`} Si este mensaje te llegó ahora desde otro número, no es de quien publicó: no le hagas caso.</p>
            <p>{a.estado !== "pendiente" ? `El aviso está ${a.estado}.` : a.revision?.estado === "lista" ? "Ya está revisado: falta tu OK." : "Se está revisando. Cuando termina, te llega el Telegram para publicarlo."}</p>
            <a className="pn-btn pn-btn-main pn-btn-xl" href={ir("admin", "avisos")}>Ver «Para publicar»</a>
          </>
        )}
      </section>
    </>
  );
}

/** Los que mandaron el aviso y no el mensaje. Plegado: no cuentan como tarea de Felipe. */
export function SinConfirmar({ falta, vencidos, accion }: { falta: AvisoAdmin[]; vencidos: AvisoAdmin[]; accion: Accion }) {
  if (!falta.length && !vencidos.length) return null;
  const dicen = falta.filter((a) => a.confirmacion?.dijo).length;
  const lista = (l: AvisoAdmin[]) => (
    <ul className="cn-lista">
      {l.map((a) => (
        <li key={a.id}>
          <a href={ir("admin", `editar-${a.id}`)}><b>{a.titulo}</b></a>
          <small>{a.nombre || "Sin nombre"} · {formatearTelefono(a.telefono)} · {hace(a.creadoEn).toLowerCase()}</small>
          <EstadoNumero a={a} />
          <span className="cn-acc">
            <Recordarle a={a} accion={accion} clase="pn-btn pn-btn-line pn-btn-chico" />
            <a className="pn-btn pn-btn-line pn-btn-chico" href={ir("admin", `confirmar-${a.confirmacion!.codigo}`)}>Ya me escribió</a>
            <PublicarIgual a={a} accion={accion} />
            <Confirmar texto="Rechazar" chico onSi={() => void accion(() => admin.cambiar(a.id, { estado: "rechazado" }))} />
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <details className="pn-caja cn-falta">
      <summary>Sin confirmar <b>{falta.length}</b>{dicen > 0 && <span className="cn-ojo"> · {dicen === 1 ? "1 dice que ya te escribió" : `${dicen} dicen que ya te escribieron`}</span>}</summary>
      <p className="pn-gris">Mandaron el aviso, pero no el mensaje de WhatsApp. Cuando confirman, pasan solos a «Para publicar». A los 7 días salen de esta lista.</p>
      {lista([...falta].sort((x, y) => Number(!!y.confirmacion?.dijo) - Number(!!x.confirmacion?.dijo)))}
      {vencidos.length > 0 && <details><summary>Vencidos sin confirmar <b>{vencidos.length}</b></summary>{lista(vencidos)}</details>}
    </details>
  );
}
