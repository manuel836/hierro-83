# Architecture: Hierro 83 (clon clean-room de Tracked)

Clone name: Hierro 83 (working name, a confirmar en replica-brand).
Clean-room: solo funcionalidad y flujo de Tracked, no su marca,
fotos, textos, base de alimentos ni código.
Lee `replica/recon.md` y `replica/features.csv`. Fecha: 2026-12-14.
Alcance decidido: **PWA web instalable, uso personal, slice
Completo — entreno + nutrición + coaching**. Sin Marketplace, sin
Roscoe IA, sin Apple Watch/widgets/HealthKit, sin pagos en v1.
Coaching en v1 en marco personal: un atleta (Manuel) + rol de
coach (programa, revisión, check-ins, mensajería), sin vender a
terceros.

## Stack

| layer | choice | why |
| --- | --- | --- |
| web app | Next.js (App Router) + TypeScript | Un solo stack web gestionado; Server Actions para mutaciones; PWA con manifest + service worker |
| styling | Tailwind, tokens de DESIGN.md | UI rápida para SetRow, MacroBar y tarjetas; tokens, nunca hex crudo |
| mobile | PWA responsive, móvil primero | Manuel usa iPhone en el gimnasio; instalable sin tienda ni revisión; Capacitor solo si decide ir a tienda en v2 |
| database | Postgres en Supabase | Postgres gestionado, RLS, Auth y Storage en un solo sitio; mismo patrón que Mesa Libre |
| ORM | Drizzle | SQL tipado, migraciones explícitas, sin magia oculta |
| local-first | IndexedDB vía Dexie | Store local primero: la serie se guarda local antes que en red; cola de sync al reconectar |
| auth | Supabase Auth (magic link por correo) | Sin contraseña que recordar en el gimnasio; sesión en cookies httpOnly vía Supabase SSR |
| payments | Ninguno en v1 | Uso personal, sin suscripción ni Marketplace |
| email | Resend | Magic link, invitación de coach, resumen de revisión de sesión |
| jobs | Vercel Cron | Recordatorio de check-in pendiente; limpieza de sesiones sin terminar de más de 7 días (marca, no borra) |
| files | Supabase Storage | Fotos de progreso y vídeos de series, con URLs firmadas de corta duración |
| hosting | Vercel | Hosting gestionado para Next.js, preview por rama |

Una sola base de datos. Sin microservicios. El clon no necesita
la arquitectura del original, necesita sus funciones.

## Schema

Tablas: **22** en Postgres (ver `replica/schema.sql`, primera
migración `0001_init.sql`). `MarketplaceOffer` del recon NO se
crea en v1 (fuera de alcance, v2 con pagos). `programs` y
`program_days` SÍ se crean en v1 como tablas, pero el build v1 no
construye su UI salvo la asignación básica por el coach; la UI
completa de programas periodizados es v1.5 (ver PRODUCT.md).

Acceso: RLS en todas las tablas. Regla base en todas las tablas
de salud: `auth.uid() = user_id`. El coach solo lee datos de un
cliente con `coach_clients` activa, y solo escribe revisión,
feedback, programa asignado, check-in solicitado y mensaje (ver
políticas en `schema.sql`).

Convenciones (como Mesa Libre):

- Toda tabla: `id uuid primary key default gen_random_uuid()`,
  `created_at`, `updated_at` (`timestamptz not null default now()`).
- Tiempos `timestamptz`, siempre, en UTC; fecha de registro es
  fecha local America/Mexico_City, guardada como `date` local.
- Dinero: no hay en v1. Cuando llegue (v2), centavos enteros + moneda.
- Estados con `check`, nunca texto libre.
- `client_id uuid` en las tablas que se sincronizan (sesiones,
  series, food_logs, peso): id estable generado en el dispositivo,
  para que un reintento de sync no duplique el registro.
- Borrado lógico para sync: `deleted_at timestamptz` en sesiones,
  series y food_logs; el servidor nunca borra un registro local
  sin confirmar.

Restricciones duras (en base de datos, no en pantalla):

- Una sola sesión activa por usuario: índice único parcial en
  `workout_sessions (user_id)` donde `status = 'active'`.
- Un solo PR por (usuario, ejercicio, rango de reps): índice
  único en `personal_records (user_id, exercise_id, rep_range)`.
  El PR se recalcula en el servidor al guardar una serie.
- Una sola relación activa coach–cliente: índice único parcial
  en `coach_clients (coach_id, client_id)` donde
  `status = 'active'`; y `coach_id <> client_id`.
- Un peso por usuario y día: índice único en
  `body_weight_logs (user_id, log_date)`. Pesarse dos veces el
  mismo día actualiza el registro, no crea otro.
- Un objetivo de nutrición por usuario y tipo de día: índice
  único en `nutrition_targets (user_id, applies_to)` donde
  `applies_to in ('training','rest','default')`.
- Una serie válida: `weight_kg >= 0`, `reps between 0 and 1000`,
  `rir between 0 and 10` (nullable), `side in
  ('both','left','right')`; las series de calentamiento
  (`is_warmup = true`) no cuentan para PRs ni volumen.
- 1RM estimado (Brzycki): `weight * 36 / (37 - reps)`, solo para
  `reps between 1 and 10`; fuera de ese rango no se estima, se
  muestra "sin estimación". La banca sin pausa no se etiqueta
  como 1RM de competencia.

Índices (además de cada FK): `(user_id, log_date)` en food_logs,
body_weight_logs y sleep_logs; `(user_id, started_at)` en
workout_sessions; `(session_id, set_index)` en sets;
`(exercise_id, achieved_at)` en personal_records;
`(user_id, name)` en foods (búsqueda local); `(coach_id,
status)` y `(client_id, status)` en coach_clients.

## API

Convención: `snake_case` en JSON, como Mesa Libre. Validación
con zod en el borde; errores genéricos al cliente, detalle solo
en logs del servidor. Rate limiting en `/api/*` (auth y búsqueda
más estrictos). Sin webhooks en v1 (sin Stripe, sin calendario).

| method path | does | who | input | output | flow |
| --- | --- | --- | --- | --- | --- |
| POST /api/auth/magic-link | enviar enlace de acceso | público | email | ok | S21 |
| GET /api/me | perfil + objetivos | owner | — | profile, nutrition_targets | S21 |
| PATCH /api/me | actualizar perfil/unidades/idioma | owner | units, language, gym_id | profile | S21 |
| GET /api/exercises | biblioteca + propios | owner | q, muscle, equipment | list | S11 |
| POST /api/exercises | crear ejercicio propio | owner | name, muscle_groups, equipment, unilateral | exercise | S11 |
| GET /api/templates | plantillas y carpetas | owner | folder_id | list | S12 |
| POST /api/templates | crear plantilla | owner | name, folder_id, exercises[] | template | S12 |
| POST /api/templates/[id]/duplicate | duplicar plantilla | owner | — | template | S12 |
| POST /api/sessions | empezar sesión | owner | template_id? | session (active) | F01 |
| GET /api/sessions/[id] | sesión con series | owner o coach activo | — | session + sets | F01 |
| POST /api/sessions/[id]/sets | guardar serie (idempotente por client_id) | owner | exercise_id, set_index, side, weight_kg, reps, rir?, is_warmup, client_id | set (+ is_pr) | F01 |
| PATCH /api/sessions/[id]/sets/[setId] | corregir serie | owner | weight_kg, reps, rir | set | F01 |
| POST /api/sessions/[id]/finish | terminar sesión | owner | survey_post? | session + summary vs última vez | F01 |
| POST /api/sessions/[id]/pause | pausar sesión | owner | — | session | F01 |
| GET /api/sessions | historial y calendario | owner | from, to, status | list | F01 |
| GET /api/progress/prs | PRs por ejercicio/rango | owner | exercise_id? | list | F03 |
| GET /api/progress/weight | tendencia de peso | owner | from, to | points + media 7 días (excluye días sin registro) | F05 |
| POST /api/weight | registrar peso | owner | log_date, weight_kg | body_weight_log | F05 |
| GET /api/foods | buscar alimentos (base propia) | owner | q | list | S15 |
| POST /api/foods | crear alimento propio | owner | name, serving_g, kcal, protein_g, carbs_g, fat_g | food | S15 |
| GET /api/nutrition/[date] | diario: totales + desglose | owner | date | totals, logs by meal | F02 |
| POST /api/nutrition/log | registrar comida | owner | food_id, date, meal, servings, client_id | food_log | F02 |
| PATCH /api/nutrition/log/[id] | corregir porción | owner | servings | food_log (macros recalculados) | F02 |
| GET /api/nutrition/targets | objetivos | owner | — | targets | S14 |
| PUT /api/nutrition/targets | fijar objetivos | owner | kcal, protein_g, carbs_g, fat_g, applies_to | target | S14 |
| POST /api/check-ins | responder check-in | owner (cliente) | coach_client_id, answers, photo? | check_in | F07 |
| GET /api/coach/clients | lista de clientes | coach | status | list | S18 |
| GET /api/coach/clients/[id] | overview cliente | coach activo | — | client + sesiones + peso + nutrición | S18 |
| POST /api/coach/clients/[id]/review | revisión de sesión + feedback | coach activo | session_id, feedback, next_session_note | session_review | F07 |
| POST /api/coach/clients/[id]/messages | mensaje coach→cliente o al revés | coach o cliente activo | body | message | F07 |
| GET /api/coach/clients/[id]/messages | historial de mensajes | coach o cliente activo | — | list | F07 |
| POST /api/sync/push | subir cola offline (idempotente) | owner | changes[] con client_id | applied[], conflicts[] | F01/F02 |
| GET /api/sync/pull | bajar cambios desde updated_at | owner | since | changes[] | F01/F02 |
| POST /api/import/strong | importar CSV Strong/Hevy/Liftoff | owner | file (CSV, ≤5 MB) | resumen: sesiones, series, sin emparejar | F06 |
| GET /api/export | exportar todos mis datos (JSON) | owner | — | archivo JSON | F06 |
| DELETE /api/me | eliminar cuenta y datos | owner | confirmación | ok (borrado + anonimización de revisiones) | S21 |

Jobs: `checkin-reminder`, diario 09:00 America/Mexico_City,
correo si hay check-in pendiente de más de 48 h. `stale-sessions`,
diario, marca sesiones activas de más de 7 días como
`abandoned` (no borra nada).

## Offline-first (el riesgo nº 1)

- Dexie (IndexedDB) es el store local primero, con las mismas
  tablas que el servidor para sesiones, series, food_logs, peso
  y check-ins. La UI lee y escribe local; el sync es en segundo
  plano.
- Cada cambio local lleva `client_id` (uuid v4, generado en el
  dispositivo), `updated_at` y `sync_state`
  (`pending|synced|conflict`). `POST /api/sync/push` es
  idempotente por `client_id`: un reintento no duplica.
- Regla de conflicto: última escritura gana por `updated_at`,
  salvo series: una serie nunca se sobrescribe con un valor
  vacío; el conflicto se guarda en `conflicts[]` y la UI lo
  muestra para que Manuel elija. Nunca se pierde una serie por
  un conflicto silencioso.
- El temporizador y el autofill funcionan 100% offline: el
  autofill lee la última sesión local, no la del servidor.
- Indicador de sync siempre visible en la cabecera: online /
  offline / "N por sincronizar". Sin conexión no es un error.

## The parts that bite

- time zones: UTC en `timestamptz`, display America/Mexico_City,
  fecha local como `date`. Una sesión a las 17:00 en Lázaro es
  23:00 UTC; el filtro por fecha usa la fecha local.
- idempotency: `client_id` en series y food_logs; doble toque o
  reintento no duplica. La sesión activa única la garantiza el
  índice parcial, no la UI.
- races: dos dispositivos guardando la misma serie con el mismo
  `client_id` colisionan en el índice único y el segundo push
  devuelve el registro existente, no un duplicado.
- rate limits: auth 5 intentos/15 min por IP; búsqueda de
  alimentos 60/min por usuario; sync 120/min por usuario.
- file size limits: fotos de progreso ≤5 MB, JPG/PNG; vídeos de
  series ≤100 MB, MP4; Storage con URLs firmadas de 15 min.
- search: alimentos por índice `(user_id, name)` + trigramas en
  v1.5 si hace falta; sin motor externo en v1.
- realtime: no en v1; el coach ve los datos del cliente al
  abrir el panel (pull), no por push. Realtime de Supabase solo
  en v2 si hace falta.
- multi-tenancy: un solo producto, un atleta + su coach. RLS
  separa por `user_id` y por `coach_clients` activa; el test de
  RLS es obligatorio (ver plan T11): un coach sin relación activa
  no lee nada.
- GDPR / borrado: `DELETE /api/me` borra datos del usuario y
  anonimiza sus revisiones como coach; el export JSON es la
  prueba de que el usuario puede llevarse todo.

## Build order

1. **Vertical slice.** Auth + shell PWA + registrar una sesión
   con una plantilla semilla y ver el resumen vs última vez.
   Pantallas S09, S10, S12, S21. Tablas profiles, exercises,
   workout_templates, template_exercises, workout_sessions,
   sets, personal_records. Rutas auth, /api/me, /api/exercises,
   /api/templates, /api/sessions, /api/sessions/[id]/sets.
2. **Must-haves, entreno.** Autofill, temporizador, biblioteca
   y ejercicios propios, cardio, historial/calendario.
3. **Must-haves, nutrición.** Objetivos 2,600/200/270/80,
   búsqueda en base propia, diario F02, MacroBar.
4. **Must-haves, progreso.** Peso 90 → 83 kg, PRs, resumen de
   sesión, offline-first + sync, importar Strong + exportar.
5. **Must-haves, coaching personal.** Panel S18, revisión de
   sesión + feedback, check-ins, mensajería. Tablas
   coach_clients, session_reviews, check_ins, coach_messages.
6. **Should-haves.** 1RM estimado, análisis muscular, fotos y
   medidas, agua, sueño manual, calculadoras, vídeos, TDEE.
7. **v1.5 (no en v1).** Programas periodizados F04 completos.
8. **Test + diff.** `replica-test` (F01–F07 + edge cases del
   recon) y `replica-diff` contra `features.csv` (con la
   reclasificación de coaching registrada en PRODUCT.md).

## Output

`replica/architecture.md`, SQL en `replica/schema.sql` (primera
migración), seed en `replica/seed.sql` (solo datos propios de
Manuel).

Summary: Next.js + TypeScript + Tailwind + Postgres/Supabase +
Dexie offline-first, **22 tablas**, **36 rutas API**, riskiest
parts: (1) offline-first con sync sin perder series, (2) PRs /
1RM estimado (Brzycki) con la banca sin pausa, (3) RLS
coach/cliente aunque en v1 coach y atleta sean la misma persona.
Next step: `replica-design` — hecho en DESIGN.md, pendiente de
aprobación de Manuel junto con PRODUCT.md.
