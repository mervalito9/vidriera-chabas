// Tipos compartidos entre el backend (server/) y la web (web/).
// Solo sintaxis "borrable" de TypeScript: Node 24 los ejecuta sin compilar.
import type { Alcance, ZonaId } from "./zonas.ts";
import type { CondicionesAlquiler } from "./alquiler.ts";
import type { Calendario } from "./vacaciones.ts";

export type RubroId = "inmuebles" | "vehiculos" | "agro" | "vacaciones" | "usados";
export type Operacion = "venta" | "alquiler";
export type Moneda = "USD" | "ARS";
/** Quién publica: el dueño, o un negocio que lo ofrece. "" = no se sabe (avisos viejos). */
export type Quien = "dueno" | "inmobiliaria" | "agencia" | "";
export type Estado = "pendiente" | "publicado" | "rechazado" | "vendido";

/** Lo que ve cualquier visitante. Nunca incluye el teléfono ni el nombre del dueño. */
/** Punto de la foto de tapa que tiene que quedar a la vista cuando se recorta (0 a 100, desde arriba a la izquierda). */
export interface Foco {
  x: number;
  y: number;
}

export interface AvisoPublico {
  /** Quién lo ve en las listas (shared/zonas.ts) */
  alcance?: Alcance;
  id: number;
  rubro: RubroId;
  tipo: string;
  operacion: Operacion;
  titulo: string;
  precio: number | null;
  moneda: Moneda;
  pueblo: string;
  zona: string;
  descripcion: string;
  datos: string[];
  permuta: boolean;
  financia: boolean;
  fotos: string[];
  /** Quién publica, tal como se muestra en el aviso (ej. "Inmobiliaria Pérez"). Vacío = no se muestra. */
  anunciante: string;
  /** Si es el dueño o un negocio */
  quien: Quien;
  /** Nombre que se muestra como "Publica: …" (el negocio, o el nombre del dueño). Vacío = no se muestra. */
  publica: string;
  ejemplo: boolean;
  /** El dueño lo tiene señado: sigue visible, marcado "Reservado". */
  reservado: boolean;
  /** Fijado arriba por Felipe: aparece primero en la portada y los listados. */
  destacado: boolean;
  /** ISO 8601 */
  publicadoEn: string;
  /** ISO 8601 */
  venceEn: string;
  /** Precio anterior, si bajó o subió (historial de precios) */
  precioAnterior: number | null;
  /** Solo alquileres: garantía, depósito, contrato, mascotas… (null si no completó nada o es venta) */
  condiciones: CondicionesAlquiler | null;
  /** Ubicación exacta en el mapa (opcional) */
  lat: number | null;
  lng: number | null;
  /** Encuadre de la foto de tapa al recortarla. null = centrada. */
  foco: Foco | null;
  /** Vacaciones: días ocupados, día por día. null = el dueño no cargó calendario. */
  calendario: Calendario | null;
}

/** Lo que ve el administrador en el panel. */
/** Lo que propone el asistente para un aviso que mandó un vecino (ver server/mejorar.ts). */
export interface PropuestaMejora {
  tipo: string;
  operacion: Operacion;
  titulo: string;
  precio: number | null;
  moneda: Moneda;
  pueblo: string;
  zona: string;
  descripcion: string;
  datos: string[];
  permuta: boolean;
  financia: boolean;
  /** Las fotos del aviso en el orden sugerido (índices del orden original; siempre están todas). */
  ordenFotos: number[];
  notasFotos: string;
  /** Lo que conviene pedirle al dueño. */
  faltan: { que: string; pregunta: string }[];
  /** Mensaje de WhatsApp listo para mandarle al dueño pidiendo lo que falta. */
  mensajeDueno: string;
  /** Información general que no dijo el vecino: Felipe la confirma antes de usarla. */
  sugerencias: string[];
  /** Qué cambió, en frases cortas. */
  cambios: string[];
  /** Motivos para mirarlo con cuidado (vacío = ninguno; sin el campo = la IA no lo controló). */
  alertas?: string[];
}

// ---------- Autopublicación (server/autopublicar.ts) ----------
export type ModoAuto = "apagado" | "prueba" | "encendido";
export interface DecisionAuto {
  id: number;
  titulo: string;
  /** ISO 8601 */
  cuando: string;
  decision: "publicado" | "hubiera publicado" | "a mano";
  motivos: string[];
}
/** GET y PUT /api/admin/autopublicar (al cambiarlo se manda solo modo y topeDia, de 1 a 50). */
export interface Autopublicar {
  modo: ModoAuto;
  topeDia: number;
  /** Están las variables para recibir mensajes de WhatsApp. */
  whatsappListo: boolean;
  /** Cuántos salieron solos hoy (en prueba, cuántos hubieran salido). */
  hoy: number;
  ultimas: DecisionAuto[];
}
/** GET /api/publicaciones/<seguimiento>: en qué está, para quien lo mandó. */
export interface EstadoPublicacion {
  estado: "esperando" | "revisando" | "publicado" | "a_mano";
  id: number;
  link?: string;
  titulo?: string;
  /** Cómo termina el número del que se espera el mensaje. */
  fin?: string;
  /** Llegó el código, pero desde otro número. */
  otroNumero?: boolean;
  verificar?: RespuestaPublicacion["verificar"];
}
/** Lo que contesta POST /api/publicaciones. */
export interface RespuestaPublicacion {
  id: number;
  seguimiento: string;
  /** `automatico`: el sitio recibe el mensaje solo (Meta conectado). Si no, le llega al WhatsApp de Felipe y confirma él. */
  verificar: { codigo: string; link: string; automatico: boolean } | null;
  /** Este celular ya había confirmado ese número hace menos de 90 días: no hace falta el código. */
  confirmado: boolean;
}
/** GET /api/publicaciones: si hoy un aviso puede salir sin que Felipe lo mire (cambia lo que promete el formulario). */
export interface ComoSePublica { automatica: boolean }
/** POST /api/publicaciones/<seguimiento>/link: el link privado del dueño, una sola vez. null = ya se entregó o no corresponde. */
export interface EntregaLink { link: string | null }

// ---------- Revisión automática (server/revision.ts) ----------
export interface PuntoRevision {
  texto: string;
  /** «info» no cambia el veredicto. */
  nivel: "problema" | "mirar" | "no se pudo" | "info";
  /** Archivos de las fotos de las que habla. */
  fotos?: string[];
  /** No mostrar la foto de una: puede chocar. */
  tapar?: boolean;
}
export interface PasoRevision {
  clave: "datos" | "fotos" | "fotosIA" | "coherencia";
  resultado: "bien" | "mirar" | "problema" | "no se pudo";
  puntos: PuntoRevision[];
}
/** Aconseja, no decide: quien publica es siempre Felipe. */
export interface Revision {
  estado: "en curso" | "lista";
  /** Solo vale con estado «lista». */
  color: "verde" | "amarillo" | "rojo";
  pasos: PasoRevision[];
  /** ISO 8601 */
  cuando: string;
  /** El aviso cambió después de revisarlo. */
  vieja: boolean;
}
/** GET /api/admin/revision */
export interface EstadoRevision {
  iaActiva: boolean;
  /** Llamadas a la IA de hoy (ordenar y revisar) y el tope. */
  llamadas: number; tope: number;
  ultimas: { id: number; titulo: string; cuando: string; color: Revision["color"]; motivo: string }[];
}

export interface Mejora {
  estado: "trabajando" | "lista" | "error" | "usada" | "descartada";
  propuesta: PropuestaMejora | null;
  error: string;
  fecha: string;
}

export interface AvisoAdmin extends AvisoPublico {
  confirmacionWA?: string;
  /** Confirmó por WhatsApp que el número del aviso es suyo (ver server/autopublicar.ts). Sin dato = no se sabe. */
  telefonoVerificado?: boolean;
  /** Si quien lo mandó confirmó que el número es suyo. null = no hace falta: lo cargó Felipe, o es de antes de pedirlo. «vencido»: pasaron 7 días. */
  confirmacion: {
    estado: "falta" | "vencido" | "confirmado"; codigo: string; seguimiento: string;
    /** ISO 8601: cuándo confirmó o, si falta, cuándo mandó el aviso. */
    cuando: string;
    /** Por qué no sirvió un mensaje que llegó. */
    nota: string;
    /** Última vez que Felipe tocó «Recordarle». */
    recordado: string | null;
    /** Tocó «Sí, ya lo mandé»: el mensaje tiene que estar en el WhatsApp de Felipe. */
    dijo: boolean;
    /** Felipe cambió el teléfono después de que confirmó. */
    cambio: boolean;
  } | null;
  /** Propuesta del asistente para los avisos que mandan los vecinos (null = no hay). */
  mejora: Mejora | null;
  /** Si ya se le avisó a quien lo mandó que está publicado (server/avisarDueno.ts). null = no entró por el formulario, o no salió todavía. */
  alDueno: { estado: "falta" | "saliendo" | "enviado" | "avisado" | "descartado"; cuando: string | null; detalle: string } | null;
  /** null = no se revisó (lo cargó Felipe o es de antes). */
  revision: Revision | null;
  estado: Estado;
  nombre: string;
  telefono: string;
  vistas: number;
  contactos: number;
  /** Lo pausó el dueño desde su link: sigue publicado pero no se ve. */
  pausado?: boolean;
  creadoEn: string;
}

/** Lo que ve el dueño con su link privado (server/mio.ts). Sin nombre, teléfono ni nada interno. */
export interface MiAviso {
  id: number; titulo: string; rubro: RubroId; operacion: "venta" | "alquiler"; foto: string;
  precio: number | null; moneda: "USD" | "ARS";
  estado: "publicado" | "vendido" | "revision";
  reservado: boolean; pausado: boolean; vencido: boolean;
  pueblo: string; alcance: Alcance;
  /** null si no está publicado */
  venceEn: string | null;
  puedeRenovar: boolean;
  /** Solo si el «vendido» lo marcó el dueño */
  puedeVolver: boolean;
  vistas: number; contactos: number;
  semana: { vistas: number; contactos: number };
  precios: { precio: number | null; moneda: "USD" | "ARS"; fecha: string }[];
  /** Cambios de precio y pedidos que le quedan por hoy */
  quedanPrecios: number; quedanPedidos: number;
  pedidos: { texto: string; fecha: string }[];
}
export type AccionDueno = "precio" | "reservado" | "pausado" | "vendido" | "volver" | "renovar" | "pedido" | "alcance";
/** Un cambio o un pedido del dueño, como lo ve Felipe. */
export interface CambioDueno { id: number; avisoId: number; titulo: string; accion: AccionDueno; antes: string; ahora: string; fecha: string; deshecho: boolean; pendiente: boolean }
export interface PanelDuenos { links: Record<number, { creado: string; usado: string | null }>; cambios: CambioDueno[] }

export interface ListaAvisos {
  avisos: AvisoPublico[];
  total: number;
  /** true si todavía no hay ningún aviso real y se muestran los de ejemplo */
  soloEjemplos: boolean;
  /** cantidad de avisos reales vigentes por rubro */
  conteo: Record<RubroId, number>;
  /** pesos por dólar con que se comparan precios en USD y en $ (al ordenar o filtrar por precio) */
  dolar: number;
  /** cuántos avisos reales publicados son de la zona Rosario (para ofrecerla o no) */
  deRosario?: number;
}

/** Datos que manda el formulario de publicar (y el panel al cargar un aviso). */
export interface NuevoAviso {
  rubro: RubroId;
  tipo: string;
  operacion: Operacion;
  titulo: string;
  precio: number | null;
  moneda: Moneda;
  /** Dónde está lo que se publica (lo elige quien publica). Uno de PUEBLOS o el que escribió en "Otro". */
  pueblo: string;
  /** Nombre del negocio que publica (lo pone el panel; el formulario público lo deja vacío). */
  anunciante: string;
  /** Dueño, inmobiliaria o agencia (el formulario público siempre es "dueno"). */
  quien: Quien;
  zona: string;
  descripcion: string;
  datos: string[];
  permuta: boolean;
  financia: boolean;
  nombre: string;
  telefono: string;
  /** Fotos como data URL (image/jpeg, image/png o image/webp), ya achicadas en el navegador */
  fotos: string[];
  /** Solo alquileres (ver shared/alquiler.ts) */
  condiciones: CondicionesAlquiler | null;
  /** Ubicación exacta en el mapa (opcional) */
  lat: number | null;
  lng: number | null;
  /** Encuadre de la foto de tapa (opcional; sin esto, se deja como estaba o centrada). */
  foco?: Foco | null;
  /** Vacaciones: días ocupados (opcional; sin esto, se deja como estaba). */
  calendario?: Calendario | null;
  /** Quién lo ve en las listas (shared/zonas.ts). Sin esto, queda como estaba («zona» si es nuevo). */
  alcance?: Alcance;
}

export interface NuevaBusqueda {
  rubro: string;
  que: string;
  presupuesto: string;
  nombre: string;
  telefono: string;
  /** Aceptó que su búsqueda se muestre en «Se buscan», sin nombre ni teléfono. */
  permiso?: boolean;
}

export interface Busqueda extends NuevaBusqueda {
  id: number;
  creadoEn: string;
  permiso: boolean;
  /** Lo que se muestra en «Se buscan» (vacío = no tiene título propio). */
  titulo: string;
  detalle: string;
  directo: boolean;
  /** Desde cuándo se muestra en el sitio; null = no se muestra. */
  publicaDesde: string | null;
}

/** Una búsqueda tal como la ve el público: sin nombre ni teléfono. Las iguales se juntan. */
export interface SeBusca {
  rubro: string;
  titulo: string;
  detalle: string;
  directo: boolean;
  cuantas: number;
  /** Desde cuándo se muestra (la más nueva, si hay varias iguales). ISO 8601. */
  desde: string;
}

/** Lo que Felipe carga o cambia desde el panel para mostrar una búsqueda. */
export interface BusquedaPublica {
  rubro: RubroId;
  titulo: string;
  detalle: string;
  directo: boolean;
}

export interface Filtros {
  rubro: "" | RubroId;
  /** "" = todos los pueblos; un nombre de PUEBLOS; o "otro" = pueblos que no están en la lista */
  pueblo: string;
  q: string;
  tipo: string;
  op: "" | Operacion;
  max: string;
  moneda: Moneda;
  permuta: boolean;
  financia: boolean;
  orden: "" | "barato" | "caro";
  /** Buscador nuevo (sinónimos, plurales, venta/alquiler). En prueba: solo lo pide quien entró con ?mejoras-p3=1. */
  buscar2?: boolean;
  /** De qué zona es quien mira (shared/zonas.ts). Sin esto, Chabás. */
  zona?: ZonaId;
}

export interface Rubro {
  id: RubroId;
  nombre: string;
  ruta: RubroId;
  descripcion: string;
  resumen: string;
  tipos: readonly string[];
  placeholder: string;
}

export interface ErrorCampo {
  campo: string;
  msg: string;
}

// ---------- Panel: estadísticas y actividad (las arma el servidor, las muestra el panel) ----------

export interface ResumenEstadisticas {
  dias: number;
  serie: { fecha: string; personas: number; vistas: number; contactos: number }[];
  total: { personas: number; vistas: number; contactos: number; paginas: number };
  /** null si en el período anterior no había datos (no se compara contra la nada) */
  anterior: { personas: number; vistas: number; contactos: number } | null;
  avisos: { id: number; titulo: string; estado: string; vistas: number; contactos: number }[];
  origenes: { nombre: string; n: number }[];
  busquedas: { texto: string; n: number }[];
  sinResultados: { texto: string; n: number }[];
  rubros: { nombre: string; vistas: number; contactos: number }[];
  pueblos: { nombre: string; vistas: number; contactos: number }[];
  avisosEstado: Record<string, number>;
  /** Gente que entró por la portada y, de esa, cuántos abrieron después otra pantalla (se mide desde el 25/11/2026). */
  portada: { entran: number; siguen: number };
  /** Campanita de novedades (desde el 27/11/2026): cuántos la vieron con número, cuántos la abrieron y qué tocaron. */
  novedades: { ven: number; abren: number; toques: { que: string; n: number }[] };
  /** Qué toca la gente en la portada, por versión ("a:" la actual, "b:" la de prueba). Personas por día y evento. */
  eventos: { clave: string; n: number }[];
  /** Portada, por persona y día (desde el 23/12/2026): ve, aviso, publicar, cat, buscar, sebusca, final, form, envio */
  porPersona: Record<string, number>;
  /** Salud del sitio: la métrica principal (avisos con contacto en sus primeros 7 días) y lo que la explica. Últimos 30-60 días. */
  salud: {
    avisosEvaluados: number;
    conContactoEn7Dias: number;
    diasHastaPrimerContacto: number | null;
    sinContacto: { id: number; titulo: string; aperturas7: number; problema: "mejorar el aviso" | "se ve poco" }[];
    contactosCada100Aperturas: number | null;
    fuentes: { fuente: string; visitas: number; contactos: number }[];
    /** Solo los que mandan los vecinos desde el formulario (se mide desde el 23/12/2026) */
    publicar: { abrieronElFormulario: number; enviados: number; aprobados: number; horasHastaAprobar: number | null };
    seBusca: { pedidosNuevos: number; publicadosHaceMasDe7Dias: number };
  };
  desde: string | null;
}

/** Contadores de una hora. */
export interface CuentaActividad {
  pedidos: number;   // todo lo que llega (menos los "latidos" de en vivo)
  paginas: number;   // cargas del sitio (entrar o recargar) + links /a/:id
  fotos: number;
  api: number;
  archivos: number;  // estilos, scripts, íconos
  robots: number;
  e4: number;        // errores del visitante (4xx)
  e5: number;        // errores del servidor (5xx)
  bytes: number;
  ms: number;        // suma de tiempos de respuesta
  lentos: number;    // más de 1 segundo
  loginMal: number;  // contraseñas incorrectas en el panel
}

export interface ResumenActividad {
  enVivo: { total: number; paginas: { nombre: string; n: number }[] };
  periodo: "24h" | "7d" | "30d";
  serie: { x: string; c: CuentaActividad }[];
  total: CuentaActividad;
  errores: { fecha: string; metodo: string; ruta: string; estado: number; mensaje: string; robot: boolean }[];
  salud: { arranque: string; memoriaMB: number; baseMB: number; fotosMB: number; cantFotos: number; limiteMB: number; libreMB: number | null };
}

/** Un pedido con los avisos que le pueden servir, para que Felipe decida si le escribe (panel). */
export interface PedidoPorAvisar {
  id: number;
  nombre: string;
  /** Vacío si lo cargó Felipe a mano. */
  telefono: string;
  busca: string;
  presupuesto: string;
  detalle: string;
  creadoEn: string;
  avisos: {
    id: number; titulo: string; precio: number | null; moneda: Moneda; pueblo: string; rubro: RubroId; operacion: Operacion; foto: string;
    nivel: "alto" | "medio"; motivos: string[]; dudas: string[];
    /** Se publicó después de que la persona dejó el pedido. */
    despues: boolean;
  }[];
}

/** Cómo están las copias de seguridad (panel). */
export interface EstadoCopias {
  copias: { fecha: string; bytes: number; avisos: number; pedidos: number }[];
  alarmas: string[];
  /** Última vez que una copia se bajó, y última vez que se bajó con las fotos. */
  afuera: string | null;
  afueraConFotos: string | null;
  bytesDatos: number;
  bytesFotos: number;
  /** Sitio recién instalado, sin avisos: se puede poner una copia. */
  vacia: boolean;
  /** Archivos que ningún aviso usa, y números de aviso a los que les falta una foto. */
  sueltos: { cantidad: number; bytes: number };
  faltan: number[];
  limpiezaPrendida: boolean;
}

/** Limpieza de datos viejos: días de cada plazo (null = no tocar) y qué se borraría. */
export interface PlazosLimpieza { rechazados: number | null; terminados: number | null; pedidos: number | null }
export type PlanLimpieza = Record<keyof PlazosLimpieza, { id: number; titulo: string; fecha: string }[]>;
