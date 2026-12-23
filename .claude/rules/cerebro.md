# Cerebro del proyecto

Hechos comprobados que ahorran trabajo la próxima vez. Máximo 80 renglones: al agregar, fusiona o borra lo viejo. Sin contraseñas, claves ni datos personales. El repositorio es público.

Hierro 83 es una PWA personal de entreno, nutrición y coaching: Next.js 14 (App Router), TypeScript, Tailwind, Supabase y Dexie. «Tracked» es la app original cuya funcionalidad replica, sin copiar marca, textos, datos ni código. Comprobado el 2026-12-23.

## Mapa: dónde está cada cosa

- Pantallas: `app/(tabs)/{entreno,nutricion,progreso,ajustes}`, `app/coach`. `/` redirige a `/entreno`. No hay menú de navegación, enlace a `/coach` ni pantalla de login.
- API: `app/api/**/route.ts` valida con `lib/validation/*` (zod) y llama a un store de `lib/*/store.ts`. Los stores reciben el cliente Supabase como parámetro; las pruebas pasan uno falso.
- Sesión de usuario: `lib/db/supabase.ts`, `lib/auth/magic-link.ts`, `app/auth/callback/route.ts`.
- Sin conexión: `lib/db/dexie.ts` (tablas locales), `lib/sync/queue.ts` (cola, push, pull, conflictos), `components/SyncBadgeLive.tsx`, `public/sw.js`.
- Entreno: `lib/sessions/store.ts`, `lib/templates/`, `lib/exercises/`; PRs y 1RM en `lib/prs/`; calculadoras en `lib/calculators/`; videos en `lib/video/`.
- Nutrición: `lib/nutrition/`, `lib/foods/`. Peso: `lib/weight/`. Agua y sueño: `lib/wellbeing/`.
- Coach: `lib/coach/{store,review,checkins,messages}.ts`.
- `lib/import/strong.ts`: importa el CSV de Strong, y también exporta, borra la cuenta (`deleteMe`) y maneja el perfil.
- Base de datos: `supabase/migrations/0001_init.sql` (23 tablas, 45 políticas RLS) y `0002_seed.sql`.
- Diseño: los tokens del encabezado de `DESIGN.md` son la fuente; `scripts/contrast.mjs` los lee.
- Documentos: `PRODUCT.md` (alcance), `DECISIONS.md` (porqués), `replica/bugs.md` (errores), `replica/features.csv` (paridad), `docs/deploy-checklist.md` (despliegue).

## Comandos que funcionan

- Instalar: `npm ci`.
- Pruebas: `npm test` (337 en 16 archivos, 3 s). Una sola: `npx vitest run tests/sync.test.ts`.
- Tipos: `npx tsc --noEmit`. No hay script de lint ni de typecheck, ni CI.
- Compilar: `npm run build` (funciona sin variables de entorno). Contraste: `npm run contrast`.
- E2E: `npx playwright test --trace off` (6 pruebas, 17 s). Levanta `next dev` en el puerto 3000 y simula `/api/*`, así que no prueba el backend.
- Variables (`.env.local.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`.

## Decisiones y su porqué

- Guardar primero en local; `client_id` evita duplicados al reintentar. El peso usa (usuario, día) porque su tabla no tiene `client_id`.
- Un cambio vacío o más viejo nunca pisa al servidor: se marca como conflicto, para no perder series en silencio.
- Una sesión en curso por usuario; una pausada también bloquea otra nueva (409).
- `sets.is_pr` es la verdad del PR y la mantiene `recomputePrs`, no la pantalla. El calentamiento no cuenta para PRs, volumen ni autollenado.
- Un día sin registro es vacío, no cero: queda fuera de las medias.
- La banca se muestra siempre como 1RM estimado, nunca de competencia.
- Nadie puede ser su propio coach (`coach_is_not_client`). Al borrar un coach, sus revisiones se conservan sin autor.
- Las series se validan solo en `lib/validation/set.ts`.
- Fechas en UTC; la fecha local usa America/Mexico_City.
- No agregar funciones que el usuario no pidió. Programas periodizados (F04) van en v1.5.

## Trampas: síntoma, causa y solución

- Toda la API responde 401 aun con sesión válida: `getSupabaseClient()` usa `createBrowserClient` también en el servidor y no lee cookies. Probado con un Supabase simulado: la misma cookie sí funciona con `createServerClient`. Falta un cliente de servidor por petición, como el de `app/auth/callback/route.ts`. Ni las pruebas ni los e2e lo detectan, porque simulan esa parte.
- E2E falla con «Executable doesn't exist» en la nube: Playwright 1.66 busca otra versión del navegador. Usa una configuración temporal con `launchOptions.executablePath: '/opt/pw-browsers/chromium'`; así pasan 6 de 6.
- Los e2e se caen al tocar `next.config.mjs`: una CSP sin `unsafe-eval` rompe `next dev`. Las cabeceras de seguridad van solo en producción.
- Cambiar el esquema o la semilla: `replica/*.sql` y `supabase/migrations/*.sql` son copias con distinto encabezado; edita ambas. No corras 0001 ni 0002 dos veces en la misma base.
- `tests/parity.test.ts` falla al cambiar `replica/features.csv`: fija la paridad en 58.4%. Actualiza ambos.
- Documentos viejos: `docs/deploy-checklist.md`, `DECISIONS.md` y `replica/bugs.md` (B2, B5) dicen que no hay git, despliegue ni `npm audit`; ya hay los tres.

## Pendientes

- Arreglar la sesión en la API (primera trampa) y crear la pantalla de login; nada en la interfaz llama a `/api/auth/magic-link`.
- Conectar lo que falta sin conexión: solo las series se guardan así. `saveFoodLogOffline`, `saveWeightLogOffline` y `applyPulledChanges` no se usan en pantalla.
- `npm audit --omit=dev`: 1 crítica (`next` 14.2.18) y 2 altas (`postcss`, `zod`).
- No hay límite de peticiones en la API, aunque `replica/architecture.md` lo especifica.
- v1.5: cardio, historial y calendario, F04, página Hoy, pantalla de check-ins.
- Sin comprobar: si el Supabase de producción tiene las migraciones y los buckets `progress-photos` y `set-videos`.
