// El buscador entiende frases: "camioneta gasolera hasta 20 palos", "casa 2 piezas casilda", "gol 2015 permuto".
// No usa IA: son reglas y las palabras de vocabulario.ts. Corre en el celular de quien busca, sobre los avisos ya bajados.
// Cada parte que entiende es una «pieza» que recuerda de qué letras salió: así se puede sacar con una × sin tocar el resto.
import { OTRO_PUEBLO, RUBROS } from "./config.ts";
import { fmtNum, slug } from "./texto.ts";
import type { Filtros, Moneda, Operacion, RubroId } from "./tipos.ts";
import { ALIAS, AMBIGUOS, COMUNES, LUGARES, LUGARES_VACACIONES, MARCAS, MARCAS_DE_MOTO, MODELOS, VACIAS, nombrar } from "./vocabulario.ts";

export type Clase = "rubro" | "tipo" | "op" | "precio" | "pueblo" | "dormitorios" | "personas" | "anio" | "km" | "modelo" | "extra" | "permuta" | "financia" | "dueno" | "orden";
/** Una característica: alcanza con que el aviso diga alguna de `alt`; si dice una de `contra`, seguro que no es. */
export interface Extra { nombre: string; alt: readonly string[]; contra?: readonly string[]; sin?: boolean; empieza?: boolean }
export interface Criterio {
  rubros: RubroId[]; tipos: string[]; op: "" | Operacion;
  /** Precio en su moneda. */
  desde: number | null; hasta: number | null; moneda: Moneda;
  pueblos: string[]; dormitorios: number | null; personas: number | null;
  anioDesde: number | null; anioHasta: number | null; kmHasta: number | null;
  modelos: string[]; marcas: string[]; extras: Extra[];
  permuta: boolean; financia: boolean; dueno: boolean; orden: Filtros["orden"];
  /** Palabras que ordenan pero no filtran ("local" dentro de «Galpón o local»). */
  gustos: string[];
}
export interface Pieza { clase: Clase; nombre: string; rangos: [number, number][]; poner: (c: Criterio) => void }
export interface Entendido {
  piezas: Pieza[];
  /** Palabras corregidas: [lo que escribió, lo que se buscó]. */
  corregidas: [string, string][];
  /** Escribió "vendo…": capaz quiere publicar. */
  vende: boolean;
}

export const sinCriterio = (): Criterio => ({ rubros: [], tipos: [], op: "", desde: null, hasta: null, moneda: "ARS", pueblos: [], dormitorios: null, personas: null, anioDesde: null, anioHasta: null, kmHasta: null, modelos: [], marcas: [], extras: [], permuta: false, financia: false, dueno: false, orden: "", gustos: [] });
export const plata = (n: number, m: Moneda): string => `${m === "USD" ? "USD" : "$"} ${fmtNum(n)}`;
const sumar = <T>(l: T[], ...x: T[]): void => { for (const y of x) if (!l.includes(y)) l.push(y); };

// ---------- diccionario ----------
const TIPOS: [string, RubroId, string[], string, string?][] = [
  // expresión · rubro · tipos · cómo se muestra · palabra que ordena
  ["deptos?|dptos?|dtos?|departamentos?|depas?|monoambientes?", "inmuebles", ["Departamento"], "Departamento"],
  ["casas?|casitas?|viviendas?|chalets?", "inmuebles", ["Casa"], "Casa"],
  ["terrenos?|lotes?|loteos?|baldios?", "inmuebles", ["Terreno"], "Terreno"],
  ["locales|local|comercios?|oficinas?", "inmuebles", ["Galpón o local"], "Local", "local"],
  ["galpon(?:es)?|tinglados?|depositos?", "inmuebles", ["Galpón o local"], "Galpón", "galpon"],
  ["autos?|autitos?|coches?|automovil(?:es)?|sedan|hatch(?:back)?", "vehiculos", ["Auto"], "Auto"],
  ["utilitarios?|furgon(?:es|etas?)?", "vehiculos", ["Camioneta o utilitario"], "Utilitario", "utilitario"],
  ["camionetas?|pick ?ups?|chatas?|chatitas?", "vehiculos", ["Camioneta o utilitario"], "Camioneta", "pickup"],
  ["motos?|motitos?|motocicletas?|ciclomotor(?:es)?|scooters?", "vehiculos", ["Moto"], "Moto"],
  ["camion(?:es)?|acoplados?|semirremolques?|trailers?", "vehiculos", ["Camión o acoplado"], "Camión o acoplado"],
  ["tractor(?:es|cito)?", "agro", ["Tractor"], "Tractor"], ["cosechadoras?", "agro", ["Cosechadora"], "Cosechadora"], ["sembradoras?", "agro", ["Sembradora"], "Sembradora"],
  ["pulverizadoras?|fumigadoras?", "agro", ["Pulverizadora"], "Pulverizadora"], ["tolvas?", "agro", ["Tolva o acoplado"], "Tolva"], ["herramientas?", "agro", ["Herramientas"], "Herramientas"],
  ["cabanas?", "vacaciones", ["Cabaña"], "Cabaña"],
];
const DE_RUBRO: [string, RubroId][] = [
  ["vehiculos?|rodados?", "vehiculos"], ["inmuebles?|propiedad(?:es)?", "inmuebles"], ["maquinarias?(?: agricolas?)?|maquinas? agricolas?", "agro"],
  ["(?:en )?(?:la )?(?:costa|playa|sierras)|(?:frente al |cerca del )?mar|vacaciones|veraneo|veranear|temporada|temporario|quincena", "vacaciones"],
];
const DIESEL = ["diesel", "gasoil", "gasolera", "gasolero", "tdi", "hdi", "tdci", "turbodiesel"], NAFTA = ["nafta", "naftera", "naftero"];
const EXTRAS: [string, string, readonly string[], (readonly string[])?][] = [
  ["(?:motor )?(?:gasoler[oa]s?|diesel|gas ?oil|tdi|hdi|turbo ?diesel)", "Diésel", DIESEL, [...NAFTA, "gnc"]],
  ["nafter[oa]s?|nafta", "Nafta", NAFTA, DIESEL], ["(?:con |a )?gnc|gaser[oa]", "GNC", ["gnc"], DIESEL],
  ["4 ?x ?4|doble traccion|4wd|awd", "4x4", ["4x4", "4wd", "awd", "doble traccion"], ["4x2"]], ["4 ?x ?2", "4x2", ["4x2"], ["4x4"]],
  ["(?:caja )?automatic[oa]s?", "Automática", ["automatica", "automatico", "at", "tiptronic", "dsg", "cvt"], ["manual", "mt"]], ["(?:caja )?manual(?:es)?", "Manual", ["manual", "mt"], ["automatica", "automatico", "at", "cvt", "dsg"]],
  ["cocheras?|garages?|garajes?|entrada (?:de|para) auto", "Cochera", ["cochera", "garage", "garaje", "entrada de auto", "entrada para auto"], ["sin cochera"]],
  ["patios?|jardin(?:es)?|patiecito", "Patio", ["patio", "jardin", "parque"], ["sin patio"]], ["piletas?|piscinas?", "Pileta", ["pileta", "piscina"]], ["quinchos?|parrillas?|asador", "Quincho o parrilla", ["quincho", "parrilla", "parrillero", "asador"]],
  ["(?:que )?(?:acept\\w* )?(?:mascotas?|perros?|gatos?)", "Mascotas", ["mascota", "perro"], ["no se aceptan mascotas", "no acepta mascotas", "no aceptan mascotas", "sin mascotas"]],
  ["amoblad[oa]s?|amueblad[oa]s?|con muebles", "Amoblado", ["amoblado", "amoblada", "amueblado", "amueblada"], ["sin amoblar", "sin muebles"]], ["escrituras?|escriturad[oa]s?|con papeles", "Con escritura", ["escritura", "escriturado", "escriturada"], ["sin escritura"]],
  ["centric[oa]s?|(?:cerca del |en el |en )?centro", "Céntrico", ["centrico", "centrica", "centro", "plaza"]], ["(?:en )?esquinas?", "Esquina", ["esquina"]], ["duplex", "Dúplex", ["duplex"]], ["(?:casa ?)?quintas?", "Quinta", ["quinta"]],
];
const VENTA = "(?:en |a la )?ventas?|vendo|venden?|vender|compro|comprar|compra", ALQUILER = "(?:en |de |para )?(?:alquil\\w+|rentar?|arriendo)";
const MARCAS_SUELTAS = { permuta: "(?:acept\\w* )?permut\\w*|(?:recib\\w*|tom\\w*) (?:auto|menor|usado|moto)", financia: "(?:se )?financi\\w*|(?:en )?cuotas?|anticipo(?: y cuotas)?", dueno: "(?:directo )?(?:del? |con (?:el )?|al )?duenos?(?: directo| vende)?|(?:de )?particular(?:es)?|sin (?:inmobiliarias?|comision(?:es)?|intermediarios)", orden: "(?:lo |el |la )?(?:mas )?(?:barat[oa]s?|economic[oa]s?)" };
/** Una palabra sola que el diccionario ya entiende (no se corrige). */
const DICCIONARIO = new RegExp(`^(?:${[...TIPOS.map((t) => t[0]), ...DE_RUBRO.map((t) => t[0]), ...EXTRAS.map((e) => e[0]), VENTA, ALQUILER, ...Object.values(MARCAS_SUELTAS), "dormitorios?|dorms?|habitacion(?:es)?|habs?|piezas?|cuartos?|ambientes?|amb|personas?|banos?|puertas?|millon(?:es)?|palos?|mil|lucas?|verdes?|dolar(?:es)?|usd|pesos|ars|medio|media|adelante|arriba|cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|treinta|cincuenta|cien|mts|metros|cuadrados|hectareas?|traccion|doble|sin|otro|otros|suv|cc|hp"].join("|")})$`);
/** Hacia dónde se corrige un error de tipeo (además de marcas, modelos, pueblos y las palabras de los avisos). */
const PARA_CORREGIR = "casa departamento terreno galpon local auto camioneta utilitario moto camion acoplado tractor cosechadora sembradora pulverizadora tolva herramientas cabana vehiculo inmueble maquinaria vacaciones alquiler alquilar venta comprar diesel gasolera gasolero gasoil nafta naftero automatica automatico cochera garage patio pileta quincho mascotas amoblado escritura centrico esquina quinta permuta financia cuotas dueno particular barato barata economico dormitorios habitaciones piezas ambientes millones palos dolares pesos hasta".split(" ");

// ---------- números y plata ----------
const NUMEROS: Record<string, number> = { un: 1, una: 1, uno: 1, medio: .5, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quince: 15, veinte: 20, treinta: 30, cincuenta: 50, cien: 100 };
const EN_LETRAS = Object.keys(NUMEROS).join("|");
const cifra = (s: string): number => NUMEROS[s] ?? (/[.,]\d{3}/.test(s) ? Number(s.replace(/,\d{1,2}$/, "").replace(/[.,]/g, "")) : Number(s.replace(",", ".")));
const MONEDA = "u\\$s|us\\$|u\\$d|usd|dolar(?:es)?|pesos|ars|\\$";
const montoRe = (p: string): string => `(?:(?<${p}a>${MONEDA}) ?)?(?<${p}n>\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d{1,2})?|(?:${EN_LETRAS})(?= (?:palos?|mill|mil|lucas?)))? ?(?<${p}e>(?:millones|millon|palos?|mill|mil|lucas?|k|m)(?![a-z0-9]))?(?<${p}y> y medio)?(?: ?(?:de )?(?<${p}d>${MONEDA}|verdes?)(?![a-z]))?`;
interface Monto { n: number; escala: number; moneda: Moneda | "" }
function leerMonto(g: Record<string, string | undefined>, p: string): Monto | null {
  const n = g[`${p}n`], e = g[`${p}e`] ?? "", moneda = `${g[`${p}a`] ?? ""}${g[`${p}d`] ?? ""}`;
  if (!n && !/^(palo|millon)$/.test(e)) return null;
  const escala = !e ? 1 : /^(mil|luca|k)/.test(e) && !e.startsWith("mill") ? 1e3 : 1e6;
  return { n: ((n ? cifra(n) : 1) + (g[`${p}y`] ? .5 : 0)) * escala, escala, moneda: /u|dol|verde/.test(moneda.replace("pesos", "")) ? "USD" : moneda ? "ARS" : "" };
}
/** La moneda, cuando no la dice: nadie vende un auto a $ 20.000 ni alquila una casa a USD 400.000. */
function ubicarMonto(m: Monto, c: Criterio, conTope: boolean): { n: number; moneda: Moneda } | null {
  const alquila = c.op === "alquiler" || c.rubros.includes("vacaciones");
  if (m.moneda) return { n: m.moneda === "USD" && m.escala === 1 && m.n < 100 && conTope ? m.n * 1000 : m.n, moneda: m.moneda };
  if (m.escala === 1 && m.n < 1000) { // "auto hasta 10" son palos; "casa hasta 50", mil dólares; "alquiler hasta 400", mil pesos
    if (!conTope) return null;
    if (alquila) return m.n >= 50 ? { n: m.n * 1000, moneda: "ARS" } : null;
    if (c.rubros.includes("inmuebles")) return m.n >= 10 ? { n: m.n * 1000, moneda: "USD" } : null;
    return { n: m.n * (m.n > 100 ? 1000 : 1e6), moneda: "ARS" };
  }
  return { n: m.n, moneda: alquila || m.n >= 300_000 ? "ARS" : "USD" };
}

// ---------- errores de tipeo ----------
/** Distancia entre dos palabras (letras de más, de menos, cambiadas o dadas vuelta), cortada en `max`. */
export function distancia(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let antes: number[] = [], fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(fila[j]! + 1, nueva[j - 1]! + 1, fila[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, antes[j - 2]! + 1);
      nueva.push(d);
    }
    antes = fila; fila = nueva;
    if (Math.min(...fila) > max) return max + 1;
  }
  return fila[b.length]!;
}
/** Cómo suena, para que «alkiler», «bolkswagen» o «caza» queden a un paso. */
const suena = (s: string): string => s.replace(/qu(?=[ei])/g, "k").replace(/c(?=[ei])/g, "s").replace(/[zx]/g, "s").replace(/c/g, "k").replace(/v|w/g, "b").replace(/h/g, "").replace(/y|ll/g, "i").replace(/g(?=[ei])/g, "j").replace(/(.)\1/g, "$1");
const LUGAR_SUELTO = [...LUGARES.keys(), ...LUGARES_VACACIONES.keys()].flatMap((l) => l.split(" ")).filter((x) => x.length > 3);
const DE_LUGAR = new Set(LUGAR_SUELTO);
const CONOCIDAS = [...PARA_CORREGIR, ...MARCAS, ...[...MODELOS.keys()].filter((m) => m.length > 3 && !/\d/.test(m)), ...LUGAR_SUELTO];
function corregir(p: string, deAvisos: ReadonlySet<string>): string {
  const max = p.length < 4 ? 0 : p.length < 6 ? 1 : 2;
  if (!max) return "";
  const s = suena(p);
  let mejor = "", puntos = 99;
  const probar = (x: string, propio: number) => {
    const d = suena(x) === s ? .5 : Math.min(distancia(p, x, max), distancia(s, suena(x), max) + .5);
    if (d > max) return;
    const v = d + (x[0] === p[0] ? 0 : .6) + propio;
    if (v < puntos) { mejor = x; puntos = v; }
  };
  for (const x of CONOCIDAS) probar(x, 0);
  for (const x of deAvisos) if (x.length > 3 && !/\d/.test(x)) probar(x, .1);
  return puntos <= max + .3 ? mejor : "";
}

// ---------- entender ----------
/** Igual que slug pero sin cambiar el largo: cada letra sigue en su lugar. */
const aplanar = (s: string): string => [...s].map((x) => { const y = x.toLowerCase().normalize("NFD")[0] ?? " "; return (y.length === x.length ? y : " ".repeat(x.length)).replace(/[^a-z0-9$.,\-\s²]/g, " ").replace(/\s/g, " "); }).join("");

/** `palabras`: las que aparecen en los títulos y datos de los avisos (ver indice en encontrar.ts). */
export function entender(q: string, palabras: ReadonlySet<string> = new Set()): Entendido {
  const e: Entendido = { piezas: [], corregidas: [], vende: false };
  const plano = aplanar(q);
  // 1. Palabra por palabra: abreviaturas, lo que se está terminando de escribir y errores de tipeo.
  let t = "";
  const de: [number, number][] = [];
  const agregar = (s: string, ini: number, fin: number) => { for (let i = 0; i < s.length; i++) de.push([ini, fin]); t += s; };
  const conocida = (p: string) => VACIAS.has(p) || DICCIONARIO.test(p) || MARCAS.has(p) || MODELOS.has(p) || COMUNES.has(p) || DE_LUGAR.has(p) || palabras.has(p) || (p.endsWith("s") && (palabras.has(p.slice(0, -1)) || MODELOS.has(p.slice(0, -1))));
  const tokens = [...plano.matchAll(/[a-z0-9]+(?:[.,]\d+)*|[^\sa-z0-9]/g)];
  tokens.forEach((m, i) => {
    const p = m[0], ini = m.index, fin = ini + p.length;
    // Entre palabras, un solo espacio; los signos pegados ("u$s", "$400") siguen pegados.
    const previo = tokens[i - 1], pegado = !!previo && previo.index + previo[0].length === ini && (/\$/.test(p + previo[0]) || /^s\d/.test(p));
    if (/^[.,-]$/.test(p)) return;
    if (t && !pegado) { t += " "; de.push([ini, ini]); }
    const sola = !/\d|\$/.test(p) && p.length > 1 && !(pegado && previo?.[0] === "$");
    if (!sola || conocida(p)) return agregar(p, ini, fin);
    if (ALIAS[p]) return agregar(ALIAS[p], ini, fin);
    // Lo está escribiendo ("amar", "alq"): si algún aviso tiene una palabra que empieza así, se busca así.
    const ultima = i === tokens.length - 1;
    if (p.length >= (ultima ? 2 : 3)) {
      if ([...palabras].some((x) => x.startsWith(p))) return agregar(p, ini, fin);
      const posibles = CONOCIDAS.filter((x) => x.startsWith(p));
      if (p.length >= 3 && posibles.length && posibles.every((x) => x.startsWith(posibles[0]!.slice(0, 6)))) return agregar(posibles[0]!, ini, fin);
    }
    const bien = corregir(p, palabras);
    if (!bien) return agregar(p, ini, fin);
    e.corregidas.push([q.slice(ini, fin), LUGARES.get(bien) ?? (MARCAS.has(bien) || MODELOS.has(bien) ? nombrar(bien) : bien)]);
    agregar(bien, ini, fin);
  });

  // 2. Lo que se entiende se marca con «|» para que no se lea dos veces.
  const usar = (re: string, hacer: (m: RegExpExecArray) => Omit<Pieza, "rangos"> | null | "nada") => {
    const r = new RegExp(`(?<![a-z0-9$.,])(?:${re})(?![a-z0-9²])`, "g");
    for (let m = r.exec(t); m; m = r.exec(t)) {
      if (!m[0]) { r.lastIndex++; continue; }
      const x = hacer(m);
      if (!x) continue;
      const fin = m.index + m[0].length;
      if (x !== "nada") {
        const suyos = de.slice(m.index, fin).filter(([a, b]) => b > a);
        const rango: [number, number] = [Math.min(...suyos.map((y) => y[0])), Math.max(...suyos.map((y) => y[1]))];
        const igual = e.piezas.find((y) => y.clase === x.clase && y.nombre === x.nombre);
        if (igual) igual.rangos.push(rango); else e.piezas.push({ ...x, rangos: [rango] });
      }
      t = t.slice(0, m.index) + "|".repeat(m[0].length) + t.slice(fin);
    }
  };
  const extra = (nombre: string, x: Omit<Extra, "nombre">): Omit<Pieza, "rangos"> => ({ clase: "extra", nombre: x.sin ? `Sin ${nombre}` : nombre, poner: (c) => { c.extras.push({ nombre, ...x }); } });

  e.vende = /^(?:quiero |para )?(?:vendo|vender)\b|^(?:quiero )?(?:publicar|alquilo mi)\b/.test(t);
  usar("publicar", () => "nada");
  usar(`(?:(?:hasta|menos de|con|max|maximo) )?(\\d[\\d.,]*|cero) ?(mil|k)? ?(?:km|kms|kilometros)`, (m) => {
    const n = m[1] === "cero" ? 0 : cifra(m[1]!) * (m[2] || (cifra(m[1]!) > 0 && cifra(m[1]!) < 1000) ? 1000 : 1);
    return { clase: "km", nombre: n ? `Hasta ${fmtNum(n)} km` : "0 km", poner: (c) => { c.kmHasta = n; } };
  });
  const CUANTOS = "\\d|un|una|uno|dos|tres|cuatro|cinco";
  usar(`(${CUANTOS}) ?(?:(?:o|a|y) (${CUANTOS}) )?(?:o mas )?(dormitorios?|dorms?|habitacion(?:es)?|habs?|piezas?|cuartos?|ambientes?|amb)`, (m) => {
    const a = Math.min(...[m[1], m[2]].filter(Boolean).map((x) => NUMEROS[x!] ?? Number(x))), n = m[3]!.startsWith("amb") ? Math.max(1, a - 1) : a;
    return { clase: "dormitorios", nombre: `${n} ${n === 1 ? "dormitorio" : "dormitorios"} o más`, poner: (c) => { c.dormitorios = n; } };
  });
  usar(`(?:para )?(\\d{1,2}|${EN_LETRAS}) personas`, (m) => { const n = NUMEROS[m[1]!] ?? Number(m[1]); return { clase: "personas", nombre: `Para ${n} personas`, poner: (c) => { c.personas = n; } }; });
  usar(`(${CUANTOS}) banos?`, (m) => { const n = NUMEROS[m[1]!] ?? Number(m[1]); return extra(n === 1 ? "1 baño" : `${n} baños`, { alt: [`${n} bano`] }); });
  usar("([2-5]) ?(?:puertas|p)", (m) => extra(`${m[1]} puertas`, { alt: [`${m[1]} puertas`, `${m[1]}p`] }));
  usar("(\\d{2,4}) ?cc", (m) => extra(`${m[1]} cc`, { alt: [m[1]!, `${m[1]}cc`] }));
  usar("(\\d[\\d.]*) ?(?:m2|m²|mts2?|mts cuadrados|metros(?: cuadrados)?)", (m) => extra(`${m[1]} m²`, { alt: [`${m[1]!.replace(/\./g, " ")} m`, `${m[1]!.replace(/\./g, "")} m`, `${m[1]} metros`] }));
  usar("peugeot 2008", () => ({ clase: "modelo", nombre: "Peugeot 2008", poner: (c) => { sumar(c.modelos, "2008"); sumar(c.rubros, "vehiculos"); } }));

  // Años: "2015", "modelo 2015", "del 2015 en adelante", "2012 a 2016". Con plata al lado ("2000 dólares") es precio.
  const ANIO = "(?:19[5-9]\\d|20[0-4]\\d)", noEsPlata = `(?! ?(?:${MONEDA}|mil|k|lucas?|palos?))`;
  const anio = (desde: number | null, hasta: number | null): Omit<Pieza, "rangos"> => ({ clase: "anio", nombre: desde && hasta ? (desde === hasta ? `Año ${desde}` : `${desde} a ${hasta}`) : desde ? `${desde} o más nuevo` : `Hasta el ${hasta}`, poner: (c) => { c.anioDesde = desde; c.anioHasta = hasta; } });
  usar(`(?:entre |del? |modelos? )*(${ANIO}) (?:a|al|y|o|hasta) (?:el )?(${ANIO})${noEsPlata}`, (m) => anio(Math.min(+m[1]!, +m[2]!), Math.max(+m[1]!, +m[2]!)));
  usar(`(?:(desde|mas de|mas nuev[oa]s? que|a partir|arriba|posterior)|(hasta|menos de|antes|anterior(?:es)?))? ?(?:(?:del?|al?|el|en|ano|modelos?|mod) )*(${ANIO}) ?(en adelante|para (?:arriba|aca|adelante)|o mas(?: nuev[oa]s?)?)?${noEsPlata}`, (m) => {
    const y = Number(m[3]);
    return m[1] || m[4] ? anio(y, null) : m[2] ? anio(null, y) : anio(y, y);
  });

  // Plata. La moneda y los ceros que faltan se deciden al final, cuando ya se sabe qué busca.
  const precio = (a: Monto | null, b: Monto | null): Omit<Pieza, "rangos"> => {
    const leer = (c: Criterio) => {
      const pesos = b?.moneda || a?.moneda || "";
      const x = a && ubicarMonto({ ...a, moneda: pesos, ...(b && a.escala === 1 && a.n < 1000 ? { n: a.n * b.escala, escala: b.escala } : {}) }, c, true), y = b && ubicarMonto({ ...b, moneda: pesos }, c, true);
      return { x, y };
    };
    return { clase: "precio", nombre: "", poner: (c) => { const { x, y } = leer(c); if (x) { c.desde = x.n; c.moneda = x.moneda; } if (y) { c.hasta = y.n; c.moneda = y.moneda; } } };
  };
  const g = (m: RegExpExecArray) => m.groups as Record<string, string | undefined>;
  usar(`(?:entre |de |desde )?${montoRe("p")} (?:y|a|hasta) ${montoRe("s")}`, (m) => {
    const a = leerMonto(g(m), "p"), b = leerMonto(g(m), "s");
    return a && b && b.n > a.n && (b.escala > 1 || b.moneda || b.n >= 10_000) ? precio(a, b) : null;
  });
  usar(`(?:desde|mas de|arriba de|a partir de|minimo) ${montoRe("p")}`, (m) => { const a = leerMonto(g(m), "p"); return a ? precio(a, null) : null; });
  usar(`(?:hasta|(?:por )?menos de|no mas de|maximo|max|tope|(?:por )?(?:de)?bajo de|abajo de)(?: de)? ${montoRe("p")}`, (m) => { const b = leerMonto(g(m), "p"); return b ? precio(null, b) : null; });
  usar(montoRe("p"), (m) => { const b = leerMonto(g(m), "p"); return b && (b.moneda || b.escala > 1 || (b.n >= 10_000)) && b.n >= 100 ? precio(null, b) : null; });

  usar(MARCAS_SUELTAS.permuta, () => ({ clase: "permuta", nombre: "Acepta permuta", poner: (c) => { c.permuta = true; } }));
  usar(MARCAS_SUELTAS.financia, () => ({ clase: "financia", nombre: "Financia", poner: (c) => { c.financia = true; } }));
  usar(MARCAS_SUELTAS.dueno, () => ({ clase: "dueno", nombre: "Directo del dueño", poner: (c) => { c.dueno = true; } }));
  usar(MARCAS_SUELTAS.orden, () => ({ clase: "orden", nombre: "Más baratos primero", poner: (c) => { c.orden = "barato"; } }));
  for (const [re, nombre, alt, contra] of EXTRAS) usar(`(sin |que no sea )?(?:${re})`, (m) => extra(nombre, m[1] ? { alt, sin: true } : { alt, contra }));
  // Lugares. "casa en gesell" es para vacaciones.
  for (const [l, nombre] of LUGARES_VACACIONES) usar(`(?:en )?${l}`, () => ({ clase: "pueblo", nombre, poner: (c) => { sumar(c.pueblos, nombre); sumar(c.rubros, "vacaciones"); } }));
  for (const [l, nombre] of LUGARES) usar(`(?:en )?${l}`, () => ({ clase: "pueblo", nombre, poner: (c) => { sumar(c.pueblos, nombre); } }));
  for (const [re, rubro] of DE_RUBRO) usar(re, () => ({ clase: "rubro", nombre: RUBROS[rubro].nombre, poner: (c) => { sumar(c.rubros, rubro); } }));
  for (const [re, rubro, tipos, nombre, gusto] of TIPOS) usar(re, () => ({ clase: "tipo", nombre, poner: (c) => { if (!c.rubros.includes("vacaciones")) sumar(c.rubros, rubro); sumar(c.tipos, ...tipos); if (gusto) c.gustos.push(gusto); } }));
  usar(ALQUILER, () => ({ clase: "op", nombre: "En alquiler", poner: (c) => { c.op = "alquiler"; if (!c.rubros.length) c.rubros.push("inmuebles"); } }));
  usar(VENTA, () => ({ clase: "op", nombre: "En venta", poner: (c) => { c.op = "venta"; } }));

  // 3. Marcas y modelos, y lo que queda suelto.
  usar("eco sport|t cross|hr v|cr v|wr v|x trail", (m) => { const x = m[0].replace(" ", ""); return { clase: "modelo", nombre: nombrar(x), poner: (c) => { sumar(c.modelos, x); sumar(c.rubros, "vehiculos"); } }; });
  usar("([csfr]|xr|cg|sw|rav|ds) (\\d{1,3})", (m) => { const x = m[1]! + m[2]!; return MODELOS.has(x) ? { clase: "modelo", nombre: nombrar(x), poner: (c) => { sumar(c.modelos, x); sumar(c.rubros, "vehiculos"); } } : null; });
  usar("suv", () => ({ clase: "tipo", nombre: "SUV", poner: (c) => { sumar(c.rubros, "vehiculos"); c.gustos.push("suv"); c.extras.push({ nombre: "SUV", alt: ["suv"] }); } }));
  const deAutos = e.piezas.some((p) => p.clase === "tipo" || p.clase === "km" || p.clase === "anio") || [...t.matchAll(/[a-z]+/g)].some((m) => MARCAS.has(m[0]));
  const quedan = [...t.matchAll(/[a-z0-9]+/g)].filter((m) => !VACIAS.has(m[0]) || AMBIGUOS.has(m[0])).length;
  usar("(?:sin )?[a-z0-9]+(?:[.,]\\d+)*", (m) => {
    const sin = m[0].startsWith("sin "), p = m[0].replace(/^sin /, "").replace(/[.,]/g, " ");
    const s = MARCAS.has(p) || MODELOS.has(p) ? p : p.length > 3 ? p.replace(/s$/, "") : p;
    if (MARCAS.has(s)) return { clase: "modelo", nombre: nombrar(s), poner: (c) => { sumar(c.marcas, s); sumar(c.rubros, "vehiculos"); if (MARCAS_DE_MOTO.has(s)) c.gustos.push("moto"); } };
    if (MODELOS.has(s) && (!AMBIGUOS.has(s) || deAutos || quedan === 1)) return { clase: "modelo", nombre: nombrar(s), poner: (c) => { sumar(c.modelos, s); sumar(c.rubros, "vehiculos"); } };
    if (p === "sin" || VACIAS.has(p)) return null;
    const alt = [p, ...(p.length > 5 && p.endsWith("es") ? [p.slice(0, -2)] : []), ...(p.length > 4 && p.endsWith("s") ? [p.slice(0, -1)] : [])];
    // Una palabra a medio escribir vale por las que empiezan así; "x4" o "2.0", tal cual.
    const empieza = !/^\d/.test(p) && p.length > 1 && !palabras.has(p) && !alt.some((x) => palabras.has(x)) && !COMUNES.has(p);
    const suya = de.slice(m.index + (sin ? 4 : 0), m.index + m[0].length)[0]!;
    return extra(`«${q.slice(suya[0], suya[1])}»`, { alt, empieza, ...(sin ? { sin: true } : {}) });
  });
  // Los precios se nombran al final: "hasta 10" depende de si es un auto, una casa o un alquiler.
  const c = armarCriterio(e.piezas);
  e.piezas = e.piezas.filter((p) => p.clase !== "precio" || c.desde !== null || c.hasta !== null);
  for (const p of e.piezas) if (p.clase === "precio") p.nombre = nombrePrecio(c);
  e.piezas.sort((x, y) => x.rangos[0]![0] - y.rangos[0]![0]);
  return e;
}
export const nombrePrecio = (c: Pick<Criterio, "desde" | "hasta" | "moneda">): string =>
  c.desde !== null && c.hasta !== null ? `De ${plata(c.desde, c.moneda)} a ${plata(c.hasta, c.moneda)}` : c.hasta !== null ? `Hasta ${plata(c.hasta, c.moneda)}` : `Desde ${plata(c.desde ?? 0, c.moneda)}`;

/** Primero qué busca y al final la plata, que depende de eso. */
const TURNO: Partial<Record<Clase, number>> = { rubro: 0, pueblo: 0, tipo: 1, modelo: 2, op: 3, precio: 9 };
export function armarCriterio(piezas: readonly Pieza[], c: Criterio = sinCriterio()): Criterio {
  for (const p of [...piezas].sort((x, y) => (TURNO[x.clase] ?? 4) - (TURNO[y.clase] ?? 4))) p.poner(c);
  return c;
}

// ---------- junto con los filtros de la pantalla ----------
/** Lo escrito manda sobre los filtros: quien escribe "casilda" con Chabás elegido quiere Casilda. */
export function criterioDe(f: Filtros, e: Entendido): Criterio {
  const hay = new Set(e.piezas.map((p) => p.clase)), c = sinCriterio();
  const escrito = armarCriterio(e.piezas);
  if (f.pueblo && !hay.has("pueblo")) c.pueblos.push(f.pueblo);
  if (f.permuta) c.permuta = true;
  if (f.financia) c.financia = true;
  // Si lo escrito ya dice de qué rubro es ("gol" estando en Inmuebles), el rubro y el tipo de la pantalla no cuentan.
  const mismoRubro = !f.rubro || !escrito.rubros.length || escrito.rubros.includes(f.rubro);
  if (mismoRubro) {
    if (f.rubro && !escrito.rubros.length) c.rubros.push(f.rubro);
    if (f.tipo && !hay.has("tipo") && !hay.has("modelo")) c.tipos.push(f.tipo);
    if (f.op && !hay.has("op")) c.op = f.op;
  }
  armarCriterio(e.piezas, c);
  // "alquiler" solo pone el rubro si no lo dice nada más.
  if (f.op === "alquiler" && !hay.has("op") && !c.rubros.length) c.rubros.push("inmuebles");
  if (!hay.has("precio") && (f.max || f.min)) { c.moneda = f.moneda; c.hasta = Number(f.max) || null; c.desde = Number(f.min) || null; }
  if (f.orden) c.orden = f.orden;
  return c;
}

/** El texto sin las letras de una o más piezas. */
function sinPiezas(q: string, piezas: readonly Pieza[]): string {
  let r = q;
  for (const [a, b] of piezas.flatMap((p) => p.rangos).sort((x, y) => y[0] - x[0])) r = `${r.slice(0, a)} ${r.slice(b)}`;
  r = r.replace(/\s+/g, " ").trim();
  // Lo que quedó colgado ("casa con", "o ", "hasta") se va también; si no queda nada con sentido, queda vacío.
  for (let antes = ""; antes !== r;) { antes = r; r = r.replace(/^(?:o|y|en|con|de|hasta|desde|para|a|,)\s+|\s+(?:o|y|en|con|de|del|hasta|desde|para|a|,)$/i, "").trim(); }
  return slug(r).split("-").every((p) => !p || VACIAS.has(p)) ? "" : r;
}
/** Los filtros, sin lo escrito sobre esas cosas (al tocar «Firmat» en la hoja de filtros se va el "casilda" escrito). */
export const sinEscrito = (f: Filtros, e: Entendido, clases: readonly Clase[]): Filtros => ({ ...f, q: sinPiezas(f.q, e.piezas.filter((p) => clases.includes(p.clase))) });

export interface Activo { clase: Clase; nombre: string; /** Cómo quedan los filtros al sacarlo. */ sin: Filtros }
/** Todo lo que está filtrando, escrito o elegido, cada cosa con la forma de sacarla. */
export function activos(f: Filtros, e: Entendido): Activo[] {
  const hay = new Set(e.piezas.map((p) => p.clase)), l: Activo[] = [];
  const limpio: Partial<Record<Clase, Partial<Filtros>>> = { pueblo: { pueblo: "" }, tipo: { tipo: "" }, modelo: { tipo: "" }, op: { op: "" }, precio: { max: "", min: "" }, permuta: { permuta: false }, financia: { financia: false } };
  const ruta = armarCriterio(e.piezas).rubros;
  const vale = !f.rubro || !ruta.length || ruta.includes(f.rubro);
  if (f.tipo && vale && !hay.has("tipo") && !hay.has("modelo")) l.push({ clase: "tipo", nombre: f.tipo, sin: { ...f, tipo: "" } });
  if (f.op && vale && !hay.has("op")) l.push({ clase: "op", nombre: f.op === "venta" ? "En venta" : "En alquiler", sin: { ...f, op: "" } });
  for (const p of e.piezas) l.push({ clase: p.clase, nombre: p.nombre, sin: { ...f, ...limpio[p.clase], q: sinPiezas(f.q, [p]) } });
  if ((f.max || f.min) && !hay.has("precio")) l.push({ clase: "precio", nombre: nombrePrecio({ desde: Number(f.min) || null, hasta: Number(f.max) || null, moneda: f.moneda }), sin: { ...f, max: "", min: "" } });
  if (f.permuta && !hay.has("permuta")) l.push({ clase: "permuta", nombre: "Acepta permuta", sin: { ...f, permuta: false } });
  if (f.financia && !hay.has("financia")) l.push({ clase: "financia", nombre: "Financia", sin: { ...f, financia: false } });
  if (f.pueblo && !hay.has("pueblo")) l.push({ clase: "pueblo", nombre: f.pueblo === OTRO_PUEBLO ? "Otros pueblos" : f.pueblo, sin: { ...f, pueblo: "" } });
  return l;
}
