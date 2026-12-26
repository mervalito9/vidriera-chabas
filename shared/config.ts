import type { Rubro, RubroId } from "./tipos.ts";

/**
 * WhatsApp que recibe los avisos para publicar y los "Avisame cuando aparezca". Solo números: 549 + código de área sin 0 + número sin 15.
 * Si queda vacío (""), el sitio muestra "Falta configurar el WhatsApp" en vez de un link roto.
 */
export const WA_NUMERO = "5493464626380";

export const DIAS_VIGENCIA = 90;
/** Los usados vencen antes, para que la sección no se llene de cosas que ya se vendieron (se renuevan desde el panel). */
export const DIAS_VIGENCIA_USADOS = 30;
export const diasDeVigencia = (rubro: string): number => (rubro === "usados" ? DIAS_VIGENCIA_USADOS : DIAS_VIGENCIA);
/** Cuánto tiempo se muestra una búsqueda en «Se buscan», salvo que se renueve desde el panel. */
export const DIAS_SE_BUSCAN = 30;
export const POR_PAGINA = 12;

/** Límites de los formularios. El backend los vuelve a controlar siempre. */
export const LIMITES = {
  titulo: 80,
  descripcion: 1000,
  nombre: 40,
  anunciante: 60,
  fotos: 50,
  /** tamaño máximo de cada foto ya achicada, en bytes */
  fotoBytes: 1_200_000,
  /** lado más largo al que se achican las fotos en el navegador */
  fotoLado: 1600,
} as const;

export const RUBROS: Record<RubroId, Rubro> = {
  inmuebles: {
    id: "inmuebles",
    nombre: "Inmuebles",
    ruta: "inmuebles",
    descripcion: "Casas, departamentos, terrenos, alquileres, galpones y locales.",
    resumen: "Casas, alquileres, terrenos",
    tipos: ["Casa", "Departamento", "Terreno", "Galpón o local"],
    placeholder: "Ej: Casa de 2 dormitorios con patio",
  },
  vehiculos: {
    id: "vehiculos",
    nombre: "Vehículos",
    ruta: "vehiculos",
    descripcion: "Autos, camionetas, utilitarios, motos, camiones y acoplados.",
    resumen: "Autos, camionetas, motos",
    tipos: ["Auto", "Camioneta o utilitario", "Moto", "Camión o acoplado"],
    placeholder: "Ej: Volkswagen Gol 2015",
  },
  agro: {
    id: "agro",
    nombre: "Maquinaria agro",
    ruta: "agro",
    descripcion: "Tractores, cosechadoras, sembradoras, pulverizadoras, tolvas y herramientas.",
    resumen: "Tractores, herramientas",
    tipos: ["Tractor", "Cosechadora", "Sembradora", "Pulverizadora", "Tolva o acoplado", "Herramientas", "Otra máquina"],
    placeholder: "Ej: Tractor 110 HP 2016 con pala",
  },
  vacaciones: {
    id: "vacaciones",
    nombre: "Vacaciones",
    ruta: "vacaciones",
    descripcion: "Casas, departamentos y cabañas para vacaciones, de dueños de Chabás y la zona: en la costa, las sierras o donde estén.",
    resumen: "Costa, sierras, cabañas",
    tipos: ["Casa", "Departamento", "Cabaña", "Dúplex", "Quinta o casa de campo"],
    placeholder: "Ej: Casa en Villa Gesell a 3 cuadras del mar",
  },
  // Usados en general (pedido de la gente, 14/12/2026). Sección aparte: nunca se mezcla con la portada ni con el buscador general.
  usados: {
    id: "usados",
    nombre: "Feria de usados",
    ruta: "usados",
    descripcion: "Cosas usadas de la gente de Chabás y la zona: de la casa, herramientas, repuestos, bicis y más.",
    resumen: "Casa, herramientas, repuestos",
    tipos: ["Hogar y muebles", "Electrodomésticos", "Herramientas", "Repuestos y cubiertas", "Bicis y deportes", "Bebés y chicos", "Ropa y calzado", "Tecnología", "Otros"],
    placeholder: "Ej: Cubierta 175/70 R13 con poco uso",
  },
};

/** Usados: mientras sea false, solo lo ve quien entró con vidrierachabas.ar/?usados-k7q2=1 (Felipe, para revisarlo). */
export const USADOS_PUBLICO = false;
export const CLAVE_PRUEBA_USADOS = "usados-k7q2";
/** «Material para anuncios» (imágenes y links de cada aviso para el equipo de campañas): vidrierachabas.ar/#material--m4t9zq.
 *  Solo muestra datos públicos; si el link circula de más, se cambia esta clave y listo. */
export const CLAVE_MATERIAL = "m4t9zq";

/**
 * Destinos que se sugieren al publicar un aviso de vacaciones (se puede escribir cualquier otro).
 * Son a donde suele ir la gente de la zona.
 */
export const DESTINOS: readonly string[] = [
  "Villa Gesell", "Mar del Plata", "Pinamar", "San Bernardo", "Mar de Ajó", "Santa Teresita", "Miramar", "Necochea", "Monte Hermoso", "Las Grutas",
  "Villa Carlos Paz", "Villa General Belgrano", "Santa Rosa de Calamuchita", "Mina Clavero", "La Cumbre", "Capilla del Monte", "Merlo",
  "Federación", "Colón", "Gualeguaychú", "Rosario", "Bariloche",
];

export const RUBRO_IDS = Object.keys(RUBROS) as RubroId[];

/**
 * Pueblos de la zona. Es la única lista: de acá salen el filtro de pueblo y el campo "¿Dónde está?" al publicar.
 * Chabás va primero (es el pueblo principal). Para sumar un pueblo, agregá su nombre al final y subí el cambio.
 * "Otro" se agrega solo: es para avisos de pueblos que no están en la lista.
 */
export const PUEBLOS: readonly string[] = ["Chabás", "Casilda", "Firmat", "Sanford", "Villada"];

/** Redes oficiales de Vidriera (dirección completa). Le dicen a Google que son la misma marca, y salen en /sobre. Falta sumar la de Facebook. */
export const REDES: readonly string[] = ["https://www.instagram.com/vidrierachabas/"];

/** Buscadores y asistentes que se cuentan por separado en Estadísticas (server/estad.ts los reconoce). */
export const BUSCADORES: readonly string[] = ["Google", "Bing", "ChatGPT", "Perplexity", "Gemini", "Copilot", "Claude"];

/** Microsoft Clarity (grabaciones y mapas de calor). Vacío = apagado. Es público: va en la página. */
export const CLARITY_ID = "";

/** Centro de cada pueblo (lat, lng), para el mapa. */
export const COORDENADAS: Readonly<Record<string, readonly [number, number]>> = {
  Chabás: [-33.2457, -61.358],
  Casilda: [-33.0442, -61.1681],
  Firmat: [-33.4555, -61.4883],
  Sanford: [-33.147, -61.277],
  Villada: [-33.3487, -61.4459],
};
/** Dónde arranca el mapa cuando no hay un pueblo elegido: entre los cinco, para ver toda la zona. */
export const CENTRO_ZONA: readonly [number, number] = [-33.25, -61.33];

/** Valor del filtro para "Otro": avisos de pueblos que no están en PUEBLOS. */
export const OTRO_PUEBLO = "otro";

/** Nombre para mostrar del lugar que se está filtrando. */
export const lugarDe = (pueblo: string): string =>
  !pueblo ? "Chabás y la zona" : pueblo === OTRO_PUEBLO ? "otros pueblos de la zona" : pueblo;

/** Botones rápidos de cada listado. La clave es "alquiler", "venta" o el tipo en minúsculas sin tildes. */
export const ATAJOS: Record<RubroId | "todo", ReadonlyArray<readonly [string, string]>> = {
  todo: [["alquiler", "Alquileres"], ["casa", "Casas"], ["auto", "Autos"], ["moto", "Motos"], ["tractor", "Tractores"]],
  inmuebles: [["alquiler", "Alquileres"], ["venta", "En venta"], ["casa", "Casas"], ["departamento", "Departamentos"], ["terreno", "Terrenos"], ["galpon-o-local", "Galpones y locales"]],
  vehiculos: [["auto", "Autos"], ["camioneta-o-utilitario", "Camionetas y utilitarios"], ["moto", "Motos"], ["camion-o-acoplado", "Camiones y acoplados"]],
  agro: [["tractor", "Tractores"], ["cosechadora", "Cosechadoras"], ["sembradora", "Sembradoras"], ["tolva-o-acoplado", "Tolvas y acoplados"], ["herramientas", "Herramientas"]],
  vacaciones: [["casa", "Casas"], ["departamento", "Departamentos"], ["cabana", "Cabañas"]],
  usados: [["hogar-y-muebles", "Hogar"], ["electrodomesticos", "Electro"], ["herramientas", "Herramientas"], ["repuestos-y-cubiertas", "Repuestos"], ["bicis-y-deportes", "Bicis"], ["bebes-y-chicos", "Chicos"]],
};
