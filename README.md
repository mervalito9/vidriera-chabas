# Vidriera Chabás

Avisos de casas, vehículos y maquinaria agro de Chabás. Web en **React + TypeScript**, backend en **Node.js 24 + TypeScript** y base de datos **SQLite**, todo en un solo servidor.

## Cómo está armado

```
shared/   Tipos, configuración, validación y textos que usan la web y el backend
server/   API, base de datos, fotos, sesión del panel (Node 24 corre TypeScript directo)
web/      La web en React: src/ (código), public/ (estilos, fuentes, imágenes), index.html
scripts/  build.mjs (arma la web con esbuild) y clave.ts (genera la contraseña del panel)
tests/    Pruebas del backend de punta a punta (npm test)
```

- **Una sola página de aviso** (`web/src/pages/Aviso.tsx`): se llena con lo que devuelve `GET /api/avisos/:id`. No hay una página por publicación.
- **Rutas**: `#inicio`, `#buscar`, `#inmuebles`, `#vehiculos--moto`, `#aviso--12`, `#publicar--agro`, `#busco`, `#admin`.
- **Link para compartir**: `https://tudominio/a/12` muestra la foto y el título del aviso en la vista previa de WhatsApp y lleva al aviso.

### La API

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/api/avisos?rubro=&tipo=&op=&q=&max=&moneda=&permuta=1&financia=1&orden=&limite=&desde=` | Lista los avisos vigentes (sin teléfonos) |
| GET | `/api/avisos/:id` | Un aviso (suma una visita) |
| POST | `/api/avisos/:id/contacto` | Devuelve el link de WhatsApp del dueño (el teléfono solo sale por acá) |
| POST | `/api/publicaciones` | Un vecino publica: queda **pendiente** hasta que lo aprobás |
| POST | `/api/busquedas` | "Avisame cuando aparezca" |
| POST | `/api/admin/login` · `/api/admin/logout` | Entrar y salir del panel |
| GET/POST | `/api/admin/avisos` | Ver todos / cargar un aviso ya publicado |
| PATCH/DELETE | `/api/admin/avisos/:id` | Aprobar, rechazar, marcar vendido, renovar, cambiar precio, borrar |
| GET/DELETE | `/api/admin/busquedas` | Ver y borrar búsquedas |

Cada cambio de precio queda guardado en la tabla `precios`: es la base del **historial de precios** (la web ya muestra "Bajó de precio").

## Asistente de avisos por Telegram (opcional)

Un bot de Telegram que corre dentro del mismo servidor. Felipe le reenvía los datos crudos y las fotos de un aviso; el bot arma la ficha con Claude, se la muestra para revisar y, con `/publicar`, la guarda en el sitio como **publicada**.

- **Seguridad:** solo responde a los IDs de `TELEGRAM_USER_ID`, en chat privado; a cualquier otro lo ignora sin contestar. Usa *polling* (el servidor llama a Telegram), así que no abre ninguna entrada nueva al sitio. Publica directo en la base: no hay token ni acceso nuevo al panel.
- **Tope de gasto:** 40 pedidos a Claude por hora. Además, poné un límite mensual de gasto en la cuenta de la API.
- **Datos:** el texto que le mandás (incluidos nombre y teléfono de los dueños) pasa por Telegram y por la API de Claude. Tiene que estar dicho en la política de privacidad.
- **Activarlo:** cargá `TELEGRAM_BOT_TOKEN`, `TELEGRAM_USER_ID` y `ANTHROPIC_API_KEY` en las variables del servidor (ver `.env.example`). Si falta alguna, el bot no arranca y el sitio funciona igual.
- **Avisos de novedades:** con solo `TELEGRAM_BOT_TOKEN` y `TELEGRAM_USER_ID` (sin la clave de Claude), el bot te escribe cada vez que alguien publica un aviso (queda pendiente) o deja una búsqueda. Tope de 20 mensajes por hora; si Telegram falla, el vecino no se entera y queda anotado en los registros (`server/notificar.ts`).
- **Dos copias a la vez:** si dos servidores usan el mismo token, Telegram corta a uno. Durante un redeploy puede verse un error 409 unos segundos; se reintenta solo.
- **Los borradores viven en memoria:** si el servidor se reinicia, se pierden los que no se publicaron.

Comandos: `/listo` (arma o actualiza la ficha), `/publicar`, `/estado`, `/cancelar`, `/ayuda`. Después de la ficha, cualquier texto es una corrección ("el precio es 8.500 USD").

## Probarlo en tu compu

Necesitás **Node.js 24** o más nuevo.

```bash
npm install
npm run build          # arma la web en web/dist
npm run ejemplos       # carga los 13 avisos de ejemplo (solo si la base está vacía)
npm run clave          # te pide una contraseña y te da el ADMIN_PASSWORD_HASH
ADMIN_PASSWORD_HASH='scrypt:...' npm start
```

Abrí http://localhost:3000 · El panel está en http://localhost:3000/#admin

Otros comandos: `npm test` (pruebas del backend; la de las imágenes para redes corre si hay Chrome y playwright-core: `PLAYWRIGHT_CORE=… CHROME=… npm test`), `npm run typecheck` (revisa los tipos), `npm run dev` (rearma la web y reinicia el servidor solo al guardar).

## Publicarlo en internet (servidor propio, unos US$5–6 por mes)

1. **Comprá el dominio** (por ejemplo en NIC Argentina, `.com.ar`).
2. **Contratá un servidor** Linux chico (VPS) con Ubuntu: Hetzner, DigitalOcean, Vultr o uno argentino. Con 1 GB de RAM alcanza.
3. En el panel del dominio, apuntá el dominio a la IP del servidor (registro **A**).
4. Entrá al servidor, instalá Docker (`curl -fsSL https://get.docker.com | sh`) y subí esta carpeta (sin `node_modules`).
5. Copiá `.env.example` como `.env` y completalo (`DOMINIO`, `SITE_URL` y `ADMIN_PASSWORD_HASH`).
6. Levantalo: `docker compose up -d --build`. Caddy saca el certificado **HTTPS** solo.
7. (Opcional) Cargá los ejemplos: `docker compose exec vidriera node server/seed.ts`.

**Cuidados con el servidor:**
- Entrá con **llave SSH**, no con contraseña. Activá la **verificación en dos pasos** en la cuenta del proveedor y del dominio.
- Abrí solo los puertos 22, 80 y 443 (`ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable`).
- Activá las actualizaciones automáticas de seguridad (`unattended-upgrades`).
- **Copias de seguridad**: el servidor guarda una copia controlada de la base por día en `DATA_DIR/respaldos` (7 diarias y 4 semanales, `server/respaldo.ts`). Está en el mismo disco: para que se salve todo hay que bajar la copia completa desde el panel (Más → Copias de seguridad). Si pasan 2 días sin copia buena, o 14 sin bajar ninguna, avisa en el panel y por Telegram. Cómo volver a ponerla, paso a paso: [`scripts/RESTAURAR.md`](scripts/RESTAURAR.md).
- **Datos viejos**: la limpieza (`server/limpieza.ts`) está apagada; el panel muestra qué borraría. Se prende con las variables `LIMPIEZA…` de `.env.example`.
- **Copia del volumen entero** en un servidor propio:
  `docker run --rm -v vidriera_datos:/d -v $PWD:/b alpine tar czf /b/backup-$(date +%F).tgz -C /d .`
  y guardala fuera del servidor.

## Guías (`/guias`)

Los textos están en `shared/guias.ts` y las dibuja `server/guias.ts`. Cada dato legal lleva `[n]`, su fuente oficial; los montos no se escriben, se dice dónde mirarlos. Al volver a controlar las fuentes, cambiá la fecha `revisada`: si pasan 6 meses, la página avisa sola que puede estar desactualizada.

## Configuración

- **WhatsApp del sitio**: `WA_NUMERO` en `shared/config.ts` (después, `npm run build`).
- **Pueblos "Próximamente"**, **rubros** y **atajos**: también en `shared/config.ts`.
- **Dólar para comparar precios** (ordenar y "precio hasta" con avisos en USD y en $): se toma solo el oficial de dolarapi.com cada 6 horas. Para fijarlo a mano: `DOLAR_REFERENCIA=1550`.
- **Tamaño del disco** que muestra Actividad: `VOLUMEN_MB` (por defecto 500).
- **Lanzar** (aparecer en Google): `NOINDEX=0` en `.env` y sacar `noindex` de `web/index.html`.

## Seguridad (resumen)

- La web no carga nada de otros sitios. Hay una CSP estricta, y las cabeceras `nosniff`, `DENY`, `no-referrer` y `Permissions-Policy`.
- Todo se valida en el servidor con la misma lógica que en la web (`shared/validar.ts`), con límites de largo.
- Las fotos se controlan por sus primeros bytes (solo JPG, PNG o WebP), se guardan con un nombre al azar y no se puede salir de las carpetas públicas.
- La contraseña del panel se guarda con scrypt. La sesión va en una cookie `HttpOnly` + `SameSite=Strict` y el token se guarda hasheado.
- Hay límite de pedidos por IP en login, publicar, búsquedas y contacto. Los pedidos que cambian datos exigen una cabecera propia (anti-CSRF).
- React escapa todo el texto: no se usa `innerHTML` ni `eval`.

## Vista previa sin servidor

`npm run build -- --vista-previa` arma `web/dist-vista-previa`: la misma web con los avisos de ejemplo, y publicar por WhatsApp. Es la que se ve en el link de Claude.

> Términos y Privacidad son borradores: que los revise un abogado antes de lanzar.

### Revisión automática de los avisos

`server/revision.ts` revisa cada aviso del formulario: datos y teléfono (`filtroAuto.ts`), fotos repetidas y calidad sin IA (`fotosRevision.ts`), qué se ve en cada foto (IA) y texto contra fotos (otra pregunta a la IA, que no ve la anterior). Da verde, amarillo o rojo y manda un solo Telegram con botones. **No publica, no rechaza y no borra.** Si algo no se pudo revisar, nunca es verde. Usa el proveedor, la clave y el modelo del asistente (`mejoras.ts`); `IA_TOPE_LLAMADAS` limita las llamadas por día (`gastoIA.ts`).

### Confirmar el número (obligatorio en el formulario)

`server/autopublicar.ts` y `shared/confirmacion.ts`. Todo aviso del formulario queda «Sin confirmar» hasta que la persona manda por WhatsApp el mensaje con su código, desde el número del aviso. Recién ahí se ordena, se revisa y le llega el Telegram a Felipe. Los que carga Felipe y los pendientes de antes no lo necesitan.

- **Sin Meta (hoy):** el mensaje llega al WhatsApp de Felipe con el link `/#confirmar--CODIGO`. Con la sesión del panel abierta muestra el número declarado y «Es el mismo número» / «No coincide». Sin sesión no muestra nada.
- **Con Meta:** se confirma solo si están `WA_PHONE_ID`, `WA_APP_SECRET`, `WA_WEBHOOK_VERIFY` y `WA_VERIFICAR_NUMERO` (el número que atiende la API). Si falta alguna, sigue a mano. No manda ningún WhatsApp.
- «Recordarle» abre WhatsApp con `/#confirmo--<seguimiento>`, que muestra la pantalla de confirmar en cualquier celular.
- A los 7 días pasan a «Vencidos sin confirmar». No se borran ni ocupan cupo, y el código sigue sirviendo.
- Un celular que ya confirmó un número no lo repite por 90 días (`telefonos_confirmados` guarda solo una huella).

### Avisos que se publican solos (apagado)

`server/autopublicar.ts`. Solo existe si el servidor tiene `AUTOPUBLICAR=1`; el panel no lo puede prender. La persona manda un código por WhatsApp desde el número del aviso y, si no hay dudas y la revisión dio verde, sale solo. Para recibir alcanza con `WA_PHONE_ID`, `WA_APP_SECRET` y `WA_WEBHOOK_VERIFY`. No manda ningún WhatsApp. Antes de prenderlo hay que cambiar los textos legales, que dicen que decide una persona.

### Avisarle a quien lo mandó que ya está publicado

`server/avisarDueno.ts` y `shared/avisoPublicado.ts`. Al publicar, Telegram y el panel ofrecen «Avisarle a {nombre}»: abre WhatsApp con el mensaje escrito y Felipe lo manda. Lleva solo el link público (`/a/N?de=dueno`, se ve en Estadísticas como «Compartido por el dueño»). El link privado va siempre en otro mensaje. Inicio del panel muestra a quién falta avisarle.

**Automático (apagado).** Con `AVISAR_PUBLICADO=1` y las variables de `.env.example` sale por la API oficial de WhatsApp, a los dos minutos de publicarse, una sola vez por aviso y solo a los del formulario. Si Meta lo rechaza o no contesta, no se repite: le toca a Felipe y se lo dice por Telegram. El número de la API no puede ser el mismo que Felipe usa en su app de WhatsApp sin configurarlo aparte, y las respuestas que lleguen ahí no las lee nadie: por eso la plantilla da el número de Felipe.

Plantilla para cargar en Meta (WhatsApp Manager → Plantillas). Nombre: `aviso_publicado`. Categoría: **Utilidad**. Idioma: Español (ARG), `es_AR`. Sin encabezado, pie ni botones. Cuerpo:

```
Hola {{1}}! Soy Felipe, de Vidriera Chabás. Tu aviso «{{2}}» ya está publicado:
{{3}}

Compartí ese link en tu estado de WhatsApp y en tus grupos. Si hay que corregir algo o ya no está disponible, escribime al 3464 62-6380.
```

Ejemplos que pide Meta: `Laura` · `Volkswagen Gol Trend 2015` · `https://vidrierachabas.ar/a/12?de=dueno`. Meta puede pasarla a Marketing, que cuesta más: si pasa, sacá «Compartí ese link en tu estado de WhatsApp y en tus grupos.» y cargala de nuevo. Webhook: el mismo `/api/whatsapp/webhook`, campo `messages`.

### Confirmación automática de avisos por WhatsApp

En Meta, registrar el número emisor en WhatsApp Business Platform y aprobar una plantilla con un parámetro en el cuerpo (título del aviso) y dos respuestas rápidas en este orden:
«Vidriera Chabás recibió el aviso “{{1}}” con este número de contacto. ¿Lo enviaste vos?» — «Sí, es mío» / «No fui yo».
Configurar en el servicio WA_CLOUD_TOKEN, WA_PHONE_ID, WA_APP_SECRET, WA_WEBHOOK_VERIFY, WA_GRAPH_VERSION (versión habilitada, con prefijo v), WA_PLANTILLA y WA_IDIOMA (nombre y código exactos aprobados). Registrar el callback HTTPS /api/whatsapp/webhook, suscribir el campo messages y la aplicación a la cuenta de WhatsApp Business. Los secretos van solo en el entorno.
Los avisos nuevos del formulario generan un envío cuando la configuración está completa. El panel muestra el resultado. Los estados de entrega incierta o número modificado requieren revisión manual. Ninguna respuesta publica el aviso.
