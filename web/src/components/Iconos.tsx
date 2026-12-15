import type { RubroId } from "../../../shared/tipos.ts";

const base = { fill: "none", strokeWidth: 2.6, strokeLinejoin: "round", strokeLinecap: "round", "aria-hidden": true } as const;

export function IconoRubro({ rubro, color = "#F2ECDF" }: { rubro: RubroId; color?: string }) {
  if (rubro === "inmuebles")
    return (
      <svg viewBox="0 0 32 32" stroke={color} {...base}>
        <path d="M4.5 15 16 5.5 27.5 15" />
        <path d="M8 12.5V26h16V12.5" />
        <path d="M13.5 26v-7h5v7" />
      </svg>
    );
  if (rubro === "vacaciones")
    return (
      <svg viewBox="0 0 32 32" stroke={color} {...base}>
        <path d="M16 27V12" />
        <path d="M4.5 13.5C6 8 10.5 5 16 5s10 3 11.5 8.5c-2.3-1.6-4.5-1.6-6.4 0-1.6-1.6-3.3-2.3-5.1-2.3s-3.5.7-5.1 2.3c-1.9-1.6-4.1-1.6-6.4 0Z" />
        <path d="M5 27h22" />
      </svg>
    );
  if (rubro === "usados")
    return (
      <svg viewBox="0 0 32 32" stroke={color} {...base}>
        <path d="M5 17V6.5A1.5 1.5 0 0 1 6.5 5H17l10.5 10.5a1.5 1.5 0 0 1 0 2.1l-9.4 9.4a1.5 1.5 0 0 1-2.1 0Z" />
        <circle cx="11.5" cy="11.5" r="2.2" />
      </svg>
    );
  if (rubro === "vehiculos")
    return (
      <svg viewBox="0 0 32 32" stroke={color} {...base}>
        <path d="M3.5 21.5v-5l3.5-1.2L10.5 9h11l4 6.3 3 1.2v5" />
        <path d="M14 21.5h4" />
        <circle cx="9.5" cy="21.8" r="3" />
        <circle cx="22.5" cy="21.8" r="3" />
      </svg>
    );
  return (
    <svg viewBox="0 0 32 32" stroke={color} {...base}>
      <circle cx="10" cy="21" r="6" />
      <circle cx="25" cy="23.5" r="3.5" />
      <path d="M6 15.5V7h8.5l2.5 8" />
      <path d="M17 15h9v6" />
      <path d="M14.5 7v8" />
    </svg>
  );
}

export const IconoBuscar = () => (
  <svg className="ico" viewBox="0 0 24 24" stroke="currentColor" {...base}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m15.5 15.5 5 5" />
  </svg>
);

export const IconoMas = () => (
  <svg className="ico" viewBox="0 0 24 24" stroke="currentColor" {...base} strokeWidth={2.8}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
