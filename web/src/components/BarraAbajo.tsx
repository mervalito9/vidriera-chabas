// Barra fija abajo (solo en el celular), como en las apps: lo principal a mano del pulgar y siempre a la vista.
// Publicar va destacado en el medio. No aparece en la ficha de un aviso (ahí manda el botón de WhatsApp) ni
// mientras alguien completa un formulario.
import { enTemporada } from "../../../shared/vacaciones.ts";
import { MEJORAS, USADOS_VISIBLE } from "../pruebas.ts";
import { useActividad } from "../actividad.ts";
import { ir } from "../router.ts";

const SIN_BARRA = new Set(["aviso", "publicar", "busco", "admin"]);

const p = { viewBox: "0 0 24 24", width: 24, height: 24, fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const ICONOS = {
  inicio: <svg {...p}><path d="M3.5 11 12 4l8.5 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></svg>,
  buscar: <svg {...p}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.6-4.6" /></svg>,
  publicar: <svg {...p} strokeWidth={2.6}><path d="M12 5v14M5 12h14" /></svg>,
  sebusca: <svg {...p}><path d="M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1Z" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" /></svg>,
  vacaciones: <svg {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>,
  feria: <svg {...p}><path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l8 8a1 1 0 0 1 0 1.4l-7.2 7.2a1 1 0 0 1-1.4 0Z" /><circle cx="8.3" cy="8.3" r="1.6" /></svg>,
  actividad: <svg {...p}><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" /></svg>,
  ayuda: <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17.5h.01" /></svg>,
};

export const conBarraAbajo = (ruta: string): boolean => !SIN_BARRA.has(ruta);

export function BarraAbajo({ ruta }: { ruta: string }) {
  const favs = useActividad("favoritos");
  if (!conBarraAbajo(ruta)) return null;
  const temporada = enTemporada();
  const items: [string, string, keyof typeof ICONOS][] = [
    ["inicio", "Inicio", "inicio"],
    ["buscar", "Buscar", "buscar"],
    ["publicar", "Publicar", "publicar"],
    // En prueba: «Actividad» (favoritos, vistos, consultados) en lugar de Se busca, que sigue en la portada y el menú.
    MEJORAS ? ["actividad", "Actividad", "actividad"] : ["se-buscan", "Se busca", "sebusca"],
    // La Feria de usados ocupa el último lugar; Vacaciones sigue arriba (en la barra de secciones) y en el menú.
    USADOS_VISIBLE ? ["usados", "Feria", "feria"] : temporada ? ["vacaciones", "Vacaciones", "vacaciones"] : ["como-funciona", "Ayuda", "ayuda"],
  ];
  const activo = (k: string) => k === ruta || (k === "buscar" && ["inmuebles", "vehiculos", "agro"].includes(ruta));
  return (
    <nav className="barra-abajo" aria-label="Navegación principal">
      {items.map(([k, t, ico]) => (
        <a key={k} href={ir(k)} className={k === "publicar" ? "ba-publicar" : undefined} data-ev={k === "publicar" ? "publicar:barra" : undefined} aria-current={activo(k) ? "page" : undefined}>
          <span className="ba-ico">{ICONOS[ico]}{k === "actividad" && favs.length > 0 && <i className="ba-num">{favs.length}</i>}</span>
          <span className="ba-txt">{t}</span>
        </a>
      ))}
    </nav>
  );
}
