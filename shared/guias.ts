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
  publicar: { pregunta: string; /** "" = de cualquier cosa: la lee quien vende */ rubro: "vehiculos" | "inmuebles" | "" };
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

export const GUIAS: readonly Guia[] = [
  {
    ruta: "transferir-auto-usado-santa-fe",
    titulo: "Cómo transferir un auto usado en Santa Fe",
    seo: "Transferir un auto usado en Santa Fe: pasos y papeles",
    desc: "Los pasos para transferir un auto o una moto en Santa Fe: informe de dominio, verificación, formulario 08, Registro y patente. Con las fuentes oficiales.",
    corta: "Los pasos, los papeles de cada uno y dónde se mira cuánto sale.",
    revisada: "2026-12-24",
    clave: "El auto pasa a ser tuyo cuando el Registro Automotor **inscribe la transferencia** [2]. Tener las llaves y un 08 firmado no alcanza. Lo más tranquilo es ir los dos juntos al Registro y dejar el pago para ese momento.",
    secciones: [
      { titulo: "Los pasos", pasos: true, items: [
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
        "Quien compra tiene **10 días hábiles** desde la venta para pedir la inscripción [2]. Si no lo hace, quien vendió puede quitarle la autorización para circular [2].",
      ] },
      { titulo: "Si sos quien vende", parrafos: [
        "Hasta que se inscriba la transferencia, seguís respondiendo por los daños que cause el auto [2]. Si lo entregás sin ir juntos al Registro, hacé la **denuncia de venta**: te cubre desde ese momento, y las patentes y multas que vengan después pasan a ser de quien compró [2]. Puede hacerse por internet [4]. Vas a necesitar la chapa, el nombre y el DNI del comprador y la fecha y el lugar en que lo entregaste [4].",
      ] },
    ],
    fuentes: [
      { ...TRANSFERENCIA, que: "Pasos, papeles, verificación y qué se paga (página modificada el 30/9/2026)" },
      { ...REGIMEN, que: "Arts. 1, 15, 27 y 35: cuándo vale la transferencia, plazo y responsabilidad de quien vende" },
      { ...INFORME, que: "Qué muestra el informe y cómo se pide" },
      { ...DENUNCIA, que: "Datos que piden y cómo se hace" },
      { ...PATENTE, que: "Consulta de deuda con el número de chapa" },
      { ...MULTAS, que: "Infracciones en rutas nacionales y provinciales dentro de Santa Fe" },
      { nombre: "Trámites de vehículos, formulario 1057 web · Provincia de Santa Fe", url: "https://www.santafe.gob.ar/gestionesciudadanas/tramite/6909e67ce686c010ec01c25d", que: "Formulario de patente para transferir dentro de la provincia" },
      { ...CODIGO, que: "Art. 470: asentimiento del cónyuge para vender un bien ganancial registrable" },
      { nombre: "Derogación del CETA (Resolución General 5505/2024) · argentina.gob.ar", url: "https://www.argentina.gob.ar/noticias/derogacion-del-ceta", que: "El certificado ya no existe" },
    ],
    categorias: ["autos-usados", "camionetas-usadas", "motos-usadas"], pedidos: /auto|camioneta|moto|utilitario/i,
    publicar: { pregunta: "¿Vendés tu auto o tu moto?", rubro: "vehiculos" },
    siguientes: ["comprar-auto-o-moto-usada", "fotos-para-vender"],
  },
  {
    ruta: "comprar-auto-o-moto-usada",
    titulo: "Comprar un auto o una moto usada: qué pedir antes de pagar",
    seo: "Qué papeles pedir al comprar un auto o una moto usada",
    desc: "Lista para tildar antes de señar un auto o una moto: papeles, informe de dominio, números de motor y chasis, deudas y prueba de manejo.",
    corta: "La lista para llevar en el celular cuando vas a ver uno.",
    revisada: "2026-12-24",
    clave: "Tres cosas antes de dejar plata: que **quien vende sea el titular**, que el **informe de dominio** no tenga nada raro y que los **números de motor y chasis** sean los de los papeles. Si una falla, frená.",
    lista: { titulo: "Lista para tildar", mensaje: "Antes de comprar un auto o una moto usada", grupos: [
      { nombre: "Antes de ir", items: ["Pedir el número de chapa y el informe de dominio", "Ver si debe patente", "Ver si tiene multas"] },
      { nombre: "Los papeles", items: ["El título está a nombre de quien vende", "El DNI coincide con el título", "Está la cédula", "Si es ganancial, el cónyuge está de acuerdo", "Los números de motor y chasis (o cuadro) coinciden con los papeles"] },
      { nombre: "El vehículo", items: ["Lo vi de día y sin lluvia", "Lo arranqué en frío", "Lo probé en la calle: frenos, caja, dirección", "Pasó por un mecánico de mi confianza"] },
      { nombre: "Al cerrar", items: ["Acordamos quién paga la transferencia", "La seña quedó por escrito", "Pago el total recién en el Registro"] },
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
        "Un defecto grave que no se podía ver se puede reclamar. Avisale a quien te vendió dentro de los 60 días de haberlo notado; la garantía dura 6 meses desde que recibiste el vehículo, salvo que hayan pactado más [6]. No cubre lo que se podía descubrir con una revisión razonable [6]: otra razón para llevarlo al mecánico antes.",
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
      { ...CODIGO, que: "Arts. 1051 a 1055 (defectos ocultos) y 1059 (seña)" },
      { ...TRANSFERENCIA, que: "Cuándo es obligatoria la verificación física" },
    ],
    categorias: ["autos-usados", "motos-usadas", "camionetas-usadas"], pedidos: /auto|camioneta|moto|utilitario/i,
    publicar: { pregunta: "¿Vendés tu auto o tu moto?", rubro: "vehiculos" },
    siguientes: ["transferir-auto-usado-santa-fe", "fotos-para-vender"],
  },
  {
    ruta: "alquilar-una-casa",
    titulo: "Alquilar una casa hoy: qué dice la ley y qué se arregla",
    seo: "Alquilar una casa hoy: qué dice la ley y qué se pacta",
    desc: "Plazo, ajuste, depósito, garantía, arreglos, irse antes y falta de pago: las reglas de alquiler vigentes en Argentina, con su artículo y su fuente.",
    corta: "Plazo, ajuste, garantía, arreglos y qué pasa si te vas antes.",
    revisada: "2026-12-24",
    clave: "Hoy **casi todo se arregla entre las dos partes**: cuánto dura, en qué moneda, cada cuánto sube y qué garantía se pide [1]. Por eso, lo que no quede escrito en el contrato es lo que después trae problemas.",
    secciones: [
      { titulo: "Lo que arreglan ustedes", items: [
        "**Cuánto dura.** Lo que acuerden, con un máximo de 20 años para vivienda. Si el contrato no lo dice, son 2 años [1].",
        "**La moneda.** Pesos o moneda extranjera. Se paga en la que hayan puesto [1].",
        "**El ajuste.** Cualquier índice, público o privado [1]. Los dos más nombrados son el IPC, que publica el [INDEC](https://www.indec.gob.ar/), y el ICL, que publica el [Banco Central](https://www.bcra.gob.ar/). Anoten cuál, cada cuántos meses y desde qué mes se cuenta.",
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
        "Rige la Ley 27.831, de diciembre de 2026. Antes de iniciar un desalojo por falta de pago de una vivienda, el dueño tiene que intimar al inquilino de manera fehaciente y darle **por lo menos 10 días corridos** para pagar [2]. El dueño no puede negarse a recibir las llaves [1].",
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
  {
    ruta: "comprar-un-terreno",
    titulo: "Comprar un terreno sin sorpresas",
    seo: "Comprar un terreno en Santa Fe: escritura, posesión y deudas",
    desc: "Escritura, boleto o posesión: qué te están vendiendo de verdad, qué informes pedir en Santa Fe y qué preguntar en la comuna antes de señar un lote.",
    corta: "Escritura, boleto o posesión: qué te venden y qué averiguar antes.",
    revisada: "2026-12-24",
    clave: "Primera pregunta: **¿tiene escritura a nombre de quien vende?** Si la respuesta es «tengo boleto» o «tengo la posesión», te están vendiendo otra cosa, y el precio y el riesgo son otros.",
    lista: { titulo: "Lista para tildar", mensaje: "Antes de comprar un terreno", grupos: [
      { nombre: "Pedirle a quien vende", items: ["Copia de la escritura", "Número de partida del impuesto inmobiliario", "Plano de mensura", "Si es ganancial, que el cónyuge esté de acuerdo"] },
      { nombre: "Pedirle a la escribanía", items: ["Informe del Registro: dueño, hipotecas y embargos", "Certificado catastral", "Deuda de impuestos y tasas", "Presupuesto de la escritura"] },
      { nombre: "Preguntar en la comuna", items: ["Qué se puede construir ahí", "Si el lote está aprobado y tiene partida propia", "Qué servicios llegan a la puerta", "Si debe tasas o mejoras", "Si se junta agua cuando llueve"] },
      { nombre: "En el lugar", items: ["Medí el frente y el fondo", "Los mojones están y coinciden con el plano", "No hay nadie ocupándolo ni usándolo"] },
    ] },
    secciones: [
      { titulo: "Escritura, boleto o posesión", items: [
        "**Escritura:** la compra de un inmueble se hace por escritura pública, salvo las subastas judiciales [1]. Para que valga frente a los demás hace falta además publicidad: la inscripción en el Registro o la posesión, según el caso [1].",
        "**Boleto:** es un compromiso de escriturar. Te protege mejor frente a un embargo contra quien vende si le compraste al titular registral, pagaste al menos el 25 % antes de ese embargo, el boleto tiene fecha cierta y la compra tiene publicidad, por ejemplo porque ya tenés la posesión [1].",
        "**Posesión:** es ocupar y usar el terreno como si fuera propio, lo sea o no [1]. Para llegar a ser dueño por ese camino la ley pide 20 años, o 10 si hay justo título y buena fe [1]. No firmes algo así sin que lo vea una escribanía o un abogado.",
      ] },
      { titulo: "Los tres informes", items: [
        "**Registro General de la Propiedad:** dice quién es el titular y si hay hipotecas, embargos o inhibiciones [2]. Hay que justificar el interés para pedirlo [2]; lo habitual es que lo haga la escribanía.",
        "**Certificado catastral:** muestra cómo está registrada la parcela. Con la verificación del estado parcelario se controlan medidas, superficie y ubicación [3].",
        "**Impuesto inmobiliario:** con el número de partida ves la deuda en la [página de la provincia](https://www.santafe.gob.ar/e-in-liq-deuda/) [4]. Las tasas de la comuna se preguntan aparte: en Chabás, por los contactos de [chabas.gob.ar](https://www.chabas.gob.ar/).",
      ] },
      { titulo: "Antes de señar", parrafos: [
        "La seña confirma la compra, salvo que escriban que cualquiera se puede arrepentir [1]. Para no quedar atado antes de tener los informes, poné por escrito que la operación depende de que salgan bien. Elegí vos la escribanía y pedile el presupuesto completo: los costos cambian y se consultan ahí.",
        "Si el terreno es ganancial, el otro cónyuge tiene que dar su asentimiento, también para la promesa de venta [1].",
      ] },
      { titulo: "Los servicios", parrafos: [
        "«Tiene luz» puede querer decir que el cable pasa por la otra calle. Preguntá en cada empresa si se puede conectar en ese lote, cuánto tarda y cuánto sale. Pedilo antes de cerrar el precio: puede cambiar mucho la cuenta.",
      ] },
    ],
    fuentes: [
      { ...CODIGO, que: "Arts. 470, 1017, 1059, 1170, 1892, 1893, 1898, 1899 y 1909" },
      { nombre: "Certificaciones e informes sobre propiedades · Provincia de Santa Fe", url: "https://www.santafe.gob.ar/index.php/tramites/modul1/index?m=descripcion&id=96288", que: "Qué muestra el informe del Registro General y quién puede pedirlo" },
      { nombre: "Certificado catastral · Provincia de Santa Fe", url: "https://www.santafe.gob.ar/index.php/web/content/view/full/243176", que: "Para qué sirve y verificación del estado parcelario" },
      { nombre: "Impuesto Inmobiliario: deuda · Provincia de Santa Fe (API)", url: "https://www.santafe.gob.ar/e-in-liq-deuda/", que: "Consulta con el número de partida" },
    ],
    categorias: ["terrenos-en-venta", "casas-en-venta"], pedidos: /terreno|lote|casa.*(compr|venta)|compr/i,
    publicar: { pregunta: "¿Vendés un terreno?", rubro: "inmuebles" },
    siguientes: ["fotos-para-vender"],
  },
  {
    ruta: "fotos-para-vender",
    titulo: "Fotos con el celular para vender o alquilar",
    seo: "Cómo sacar buenas fotos para vender un auto o una casa",
    desc: "Qué fotos sacar de un auto, una moto, una casa o un terreno con el celular, en qué orden y qué tapar antes de publicarlas. Lista para tildar.",
    corta: "Qué fotos sacar, en qué orden y qué tapar antes de publicar.",
    revisada: "2026-12-24",
    clave: "**De día, celular acostado y lente limpio.** Con eso ya mejora la mayoría. La primera foto es la que hace que alguien abra el aviso: que se vea la cosa entera, sola y sin nada delante.",
    lista: { titulo: "Lista para tildar", mensaje: "Fotos para publicar", grupos: [
      { nombre: "Antes de empezar", items: ["Limpiar el lente con la remera", "Lavarlo o ordenar", "Elegir la mañana o la tardecita"] },
      { nombre: "Auto o moto", items: ["De frente y de costado, en diagonal (va primera)", "La otra diagonal, de atrás", "Los dos costados", "Tablero encendido, con los kilómetros", "Asientos de adelante y de atrás", "Baúl", "Motor", "Cubiertas", "Rayones y golpes, de cerca"] },
      { nombre: "Casa o departamento", items: ["Frente, desde la vereda de enfrente", "Cada ambiente desde un rincón", "Cocina y baño", "Patio o balcón", "Humedades o lo que haya que arreglar"] },
      { nombre: "Terreno", items: ["Desde la calle, con el ancho completo", "Desde el fondo hacia la calle", "La cuadra para cada lado"] },
    ] },
    secciones: [
      { titulo: "Cómo pararse", items: [
        "**Con el sol a tu espalda.** Si lo tenés de frente, el auto o la casa salen oscuros.",
        "**A la altura del medio.** Para un auto, agachate hasta la altura del faro. Para un ambiente, celular a la altura del pecho y derecho.",
        "**Un paso atrás en vez de zoom.** El zoom del celular le saca detalle.",
        "**Sin filtros ni textos encima.** La gente quiere ver el color de verdad.",
      ] },
      { titulo: "Mostrá lo que está mal", parrafos: [
        "Un rayón o una humedad que aparece en la foto se conversa por WhatsApp. El mismo rayón descubierto en la visita te hace perder la tarde y la confianza. Sacale una foto de cerca y contalo en la descripción.",
      ] },
      { titulo: "Qué tapar", items: [
        "Papeles, DNI, tarjetas o recibos que hayan quedado a la vista.",
        "Fotos de familia y caras de chicos.",
        "Llaves, alarma y cosas de valor. En una casa habitada, no publiques el número de la puerta.",
        "La chapa del auto, si preferís. Pero dala cuando te la pidan: hace falta para el informe de dominio, y un comprador serio lo va a pedir.",
      ] },
    ],
    fuentes: [],
    categorias: ["autos-usados", "casas-en-venta", "terrenos-en-venta", "motos-usadas"], pedidos: /./,
    publicar: { pregunta: "¿Ya tenés las fotos?", rubro: "" },
    siguientes: ["transferir-auto-usado-santa-fe", "comprar-un-terreno"],
  },
];

export const guiaDe = (ruta: string): Guia | undefined => GUIAS.find((g) => g.ruta === ruta);
