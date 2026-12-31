// ¿Quién querés que lo vea? Solo la zona del aviso o también la otra (shared/zonas.ts). La usan los formularios y el link del dueño.
import { OTRO_PUEBLO, PUEBLOS } from "../../../../shared/config.ts";
import { PUEBLOS_ROSARIO, ZONAS, zonaDePueblo, type Alcance as Valor } from "../../../../shared/zonas.ts";
import { NUEVO } from "../../pruebas.ts";
import { zonaActual } from "../../zona.ts";

/** Los pueblos para elegir al publicar. Los de Rosario, con ?nuevo=1 o en el panel; primero los de quien publica. */
export const pueblosParaElegir = (panel = false): readonly string[] =>
  !NUEVO && !panel ? [...PUEBLOS, OTRO_PUEBLO] : !panel && zonaActual() === "rosario" ? [...PUEBLOS_ROSARIO, ...PUEBLOS, OTRO_PUEBLO] : [...PUEBLOS, ...PUEBLOS_ROSARIO, OTRO_PUEBLO];

export function Alcance({ valor, pueblo, ocupado, onCambio }: { valor: Valor | undefined; pueblo: string; ocupado?: boolean; onCambio: (a: Valor) => void }) {
  const mia = zonaDePueblo(pueblo), otra = mia === "rosario" ? "chabas" : "rosario";
  return (
    <fieldset className="donde alcance">
      <legend id="alcanceL">¿Quién querés que lo vea?</legend>
      <div className="pueblo-pick" role="radiogroup" aria-labelledby="alcanceL">
        {([["zona", "Solo mi zona"], ["todas", "También la otra zona"]] as const).map(([k, t]) => (
          <label key={k}><input type="radio" name="alcance" disabled={ocupado} checked={(valor ?? "zona") === k} onChange={() => onCambio(k)} /><span>{t}</span></label>
        ))}
      </div>
      {pueblo && <p className="small">Tu zona: {ZONAS[mia].nombre}. La otra: {ZONAS[otra].nombre}.</p>}
    </fieldset>
  );
}
