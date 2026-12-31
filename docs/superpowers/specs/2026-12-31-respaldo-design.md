# Respaldo automático (mejora 9)

## Para qué

Hoy solo hay exportar a mano, y ese archivo no se puede volver a cargar. Neon regresa 6 horas como máximo. Si un error de
la app, un borrado sin querer o la pérdida del proyecto de Neon se llevan los datos, no hay de dónde recuperarlos.

## Qué hace

- **Una copia al día, sin tocar nada.** Al abrir la app con señal, si hoy no hay copia, se hace. Los datos de una persona
  solo cambian cuando usa la app, así que no hace falta un proceso nocturno ni una credencial que lea los de todos: la
  copia se arma con la sesión de la persona y RLS.
- **Fuera de Neon.** Va al almacén privado de Vercel (Blob). En el mismo proyecto de Neon, perderlo sería perder las dos.
- **Se conservan** los últimos 7 días, la última de cada una de 5 semanas y la última de cada uno de 12 meses.
- **Recuperar solo agrega lo que falta.** Nunca cambia ni borra lo que hay. Antes de hacerlo enseña cuánto falta de cada
  grupo y la persona escoge: lo que borró a propósito también sale como faltante.
- **También desde un archivo** de «Exportar datos», aunque sea de otra cuenta de la misma persona: si Neon se pierde, al
  volver a entrar tendría otro id.

## Qué no entra

Fotos de progreso y videos de series (se dice en la pantalla); lo compartido con un coach, porque la copia de uno guardaría
datos del otro; el permiso y el uso de IA, que se dan otra vez; los PRs, que se recalculan. Un valor corregido por error no
vuelve: existe, y no se pisa.

## Caminos descartados

- **Otra carpeta en Neon:** sin servicio nuevo, pero se pierde junto con lo que respalda.
- **Copia en el iPhone o iCloud:** la web no puede escribir ahí sola; pide tocar cada vez.
- **Una función SQL que restaure todo en una transacción:** pediría otra migración. Cada paso se puede repetir sin duplicar.

## Costo y topes

Plan gratuito: 1 GB, 10,000 operaciones simples y 2,000 avanzadas (subir o listar) al mes. Pasarse no cobra: bloquea 30 días.
Por persona y día son 1 `put` y 1 `list`, unas 60 avanzadas al mes: alcanza para unas 30 personas diarias. Para que nadie lo
gaste repitiendo peticiones:

- La lista de copias de cada persona se guarda en la caché de Next y solo cambia al escribir o borrar. Con ella se sabe si hoy
  ya hay copia y dónde está cada archivo, así que abrir Ajustes o repetir la petición no gasta nada.
- Dos peticiones a la vez en la misma instancia comparten el trabajo.
- Los archivos no cambian: se leen con la caché de Vercel, que no cuenta como operación.

Queda un resquicio: muchas peticiones a la vez, en instancias distintas, antes de la primera copia del día. Un tope de verdad
pediría otra migración. Por eso borrar la cuenta no depende del almacén: si falla, los datos se borran igual y se le dice.

## Contrato

Cada grupo: `{ id: 'entrenos' | 'rutinas' | 'comida' | 'cuerpo', missing: number }`.

| Ruta | Entrada | Respuesta |
| --- | --- | --- |
| `GET /api/backup` | | `{ days: string[] }`, de la más nueva a la más vieja (`YYYY-MM-DD`) |
| `POST /api/backup` | | `{ day, made: boolean }`; `made: false` si ya estaba o si no hay nada que copiar |
| `POST /api/backup/compare` | JSON `{ day }`, o el archivo comprimido con gzip y `Content-Type: application/gzip` | `{ groups, savedAt, lost }`; `lost`, cuántos registros no se pueden recuperar |
| `POST /api/backup/restore?groups=entrenos,comida` | lo mismo | `{ restored: number }` |
| `DELETE /api/me` | como antes | agrega `backupsLeft: true` si las copias no se pudieron borrar |

Errores: 401 `unauthorized`; 503 `backup_off` si falta el almacén; 404 `backup_missing`; 400 `invalid_input` si el archivo no
se entiende o es muy grande; 500 `server_error`.

## Reglas para recuperar

- «Falta» = ninguna fila actual coincide por id ni por su clave natural (el peso de ese día, por ejemplo), o la actual está
  borrada (`deleted_at`, `hidden_at`) y la de la copia no: esa se des-borra. Lo borrado en la copia se ignora.
- Si coincide por clave natural con otro id, lo que apuntaba al viejo apunta al actual.
- Sin su dato obligatorio (la serie sin su sesión) una fila no se recupera, y se dice cuántas son; un enlace opcional roto
  queda en nulo. Si lo que enlazaba vuelve después, se rellena solo si sigue en nulo.
- Lo que está dentro de otra cosa (ejercicios de una rutina o de un entreno, días de un programa, alimentos de una comida
  guardada) vuelve solo si vuelve lo que lo contiene o si lo actual está vacío. Si no, deshacer un cambio de la rutina se
  colaría al recuperar otra cosa.
- La única excepción a «no se pisa»: lo que la app puso sola al crear la cuenta y nadie ha tocado. Las metas de comida con
  otro id y los valores de fábrica toman los de la copia (la fecha no basta: editarlas no la mueve), y una rutina de ejemplo idéntica no se repite.
- La biblioteca de ejercicios y alimentos se reconoce por id, si no por `slug`, si no por nombre: recargarla cambia los ids.
- De otra cuenta, cada id se cambia por uno derivado de (cuenta nueva, id viejo): no choca y repetirlo no duplica.
- Una sesión a medias vuelve terminada, y si no tenía series no vuelve. Si ya hay un programa o plan activo, el de la copia
  vuelve archivado. `coach_id` queda en nulo.
- La sesión de la persona y RLS deciden: un archivo alterado solo puede escribir en su propia cuenta.

## Límites conocidos

- Un archivo subido llega a unas 60,000 series; las copias que guarda la app, a más del triple.
- Quien haya fijado a mano justo las metas de fábrica recibe las de la copia.
- La copia se hace al abrir la app: lo que se registre después entra en la del día siguiente. Se dice en la pantalla.
- Si algo se pierde y nadie lo nota en unas 5 semanas, solo quedan las copias de fin de mes.
