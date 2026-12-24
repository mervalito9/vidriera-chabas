// En revisión (?nuevo=1): la galería de la ficha. Las fotos siguen al dedo (deslizamiento propio del navegador) y la foto
// grande se acerca con dos dedos o con doble toque. Con señal floja, primero baja la que se ve y después las vecinas.
import { useEffect, useRef, useState, type PointerEvent as PE, type ReactNode } from "react";
import { useAtrasCierra } from "../atras.ts";
import { mini } from "../formato.ts";

interface Props { fotos: string[]; titulo: string; foco?: string; children?: ReactNode; /** Última pantalla de la tira (pedir más fotos). */ final?: ReactNode; /** Lo que va al pie de la foto en grande (precio y WhatsApp). */ pie: (cerrar: () => void) => ReactNode }

export function Galeria({ fotos, titulo, foco, children, final, pie }: Props) {
  const [i, setI] = useState(0);
  const [lista, setLista] = useState(false); // ya bajó la primera: recién ahí se piden las vecinas
  const [grande, setGrande] = useState(false);
  const pista = useRef<HTMLDivElement>(null);
  const vistas = useRef(new Set([0]));
  const n = fotos.length;
  const ver = (d: number, suave = true) => {
    const p = pista.current;
    p?.scrollTo({ left: d * p.clientWidth, behavior: suave && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
  };
  const alDeslizar = () => {
    const p = pista.current;
    if (p) setI(Math.min(n - 1, Math.max(0, Math.round(p.scrollLeft / p.clientWidth))));
  };
  vistas.current.add(i);
  if (lista) for (const x of [i - 1, i + 1]) if (x >= 0 && x < n) vistas.current.add(x);
  return (
    <div className="galeria">
      <div className="foto-main">
        <div className="gal-pista" ref={pista} onScroll={alDeslizar} role="group" aria-label={`Fotos del aviso (${n})`}>
          {fotos.map((f, k) => (
            <button key={f} type="button" className="gal-foto" tabIndex={k === i ? 0 : -1} aria-label={`Ver en grande la foto ${k + 1} de ${n}`} onClick={() => setGrande(true)}>
              {vistas.current.has(k) && (
                <img src={mini(f, 800)} srcSet={/^\/fotos\//.test(f) ? `${mini(f, 800)} 800w, ${mini(f, 1200)} 1200w` : undefined} sizes="(max-width: 640px) 260px, 640px" fetchPriority={k === 0 ? "high" : "low"} alt={`Foto ${k + 1} de ${n}: ${titulo}`} style={k === 0 ? { objectPosition: foco } : undefined}
                  onLoad={(e) => { const im = e.currentTarget; im.classList.toggle("parada", k > 0 && im.naturalHeight > im.naturalWidth); im.parentElement?.classList.remove("rota"); setLista(true); }}
                  onError={(e) => { e.currentTarget.parentElement?.classList.add("rota"); setLista(true); }} />
              )}
            </button>
          ))}
          {final && <div className="gal-final">{final}</div>}
        </div>
        {children}
        {n > 1 && <>
          <button type="button" className="foto-flecha izq" aria-label="Foto anterior" disabled={i === 0} onClick={() => ver(i - 1)}>‹</button>
          <button type="button" className="foto-flecha der" aria-label="Foto siguiente" disabled={i === n - 1} onClick={() => ver(i + 1)}>›</button>
          <span className="foto-num" aria-live="polite">{i + 1} / {n}</span>
        </>}
      </div>
      {n > 1 && (
        <div className="thumbs">
          {fotos.map((f, k) => <button key={f} type="button" aria-label={`Ver foto ${k + 1}`} aria-current={k === i} onClick={() => ver(k)}><img src={mini(f, 200)} alt="" width={120} height={80} loading="lazy" decoding="async" /></button>)}
        </div>
      )}
      {grande && <VisorFotos fotos={fotos} inicial={i} pie={pie} onCerrar={(k) => { setGrande(false); ver(k, false); }} />}
    </div>
  );
}

const MAX_ZOOM = 4;
/** Foto a pantalla completa. Un dedo: pasar de foto, o moverse si está acercada; hacia abajo, cerrar. Dos dedos o doble toque: acercar. */
function VisorFotos({ fotos, inicial, pie, onCerrar }: { fotos: string[]; inicial: number; pie: Props["pie"]; onCerrar: (i: number) => void }) {
  const [i, setI] = useState(inicial);
  const [v, setV] = useState({ z: 1, x: 0, y: 0 }); // acercamiento y corrimiento de la foto que se ve
  const [corre, setCorre] = useState({ x: 0, y: 0 }); // lo que lleva movido el dedo sin acercar
  const [quieto, setQuieto] = useState(true); // con el dedo apoyado no hay animación: la foto lo sigue
  const caja = useRef<HTMLDivElement>(null);
  const dedos = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef({ x: 0, y: 0, eje: "" as "" | "x" | "y", movio: false, dist: 0, base: { z: 1, x: 0, y: 0 }, toque: 0, tx: 0, ty: 0 });
  const cerrar = () => onCerrar(i);
  useAtrasCierra(true, cerrar);
  const pasar = (d: number) => { setV({ z: 1, x: 0, y: 0 }); setI((k) => Math.min(fotos.length - 1, Math.max(0, k + d))); };
  useEffect(() => {
    const antes = document.body.style.overflow, foco = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    caja.current?.focus();
    return () => { document.body.style.overflow = antes; foco?.focus({ preventScroll: true }); };
  }, []);

  /** Acerca dejando quieto el punto (px, py), sin que la foto se escape de la pantalla. */
  const acercar = (b: typeof v, z0: number, px: number, py: number, dx = 0, dy = 0) => {
    const z = Math.min(MAX_ZOOM, Math.max(1, z0)), w = window.innerWidth, h = window.innerHeight;
    const cx = px - w / 2, cy = py - h / 2, k = z / b.z;
    const tope = (t: number, m: number) => Math.min(m, Math.max(-m, t));
    setV({ z, x: tope(cx - (cx - b.x) * k + dx, (w * (z - 1)) / 2), y: tope(cy - (cy - b.y) * k + dy, (h * (z - 1)) / 2) });
  };
  const doble = (px: number, py: number) => (v.z > 1 ? setV({ z: 1, x: 0, y: 0 }) : acercar(v, 2.5, px, py));
  const empezar = () => {
    const p = [...dedos.current.values()], a = p[0], b = p[1];
    if (!a) return;
    Object.assign(g.current, { base: v, x: b ? (a.x + b.x) / 2 : a.x, y: b ? (a.y + b.y) / 2 : a.y, dist: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0, eje: "" });
  };
  const baja = (e: PE<HTMLDivElement>) => {
    if ((e.target as Element).closest("button, a, .gv-pie")) return;
    if (!dedos.current.size) g.current.movio = false;
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    setQuieto(false);
    setCorre({ x: 0, y: 0 });
    empezar();
  };
  const mueve = (e: PE<HTMLDivElement>) => {
    if (!dedos.current.has(e.pointerId)) return;
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = g.current, p = [...dedos.current.values()], a = p[0]!, b = p[1];
    if (b) {
      s.movio = true;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      return acercar(s.base, s.base.z * (Math.hypot(a.x - b.x, a.y - b.y) / (s.dist || 1)), s.x, s.y, mx - s.x, my - s.y);
    }
    const dx = a.x - s.x, dy = a.y - s.y;
    if (!s.eje && Math.hypot(dx, dy) > 8) { s.eje = Math.abs(dx) > Math.abs(dy) ? "x" : "y"; s.movio = true; }
    if (!s.eje) return;
    if (s.base.z > 1) return acercar(s.base, s.base.z, s.x, s.y, dx, dy);
    const borde = (dx > 0 && i === 0) || (dx < 0 && i === fotos.length - 1);
    setCorre(s.eje === "x" ? { x: borde ? dx / 3 : dx, y: 0 } : { x: 0, y: Math.max(0, dy) });
  };
  const sube = (e: PE<HTMLDivElement>) => {
    if (!dedos.current.delete(e.pointerId)) return;
    if (dedos.current.size) return empezar();
    setQuieto(true);
    const s = g.current, dx = corre.x, dy = corre.y;
    setCorre({ x: 0, y: 0 });
    if (e.type === "pointercancel") return;
    if (!s.movio) {
      if (e.pointerType === "mouse") return doble(e.clientX, e.clientY);
      const ya = e.timeStamp - s.toque < 320 && Math.hypot(e.clientX - s.tx, e.clientY - s.ty) < 40;
      Object.assign(s, { toque: ya ? 0 : e.timeStamp, tx: e.clientX, ty: e.clientY });
      if (ya) doble(e.clientX, e.clientY);
    } else if (Math.abs(dx) > 50) pasar(dx < 0 ? 1 : -1);
    else if (dy > 110) cerrar();
  };
  return (
    <div className="visor gv" role="dialog" aria-modal="true" aria-label="Fotos del aviso" ref={caja} tabIndex={-1}
      onPointerDown={baja} onPointerMove={mueve} onPointerUp={sube} onPointerCancel={sube}
      onWheel={(e) => acercar(v, v.z - e.deltaY * 0.003, e.clientX, e.clientY)}
      onKeyDown={(e) => { if (e.key === "Escape") cerrar(); else if (e.key === "ArrowRight") pasar(1); else if (e.key === "ArrowLeft") pasar(-1); }}>
      {[i - 1, i, i + 1].filter((k) => fotos[k]).map((k) => (
        <div key={fotos[k]} className={quieto ? "gv-foto suave" : "gv-foto"} aria-hidden={k !== i}
          style={{ transform: `translate3d(calc(${(k - i) * 100}% + ${k === i && v.z > 1 ? v.x : corre.x}px), ${k === i ? (v.z > 1 ? v.y : corre.y) : 0}px, 0) scale(${k === i ? v.z : 1})` }}>
          {/* 1200 px alcanza para verla entera; al acercar baja la original. */}
          <img src={k === i && v.z > 1.2 ? fotos[k] : mini(fotos[k]!, 1200)} alt={k === i ? `Foto ${k + 1} de ${fotos.length}` : ""} draggable={false} />
        </div>
      ))}
      <button type="button" className="visor-cerrar" aria-label="Cerrar" onClick={cerrar}>✕</button>
      {fotos.length > 1 && <>
        <button type="button" className="visor-flecha izq" aria-label="Foto anterior" disabled={i === 0} onClick={() => pasar(-1)}>‹</button>
        <button type="button" className="visor-flecha der" aria-label="Foto siguiente" disabled={i === fotos.length - 1} onClick={() => pasar(1)}>›</button>
      </>}
      <div className="gv-pie"><span className="gv-num" aria-live="polite">{i + 1} / {fotos.length}</span>{pie(cerrar)}</div>
    </div>
  );
}
