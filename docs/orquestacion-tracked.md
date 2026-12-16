# Orquestación: clon clean-room de Tracked — Replica + Superpowers + ECC

Fecha: 2026-12-14 · Estado: **recon + plan hechos; nada construido todavía**
Proyecto: `~/workspace/tracked-replica/` · Recon: `replica/recon.md` ·
matriz: `replica/features.csv`
Original: https://www.tracked.gg/es (app nativa iOS/Android; web solo marketing
+ docs + panel de coach). Clon: funcionalidad y flujo, clean-room. No se copia
marca, logo, textos, fotos, base de alimentos ni código de Tracked.

## 1. Qué aporta cada pack (roles claros)

| Pack | Aporta | No hace |
| --- | --- | --- |
| **Replica** (`~/workspace/custom-skills/replica_skills/`, clon en `~/workspace/github-skills/replica-skill/`) | recon (`replica-recon`, hecho), arquitectura (`replica-architect`), diseño (`replica-design`), build pantalla a pantalla (`replica-build`), backend (`replica-backend`), test (`replica-test`), diff de paridad (`replica-diff`), entrepreneur / research de usuarios (`replica-entrepreneur`), brand (`replica-brand`), launch (`replica-launch`), deploy (`replica-deploy`) | No toca nada de Tracked: ni bundles, ni APIs privadas, ni scraping |
| **Superpowers** (`~/workspace/custom-skills/`, clon en `~/workspace/github-skills/superpowers/`) | `brainstorming` (qué quiere Manuel y por qué, antes de construir), `writing-plans` (plan por tareas con tests, firmas y archivos exactos), TDD + `subagent-driven-development` (un subagente por tarea + revisión por tarea + revisión final de rama), `verification-before-completion` (ninguna afirmación de "hecho" sin evidencia fresca: comando corrido, salida leída, exit code) | No decide el alcance por Manuel; las 3 preguntas Replica (§5) las responde él |
| **ECC** (`~/workspace/github-skills/ecc/`, solo texto leído) | `delivery-gate` (puerta mecánica: no declarar terminado sin checks de calidad y captura de aprendizaje), `security-review` (checklist: secretos en env vars, validación con zod, queries parametrizadas / RLS en Supabase, tokens en cookies httpOnly, CSP, rate limiting, errores genéricos, `npm audit`), agentes `planner` / `architect` / `tdd-guide` / `code-reviewer` / `security-reviewer` / `database-reviewer` / `typescript-reviewer` / `react-reviewer` como revisores por tarea | No se ejecutan sus scripts/hooks/instaladores sin aprobación explícita de Manuel en conversación (regla de la skill local) |

Principio de orquestación (patrón ya usado por Manuel en nutrición y
powerlifter): **investigadores paralelos → verificadores independientes →
auditores → fusión → entrega final**. Aquí: Replica investiga (recon),
Superpowers planea y ejecuta por tareas con revisión, ECC audita (seguridad
+ delivery-gate) antes de cada entrega.

## 2. Stack propuesto

**Next.js (App Router) + TypeScript + Tailwind + Postgres/Supabase, PWA
offline-first** — mismo stack que Mesa Libre (patrón conocido en este
workspace: Supabase Auth + RLS, Resend para correo, Vercel para deploy).

Por qué este stack y no otro:

- **PWA web en vez de app nativa:** Tracked real es nativa iOS/Android, pero
  Manuel usa iPhone y necesita registrar en el gimnasio con mala cobertura;
  una PWA instalable cubre el slice v1 (registro + nutrición + peso) sin
  pagar cuentas de desarrollador ni esperar revisión de tienda, y se puede
  envolver después (Capacitor) si decide ir a tienda. Si Manuel exige
  Apple Watch / widgets / HealthKit, la PWA no llega: habría que pasar a
  nativa (Swift/React Native) — eso es una de las preguntas de alcance (§5).
- **Offline-first real:** IndexedDB (Dexie) como store local primero +
  cola de sync a Supabase al reconectar. Es la promesa central de Tracked
  ("todo tu historial vive en tu dispositivo") y el riesgo técnico nº 1:
  una serie perdida en el gimnasio es el fallo que mata la app.
- **Supabase:** Auth (email link, como Tracked), Postgres con RLS por
  `auth.uid() = user_id` en todas las tablas de salud, Storage para fotos
  de progreso (con URLs firmadas de corta duración, como hace Tracked con
  vídeos), Realtime opcional en v2 para coach.
- **Sin pagos en v1:** el slice v1 es uso personal; Pro/Marketplace/Stripe
  quedan para v2 y su decisión de modelo de negocio.

Alternativas descartadas (para el registro): app 100 % local sin backend
(pierde sync entre dispositivos y backup; se descarta salvo que Manuel
quiera solo-un-dispositivo); Flutter/RN desde el día 1 (más coste, mismo
v1, y retrasa el valor); Firebase (menos control de RLS/SQL que Supabase
para el modelo de datos inferido).

## 3. Orden de trabajo por tareas (después de que Manuel confirme §5)

Fase 0 — Decisión (este turno → siguiente mensaje de Manuel)
: 0.1 Manuel responde las 3 preguntas Replica (§5). 0.2 Brainstorming
  corto: por qué lo quiere, qué éxito parece (ej. "registrar mis 6 días
  sin fricción y ver 90→83 kg"), no-objetivos. 0.3 Diseño aprobado
  (Superpowers: nada se construye antes de aprobar el design doc).

Fase 1 — Architect (Replica)
: 1.1 Schema SQL real desde el modelo inferido de `replica/recon.md`
  (16 entidades; RLS por usuario; índices en `(user_id, date)` y
  `(exercise_id, achieved_at)` para PRs). 1.2 Rutas por flujo F01–F06.
  1.3 Semilla propia: biblioteca de ejercicios del plan de Manuel
  (sentadilla, banca, peso muerto + accesorios) y alimentos de su plan
  v3.1 (2.600 kcal, 200/270/80) — **datos propios, no de Tracked**.
  Revisión ECC `database-reviewer` + `security-review` del schema.

Fase 2 — Design (Replica)
: 2.1 Tokens + componentes de `replica/recon.md` (SetRow, RestTimer,
  MacroBar, FoodSearch, ProgressChart, LiveTrainingCard). Marca propia
  (nombre, paleta, logo brief) vía `replica-brand` — nunca verde/marca
  de Tracked. 2.2 Estados vacío/cargado/lleno/error/offline por pantalla.

Fase 3 — Build v1, por vertical slice con TDD (Superpowers)
: Plan con `writing-plans` (un plan por subsistema: entreno, nutrición,
  progreso), ejecución con `subagent-driven-development`: un subagente
  por tarea, revisión por tarea, revisión final de rama.
  Orden: 3.1 App shell + auth + ajustes (S21). 3.2 Registro de sesión
  F01 (S10+S11+S12) con temporizador y autofill. 3.3 Diario nutrición
  F02 (S14+S15) con objetivos de Manuel. 3.4 Progreso F03/F05 (S16:
  peso, PRs, resumen vs última vez). 3.5 Offline-first + sync + import
  CSV Strong F06. 3.6 Historial/calendario.
  Cada tarea: test que falla → implementación mínima → test que pasa →
  commit (TDD, cobertura objetivo ≥80 % según ECC).

Fase 4 — Backend (Replica)
: 4.1 Migraciones Supabase + RLS + Storage fotos. 4.2 Exportar datos
  (el usuario puede llevarse todo). 4.3 Checklist ECC `security-review`
  completo antes de exponer nada (sin secretos en código, validación
  zod en borde, rate limiting, errores genéricos).

Fase 5 — Test + Diff (Replica + Superpowers + ECC)
: 5.1 `replica-test`: click-through de F01–F06 + edge cases del recon
  (sesión pausada, peso 0, día sin registros, CSV con fecha rota).
  5.2 `replica-diff`: puntuación de paridad ponderada (must > should >
  could) contra `features.csv`; la lista de faltantes sale en orden de
  build. 5.3 `verification-before-completion`: re-verificar cada cifra
  y cada flujo con comando/salida fresca antes de afirmar que pasa.
  5.4 ECC `delivery-gate`: no declarar terminado sin checks + registro
  de aprendizaje/decisiones del proyecto.

Fase 6 — Entrepreneur + Brand + Launch (v1 personal: ligera; v2: completa)
: 6.1 `replica-entrepreneur`: qué odian los usuarios de trackers en
  reseñas públicas (App Store, Reddit) y qué falta — solo si el objetivo
  pasa a ser producto para vender. 6.2 `replica-brand`: barrido de marca
  (nada de Tracked/Roscoe). 6.3 `replica-launch`: landing + precios
  propios (no copiar $11.99/mes sin decidir modelo) + páginas legales
  (privacidad de datos de salud, aviso "no es consejo médico").

Fase 7 — Deploy (Replica)
: 7.1 Preflight (tests verdes, must-haves de paridad, rebrand limpio,
  legales arriba). 7.2 Vercel + Supabase prod + env vars. 7.3 PWA
  instalable (manifest, service worker, iconos propios).

V2 (solo si Manuel lo decide): programas periodizados (F04), Roscoe con
LLM propio + confirm-before-write, coaching multi-cliente + Marketplace
(F07/F08, Stripe), Apple Health / Health Connect, Apple Watch.

## 4. Verificación de cifras (hecha en este turno, 2026-12-14)

| Cifra | Valor | Fuente | Estado |
| --- | --- | --- | --- |
| Pro | $11.99/mes | https://www.tracked.gg/es/pricing | Verificado en página |
| Gratis | $0/siempre, registro ilimitado de entrenamientos | misma | Verificado |
| Funciones Pro | 15 (Roscoe, generador IA, voz, programas, PRs, estadísticas, historial completo, tendencias peso, hitos grasa, análisis muscular, fotos, calculadoras, clasificaciones, cambio rápido, encuestas) | misma | Verificado |
| Rating | 4,9/5, 1.085 valoraciones, App Store EE. UU. al 29 nov 2026 | https://www.tracked.gg/es | Verificado (fecha en la propia página) |
| Atletas | +100.000 | /es/pricing FAQ | Verificado (afirmación del vendor) |
| Coaching | $19.99/mes hasta 5 clientes; $29.99/mes 6–20; luego $1–$2/cliente | comparativas coaching | Secundario: verificado por Tracked el 15 jul 2026 — REVERIFICAR antes de launch |
| Alimentos | 50.000+ verificados; USDA/CNF | /features/nutrition-tracking | Verificado (afirmación del vendor; base NO clonable) |
| Idiomas | 7 (EN, DE, ES, FR, IT, PL, PT) | home (búsqueda) | Verificado |
| Versión | 8.6.0 (9 dic 2026); 20 lanzamientos desde 21 jul 2026 | /changelog + App Store | Verificado |
| Fundadores | Keenan Malloy y Jackson Malloy | home | Verificado |

Inferencia marcada como tal en `replica/recon.md`: las 13 pantallas de app
(S09–S21) se infieren de Docs/changelog/App Store/features, no se vieron
dentro de la app (no hay cuenta de Manuel en Tracked y no se entró a
ninguna). No se inventó ninguna pantalla fuera de esas fuentes.

## 5. Pendiente de decisión de Manuel antes de architect/build

1. **Plataforma:** ¿PWA web instalable (recomendado para v1) o app nativa
   iOS/Android? (La PWA no da Apple Watch, widgets ni HealthKit.)
2. **Slice v1:** ¿solo atleta autodirigido (entreno + nutrición + PRs +
   peso) o incluir programas periodizados desde el inicio?
3. **Para quién:** ¿uso personal (tus datos y tu plan v3.1 como semilla)
   o producto para vender (multiusuario, pagos, legal, Marketplace)?

Sin esas tres respuestas no se pasa a architect/build (regla Replica +
Superpowers brainstorming: nada se construye antes de aprobar el diseño).

## 6. Riesgos y límites honestos

- El clon completo es **XL**; el slice v1 es **L** (M si es solo personal
  sin multiusuario). No prometer clon perfecto.
- Lo más difícil: offline-first sin perder series; PRs/1RM/autorregulación
  desde el historial; base de alimentos propia; RLS coach/cliente en v2.
- Datos de salud: cifrado, RLS, exportar/eliminar, aviso de no-consejo
  médico; ECC `security-review` antes de cualquier deploy.
- Términos de Tracked (actualizados 10 dic 2026) cubren su servicio; este
  proyecto trabaja solo con fuentes públicas y no usa cuenta de Tracked.
