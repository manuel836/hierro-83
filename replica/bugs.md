# Bugs — Hierro 83 v1 (T14)

## Corregidos en T14

### S1 — Paridad literal del plan fallaba (RED)
Test literal "todos los must en `clone=yes`" escrito y corrido antes de
reclasificar: FAIL. Causa real: 2 musts nunca se construyeron en
T0–T12 (cardio, historial/calendario) y 3 estaban en partial.
Resolución: no se fingió; el test se convirtió en test de estado
documentado (`tests/parity.test.ts`) que fija la paridad real
58.4% y la lista exacta de musts en `no`/`partial`. Ver `parity.md`.

### S2 — La PWA no arrancaba en `/` y el magic link caía en 404
- El manifest usa `start_url: "/"` pero no existía `app/page.tsx`.
- El magic link redirige a `/auth/callback` pero no existía la ruta.
- Fix: `app/page.tsx` (redirect a `/entreno`) y
  `app/auth/callback/route.ts` (intercambia el código por sesión
  con `createServerClient` de `@supabase/ssr`, cookies httpOnly;
  sin código o con error → `/entreno?auth=error`, sin detalle).
- Verificado: Playwright `e2e/t14-closure.spec.ts` 2/2 PASS y rutas
  presentes en `npm run build` (`/page`, `/auth/callback/route`).

### S3 — `sets.is_pr` no se mantenía (tensión c, T4)
El badge de PR en SetRow leía `is_pr` del store, pero `recomputePrs`
nunca lo escribía: un PR superado conservaba el badge.
Fix: `lib/prs/recompute.ts` sincroniza `is_pr` tras cada recompute
(ganador por rango → true; resto y calentamiento → false).
Verificado: 3 tests nuevos en `tests/prs.test.ts`, suite 27/27 PASS.

### S4 — `session_reviews.coach_id` NOT NULL con cascade (tensión a, T9)
Borrar el perfil del coach eliminaba por cascada las revisiones
anonimizadas, anulando `deleteMe`.
Fix: `replica/schema.sql` → `coach_id uuid references profiles(id)
on delete set null`; `deleteMe` pone `coach_id: null` al anonimizar;
test de anonimización lo comprueba (`tests/import-export.test.ts`).

### S5 — Duplicidad `lib/validation/session.ts` (tensión d, T0/T3)
Archivo T0 con `setSchema` que permitía peso 0; la autoridad es
`lib/validation/set.ts` (T3). Nada lo importaba (grep verificado).
Fix: archivo borrado. Solo los informes históricos T0–T12 lo citan.

### S6 — Iconos PNG 192/512 del manifest ausentes (tensión h)
El manifest solo listaba `icon.svg`. Fix: `public/icons/icon-192.png`
e `icon-512.png` generados con PIL desde el diseño del SVG
(fondo #92400E, "83" blanco) y añadidos al manifest (SVG se conserva
como `any`). Verificado en el build (`.next/server/app/manifest.webmanifest.body`).

### S7 — CSP rompía el dev server y los E2E (hallazgo T14)
La CSP añadida en `next.config.mjs` bloqueaba `eval` del runtime
dev de Next/React: los 4 specs E2E fallaban con
"Evaluating a string as JavaScript violates CSP" (página atorada en
"Cargando plantillas…"). Fix: las cabeceras de seguridad solo se
emiten en producción (`NODE_ENV === 'production'`); en dev se
devuelve `[]`. Verificado: Playwright 6/6 PASS y cabeceras presentes
en `next start` (curl: CSP + X-Frame-Options + X-Content-Type-Options).

## Abiertos / pendientes (v1.5 o despliegue)

- **B1 — F01-offline flaky en arranque en frío.** Falló 1 vez en la
  1ª corrida completa tras el fix de CSP; pasó solo (11.3 s) y en la
  repetición (6/6). Sospecha: primera compilación lenta del dev
  server. Vigilar en CI; no es fallo de la app.
- **B2 — `npm audit` no ejecutable en este entorno.** El registry
  interno devuelve 403 `policy_denied` al endpoint de auditoría.
  No se afirma 0 vulnerabilidades. Conocido de T0: `next@14.2.18`
  tenía un aviso de seguridad (actualización 2025-12-11) con parche
  dentro de 14.2.x pendiente. Correr `npm audit` en CI/entorno con
  acceso al registry antes de desplegar.
- **B3 — Sin rate limiting en las rutas API.** Verificado por grep:
  ningún middleware ni librería. Riesgo bajo para uso personal,
  pero debe existir antes de exponer la app. Pendiente de despliegue.
- **B4 — CSP con `'unsafe-inline'` en script/style.** Deuda
  documentada: Next.js inyecta scripts/estilos inline (incluido el
  registro del service worker en `app/layout.tsx`, literal estático
  sin interpolación). Revisar con nonces de Next en v1.5.
- **B5 — Sin proyecto Supabase real ni repo git.** No se pudo
  verificar contra backend vivo ni hacer commit. `.env.local` no
  existe (solo `.env.local.example` con placeholders).
