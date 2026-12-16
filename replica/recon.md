# Recon map: Tracked (web marketing + app móvil iOS/Android, atleta)

Scope: v1 decidido por Manuel el 14 dic 2026: **Completo — entreno + nutrición + coaching, PWA, uso personal**.
Atleta autodirigido — registro de entrenamientos, nutrición, PRs y tendencia de peso,
offline-first, como PWA web instalable — **más coaching (F07) en v1, en uso personal**
(sin Marketplace ni pagos en v1).
Sin Marketplace, sin Roscoe IA y sin sincronización Apple Health / Health Connect en v1 (v2 o fuera
de alcance). Solo funcionalidad y flujo, estilo clean-room: nada de marca,
textos, fotos, logo ni base de datos de alimentos de Tracked.
For: Manuel, 23 años, powerlifter, 90 kg bajando a 83 kg. Plan v3.1: 2.600 kcal,
200 g proteína / 270 g carbohidratos / 80 g grasas. Entrena dom 10:00 y lun–vie
~17:00, Infinity Gym, Lázaro Cárdenas. Turno FERTINAL 7:00–15:00.
Date: 2026-12-14 (fuentes leídas ese día; precios y funciones pueden cambiar)

## Scope pendiente (preguntas Replica que Manuel debe confirmar)

1. **Plataforma:** DECIDIDO 14 dic 2026: **PWA web instalable**. Tracked real es app
   nativa iOS/Android (+ iPad, Apple Watch); no hay app web de registro
   verificada en las fuentes públicas leídas. La PWA no da Apple Watch/widgets/HealthKit.
2. **Slice v1:** DECIDIDO 14 dic 2026 por Manuel: **Completo — entreno + nutrición + coaching**.
   Coaching (F07) pasa a v1; programas periodizados y Marketplace siguen en v2 salvo que Manuel los pida.
3. **Para quién:** DECIDIDO 14 dic 2026: **uso personal de Manuel** (con sus datos y su plan v3.1 como
   semilla). Sin multiusuario comercial, sin pagos ni Marketplace en v1. El coaching en v1 es
   en ese marco personal: programa + feedback, sin venderlo a terceros.

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | Tracked, home (es) | https://www.tracked.gg/es | Leída 2026-12-14: "Mantente en verde", ejemplo sentadilla 120 kg, semana 12, 2.506 kcal de 2.595 objetivo; 4,9/5, 1.085 valoraciones App Store EE. UU. al 29 nov 2026; fundadores Keenan Malloy y Jackson Malloy; 7 idiomas; conectores Claude/ChatGPT; Marketplace; red de gimnasios; afiliados 30 % |
| 2 | Tracked, precios (es) | https://www.tracked.gg/es/pricing | Leída 2026-12-14: Gratis $0/siempre (registro ilimitado, biblioteca, plantillas y carpetas, nutrición y escáner, vídeos de series, fotos y medidas, sync Apple Health/Health Connect, import/export, resúmenes básicos, offline). Pro $11.99/mes, 15 funciones. +100.000 atletas, sin anuncios, sin tarjeta |
| 3 | Tracked, workout tracking (en; la ruta /es no se verificó) | https://www.tracked.gg/features/workout-tracking | Leída 2026-12-14: fila por serie peso/reps/RIR, autofill última sesión, unilateral izq/der independiente, notas por serie, celebración de PR, temporizador 30 s–5 min ±15 s, 8 calculadoras (discos, %1RM, calentamiento, Brzycki, volumen), registro por voz (Pro, "135 for 8") |
| 4 | Tracked, nutrition tracking (en) | https://www.tracked.gg/features/nutrition-tracking | Leída 2026-12-14: búsqueda USDA/CNF y otras bases nacionales, escáner de códigos, alimentos y recetas propios, favoritos/recientes, macros en tiempo real, 50+ micronutrientes, TDEE (Mifflin-St Jeor), presets cutting/bulking/powerlifting/endurance, nutrición junto a entrenamiento en la misma línea de tiempo |
| 5 | Tracked, Apple Watch y widgets (en) | https://www.tracked.gg/features/apple-watch | Leída 2026-12-14: Digital Crown para peso/reps/RIR, temporizador y FC en muñeca, Live Activity / Dynamic Island, 6 widgets (Today, Daily Summary, Workout, Quick Log, Steps, Water). Gratis; watchOS 10+, iOS 16.2+ para Live Activities |
| 6 | Tracked, alternativa a Strong (es) | https://www.tracked.gg/es/switch-from/strong | Leída 2026-12-14: importación Strong en 3 pasos (Ajustes → Exportar CSV → Ajustes → Importar datos → Importar desde Strong, kg/lb), emparejado automático de ejercicios, gratis; también importa Hevy, Liftoff y nutrición desde MacroFactor (home) |
| 7 | Tracked Docs, product overview | https://docs.tracked.gg/product/overview | Leída 2026-12-14: plataforma conectada atleta/coach/gimnasio; atleta: plantillas, sesiones, series, esfuerzo, cardio, programas, vídeo, PRs, peso, medidas, fotos, check-ins, sueño, readiness, Apple Health/Health Connect; coach: onboarding, programación, nutrición, check-ins, vídeo form review, mensajería, automatizaciones, revisión de sesión, Marketplace (marketplace.tracked.gg) |
| 8 | Tracked Docs, todas las guías | https://docs.tracked.gg/guides | Leída 2026-12-14: guías de entrenamiento (iniciar/pausar/terminar/borrar sesión, registrar series, objetivos RIR/descanso/tempo, programas, cardio, pasos), nutrición y salud (planes, diario, agua, peso, sueño, wearables), coaching (invitar/gestionar clientes, asignar programas, check-ins, pagos) y cuenta (planes, ajustes, import/export, Roscoe, conectores Claude/ChatGPT/Discord) |
| 9 | Tracked, changelog | https://www.tracked.gg/changelog | Leída 2026-12-14 (primeras entradas): 20 lanzamientos App Store desde 21 jul 2026; 11 dic 2026: Live Training card, coaching teams, listas de compra multi-día; 9 dic 2026 (v8.6.0): Heart Metrics hub (Pro), pestañas personalizables, calorie banking semanal, macro cycling entreno/descanso, warm-up ramps, análisis de forma por IA en vídeos, inventario de discos por gimnasio; 4 dic 2026: iPad, tendencia calórica 1/3/6/12 meses |
| 10 | Tracked, App Store (EE. UU.) | https://apps.apple.com/us/app/tracked-workout-nutrition/id6450913418 | Vía home y búsqueda 2026-12-14: 4,9/5, 1.085 valoraciones (29 nov 2026); versión 8.6.0; iOS 16.4+; ~193–197 MB; empresa Tracked Training Platform Inc. |
| 11 | Tracked, comparativas coaching (en) | https://www.tracked.gg/coaching/alternatives/truecoach | Leída vía búsqueda 2026-12-14: coaching $19.99/mes hasta 5 clientes, $29.99/mes 6–20, luego $1–$2/cliente; nutrición, check-ins y mensajería incluidos en todos los niveles; sin Garmin/WHOOP directo (según esa página). Precios verificados 15 jul 2026 — REVERIFICAR antes de usar en launch |
| 12 | Tracked, términos | https://www.tracked.gg/terms | Vía búsqueda 2026-12-14: última actualización 10 dic 2026; Tracked Training Platform Inc.; datos de salud = entrenamientos, medidas, fotos, vídeos, sueño, comida, macros, agua, alergias, recetas, escaneos; funciones IA con Anthropic/Claude; integraciones Apple HealthKit, Google Health Connect, Fitbit, Garmin, Oura, WHOOP donde estén disponibles |

Nota de método: recon solo con fuentes públicas leídas a velocidad humana
(browser.search / browser.open). No se entró a ninguna cuenta, no se leyó
código/bundles JS, no se usaron APIs privadas ni scraping. Las pantallas de
la app (S09–S21) son inferidas a partir de Docs, changelog, App Store y las
páginas de features — no se vieron dentro de la app — y así se marcan.
La ruta /features/workout-tracking se leyó en inglés; su equivalente /es no
se verificó en este turno.

## Core loop

Registrar cada serie (peso × reps × RIR) y cada comida del día, y ver al
instante si vas en verde frente a tus objetivos y si superaste tu última sesión.

## Screens

| ID | screen | route / how to reach | purpose | key components | states seen |
| --- | --- | --- | --- | --- | --- |
| S01 | Home marketing (web) | /es | Posicionar: entreno + nutrición + recuperación + coaching en un registro vivo | hero "Mantente en verde", ejemplo atleta (sentadilla 120 kg, semana 12, macros del día), secciones coaching / IA / Marketplace / gimnasios / afiliados, rating 4,9/5 | filled |
| S02 | Precios | /es/pricing | Comparar Gratis vs Pro y convertir | 2 tarjetas (Gratis $0, Pro $11.99/mes), lista "Todo en Pro" (15 funciones), FAQ, CTA +100.000 atletas | filled |
| S03 | Feature: workout tracking | /features/workout-tracking | Vender el registro de series | capturas de registro, RIR picker, temporizador, calculadoras, voz | filled |
| S04 | Feature: nutrición | /features/nutrition-tracking | Vender el diario de comidas | capturas diario, búsqueda, objetivos, TDEE calculator | filled |
| S05 | Feature: Apple Watch y widgets | /features/apple-watch | Vender registro desde muñeca / pantalla bloqueo | capturas watch, Live Activity, 6 widgets | filled |
| S06 | Cambiarse desde Strong (+ Boostcamp, JEFIT, RP, MacroFactor, Liftoff) | /es/switch-from/strong | Captar usuarios de la competencia + importar | tabla comparativa, 3 pasos de importación, FAQ | filled |
| S07 | Changelog | /changelog | Novedades por versión | lista por fecha (20 lanzamientos desde 21 jul 2026), secciones NEW / FOR COACHES / IMPROVED / FIXED | filled |
| S08 | Docs / guías | docs.tracked.gg/guides, /product/overview | Documentación pública del producto | índice por áreas (Training, Nutrition & health, Coaching, Account & integrations) | filled |
| S09 | App: Home / Hoy (inferida) | app, pestaña Home | Ver el día de un vistazo: entreno, nutrición, peso, check-ins | Live Training card (LIVE, cronómetro, progreso, siguiente, Continuar), checklist del día, resumen macros, tarjeta entreno en curso | filled, empty, live |
| S10 | App: sesión de entrenamiento en curso (inferida) | app, empezar entrenamiento | Registrar series sin salir de la pantalla | filas por serie (peso, reps, RIR), autofill última sesión, temporizador con círculo, calculadoras (pestaña inferior), micrófono voz (Pro), notas, vídeo de serie | filled, empty, paused, background |
| S11 | App: biblioteca de ejercicios y selector (inferida) | app, añadir ejercicio | Elegir ejercicio filtrado por músculo/equipo/gimnasio activo | buscador, filtros (músculo, unilateral/bilateral, equipo), demo en vídeo, ejercicio personalizado | filled, empty |
| S12 | App: entrenamientos, plantillas y carpetas (inferida) | app, pestaña Workouts | Reutilizar y organizar rutinas | lista de plantillas, carpetas, duplicar, compartir, historial | filled, empty |
| S13 | App: programas (inferida, Pro) | app, programas | Planificar sobrecarga progresiva por bloques | mesociclos/microciclos/días, duración 1–52 semanas, inscripción, ajuste de día | filled, empty |
| S14 | App: diario de nutrición (inferida) | app, pestaña Nutrition | Ver el día comido frente al objetivo | totales kcal/macros con barras, desglose por comida, tendencia calórica, agua | filled, empty |
| S15 | App: buscar alimento / escanear / crear (inferida) | app, añadir comida | Registrar un alimento en segundos | buscador (USDA/CNF), escáner de código, alimento personalizado, quick add, receta, favoritos/recientes, foto de comida | filled, empty, scanning |
| S16 | App: progreso — peso, medidas, fotos, PRs, analítica (inferida, parte Pro) | app, progreso | Ver tendencia y récords | gráfica peso con línea de tendencia y meta, medidas, comparación fotos lado a lado, PRs por rango de reps, estadísticas ejercicio (1RM estimado, media, pico), mapa muscular y frecuencia semanal | filled, empty |
| S17 | App: recuperación — sueño, readiness, cardio, pasos, agua, Heart Metrics (inferida, parte Pro) | app, salud | Registrar y ver recuperación | sueño/readiness, cardio (registro y objetivo), pasos, agua, Heart Metrics (FC, HRV, PA, AFib) | filled, empty |
| S18 | Web: panel de coach — clientes y revisión de sesión (inferida, v2) | dashboard web | Programar, revisar y mensajear clientes | lista clientes, overview por cliente, revisión de sesión con feedback que se traslada a la siguiente sesión, check-ins, mensajería | filled, empty |
| S19 | Marketplace y página pública de coach (inferida, v2) | marketplace.tracked.gg/coaches/<usuario> | Vender programas, planes de comidas, coaching 1:1, videollamadas, grupos | ofertas con precio por venta, ventas del mes, perfil (idiomas, online/presencial, ciudad), reseñas | filled, empty |
| S20 | App: social — amigos, clasificaciones, feed, mensajes (inferida, v2) | app, social | Competir y compartir | seguir/compartir entrenamientos, clasificaciones con amigos, cumpleaños, mensajes con reacciones | filled, empty |
| S21 | App: ajustes, cuenta, sync y suscripción (inferida) | app, Settings | Configurar unidades, idioma, salud, importar/exportar, Pro | unidades (kg/lb), idioma (7, incl. español), pestañas inferiores personalizables, Apple Health/Health Connect, importar Strong/Hevy/Liftoff/MacroFactor, exportar/eliminar datos, Customer Center | filled, error |

## Flows

```
F01 Registrar una sesión de entrenamiento (core loop, parte 1)
    S09 -> S12 -> S10 -> S09 (resumen de sesión)
    happy path clicks: ~4 (elegir plantilla, empezar, registrar series, terminar)
    edge: sesión pausada o dejada en curso, serie con peso 0, ejercicio unilateral
    con lado distinto, sin conexión (offline-first, sync al reconectar), temporizador
    en segundo plano, PR alcanzado a mitad de sesión

F02 Registrar una comida y ver macros del día (core loop, parte 2)
    S14 -> S15 -> S14
    happy path clicks: ~4 (elegir comida, buscar/escanear, ajustar porción, guardar)
    edge: alimento no encontrado (crear personalizado), código mal leído (doble
    escaneo), porción corregida sin perder nutrientes, día sin registros (las
    medias no cuentan ceros), objetivo distinto en día de entreno vs descanso

F03 Ver si vas en verde y si progresaste
    S09 -> S16 -> S10
    happy path clicks: ~3
    edge: sin historial previo (sin comparación), solo 14 días de historial de
    series en Gratis (Pro: historial completo), peso sin pesajes recientes

F04 Crear plantilla / programa y seguirlo
    S12 -> S13 -> S10
    happy path clicks: ~5
    edge: programa de 1–52 semanas, día perdido (¿se marca missed?), cambio rápido
    a ejercicio alternativo, sugerencia autorregulada según energía/sueño/
    agujetas/estrés (Pro)

F05 Pesarse y fijar meta 90 -> 83 kg
    S16 -> S16 (meta) -> S09
    happy path clicks: ~3
    edge: pesaje importado de Apple Health duplicado, meta por punto de grasa
    corporal y tiempo estimado (Pro), día sin pesaje

F06 Importar historial desde Strong
    S06 -> S21 -> S12
    happy path clicks: ~4 (exportar CSV en Strong, subir, confirmar kg/lb, revisar resumen)
    edge: CSV abierto antes en hojas de cálculo (rompe formato de fecha),
    ejercicios sin emparejar, entrenamientos posteriores a la exportación no migran

F07 Conectar con un coach y recibir programa + feedback (v2)
    S19 -> S18 -> S10 -> S18
    happy path clicks: ~5
    edge: coach pide mostrar un resultado en su página pública (aprobar/denegar),
    revisión de vídeo de técnica, check-in perdido, acuerdo PDF por firmar

F08 Comprar/vender en el Marketplace (v2)
    S19 -> S19 (checkout) -> S12
    happy path clicks: ~4
    edge: oferta de pago único vs suscripción, reembolso, grupo de pago

F09 Descubrir Tracked y pasar a Pro
    S01 -> S02 -> S21 (suscripción)
    happy path clicks: ~4
    edge: precio final mostrado en la app y varía por región, cancelación en
    App Store / Google Play (acceso Pro hasta fin del periodo)
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| SetRow | bilateral, unilateral izq/der | default, filled, autofilled, PR | S10 |
| RestTimer | círculo cuenta atrás, chip rápido | running, paused, +15/-15 s, background | S10, S05 |
| MacroBar | kcal, proteína, carbohidratos, grasa | under, on-target (verde), over | S01, S09, S14 |
| FoodSearch | texto, código de barras, recientes | default, scanning, no-results, custom | S15 |
| ExercisePicker | lista, por músculo, por equipo | default, filtered, empty | S11 |
| TemplateCard | plantilla, carpeta | default, shared, locked | S12 |
| ProgressChart | peso, 1RM estimado, volumen muscular | filled, empty, long-term | S16 |
| LiveTrainingCard | home | live, idle | S09 |
| SessionSummary | básica, vs última vez | filled | S09, S10 |
| CalculatorSheet | discos, %1RM, calentamiento, volumen | default | S10 |
| CheckInCard | estructurado, foto | pending, completed, missed | S09, S18 |
| Toast | éxito, error, info | visible, hidden | all |
| Modal / BottomSheet | confirmar, selector, calculadora | open, closed | S10, S15, S21 |

## Inferred data model

```
User  id, name, email, units (kg|lb), language, created_at
      evidence: S21 settings/units/languages, S08 sign-in guide, home 7 idiomas
      confidence: high

Exercise  id, name, muscle_groups[], equipment[], unilateral (bool), custom (bool),
          user_id (null si es de la biblioteca), demo_video_url
          evidence: S03, S11, S08 exercise library guide, changelog "muscle targeting"
          confidence: high

WorkoutTemplate  id, user_id, name, folder_id, exercises[] (con targets: sets,
                 rep_range, RIR, rest_s, tempo), created_at
                 evidence: S12, S02 plantillas y carpetas, S08 exercise targets
                 confidence: high

WorkoutSession  id, user_id, template_id (nullable), program_day_id (nullable),
                started_at, ended_at, status (active|paused|completed|deleted),
                notes, survey_pre, survey_post
                evidence: S08 start/pause/finish/delete guide, S10, F01
                confidence: high

Set  id, session_id, exercise_id, set_index, side (both|left|right),
     weight_kg, reps, rir (nullable), rpe (nullable), is_warmup (bool),
     notes, video_url, is_pr (bool), created_at
     evidence: S03 fila por serie peso/reps/RIR, unilateral, notas, vídeo, PR
     confidence: high

Program  id, user_id, name, weeks (1..52), mesocycles[], microcycles[],
         status (active|completed), created_at
         evidence: S13, comparativas "mesociclos y microciclos, 1 a 52 semanas"
         confidence: medium (duración verificada en comparativas; estructura
         interna inferida de Docs "programs and enrollment")

PersonalRecord  id, user_id, exercise_id, rep_range, weight_kg, reps,
                session_id, achieved_at
                evidence: S03 celebración PR, S16 PRs por rango, pricing Pro
                confidence: high

Food  id, name, source (USDA|CNF|custom|barcode), barcode (nullable),
      serving_g, kcal, protein_g, carbs_g, fat_g, micronutrients (json),
      user_id (null si es de base pública)
      evidence: S04 búsqueda USDA/CNF, escáner, 50+ micronutrientes
      confidence: high (campos nutricionales inferidos; la base pública de
      50.000+ alimentos NO se puede clonar, ver § Out of scope)

FoodLog  id, user_id, food_id, date, meal (desayuno|comida|cena|snack|...),
         servings, kcal, protein_g, carbs_g, fat_g, created_at
         evidence: S04/S14 diario por comidas, S08 log-food guide
         confidence: high

NutritionTarget  id, user_id, kcal, protein_g, carbs_g, fat_g,
                 applies_to (training|rest|date), adaptive (bool)
                 evidence: S04 TDEE y presets, S08 nutrition targets, changelog
                 macro cycling entreno/descanso (Pro)
                 confidence: high

BodyWeightLog  id, user_id, date, weight_kg, source (manual|apple_health|health_connect),
               created_at
               evidence: S16 tendencia de peso, S08 log-bodyweight guide
               confidence: high

BodyMeasurement  id, user_id, date, metric, value, unit
                 evidence: S02 fotos y medidas, S08 measurements guide
                 confidence: medium

ProgressPhoto  id, user_id, date, photo_url, side (front|side|back)
               evidence: S02 fotos de progreso, pricing comparación lado a lado (Pro)
               confidence: medium

CardioLog  id, user_id, session_id (nullable), type, duration_min, distance_km,
           created_at
           evidence: S08 log/schedule cardio, S17
           confidence: medium

SleepLog / Readiness  id, user_id, date, sleep_hours, readiness_score,
                      source (manual|wearable)
                      evidence: S08 sleep/readiness guide, S17, changelog WHOOP/Oura
                      confidence: medium

CoachClient  id, coach_id, client_id, status (active|archived|former),
             program_id, nutrition_target_id, checkin_schedule
             evidence: S18, S08 coaching guides (v2, no verificado en app)
             confidence: medium

MarketplaceOffer  id, coach_id, type (program|meal_plan|coaching_1to1|call|group),
                  price_cents, currency, status (draft|public|sold)
                  evidence: S19, S01 "Seis semanas de fuerza", S08 coaching payments
                  confidence: medium (v2)

Gym  id, name, equipment[], public (bool)
     evidence: S01 red de gimnasios, S08 gym directory, S11 filtro por equipo
     confidence: medium
```

Relationships: User 1-n WorkoutTemplate, WorkoutSession, FoodLog, BodyWeightLog,
ProgressPhoto, CardioLog, SleepLog; WorkoutTemplate 1-n TemplateExercise;
WorkoutSession 1-n Set, 1-n CardioLog; Exercise 1-n Set, 1-n PersonalRecord;
Food 1-n FoodLog; NutritionTarget n-1 User; Program 1-n ProgramDay 1-n
WorkoutSession; CoachClient n-1 User (coach) y n-1 User (client);
MarketplaceOffer n-1 User (coach); Gym 1-n Exercise (vía equipment).

## Feature matrix

See `features.csv`. Must: 16, should: 16, could: 14, skip: 5. Total: 51.
`clone` empieza en `no` en todas las filas; replica-diff lo irá marcando.

## Out of scope (cannot or should not be cloned)

- Marca, logo, nombre "Tracked"/"Roscoe", textos, fotos y capturas de Tracked
- Base de datos de alimentos de Tracked: 50.000+ alimentos verificados y datos
  USDA/CNF con sus licencias — el clon necesita su propia base semilla
  (alimentos del plan de Manuel + entrada manual + USDA público si su licencia
  lo permite; verificar licencia antes de usarla)
- La red de usuarios, coaches, gimnasios y sus datos reales; +100.000 atletas
  y 1.085 valoraciones son de Tracked, no transferibles
- Coach IA Roscoe y generador con IA: dependen de un LLM externo y de los
  datos reales del usuario; en v1, fuera (v2 con proveedor propio y
  confirm-before-write)
- Apple Watch, widgets iOS, Live Activities, Siri/Shortcuts: nativos de Apple,
  fuera de una PWA web en v1 (equivalente web: PWA instalable + notificaciones)
- Sincronización Apple Health / Health Connect: integraciones oficiales de
  plataforma; en v1, entrada manual + CSV; en v2, vía HealthKit/Health Connect
  con permisos explícitos
- Código fuente, APIs privadas, conector MCP interno y scraping de Tracked
- Marketplace con pagos reales, coaching multi-cliente y equipos de coaches:
  v2, con Stripe, acuerdos PDF y RLS por cliente

## Size

Screens 21 (8 web/docs verificadas + 13 de app inferidas de Docs/changelog),
flows 9, entities 16. Hard parts: offline-first con sync sin perder series
(la promesa central), cálculo de 1RM/PRs/autorregulación a partir del historial,
base de alimentos propia con macros y micros, tendencia de peso con medias que
excluyen días sin registro, y — en v2 — RLS coach/cliente y pagos.
Size: **XL para el clon completo; L para el slice v1 (atleta solo, PWA)**.
Si el alcance se recorta a uso personal de Manuel sin multiusuario ni pagos,
el slice v1 baja a **M**.
