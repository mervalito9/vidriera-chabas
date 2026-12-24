// Palabras que entiende el buscador (ver entender.ts). Para sumar un modelo o un pueblo, alcanza con agregarlo acá.
import { DESTINOS, PUEBLOS } from "./config.ts";
import { slug } from "./texto.ts";

export type Segmento = "auto" | "suv" | "pickup" | "utilitario" | "moto" | "camion";

/** Marcas con sus modelos más comunes en la zona, sin tildes ni guiones ("t cross" → tcross). */
const MARCAS_Y_MODELOS: Record<string, Partial<Record<Segmento, string>>> = {
  volkswagen: { auto: "gol voyage vento bora polo golf fox suran up passat virtus scirocco beetle crossfox senda gacel", pickup: "amarok saveiro", suv: "nivus taos tcross tiguan", utilitario: "caddy transporter kombi" },
  ford: { auto: "fiesta focus ka mondeo escort falcon taunus", pickup: "ranger maverick f100 f150 f250 courier", suv: "ecosport territory kuga bronco", utilitario: "transit" },
  chevrolet: { auto: "corsa classic onix prisma cruze agile aveo sonic celta astra vectra spark cobalt", pickup: "s10 montana silverado", suv: "tracker spin captiva equinox trailblazer meriva zafira" },
  fiat: { auto: "palio siena punto uno cronos argo mobi duna linea bravo idea", pickup: "strada toro titano", suv: "pulse fastback", utilitario: "fiorino ducato qubo doblo" },
  renault: { auto: "clio sandero logan megane fluence kwid symbol laguna twingo r9 r11 r12 r19 scenic", pickup: "oroch alaskan", suv: "duster captur stepway kardian koleos", utilitario: "kangoo master trafic" },
  peugeot: { auto: "106 205 206 207 208 306 307 308 405 406 408 504 505", suv: "3008 5008", utilitario: "partner expert boxer" },
  citroen: { auto: "c3 c4 c5 ds3 xsara basalt", suv: "aircross cactus", utilitario: "berlingo jumper jumpy" },
  toyota: { auto: "corolla etios yaris camry prius", pickup: "hilux", suv: "sw4 rav4" },
  honda: { auto: "civic city fit accord", suv: "hrv crv wrv", moto: "wave tornado xr titan cg cb twister navi biz transalp xre" },
  nissan: { auto: "versa tiida sentra march note", pickup: "frontier np300", suv: "kicks murano xtrail" },
  jeep: { suv: "renegade compass cherokee wrangler commander patriot" },
  ram: { pickup: "rampage" }, dodge: { suv: "journey" },
  hyundai: { auto: "i10 i20 i30 accent elantra veloster", suv: "tucson creta" }, kia: { auto: "rio cerato picanto", suv: "sportage sorento seltos" },
  suzuki: { auto: "swift fun baleno", suv: "vitara jimny", moto: "gn gixxer ax100 burgman" }, chery: { auto: "qq arrizo", suv: "tiggo" },
  mercedes: { utilitario: "sprinter vito" }, audi: { auto: "a1 a3 a4 a5", suv: "q2 q3 q5" }, mitsubishi: { pickup: "l200", suv: "outlander montero" }, bmw: {}, volvo: {}, subaru: {},
  iveco: { camion: "tector daily stralis" }, scania: {},
  yamaha: { moto: "ybr fz crypton xtz virago nmax" }, bajaj: { moto: "rouser dominar discover pulsar" }, benelli: { moto: "trk tnt imperiale leoncino" }, gilera: { moto: "smash sahel" },
  motomel: { moto: "blitz skua" }, zanella: { moto: "zb sapucai ceccato styler due" }, corven: { moto: "energy hunter triax mirage" }, guerrero: { moto: "trip gxl" }, keller: { moto: "" },
  kawasaki: { moto: "ninja klr versys" }, ktm: { moto: "duke" }, mondial: { moto: "" }, hero: { moto: "hunk ignitor" }, kymco: { moto: "" }, harley: { moto: "" },
};
export const MARCAS: ReadonlySet<string> = new Set(Object.keys(MARCAS_Y_MODELOS));
export const MODELOS: ReadonlyMap<string, { marca: string; segmento: Segmento }> = new Map(
  Object.entries(MARCAS_Y_MODELOS).flatMap(([marca, s]) => Object.entries(s).flatMap(([segmento, l]) => l.split(" ").filter(Boolean).map((m) => [m, { marca, segmento: segmento as Segmento }] as const))));
/** Marcas que solo hacen motos. */
export const MARCAS_DE_MOTO: ReadonlySet<string> = new Set("yamaha bajaj benelli gilera motomel zanella corven guerrero keller kawasaki ktm mondial hero kymco harley".split(" "));
/** Modelos que también son palabras comunes: valen con la marca u otra palabra de vehículos al lado, o solos en el buscador. */
export const AMBIGUOS: ReadonlySet<string> = new Set("uno punto idea linea city due trip note march energy expert boxer master bravo rio classic up fun cb gn fit".split(" "));
export const ALIAS: Readonly<Record<string, string>> = { vw: "volkswagen", volks: "volkswagen", volskwagen: "volkswagen", wolsvagen: "volkswagen", wolkswagen: "volkswagen", chevro: "chevrolet", chevy: "chevrolet", reno: "renault", renol: "renault", pegot: "peugeot", peyot: "peugeot", merce: "mercedes", gileras: "gilera", chavas: "chabas", hailux: "hilux", jailux: "hilux", yilera: "gilera" };
const LINDOS: Record<string, string> = { tcross: "T-Cross", ecosport: "EcoSport", hrv: "HR-V", crv: "CR-V", wrv: "WR-V", xtrail: "X-Trail", bmw: "BMW", ktm: "KTM", citroen: "Citroën", ram: "RAM" };
const COMO_NOMBRE = new Set("gol fox uno fit fun rio kia due".split(" "));
/** "hilux" → "Hilux", "c3" → "C3". */
export const nombrar = (p: string): string => LINDOS[p] ?? (p.length <= 3 && !COMO_NOMBRE.has(p) || /\d/.test(p) ? p.toUpperCase() : p[0]!.toUpperCase() + p.slice(1));

/** Pueblos y ciudades cercanas que no están en el filtro: se entienden igual, para no confundirlos con un error de tipeo. */
export const OTROS_PUEBLOS: readonly string[] = ["Arequito", "Bigand", "Los Molinos", "Sanabria", "Fuentes", "Pujato", "Zavalla", "Arteaga", "San José de la Esquina", "Los Quirquinchos", "Berabevú", "Chañar Ladeado", "Cañada del Ucle", "Bombal", "Alcorta", "Máximo Paz", "Villa Eloísa", "Cañada de Gómez", "Venado Tuerto", "Melincué", "Miguel Torres", "Coronel Arnold", "Rosario", "Colón", "Merlo"];
export const LUGARES: ReadonlyMap<string, string> = new Map([...PUEBLOS, ...OTROS_PUEBLOS].map((p) => [slug(p).replace(/-/g, " "), p]));
/** Destinos de vacaciones: nombrarlos ya dice qué se busca. "gesell" alcanza para Villa Gesell. */
const CORTOS: Record<string, string> = { gesell: "Villa Gesell", "carlos paz": "Villa Carlos Paz", mardel: "Mar del Plata", calamuchita: "Santa Rosa de Calamuchita", "general belgrano": "Villa General Belgrano" };
export const LUGARES_VACACIONES: ReadonlyMap<string, string> = new Map([
  ...DESTINOS.filter((d) => !OTROS_PUEBLOS.includes(d)).map((d) => [slug(d).replace(/-/g, " "), d] as const), ...Object.entries(CORTOS)]);

/** Palabras que no filtran nada. */
export const VACIAS: ReadonlySet<string> = new Set(("en de del la el lo los las un una unos unas y e con para por a al que se me mi su busco buscando busca buscar quiero necesito hay tenes tienen algun alguna algo si no hola buenas o " +
  "lindo linda lindos lindas bueno buena buenos buenas buen gran grande grandes chico chica chicos chicas muy bien usado usada usados usadas estado oferta ofertas urgente disponible disponibles zona cerca cercano pueblo ciudad familiar familia aviso avisos precio precios valor papeles dia " +
  "km kms kilometros pocos poco poca modelo ano anos tipo marca hasta desde entre menos mas maximo max minimo tope sea tenga").split(" "));

/** Cosas que se buscan en un sitio de avisos y no son errores de tipeo de otra ("cama" no es "casa"). */
export const COMUNES: ReadonlySet<string> = new Set(("cama camas mesa mesas silla sillas caja cajas bici bicis bicicleta bicicletas heladera cocina lavarropas freezer tele televisor celular notebook ropa perro gato campo campos lancha canoa cubierta cubiertas llanta llantas rueda ruedas motor motores " +
  "repuesto repuestos trabajo empleo sillon placard colchon juguetes cuna cochecito parlante guitarra pala palas arado rastra disco rolo cerco obra ladrillos chapa chapas chapas puerta puertas ventana carro casilla container cabina parque arboles frutales pasillo planta alta baja gas luz agua cloacas asfalto ruta norte sur este oeste barrio plaza escuela titular titulo").split(" "));
