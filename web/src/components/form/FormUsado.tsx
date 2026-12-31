// Formulario corto para la Feria de usados: primero la foto (una cosa usada sin foto no se vende), después qué es,
// el precio en pesos y el WhatsApp. Categoría y estado son opcionales. Usa la misma validación que el resto.
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { LIMITES, OTRO_PUEBLO, RUBROS } from "../../../../shared/config.ts";
import type { ErrorCampo, NuevoAviso } from "../../../../shared/tipos.ts";
import { validarAviso } from "../../../../shared/validar.ts";
import { nombreCorto } from "../../pages/Feria.tsx";
import { Alcance, pueblosParaElegir } from "./Alcance.tsx";
import { NUEVO } from "../../pruebas.ts";
import { ElegirFotos } from "./ElegirFotos.tsx";
import { CampoPrecio } from "./CampoPrecio.tsx";
import { sinEnter } from "./FormAviso.tsx";
import { aNuevoAviso, puebloElegido, type ValoresForm } from "./valores.ts";

const ESTADOS = ["Nuevo sin usar", "Como nuevo", "Usado", "Para arreglar"] as const;

interface Props {
  valores: ValoresForm;
  onCambio: (v: ValoresForm) => void;
  onEnviar: (a: NuevoAviso) => void;
  exigirFotos: boolean;
  enviando: boolean;
  erroresServidor: ErrorCampo[];
  pie?: ReactNode;
}

export function FormUsado({ valores: v, onCambio, onEnviar, exigirFotos, enviando, erroresServidor, pie }: Props) {
  const [errores, setErrores] = useState<ErrorCampo[]>([]);
  const [procesando, setProcesando] = useState(false);
  const todos = [...errores, ...erroresServidor];
  const err = (c: string) => todos.find((e) => e.campo === c)?.msg ?? "";
  // Siempre se escribe sobre lo último: las fotos tardan en prepararse y, mientras, la persona sigue escribiendo.
  const ultimo = useRef(v);
  ultimo.current = v;
  const poner = (c: Partial<ValoresForm>) => { ultimo.current = { ...ultimo.current, ...c }; onCambio(ultimo.current); };
  const set = <K extends keyof ValoresForm>(k: K, valor: ValoresForm[K]) => {
    poner({ [k]: valor } as Partial<ValoresForm>);
    setErrores(errores.filter((e) => e.campo !== k));
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    // Sin categoría elegida va a "Otros"; siempre en pesos y en venta.
    const listo: ValoresForm = { ...v, tipo: v.tipo || "Otros", moneda: "ARS", operacion: "venta" };
    const r = validarAviso(aNuevoAviso(listo), { exigirFotos });
    setErrores(r.errores);
    if (!r.ok) {
      // Va a lo primero que falta según el orden de esta pantalla.
      const orden = ["fotos", "titulo", "precio", "pueblo", "nombre", "telefono"];
      const campo = [...r.errores].sort((x, y) => orden.indexOf(x.campo) - orden.indexOf(y.campo))[0]?.campo;
      document.getElementById(campo === "pueblo" ? "f-pueblo" : `f-${campo}`)?.focus();
      return;
    }
    onEnviar(r.valor);
  };

  return (
    <form className="form form-usado" noValidate onSubmit={enviar} onKeyDown={sinEnter}>
      <ElegirFotos titulo={<>1. Sacale una foto <span className="opc">(mejor 2 o 3, con luz de día)</span></>} fotos={v.fotos} exigir={exigirFotos} error={err("fotos")} onCambio={(f) => set("fotos", f)} onProcesando={setProcesando} />

      <div>
        <label className="lbl" htmlFor="f-titulo">2. ¿Qué es?</label>
        <input id="f-titulo" type="text" maxLength={LIMITES.titulo} autoComplete="off" placeholder={RUBROS.usados.placeholder} value={v.titulo} aria-invalid={!!err("titulo") || undefined} onChange={(e) => set("titulo", e.target.value)} />
        {err("titulo") && <p className="err">{err("titulo")}</p>}
      </div>

      <div>
        <label className="lbl" htmlFor="f-precio">3. Precio en pesos</label>
        <CampoPrecio valor={v.precio} moneda="ARS" placeholder="Ej: 40.000" error={err("precio")} onCambio={(d) => set("precio", d)} />
      </div>

      <fieldset>
        <legend>Categoría <span className="opc">(opcional)</span></legend>
        <div className="pueblo-pick chico">
          {RUBROS.usados.tipos.map((t) => (
            <label key={t}><input type="radio" name="tipo" checked={v.tipo === t} onChange={() => set("tipo", t)} /><span>{nombreCorto(t)}</span></label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Estado <span className="opc">(opcional)</span></legend>
        <div className="pueblo-pick chico">
          {ESTADOS.map((s) => (
            <label key={s}><input type="radio" name="estado" checked={v.datos === s} onChange={() => set("datos", s)} /><span>{s}</span></label>
          ))}
        </div>
      </fieldset>

      <fieldset className="donde">
        <legend id="puebloL">¿Dónde está?</legend>
        <div className="pueblo-pick chico" role="radiogroup" aria-labelledby="puebloL" aria-invalid={!!err("pueblo") || undefined}>
          {pueblosParaElegir().map((p, i) => (
            <label key={p}><input type="radio" name="pueblo" id={i === 0 ? "f-pueblo" : undefined} checked={v.pueblo === p} onChange={() => set("pueblo", p)} /><span>{p === OTRO_PUEBLO ? "Otro" : p}</span></label>
          ))}
        </div>
        {v.pueblo === OTRO_PUEBLO && (
          <div className="pueblo-otro">
            <label className="lbl" htmlFor="f-pueblo-otro">Nombre del pueblo</label>
            <input id="f-pueblo-otro" type="text" maxLength={40} autoComplete="off" placeholder="Ej: Arequito" value={v.puebloOtro} onChange={(e) => set("puebloOtro", e.target.value)} />
          </div>
        )}
        {err("pueblo") && <p className="err">{err("pueblo")}</p>}
      </fieldset>
      {NUEVO && <Alcance valor={v.alcance} pueblo={puebloElegido(v)} onCambio={(a) => set("alcance", a)} />}

      <fieldset>
        <legend>4. Tus datos</legend>
        <div className="dos-col">
          <div>
            <label className="lbl" htmlFor="f-nombre">Tu nombre</label>
            <input id="f-nombre" type="text" maxLength={LIMITES.nombre} autoComplete="given-name" value={v.nombre} aria-invalid={!!err("nombre") || undefined} onChange={(e) => set("nombre", e.target.value)} />
            {err("nombre") && <p className="err">{err("nombre")}</p>}
          </div>
          <div>
            <label className="lbl" htmlFor="f-telefono">Tu WhatsApp <span className="opc">(con código de área)</span></label>
            <input id="f-telefono" type="tel" inputMode="tel" maxLength={22} placeholder="Ej: 3464 40-1234" autoComplete="tel" value={v.telefono} aria-invalid={!!err("telefono") || undefined} onChange={(e) => set("telefono", e.target.value.replace(/[^\d\s()+-]/g, ""))} />
            {err("telefono") && <p className="err">{err("telefono")}</p>}
          </div>
        </div>
        <p className="small">En el aviso se ve solo tu primer nombre. Tu número no aparece escrito, pero lo ve quien toca «Consultar por WhatsApp».</p>
      </fieldset>

      <details className="form-mas">
        <summary>Agregar más detalles <span className="opc">(opcional)</span></summary>
        <textarea id="f-descripcion" maxLength={LIMITES.descripcion} placeholder="Marca, medidas, cuánto uso tiene, si hay que retirarlo…" value={v.descripcion} onChange={(e) => set("descripcion", e.target.value)} />
      </details>

      {todos.length > 0 && <p className="form-err" role="alert">{todos.length === 1 ? "Falta completar un dato (está marcado en rojo)." : `Faltan completar ${todos.length} datos (están marcados en rojo).`}</p>}
      <button type="submit" className="btn btn-main btn-xl" disabled={enviando || procesando}>{enviando ? "Enviando…" : "Publicar en la feria"}</button>
      {pie}
    </form>
  );
}
