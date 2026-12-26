// Guías cortas (/guias/…): qué mirar y qué dice la norma antes de comprar, transferir o alquilar. Las dibuja server/guias.ts.
// Regla de la casa: cada dato legal, trámite o costo lleva [n], el número de su fuente oficial. Lo que no está en una fuente oficial,
// no va. Los montos no se escriben: se dice dónde mirarlos. Al volver a revisar una guía, cambiá `revisada`.
// En los textos: **negrita**, [n] = fuente n (desde 1) y [texto](dirección).

export interface Fuente { nombre: string; url: string; /** Qué se tomó de ahí */ que: string }
export interface Seccion { titulo: string; parrafos?: string[]; items?: string[]; /** Los items van numerados: son pasos */ pasos?: boolean }
export interface Lista { titulo: string; /** Cómo arranca el mensaje de WhatsApp */ mensaje: string; grupos: { nombre: string; items: string[] }[] }
export interface Guia {
  ruta: string;
  titulo: string;
  /** Título del resultado de Google (hasta 60 letras) y su texto (hasta 158) */
  seo: string;
  desc: string;
  /** Una línea para el índice */
  corta: string;
  /** AAAA-MM-DD: último día en que se controlaron las fuentes */
  revisada: string;
  /** Lo más importante, para quien lee solo esto */
  clave: string;
  secciones: Seccion[];
  lista?: Lista;
  fuentes: Fuente[];
  /** Categorías (shared/categorias.ts) de los avisos del pie */
  categorias: string[];
  /** Pedidos de «Se busca» que van con la guía */
  pedidos: RegExp;
  /** El botón para quien tiene algo que publicar */
  publicar: { pregunta: string; rubro: "vehiculos" | "inmuebles" };
  siguientes: string[];
}

const TRANSFERENCIA = { nombre: "Transferencia de auto, moto o maquinaria · argentina.gob.ar", url: "https://www.argentina.gob.ar/servicio/hacer-la-transferencia-de-dominio-de-un-auto-moto-o-maquinaria" };
const REGIMEN = { nombre: "Régimen Jurídico del Automotor (Decreto-Ley 6582/58, texto actualizado)", url: "https://www.argentina.gob.ar/normativa/nacional/decreto_ley-6582-1958-38822/actualizacion" };
const INFORME = { nombre: "Informe de dominio del automotor · argentina.gob.ar", url: "https://www.argentina.gob.ar/servicio/solicitar-un-informe-de-dominio-del-automotor" };
const DENUNCIA = { nombre: "Denuncia de venta de un automotor · argentina.gob.ar", url: "https://www.argentina.gob.ar/servicio/denunciar-la-venta-de-un-automotor" };
const PATENTE = { nombre: "Deuda de patente · Provincia de Santa Fe (API)", url: "https://www.santafe.gov.ar/e-pt-liq-deuda/" };
const MULTAS = { nombre: "Consulta de infracciones · Provincia de Santa Fe", url: "https://www.santafe.gob.ar/index.php/tramites/modul1/index?m=descripcion&id=226706" };
const CODIGO = { nombre: "Código Civil y Comercial (texto actualizado) · InfoLEG", url: "https://servicios.infoleg.gob.ar/infolegInternet/anexos/235000-239999/235975/texact.htm" };
const LEY_SIMPLE = { nombre: "Ley simple: Alquileres · Ministerio de Justicia (actualizada el 17/12/2026)", url: "https://www.argentina.gob.ar/justicia/derechofacil/leysimple/alquileres" };

/** false = no se ofrecen a Google ni van al sitemap: faltan controlar datos legales y Felipe tiene que leerlas (26/12/2026). */
export const GUIAS_PUBLICAS: boolean = false;

export const GUIAS: readonly Guia[] = [
  {
    ruta: "transferir-auto-usado-santa-fe",
    titulo: "Cómo transferir un auto usado en Santa Fe",
    seo: "Transferir un auto usado en Santa Fe: pasos y papeles",
    desc: "Los pasos para transferir un auto o una moto en Santa Fe: informe de dominio, verificación, formulario 08, Registro y patente. Con las fuentes oficiales.",
    corta: "Los pasos, los papeles de cada uno y dónde se mira cuánto sale.",
    revisada: "2026-12-24",
    clave: "Para transferir un auto usado en Santa Fe se pide el **informe de dominio**, se hace la **verificación física** si corresponde, se completa el **formulario 08** y van comprador y vendedor al **Registro Automotor** [1]. Desde el 4 de enero de 2027 está anunciado que también se pueda por internet [10]. Después se cambia la patente en la comuna o municipalidad [7]. El auto es tuyo cuando la transferencia queda inscripta [2]: las llaves y un 08 firmado no alcanzan.",
    secciones: [
      { titulo: "Por internet, desde enero de 2027", parrafos: [
        "El Gobierno anunció en diciembre de 2026 que, desde el 4 de enero de 2027, los autos y motos usados también se van a poder transferir sin ir al Registro, con **RUNA Ciudadano** [10]. Los requisitos no son los mismos: antes de empezar, mirá en la [página oficial](https://www.dnrpa.gov.ar/portal_dnrpa/runa/RUNA_Ciudadano.php) qué piden, cuánto sale y qué pasa con la verificación física. Lo que sigue es el trámite en el Registro.",
      ] },
      { titulo: "Los pasos en el Registro", pasos: true, items: [
        "**Pedí el informe de dominio.** Muestra embargos, prendas, denuncia de robo y si el titular está inhibido. Se pide y se paga por internet y te llega por correo [3].",
        "**Mirá la patente y las multas.** Con el número de chapa podés ver la deuda de [patente en Santa Fe](https://www.santafe.gov.ar/e-pt-liq-deuda/) [5] y las infracciones [en rutas de la provincia](https://www.santafe.gov.ar/juzgadovirtual/consultaInfraccion.do?method=BusquedaVehiculo) [6]. Por las multas de cada ciudad, preguntá en su municipalidad.",
        "**Hacé la verificación física**, si corresponde. En una planta habilitada comparan los números de motor y chasis con los papeles. Es obligatoria, entre otros casos, para los autos inscriptos desde 2001, para las motos inscriptas desde 2004, cuando falta el título y cuando el trámite se presenta en el Registro del comprador [1]. No es la revisión técnica.",
        "**Empezá el formulario 08.** Se puede cargar por internet o hacerlo en el Registro [1].",
        "**Vayan al Registro** quien vende y quien compra, con los papeles de abajo. Puede ser donde el auto está radicado o el que le toca al domicilio del comprador [1].",
        "**Hacé el cambio en la patente.** El formulario 1057 web es gratis y se hace con CUIT y clave fiscal. Lo interviene el Registro y después se presenta en tu comuna o municipalidad [7].",
      ] },
      { titulo: "Qué lleva cada uno", items: [
        "**Quien vende:** documento, título del auto (o la constancia de asignación de título) y todas las cédulas [1].",
        "**Quien compra:** documento y CUIT, CUIL o CDI [1].",
        "**Si el auto es ganancial**, hace falta también el documento del cónyuge [1], que tiene que dar su asentimiento para vender [8].",
        "**Si tiene prenda**, la constancia de que se le avisó al acreedor [1].",
        "**El CETA ya no se pide:** se eliminó en 2024 [9].",
      ] },
      { titulo: "Cuánto sale", parrafos: [
        "Se paga un porcentaje del valor del auto y, aparte, la certificación de firmas, el título, la cédula, las altas y bajas de patente, los formularios y los sellos de la provincia [1]. Los montos cambian seguido: miralos en el [estimador oficial](https://www2.jus.gov.ar/site/#!/estimador) o preguntá en el Registro antes de ir.",
        "Quién paga qué lo arreglan ustedes. Háblenlo antes de cerrar el precio.",
      ] },
      { titulo: "Los plazos", parrafos: [
        "Quien compra tiene **10 días** desde la venta para pedir la inscripción [2]. Si no lo hace, quien vendió puede quitarle la autorización para circular [2].",
      ] },
      { titulo: "Si sos quien vende", parrafos: [
        "Hasta que se inscriba la transferencia, seguís respondiendo por los daños que cause el auto [2]. Si lo entregás sin ir juntos al Registro, hacé la **denuncia de venta**: te cubre desde ese momento, y las patentes y multas que vengan después pasan a ser de quien compró [2]. Puede hacerse por internet [4]. Vas a necesitar la chapa, el nombre y el DNI del comprador y la fecha y el lugar en que lo entregaste [4].",
      ] },
    ],
    fuentes: [
      { ...TRANSFERENCIA, que: "Pasos, papeles, verificación y qué se paga (página modificada el 30/9/2026)" },
      { ...REGIMEN, que: "Arts. 1, 15 y 27: cuándo vale la transferencia, plazo y responsabilidad de quien vende" },
      { ...INFORME, que: "Qué muestra el informe y cómo se pide" },
      { ...DENUNCIA, que: "Datos que piden y cómo se hace" },
      { ...PATENTE, que: "Consulta de deuda con el número de chapa" },
      { ...MULTAS, que: "Infracciones en rutas nacionales y provinciales dentro de Santa Fe" },
      { nombre: "Trámites de vehículos, formulario 1057 web · Provincia de Santa Fe", url: "https://www.santafe.gob.ar/gestionesciudadanas/tramite/6909e67ce686c010ec01c25d", que: "Formulario de patente para transferir dentro de la provincia" },
      { ...CODIGO, que: "Art. 470: asentimiento del cónyuge para vender un bien ganancial registrable" },
      { nombre: "Derogación del CETA (Resolución General 5505/2024) · argentina.gob.ar", url: "https://www.argentina.gob.ar/noticias/derogacion-del-ceta", que: "El certificado ya no existe" },
      { nombre: "RUNA Ciudadano · Registro Automotor (DNRPA)", url: "https://www.dnrpa.gov.ar/portal_dnrpa/runa/RUNA_Ciudadano.php", que: "Página oficial del sistema para transferir por internet" },
    ],
    categorias: ["autos-usados", "camionetas-usadas", "motos-usadas"], pedidos: /auto|camioneta|moto|utilitario/i,
    publicar: { pregunta: "¿Vendés tu auto o tu moto?", rubro: "vehiculos" },
    siguientes: ["comprar-auto-o-moto-usada"],
  },
  {
    ruta: "comprar-auto-o-moto-usada",
    titulo: "Comprar un auto o una moto usada: qué pedir antes de pagar",
    seo: "Qué papeles pedir al comprar un auto o una moto usada",
    desc: "Lista para tildar antes de señar un auto o una moto: papeles, informe de dominio, números de motor y chasis, deudas y prueba de manejo.",
    corta: "La lista para llevar en el celular cuando vas a ver uno.",
    revisada: "2026-12-24",
    clave: "Tres cosas antes de dejar plata: que **venda el titular o alguien autorizado por él** (una agencia, por ejemplo), que el **informe de dominio** no tenga nada raro y que los **números de motor y chasis** sean los de los papeles. Si una falla, frená.",
    lista: { titulo: "Lista para tildar", mensaje: "Antes de comprar un auto o una moto usada", grupos: [
      { nombre: "Antes de ir", items: ["Pedir el número de chapa y el informe de dominio", "Ver si debe patente", "Ver si tiene multas"] },
      { nombre: "Los papeles", items: ["El título está a nombre de quien vende, o tiene un poder del titular", "El DNI del titular coincide con el título", "Está la cédula", "Si es ganancial, el cónyuge está de acuerdo", "Los números de motor y chasis (o cuadro) coinciden con los papeles"] },
      { nombre: "El vehículo", items: ["Lo vi de día y sin lluvia", "Lo arranqué en frío", "Lo probé en la calle: frenos, caja, dirección", "Pasó por un mecánico de mi confianza"] },
      { nombre: "Al cerrar", items: ["Acordamos quién paga la transferencia", "La seña quedó por escrito", "Pago el total recién al hacer la transferencia"] },
    ] },
    secciones: [
      { titulo: "Qué dice cada papel", items: [
        "**Informe de dominio:** embargos, prendas, denuncia de robo e inhibiciones de quien figura como titular, además de los números de motor y chasis [1]. Sirve para autos y motos.",
        "**Título:** puede ser en papel o digital [2]. Prueba quién era el dueño el día en que se emitió [2]; por eso no reemplaza al informe.",
        "**Cédula:** la verde no vence [3].",
        "**Deuda de patente:** no sale en esa lista. Consultala aparte con la chapa, en la [página de la provincia](https://www.santafe.gov.ar/e-pt-liq-deuda/) [4]. Las infracciones en rutas de Santa Fe se ven [acá](https://www.santafe.gov.ar/juzgadovirtual/consultaInfraccion.do?method=BusquedaVehiculo) [5].",
      ] },
      { titulo: "Si te ofrecen solo un 08 firmado", parrafos: [
        "La transferencia vale desde que se inscribe en el Registro [2]. Hasta entonces, el dueño es quien figura ahí, aunque vos tengas el auto y los papeles en la mano. Si quien vende no es el titular, que venga el titular o alguien con un poder.",
      ] },
      { titulo: "La seña no es para arrepentirse", parrafos: [
        "Mucha gente cree que perdiendo la seña se puede echar atrás. Si no lo aclararon, la ley entiende lo contrario: **la seña confirma la compra** [6]. Si quieren poder arrepentirse, escríbanlo. En ese caso, quien la dio la pierde y quien la recibió devuelve el doble [6].",
      ] },
      { titulo: "Si después aparece una falla escondida", parrafos: [
        "Un defecto grave que no se podía ver se puede reclamar. Avisale a quien te vendió dentro de los 60 días de haberlo notado; la garantía dura 6 meses desde que recibiste el vehículo, salvo que hayan pactado más [6]. Leé lo que firmás: la ley permite acordar que quien vende no responda por esas fallas, con excepciones [6]. No cubre lo que se podía descubrir con una revisión razonable [6]: otra razón para llevarlo al mecánico antes.",
      ] },
      { titulo: "Si es una moto", parrafos: [
        "El trámite y el informe son los mismos. Compará el número del cuadro y el del motor con la cédula. Para motos inscriptas desde 2004, la verificación física es obligatoria al transferir [7].",
      ] },
    ],
    fuentes: [
      { ...INFORME, que: "Qué muestra el informe y para qué vehículos se pide" },
      { ...REGIMEN, que: "Arts. 1, 6 y 14: título digital o físico y desde cuándo vale la transferencia" },
      { nombre: "La cédula azul ya no es exigible (Disposición 29/2024) · argentina.gob.ar", url: "https://www.argentina.gob.ar/noticias/la-cedula-azul-ya-no-es-documento-exigible-para-la-circulacion-de-vehiculos-en-el-pais", que: "La cédula verde no tiene vencimiento" },
      { ...PATENTE, que: "Consulta de deuda con el número de chapa" },
      { ...MULTAS, que: "Infracciones en rutas nacionales y provinciales dentro de Santa Fe" },
      { ...CODIGO, que: "Arts. 1036 a 1038 y 1051 a 1055 (defectos ocultos) y 1059 (seña)" },
      { ...TRANSFERENCIA, que: "Cuándo es obligatoria la verificación física" },
    ],
    categorias: ["autos-usados", "motos-usadas", "camionetas-usadas"], pedidos: /auto|camioneta|moto|utilitario/i,
    publicar: { pregunta: "¿Vendés tu auto o tu moto?", rubro: "vehiculos" },
    siguientes: ["transferir-auto-usado-santa-fe"],
  },
  {
    ruta: "alquilar-una-casa",
    titulo: "Alquilar una casa hoy: qué dice la ley y qué se arregla",
    seo: "Alquilar una casa hoy: qué dice la ley y qué se pacta",
    desc: "Plazo, ajuste, depósito, garantía, arreglos, irse antes y falta de pago: las reglas de alquiler vigentes en Argentina, con su artículo y su fuente.",
    corta: "Plazo, ajuste, garantía, arreglos y qué pasa si te vas antes.",
    revisada: "2026-12-24",
    clave: "Hoy **casi todo se arregla entre las dos partes**: cuánto dura, en qué moneda, cada cuánto sube y cuánto es el depósito [1]. Si el contrato no dice el plazo, son 2 años. El inquilino puede irse antes pagando el 10 % de lo que falta [1]. Lo que no quede escrito es lo que después trae problemas.",
    secciones: [
      { titulo: "Lo que arreglan ustedes", items: [
        "**Cuánto dura.** Lo que acuerden, con un máximo de 20 años para vivienda. Si el contrato no lo dice, son 2 años [1].",
        "**La moneda.** Pesos o moneda extranjera. Se paga en la que hayan puesto [1].",
        "**El ajuste.** Cualquier índice, público o privado [1], en la misma moneda del alquiler [2]. Los dos más nombrados son el IPC, que publica el [INDEC](https://www.indec.gob.ar/), y el ICL, que publica el [Banco Central](https://www.bcra.gob.ar/). Anoten cuál, cada cuántos meses y desde qué mes se cuenta.",
        "**El depósito.** El monto, la moneda y cómo se devuelve son libres [1]. Pidan que diga en cuántos días se devuelve y con qué valor.",
        "**La garantía.** Propietaria, recibo de sueldo, seguro de caución: lo que acepte quien alquila. Preguntalo en el primer mensaje.",
        "**Cada cuánto se paga.** No puede ser por períodos de menos de un mes [1].",
      ] },
      { titulo: "Lo que la ley ya dice", items: [
        "**Va por escrito.** También las prórrogas y los cambios [2].",
        "**Arreglos.** Los que no son culpa del inquilino le tocan al dueño. Si es urgente y no responde en 24 horas, el inquilino puede arreglarlo y cobrárselo. Si no es urgente, primero tiene que intimarlo y darle al menos 10 días corridos [1].",
        "**Irse antes.** El inquilino puede irse cuando quiera pagando el 10 % de los alquileres que faltan [1].",
        "**El garante** queda libre cuando vence el contrato, salvo por lo que se deba si la casa no se devuelve a tiempo. Para una renovación tiene que firmar de nuevo [2].",
        "**Si vence y nadie dice nada**, el alquiler sigue en los mismos términos hasta que una de las partes avise de manera fehaciente que se termina [2].",
        "**Al irse**, la casa se devuelve como se recibió, salvo el desgaste normal [2]. Fotos el día que entrás y el día que te vas evitan la discusión.",
      ] },
      { titulo: "Si se deja de pagar", parrafos: [
        "Rige la Ley 27.831, de diciembre de 2026. Antes de iniciar un desalojo por falta de pago de una vivienda, el dueño tiene que **intimar al inquilino de manera fehaciente** y darle un plazo para pagar [2]. La ley es nueva: cualquiera de los dos, antes de moverse, confirme el plazo con un abogado. El dueño no puede negarse a recibir las llaves [1].",
      ] },
      { titulo: "Impuestos y registro", items: [
        "**Sellos en Santa Fe:** los contratos de vivienda única y permanente firmados desde el 1/1/2026 figuran con exención total [3]. Confirmá en API cómo se presenta el tuyo.",
        "**ARCA:** registrar el contrato ya no es obligatorio. Se hace para acceder a beneficios impositivos [4].",
      ] },
    ],
    fuentes: [
      { ...LEY_SIMPLE, que: "Plazo, moneda, ajuste, depósito, arreglos, rescisión y llaves" },
      { ...CODIGO, que: "Arts. 1188, 1210, 1218, 1222 (Ley 27.831) y 1225. Los arts. 1196, 1198, 1199 y 1221 son los que cambió el Decreto 70/2023" },
      { nombre: "Preguntas frecuentes de Sellos · Provincia de Santa Fe (API)", url: "https://www.santafe.gov.ar/index.php/web/content/view/full/224942/(subtema)/207002", que: "Exención para vivienda única y permanente (art. 236, inciso 53, del Código Fiscal)" },
      { nombre: "Fin del registro obligatorio de alquileres (Resolución General 5545/2024) · argentina.gob.ar", url: "https://www.argentina.gob.ar/noticias/se-elimino-la-obligacion-de-registrar-los-contratos-de-alquiler", que: "Registrar el contrato dejó de ser obligatorio" },
    ],
    categorias: ["alquileres"], pedidos: /alquil/i,
    publicar: { pregunta: "¿Tenés algo para alquilar?", rubro: "inmuebles" },
    siguientes: ["antes-de-alquilar"],
  },
  {
    ruta: "antes-de-alquilar",
    titulo: "Antes de alquilar: qué mirar y qué preguntar",
    seo: "Antes de alquilar una casa: lista de qué mirar y preguntar",
    desc: "Lista para tildar cuando vas a ver una casa o un departamento: qué probar, qué preguntar, qué tiene que decir el contrato y qué pedir al pagar.",
    corta: "La lista para llevar a la visita y mandar por WhatsApp.",
    revisada: "2026-12-24",
    clave: "**No pagues nada antes de entrar a verla** y de saber quién la alquila. Llevá esta lista en el celular: tildá lo que ya está y mandá por WhatsApp lo que falta.",
    lista: { titulo: "Lista para tildar", mensaje: "Antes de alquilar", grupos: [
      { nombre: "Preguntar", items: ["Precio, y si hay expensas", "Cada cuánto sube y con qué índice", "Cuánto dura el contrato", "Qué garantía aceptan", "Cuánto hay que juntar para entrar", "Qué servicios e impuestos pago aparte", "Si aceptan mascotas", "Desde cuándo está libre"] },
      { nombre: "Mirar en la visita", items: ["Canillas, ducha y presión de agua", "Desagües e inodoro", "Agua caliente y estufas", "Luces, enchufes y térmica", "Humedad en techos y paredes", "Puertas, ventanas y cerraduras", "Señal de celular e internet"] },
      { nombre: "Antes de firmar", items: ["Vi algo que muestra que puede alquilarla", "El contrato tiene todo lo hablado", "Saqué fotos de cada ambiente", "Anotamos los medidores", "Tengo recibo de lo que pagué"] },
    ] },
    secciones: [
      { titulo: "Quién te la alquila", parrafos: [
        "Pedí el documento y algo que relacione a esa persona con la casa: la escritura, un poder o la autorización del dueño. Una boleta de impuestos ayuda, pero no prueba quién es el dueño. Si te apuran para señar porque «hay otro interesado» y todavía no entraste, esperá.",
      ] },
      { titulo: "Lo que conviene dejar escrito", items: [
        "Fecha de inicio y de fin, precio, índice y meses de ajuste. Si falta la duración, la ley entiende 2 años [1].",
        "Depósito: cuánto es, en qué moneda, cuándo se devuelve y con qué valor. La ley lo deja librado al acuerdo [1].",
        "Quién paga cada servicio, la tasa comunal y las expensas.",
        "Cómo avisarse por un arreglo. Conviene poner un domicilio y un correo: los plazos corren desde que el dueño recibe el aviso [2].",
        "Un detalle del estado de la casa, con fotos. Al final hay que devolverla como estaba, salvo el desgaste normal [2].",
      ] },
      { titulo: "Al pagar", parrafos: [
        "Pedí recibo por todo: seña, depósito y cada mes. Si transferís, que la cuenta sea de quien firma el contrato o que el contrato diga a qué cuenta se paga.",
      ] },
    ],
    fuentes: [
      { ...LEY_SIMPLE, que: "Qué pasa si falta el plazo y libertad para pactar el depósito" },
      { ...CODIGO, que: "Arts. 1201 (arreglos y avisos) y 1210 (devolución de la casa)" },
    ],
    categorias: ["alquileres"], pedidos: /alquil/i,
    publicar: { pregunta: "¿Tenés algo para alquilar?", rubro: "inmuebles" },
    siguientes: ["alquilar-una-casa"],
  },
];

export const guiaDe = (ruta: string): Guia | undefined => GUIAS.find((g) => g.ruta === ruta);
