import { CLARITY_ID, DIAS_VIGENCIA, WA_NUMERO } from "../../../shared/config.ts";
import { linkWA } from "../../../shared/whatsapp.ts";
import { Carta } from "../components/Carta.tsx";
import { Preguntas } from "../components/Preguntas.tsx";
import { useTitulo } from "../hooks.ts";
import { ir } from "../router.ts";

export function ComoFunciona() {
  useTitulo("Cómo funciona");
  return (
    <>
      <div className="wrap prose">
        <h1>Cómo <em>funciona.</em></h1>
        <p>Vidriera Chabás es un tablón de avisos de Chabás y la zona: quien vende o alquila publica, y los interesados le escriben directo. Nada más.</p>
        <ol className="pasos">
          <li><b>Buscás o publicás.</b><span>Buscás por rubro, tipo, precio o palabra. Para publicar, completás un formulario corto con fotos y confirmás tu número con un mensaje de WhatsApp (o nos mandás todo por ahí).</span></li>
          <li className="verde"><b>Hablás directo por WhatsApp.</b><span>Cada aviso tiene un botón para escribirle a quien lo publicó: el dueño, o la inmobiliaria o agencia si dice «Publica: …». Vidriera no se mete en el medio.</span></li>
          <li><b>Cerrás vos, sin comisión.</b><span>Vidriera no cobra comisión, no tasa y no participa de la operación.</span></li>
        </ol>
        <h2>¿Cuánto cuesta publicar?</h2><p>Hoy, nada: publicar es gratis y no se cobra comisión por vender o alquilar.</p>
        <h2>¿Cuánto dura un aviso?</h2><p>{DIAS_VIGENCIA} días. Si no se vendió, escribinos y lo volvemos a publicar gratis. Si se vendió antes, avisanos por WhatsApp y lo bajamos.</p>
        <h2>¿Sos inmobiliaria, agencia o concesionaria?</h2>
        <p>También podés publicar gratis. Si tenés varios avisos, mandanos la lista con las fotos por WhatsApp y los cargamos nosotros. En cada aviso aparece «Publica: el nombre de tu negocio», y las consultas te llegan directo a tu WhatsApp.</p>
        <p><a className="btn btn-wa" target="_blank" rel="noopener noreferrer" href={linkWA(WA_NUMERO, "Hola Felipe! Tengo una inmobiliaria/agencia y quiero publicar mis avisos en Vidriera Chabás.")}>Mandar mis avisos por WhatsApp</a></p>
        <h2>¿Y los papeles?</h2><p>Las escrituras las hace una escribanía. Las transferencias de autos, motos y maquinaria se hacen en el Registro Automotor.</p>
        <p><a className="btn btn-main" href={ir("publicar")}>Publicar gratis</a></p>
      </div>
      <Carta />
    </>
  );
}

export function Terminos() {
  useTitulo("Términos");
  return (
    <div className="wrap prose">
      <h1>Términos <em>de uso.</em></h1>
      <h2>1. Qué es Vidriera Chabás</h2>
      <p>Un tablón de avisos clasificados donde dueños, inmobiliarias y agencias publican casas, alquileres, vehículos y maquinaria, y los interesados los contactan directo. Vidriera Chabás no es una inmobiliaria ni una concesionaria: no intermedia en las operaciones, no tasa, no participa en las negociaciones y no cobra comisión sobre ventas o alquileres.</p>
      <h2>2. Responsabilidad de cada aviso</h2>
      <p>Cada aviso es responsabilidad de quien lo publica, que declara que la información es verdadera y que tiene derecho a vender o alquilar lo que ofrece. Quien publica desde el formulario tiene que confirmar, con un mensaje de WhatsApp, que el número del aviso es suyo; si no lo hace, el aviso no se revisa y por lo general no se publica. Eso prueba el número, no quién es la persona ni que la cosa sea suya. Vidriera Chabás revisa los avisos antes de publicarlos, con ayuda de inteligencia artificial para mirar el texto y las fotos. La decisión de publicar la toma una persona, y la revisión se puede equivocar: no verifica la titularidad ni garantiza las operaciones. Lo que dice cada aviso sobre quién publica lo declara esa persona. Antes de pagar, cada persona debe verificar la titularidad y los papeles.</p>
      <h2>3. Qué no se puede publicar</h2>
      <p>Cosas robadas o que no tenés derecho a vender, armas, animales protegidos, medicamentos, documentos, copias falsas de marcas, y avisos engañosos o que discriminen. Las inmobiliarias, con su corredor matriculado.</p>
      <h2>4. Avisos con problemas</h2>
      <p>En cada aviso hay un link para avisarnos. Podemos ocultarlo mientras lo miramos, y darlo de baja.</p>
      <h2>5. Precio</h2><p>Hoy publicar es gratis y no se cobra comisión. Si algún día cambia, lo avisamos antes y no se cobra lo ya publicado.</p>
      <h2>6. Duración y baja</h2>
      <p>Los avisos se muestran {DIAS_VIGENCIA} días. Podés pedir que bajemos tu aviso cuando quieras, escribiéndonos por WhatsApp. Si te dimos un link privado para manejarlo, no lo reenvíes: quien lo tenga puede cambiar el precio o marcarlo como vendido. Podemos deshacer esos cambios y anular el link. Podemos rechazar o sacar avisos falsos, engañosos o que no cumplan estos términos.</p>
      <h2>7. Datos personales</h2><p>Ver la página de <a href={ir("privacidad")}>Privacidad</a>.</p>
    </div>
  );
}

export function Privacidad() {
  useTitulo("Privacidad");
  return (
    <div className="wrap prose">
      <h1>Privacidad.</h1>
      <p>Vidriera Chabás es de Felipe Sancho, de Chabás, Santa Fe. Para cualquier cosa con tus datos, <a href={linkWA(WA_NUMERO, "Hola Felipe! Te escribo por mis datos en Vidriera Chabás.")} target="_blank" rel="noopener noreferrer">escribime por WhatsApp</a>.</p>
      <h2>Qué datos guardamos</h2>
      <p>Si publicás: tu nombre, tu WhatsApp, lo que escribís del aviso, las fotos y, si la marcás, la ubicación. Si dejás un pedido: tu nombre, tu WhatsApp, qué buscás y tu presupuesto. Sin nombre y WhatsApp no podemos publicar ni avisarte; lo demás es opcional. También guardamos el código con el que confirmás tu número, cuándo lo confirmaste, si nos dijiste que ya habías mandado el mensaje y si hizo falta recordártelo. Si no lo confirmás, guardamos el aviso sin publicar; podés pedir que lo borremos.</p>
      <h2>Para qué</h2>
      <p>Para revisar y mostrar tu aviso, para que los interesados te escriban y para avisarte cuando aparezca lo que buscás. Cuando confirmás tu número, para revisarlo usamos programas e inteligencia artificial, que miran el texto y las fotos (por ejemplo, si una foto ya está en otro aviso, no es de lo que se vende o muestra un documento) y nos dicen qué mirar. La decisión de publicarlo o no la toma siempre una persona. También guardamos los cambios de precio de cada aviso y lo que se cambia o se pide desde el link privado del dueño. Podemos mostrar tu aviso en nuestras redes.</p>
      <h2>Qué se ve en tu aviso</h2>
      <p>Tu primer nombre o el de tu negocio, como «Publica: …». Tu WhatsApp no aparece escrito en la página, pero lo recibe quien toca «Consultar por WhatsApp». Lo que escribas en la descripción lo ve todo el mundo.</p>
      <h2>Quién más los recibe</h2>
      <p>No vendemos tus datos. Para funcionar usamos servicios de otras empresas, que pueden estar en otros países: el servidor donde está la página (Railway); WhatsApp, cuando confirmás tu número o te escribimos por tu aviso o tu pedido; Telegram, por donde nos llega cada aviso (después de que confirmás tu número) o pedido, con tu nombre y tu número, y los cambios que hagas con tu link privado; y herramientas de inteligencia artificial que nos ayudan a ordenar y revisar los avisos, que pueden recibir los datos del aviso, lo que escribiste y las fotos.</p>
      <h2>En tu celular</h2>
      <p>Los favoritos, los avisos que viste, los que consultaste y el aviso que estés cargando quedan guardados en tu navegador, solo en ese celular. El aviso a medio cargar se borra cuando lo mandás o a los 7 días. Del último aviso que mandaste queda, por 7 días, el título y cómo termina tu número, para que puedas confirmarlo o ver cómo va. También queda un código al azar que nos llega cuando mandás un aviso: si ya confirmaste tu número desde ese celular, no te lo volvemos a pedir por 90 días.</p>
      <h2>Cookies y estadísticas</h2>
      {CLARITY_ID ? (
        <p>Para mejorar el sitio usamos <a href="https://clarity.microsoft.com" target="_blank" rel="noopener noreferrer">Microsoft Clarity</a>, que registra de forma anónima cómo se usa la página: por dónde se mueve la gente, hasta dónde baja y qué toca. Usa cookies propias de Clarity. Lo que se escribe en los formularios no se graba, y no lo usamos para publicidad. Podés ver cómo trata los datos en la <a href="https://privacy.microsoft.com/es-es/privacystatement" target="_blank" rel="noopener noreferrer">declaración de privacidad de Microsoft</a>. Fuera de eso, el sitio no usa publicidad de terceros; la otra cookie es la del panel de administración.</p>
      ) : (
        <p>El sitio no usa cookies para visitantes, ni servicios de analítica ni publicidad de terceros. La única cookie es la del panel de administración.</p>
      )}
      <p>Para saber cuánta gente usa el sitio contamos, de forma propia y anónima, páginas vistas, contactos por WhatsApp, desde qué sitio se llegó y las palabras buscadas. Para no contar dos veces a la misma persona en un día usamos un código que se arma con la dirección IP y el navegador y una clave que cambia todos los días y se borra: no guardamos la IP y no se puede reconocer a nadie de un día para otro. De cada día solo quedan totales. También contamos, sin guardar IPs, los pedidos que recibe el servidor, sus errores y cuántas personas tienen el sitio abierto en este momento.</p>
      <h2>Ver, corregir o borrar tus datos</h2>
      <p>Es gratis: <a href={linkWA(WA_NUMERO, "Hola Felipe! Quiero ver, corregir o borrar mis datos de Vidriera Chabás.")} target="_blank" rel="noopener noreferrer">escribime por WhatsApp</a> y lo hago. Si no te respondemos bien, podés reclamar en la Agencia de Acceso a la Información Pública, que controla la Ley 25.326 de protección de datos personales.</p>
    </div>
  );
}


export function NoEncontrado() {
  useTitulo("No encontramos esa página");
  return (
    <div className="wrap prose">
      <h1>No encontramos <em>esa página.</em></h1>
      <p>Puede que el aviso haya vencido o que el link esté mal escrito.</p>
      <p><a className="btn btn-main" href={ir("inicio")}>Ir al inicio</a></p>
    </div>
  );
}

export function PreguntasFrecuentes() {
  useTitulo("Preguntas frecuentes");
  return (
    <div className="wrap prose">
      <h1>Preguntas <em>frecuentes.</em></h1>
      <Preguntas />
      <p>¿Te quedó otra duda? Mirá <a href={ir("como-funciona")}>Cómo funciona</a> o escribinos por WhatsApp.</p>
    </div>
  );
}
