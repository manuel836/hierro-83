# Modo gimnasio: plan

> Diseño: `docs/superpowers/specs/2026-12-25-modo-gimnasio-design.md`. Reparto según
> `.claude/rules/orquesta.md`: lo escriben agentes `programador`, lo integra la conversación
> principal y lo revisa `revisor`.

**Meta:** que el entreno funcione completo sin señal y que el fin del descanso se note en un iPhone.

**Contrato:** `lib/sessions/contract.ts` (ya escrito). Nadie lo cambia sin avisar.

## Reglas para todas las tareas

- Textos y comentarios en español de México, claros y breves; frases que diría una persona. El
  comentario explica el porqué, no lo que ya dice el código.
- Claves de `localStorage` con `h83-` (`lib/device.ts` las borra al salir). Nada se tira en silencio.
- Sin `any` nuevo. Fechas ISO en UTC; el reloj se recibe como parámetro donde se prueba.
- Solo los archivos de la tarea. `npx tsc --noEmit` limpio en esos archivos. Sin commits.
- Una prueba por comportamiento, con nombre en español que diga qué pasa.

## Lo que más puede fallar

1. La respuesta se pierde después de que el servidor guardó: al reintentar, ni duplica ni falla.
2. Se corrige o borra una serie mientras se está subiendo: gana lo último que hizo la persona.
3. iOS cierra la app a medio entreno, sin señal: al abrirla sigue todo, también el descanso.
4. Había otro entreno abierto en su cuenta: el de sin señal no se pierde ni lo pisa.
5. Sale de la cuenta, o entra otra, con algo sin subir: se avisa y nunca cae en la otra cuenta.

## 1. Servidor: igualar un entreno

**Archivos:** crear `lib/sessions/sync.ts`, `lib/sessions/summary.ts`,
`lib/validation/session-sync.ts`, `app/api/sessions/[id]/sync/route.ts`,
`tests/session-sync.test.ts`; cambiar `lib/sessions/store.ts` y `lib/programs/store.ts`.

- `startSession` y `startProgramDay` insertan `id: clientId` (igual a `client_id`).
- `summary.ts` se queda con `summarizeSession`, `bestOf` y sus tipos, sin importar nada del
  servidor; `store.ts` los reexporta.
- `export async function syncSession(client, userId, id, input: SessionUpload): Promise<SessionDetail>`
  1. Si no existe: sin `start`, 404 `session_not_found`. Con `start`, se crea con ese `id`
     (= `client_id`), ya con el estado final si viene. Si quedaría abierto y hay otro abierto, 409
     `active_session_exists` con `sessionId`. La rutina o el día que ya no existan van como null.
  2. Con `start` y sin filas en `session_exercises`, se insertan (también si el intento anterior se
     cortó ahí). Un ejercicio que ya no existe se omite.
  3. Borra `removed` y guarda `sets` en un solo `upsert` por `client_id`, sin `is_pr`. No toca una serie
     de otro entreno ni una más nueva en el servidor. En un entreno ya descartado no cambia series.
  4. Estado: de abierto a cualquiera; terminado o descartado ya no cambia. `ended_at` nunca antes de
     `started_at`. Ninguna fecha queda en el futuro.
  5. Récords: `recomputePrs` por cada ejercicio con series efectivas tocadas; todos si se descartó. Si
     falla, se anota y sigue.
  6. `feedback`, solo si quedó terminado. Devuelve `getSession`.
- Ruta: 400 `invalid_input`, 401, y `ApiError` con sus detalles, como `app/api/sessions/route.ts`.

**Pruebas:** crear sin señal y terminar en una sola petición; repetir la misma petición deja lo mismo;
reintento tras cortarse antes de copiar los ejercicios; corregir y borrar; una más vieja no pisa;
una serie ajena no se toca; otro entreno abierto; terminado no se reabre; récords al terminar y al
descartar; fechas del futuro; cuerpo inválido.

## 2. Servidor: lo que se puede empezar

**Archivos:** crear `lib/sessions/ready.ts`, `app/api/sessions/ready/route.ts`,
`tests/session-ready.test.ts`; de `store.ts` se sacan `previousFor(client, userId, exceptId, ids)` →
`{ previous, lastSets }` y `coachNoteFor(client, userId)`, que `getSession` también usa.

- `export async function getReady(client, userId): Promise<Ready>`: el siguiente día del programa
  activo, si no está empezado, y todas las rutinas, con los mismos ejercicios que copiaría el servidor.

**Pruebas:** un borrador es idéntico a los `exercises` y `previous` de la sesión que crea el servidor
para la misma rutina y para el mismo día; sin programa; día ya empezado.

## 3. Teléfono: la libreta

**Archivos:** crear `lib/offline/box.ts`, `lib/offline/copy.ts`, `lib/sessions/workbook.ts`,
`lib/sessions/check.ts`, `lib/sessions/ready-copy.ts`, `lib/sessions/start.ts`,
`lib/sessions/link.ts`, `tests/workbook.test.ts`, `tests/session-start.test.ts`,
`tests/offline-copy.test.ts`; cambiar `lib/technique/shelf.ts`.

- `box.ts`: `PhoneBox`, lo que `Shelf` ya hace y la libreta también necesita: leer y escribir con
  respaldo en memoria, avisar cambios, de a uno entre pestañas, límite de espera y huella de la cuenta.
  `Shelf` pasa a heredar de ella sin cambiar su comportamiento: `tests/technique-shelf.test.ts` no se toca.
- `workbook.ts`: `PhoneWorkout { session, start, changed, removed, status, feedback }`,
  `Edit = { set } | { remove } | { status, at } | { feedback }`, y puras `applyEdit`, `toUpload`,
  `settle(now, sent, server)`. Clase `Workbook`: `open()`, `get(id)`, `begin(session)`,
  `edit(base, change)`, `load(id)`, `push()`, `waiting()`; `getWorkbook()`.
  Estados: `saved | waiting | signed-out | unsafe | refused | blocked`.
- `check.ts`: `setProblem(value): string | null`, sin zod; acepta lo mismo que `setCreateSchema`.
- `start.ts`: `startWorkout(choice)` → `{ sessionId, alreadyOpen }`. Servidor hasta 6 s; sin
  respuesta, con el borrador.
- `link.ts`: `sessionHref(id)` → `/entreno/sesion#<id>`.
- `copy.ts`: `getWithCopy<T>(path)` → `{ body, copy }`: red hasta 5 s, si no la última respuesta.

**Pruebas:** las cinco de «Lo que más puede fallar» que le tocan, y con casos al azar: haga lo que
haga la persona y falle lo que falle la red, al final el servidor queda igual que el teléfono.

## 4. Pantallas

**Archivos:** crear `components/session/SessionScreen.tsx`, `components/session/useWorkout.ts`,
`app/(tabs)/entreno/sesion/page.tsx`; cambiar `entreno/[id]`, `entreno`, `hoy`, `programas`,
`programas/[ref]`, `historial/[id]`, `entreno/tecnica`, `SetList`, `SyncBadgeLive`, Ajustes y
`public/sw.js` (guardar por adelantado); e2e `f01-offline`, `f01-session` y uno nuevo, `sin-senal`.

## 5. Aviso del descanso

**Archivos:** crear `lib/rest/send.ts` (servidor), `lib/rest/push.ts`, `lib/rest/tone.ts`,
`lib/rest/next.ts`, `app/api/rest-alert/route.ts`, `app/api/queues/rest/route.ts`,
`components/rest/RestAlertSettings.tsx`, `tests/rest-alert.test.ts`, `tests/rest-client.test.ts`;
cambiar `components/RestTimer.tsx`, `public/sw.js` (mostrar el aviso) y `vercel.json`.

## 6. Entrega

Suite completa, e2e simuladas y reales, WebKit, contraste, `npm audit`, `revisor`, documentos
(cerebro, README, DECISIONS, `docs/mejoras.md`) y pull request en borrador.
