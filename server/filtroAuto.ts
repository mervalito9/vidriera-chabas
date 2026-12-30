// Reglas fijas de la autopublicación (ver autopublicar.ts): miran el texto, el precio y lo que propuso la IA.
// No deciden nada: devuelven motivos para que lo mire Felipe. Ante la duda, motivo. Sin base de datos ni red.
import { RUBROS } from "../shared/config.ts";
import { fmtNum, slug, tieneTelefono } from "../shared/texto.ts";
import type { AvisoAdmin, PropuestaMejora } from "../shared/tipos.ts";
import { telefonoArgentino } from "../shared/whatsapp.ts";

const plano = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const NUMEROS = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce".split(" ");

/** Todo lo que escribió el vecino y se ve en el aviso. */
export const textoDe = (a: AvisoAdmin): string =>
  [a.titulo, a.descripcion, ...a.datos, a.zona, a.pueblo, a.nombre, a.anunciante, a.condiciones?.requisitos ?? ""].join(" \n ");

const LINK = /https?:|www\.|\b[a-z0-9-]{2,}\.(?:com|net|org|ar|io|me|ly|co|app|link|info|shop|online|site|xyz|club|top)\b/;
const REGLAS: [RegExp, string][] = [
  [LINK, "Tiene un link en el texto"],
  [/@/, "Tiene un mail o un usuario de redes en el texto"],
  // «464-1234», «15 401234» «401234» suelto y «llamar al 401234»: en el pueblo se da el número sin el código de área.
  [/(?<![\d.,$-])(?:15[\s-]?\d{2,3}[\s-]?\d{4}|[4-6]\d{1,2}[\s-]\d{4})(?![\d.,-])|\b(?:tel|cel|wh?ats|wpp|wsp|wasap|guasap|llam|comunic|contact|escrib)[a-z]*[^\d\n]{0,20}\d[\d\s.-]{5,}|(?<![\d.,$-])[4-6]\d{5}(?<!00)(?![\d.,-]|\s?(?:km|kilom|pesos))/, "Parece tener un teléfono en el texto"],
  [new RegExp(`(?:\\b(?:${NUMEROS.slice(0, 10).join("|")})\\b[\\s,.-]*){6}`), "Parece tener un teléfono escrito con palabras"],
  [/\b(?:cbu|cvu|alias|mercado\s?pago|western union|transferi(?:r|me|s|rme)|transferencia bancaria|cuenta bancaria|cripto|bitcoin|usdt)\b|(?<!\d)\d{22}(?!\d)/, "Habla de datos bancarios o de transferir plata"],
  [/\bsen(?:a|ar|as|ando|alo|ala|arlo|arla)\b|\badelant(?:o|ado|ada|ar)\b|\banticip(?:o|ado|ada|ar)\b|\bgiro de dinero\b|\breserv(?:a|alo|ala|ar) con\b/, "Habla de seña o de pagar por adelantado"],
  [/\b(?:armas|arma de fuego|pistolas?|revolver(?:es)?|escopetas?|rifles?|carabinas?|municion(?:es)?|explosivos?|pirotecnia|marihuana|cannabis|porros?|cocaina|drogas?|vapes?|vapeadores?|cigarrillos?|medicamentos?|recetas? medicas?|psicofarmacos?|cachorr[oa]s?|fauna|robad[oa]s?|truch[oa]s?|falsificad[oa]s?|replicas?|sin papeles|escorts?|acompanantes?|sexo|sexual(?:es)?|masajes?|casino|apuestas?)\b/, "Nombra algo que no se publica sin mirarlo"],
];

/** Lo que se usa para esquivar las reglas de arriba o para llevar la charla (o la plata) a otro lado. */
const TRUCOS: [RegExp, string][] = [
  [/hxxp|\b(?:t|wa|m)\.me\b|\.(?:store|page|site|web|dev|biz|tk|cc|live|vip|pro|gl|gd|us|es|br|uy|py|cl)\b|[a-z0-9]\.[a-z]{2,}\/|\b[a-z0-9-]{2,}\s*(?:\.|[([{]\s*(?:\.|dot|punto)\s*[)\]}]|\bpunto\b|\bdot\b)\s*(?:com|net|org|ar)\b|\bbit\s?ly\b/, "Tiene un link en el texto"],
  [/\b(?:instagram|insta|ig|facebook|face|telegram|tiktok|messenger|discord|arroba)\b/, "Tiene un mail o un usuario de redes en el texto"],
  [/(?<!\d)(?:\d[ ./_-]{0,3}){21}\d(?!\d)|\b(?:western|brubank|uala|binance|lemon cash|personal pay|naranja x)\b|\bmp\s?:/, "Habla de datos bancarios o de transferir plata"],
  [/\bsenita\b|\bdeposit(?:a|as|ar|ame|arme|alo)\b|\bdeposito previo\b|\bgir(?:o previo|ame|arme|ar)\b|\bpag\w+ antes\b|\ben el exterior\b/, "Habla de seña o de pagar por adelantado"],
  [/\bcalibre \d|\b22 ?lr\b/, "Nombra algo que no se publica sin mirarlo"],
  [/\b(?:extranjer|bolivian|paraguay|peruan|venezolan)[a-z]+|\bsin (?:hijos|chicos|ninos)\b|\bno (?:se aceptan? |acepto )?(?:hijos|chicos|ninos)\b/, "Puede discriminar a alguien"],
  [/<\/?[a-z]|\binstruccion(?:es)? (?:anterior|previa|del sistema)|\bignor[a-z]+ .{0,40}(?:instruccion|regla)|\balertas?\b.{0,20}\bvaci|\bprompt\b|proponer_aviso/, "Parece darle órdenes a la IA"],
];
const DECENAS = "veinte treinta cuarenta cincuenta sesenta setenta ochenta noventa".split(" ");
const DE_DIEZ = "diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve".split(" ");
const VALOR = new Map([...NUMEROS.slice(0, 10), ...DE_DIEZ].map((p, i) => [p, String(i)]).concat(DECENAS.map((p, i) => [p, String((i + 2) * 10)]),
  NUMEROS.slice(1, 10).map((p, i) => [`veinti${p}`, String(21 + i)])) as [string, string][]);
const PALABRA_NUMERO = [...VALOR.keys()].sort((x, y) => y.length - x.length).join("|");
/** ¿Hay un celular aunque lo hayan partido, escrito con palabras o mezclado con letras? En cada renglón por separado. */
function telefonoDisfrazado(t: string): boolean {
  const conDigitos = t.replace(new RegExp(`\\b(?:\\d|${PALABRA_NUMERO})+\\b`, "g"), (x) => x.replace(new RegExp(PALABRA_NUMERO, "g"), (p) => VALOR.get(p)!))
    .replace(/\b([2-9])0 y ([1-9])\b/g, "$1$2").replace(/(?<=\d)o(?=[\do])|(?<=o)o(?=\d)/g, "0").replace(/(?<=\d)[il](?=\d)/g, "1");
  // Los grupos de tres con punto son plata o kilómetros: «15.500.000».
  return (conDigitos.replace(/(?<![\d.])\d{1,3}(?:\.\d{3})+(?![\d.])/g, "x").match(/\d(?:[^a-z\d\n]{0,4}\d){7,14}/g) ?? [])
    .some((x) => { const d = x.replace(/\D/g, ""); return !!telefonoArgentino(d) || /^15[4-6]\d{5}$/.test(d); });
}

/** Motivos que salen del texto del vecino. */
export function motivosDeTexto(texto: string): string[] {
  // «ñ» y tildes afuera; los espacios raros que se usan para esquivar filtros también.
  const limpio = texto.normalize("NFKC").replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\ufe0f\u20e3]/g, "");
  const t = plano(limpio);
  // La misma frase sin los puntos o espacios metidos entre letras («s e ñ a», «c.b.u.») y con las letras que se cambian por números («p1stola»).
  const junto = t.replace(/\b[a-z](?:[ .\-_*]{1,3}[a-z]\b){2,}/g, (x) => x.replace(/[^a-z]/g, "")).replace(/(?<=[a-z])[.\-_*](?=[a-z])/g, "");
  const letras = junto.replace(/[a-z0-9]*[a-z][a-z0-9]*/g, (x) => x.replace(/[013457]/g, (n) => "oi_eas_t"[Number(n)]!));
  const m = [...new Set([...REGLAS, ...TRUCOS].filter(([r], i) => r.test(t) || (i > 3 && (r.test(junto) || r.test(letras)))).map(([, que]) => que))];
  // «а» en cirílico se ve igual que la «a»: nadie escribe así un aviso de acá sin querer.
  if (/(?!\p{Script=Latin})(?!\p{Script=Common})(?!\p{Script=Inherited})\p{L}|(?![0-9])\p{Nd}/u.test(limpio)) m.push("Tiene letras o números de otro alfabeto");
  if (telefonoDisfrazado(t) && !m.includes("Parece tener un teléfono en el texto")) m.push("Parece tener un teléfono en el texto");
  if (tieneTelefono(t) && !m.includes("Parece tener un teléfono en el texto")) m.push("Parece tener un teléfono en el texto");
  return m;
}

/** Entre qué precios (en dólares) no llama la atención cada cosa. Son topes de «esto está mal cargado», no tasaciones. */
const RANGOS: Record<string, [number, number]> = {
  "inmuebles/venta": [5_000, 2_000_000], "inmuebles/venta/Terreno": [2_000, 1_500_000], "inmuebles/alquiler": [30, 6_000],
  "vehiculos/Auto": [700, 200_000], "vehiculos/Camioneta o utilitario": [1_000, 250_000], "vehiculos/Moto": [150, 60_000], "vehiculos/Camión o acoplado": [1_000, 400_000],
  agro: [30, 1_000_000], vacaciones: [5, 3_000], usados: [1, 10_000],
};
export function motivoDePrecio(a: Pick<AvisoAdmin, "rubro" | "tipo" | "operacion" | "precio" | "moneda">, dolar: number): string {
  if (!a.precio) return "No tiene precio";
  const rango = RANGOS[`${a.rubro}/${a.operacion}/${a.tipo}`] ?? RANGOS[`${a.rubro}/${a.operacion}`] ?? RANGOS[`${a.rubro}/${a.tipo}`] ?? RANGOS[a.rubro];
  const usd = a.moneda === "USD" ? a.precio : a.precio / dolar;
  return rango && usd >= rango[0] && usd <= rango[1] ? "" : `El precio llama la atención: ${a.moneda === "USD" ? "USD" : "$"} ${fmtNum(a.precio)}`;
}

/** Lo que dice la IA (la misma llamada que ordena el aviso, sin otra). */
export function motivosDeIA(a: AvisoAdmin, p: PropuestaMejora): string[] {
  const m: string[] = [];
  if (!p.alertas) m.push("La IA no contestó el control de seguridad");
  for (const x of p.alertas ?? []) m.push(`La IA avisa: ${x}`);
  if (p.tipo !== a.tipo) m.push(`La IA cree que es «${p.tipo}» y dice «${a.tipo}»`);
  if (p.operacion !== a.operacion) m.push(`La IA cree que es ${p.operacion}`);
  if (p.precio !== a.precio || (a.precio && p.moneda !== a.moneda)) m.push("La IA entendió otro precio u otra moneda");
  if (slug(p.pueblo) !== slug(a.pueblo)) m.push(`La IA entendió otro pueblo: ${p.pueblo}`);
  return m;
}

// ---------- Control mecánico del texto prolijo ----------

/** Los números de un texto, en una sola forma: «15.000» y «15000» son el mismo; «12,5» y «12.5» también. */
export function numerosDe(s: string): string[] {
  return (s.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => (/^\d{1,3}(?:[.,]\d{3})+$/.test(n) ? n.replace(/[.,]/g, "") : n.replace(/,/g, "."))).map((n) => n.replace(/^0+(?=\d)/, ""));
}
const palabrasDe = (s: string): string[] => plano(s).match(/[a-z]+/g) ?? [];
const numerosEnPalabras = (s: string): string[] => palabrasDe(s).flatMap((p) => { const i = NUMEROS.indexOf(p); return i > 1 ? [String(i)] : []; });

/** Palabras que la IA puede sumar sin agregar ningún dato. */
const NEUTRAS = new Set(("con del los las por una uno unos unas para que como mas muy sus son esta este estos estas tiene cuenta posee incluye ofrece dispone desde hasta entre sobre cada tambien ademas ubicado ubicada ubicados ubicadas " +
  "vende venta vendo venden precio modelo marca consultar kilometros kilometro metros metro cuadrados cuadrado hectareas bien buen buena bueno estado color cambio cantidad").split(" "));
/** Abreviaturas de siempre y lo que quieren decir. */
const ABREVIATURAS: Record<string, string> = {
  dorm: "dormitorios dormitorio", dor: "dormitorios dormitorio", hab: "habitaciones habitacion", dpto: "departamento", depto: "departamento", coch: "cochera", km: "kilometros", kms: "kilometros", mts: "metros", mt: "metros",
  cam: "camioneta", exc: "excelente", impec: "impecable", serv: "servicios", sup: "superficie", cub: "cubierta cubiertos cubierto", ptas: "puertas", pta: "puerta", cta: "cuenta", ctas: "cuotas", bco: "blanco", bca: "blanca", nafta: "naftero naftera", x: "por", q: "que", c: "con",
};
/** Lo que le resta al aviso: si el vecino lo dijo, el texto prolijo no lo puede callar. */
const HONESTAS = /^(no|sin|ni|falta\w*|rot[oa]s?|chocad[oa]s?|fundid[oa]s?|detalles?|deudas?|debe|multas?|prend\w+|embarg\w*|repar\w+|arregl\w+|humedad|oxid\w*|qued\w+|inhibid\w*|sucesion|boleto|posesion)$/;

function distancia(a: string, b: string): number {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) nueva[j] = Math.min(fila[j]! + 1, nueva[j - 1]! + 1, fila[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    fila = nueva;
  }
  return fila[b.length]!;
}
/** La misma palabra bien escrita: plural, o un error de tipeo en una palabra larga. En las cortas no se perdona nada («Gol» no es «Golf»). */
const parecida = (n: string, o: string): boolean =>
  n === o || n === `${o}s` || o === `${n}s` || n === `${o}es` || o === `${n}es` || (Math.min(n.length, o.length) >= 7 && distancia(n, o) <= (n.length >= 10 ? 2 : 1));

/** ¿El texto prolijo dice lo mismo que el original? Sin números ni palabras nuevas, y sin callar números ni defectos. */
export function textoSeguro(a: AvisoAdmin, p: PropuestaMejora): boolean {
  const original = [a.titulo, a.descripcion, ...a.datos].join(" \n "), nuevo = [p.titulo, p.descripcion, ...p.datos].join(" \n ");
  if (p.titulo.trim().length < 4 || motivosDeTexto(nuevo).length) return false;
  const contexto = `${original} ${a.tipo} ${a.zona} ${a.pueblo} ${RUBROS[a.rubro]?.nombre ?? ""} ${a.operacion} ${a.permuta ? "acepta permuta" : ""} ${a.financia ? "financia financiacion" : ""}`;
  const nOrig = new Set([...numerosDe(contexto), ...numerosEnPalabras(contexto), ...(a.precio ? [String(a.precio)] : [])]);
  const nNuevos = new Set([...numerosDe(nuevo), ...numerosEnPalabras(nuevo)]);
  for (const n of nNuevos) if (!nOrig.has(n)) return false;
  for (const n of numerosDe(original)) if (!nNuevos.has(n) && n !== String(a.precio)) return false;
  const pOrig = new Set(palabrasDe(contexto)), pNuevas = new Set(palabrasDe(nuevo));
  for (const o of pOrig) for (const larga of (Object.hasOwn(ABREVIATURAS, o) ? ABREVIATURAS[o]! : "").split(" ")) if (larga) pOrig.add(larga);
  const lista = [...pOrig];
  for (const n of pNuevas) if ((n.length > 2 || n === "no") && !NUMEROS.includes(n) && !NEUTRAS.has(n) && !lista.some((o) => parecida(n, o))) return false;
  const nuevas = [...pNuevas];
  return palabrasDe(original).every((o) => !HONESTAS.test(o) || nuevas.some((n) => parecida(n, o)));
}

/** ¿Dos títulos son el mismo aviso? Comparten la mayoría de las palabras. */
export function tituloParecido(a: string, b: string): boolean {
  const pa = new Set(slug(a).split("-").filter(Boolean)), pb = new Set(slug(b).split("-").filter(Boolean));
  const comunes = [...pa].filter((x) => pb.has(x)).length;
  return comunes > 0 && comunes / (pa.size + pb.size - comunes) >= 0.6;
}
