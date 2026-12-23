// Un aviso chico para las tiras que se deslizan de costado («Vistos recientemente», «Parecidos»).
import type { AvisoPublico } from "../../../shared/tipos.ts";
import { fotoSegura, mini, precioTexto, sufijo } from "../formato.ts";
import { irAviso } from "../router.ts";

export function ItemTira({ a }: { a: AvisoPublico }) {
  const f = fotoSegura(a.fotos[0] ?? "");
  const suf = sufijo(a).replace(/^por /, "/");
  return (
    <a className="pb-feria-item" href={irAviso(a.id)}>
      {f ? <img src={mini(f, 400)} alt="" width={120} height={120} loading="lazy" decoding="async" /> : <div className="sin-foto">Sin foto</div>}
      <b>{precioTexto(a)}{suf && <small> {suf}</small>}</b>
      <span>{a.titulo}</span>
    </a>
  );
}

export function TiraAvisos({ avisos }: { avisos: AvisoPublico[] }) {
  return <div className="pb-feria-tira">{avisos.map((a) => <ItemTira key={a.id} a={a} />)}</div>;
}
