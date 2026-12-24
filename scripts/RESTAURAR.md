# Volver a poner el sitio cuando algo se rompe

Hay tres redes. Conviene tener las tres:

| Red | Qué guarda | De qué te salva |
|---|---|---|
| Copia del servidor (sale sola, una por día) | Datos, sin fotos | Se borró algo o se rompió la base |
| Copia que bajás vos del panel | Datos y fotos | Se perdió el servidor o el volumen |
| Copias del volumen de Railway (hay que prenderlas) | Todo el disco | Se rompió algo y querés volver el disco entero a otro día |

Las de Railway se prenden una vez: entrá al **servicio** del sitio, pestaña **Backups**, y elegí diaria y semanal (se paga solo lo que ocupan de más). Si se vacía el volumen se borran con él, y solo se pueden volver a poner en el mismo proyecto: no reemplazan a la que bajás vos.

## Antes de tocar nada

1. No borres nada, tampoco el volumen.
2. Si el panel abre: **Más → Copias de seguridad → Bajar todo**. Aunque los datos estén mal, guardala.

## Caso 1 · El sitio no arranca, o querés volver a los datos de otro día

Se pierde lo que se cargó después de esa copia. Las fotos de un aviso borrado no vuelven con esta copia.

1. Entrá a Railway, al servicio del sitio, pestaña **Variables**.
2. Agregá una variable: nombre `RESTAURAR_COPIA`, valor `ultima`. Para volver a un día puntual, la fecha: `2026-12-20`.
3. Aplicá el cambio (**Deploy**) y esperá un par de minutos.
4. Abrí el sitio y el panel, y fijate que estén los avisos.
5. Borrá la variable.

Se hace una sola vez por valor: aunque te olvides la variable, no se repite. Si más adelante la necesitás de nuevo con la última, poné `ultima-2`, `ultima-3`, y así. La base que estaba queda guardada en `respaldos/reemplazada`.

## Caso 2 · Se perdió el volumen: el sitio abre vacío, con los avisos de ejemplo

Hace falta el .zip que bajaste del panel.

1. Fijate en Railway que el servicio tenga un volumen puesto en `/datos` y las mismas variables que antes.
2. Entrá al panel desde donde tengas el .zip. No lo descomprimas.
3. **Más → Copias de seguridad**. Como el sitio está vacío aparece **Volver a poner una copia**.
4. Elegí el .zip y tocá **Poner esta copia**. Con fotos, mejor con wifi. Dejá la pantalla abierta.
5. Tiene que decir «Listo: volvieron … avisos, … pedidos y … fotos».

Si se corta o el archivo está dañado, lo dice, los datos del sitio quedan como estaban y podés probar de nuevo. Solo aparece en un sitio sin avisos: por error no podés pisar el que anda.

## Caso 3 · Con una compu (para quien te ayude)

Necesita Node 24 y el código. Con el sitio apagado, o sobre una carpeta nueva:

```bash
node scripts/restaurar.ts copia.zip --revisar            # la controla y dice qué trae; no cambia nada
node scripts/restaurar.ts copia.zip --en carpeta-nueva   # la pone ahí
```

Si la carpeta ya tiene avisos no la toca, salvo con `--reemplazar` (y antes guarda una copia de lo que había). También acepta un `base-….db` de `respaldos/`.

## Probala una vez por año

Una copia que nunca se probó no es una copia. Pedile a quien te ayude que corra el `--revisar` con la última que bajaste.
