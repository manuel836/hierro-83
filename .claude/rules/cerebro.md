# Cerebro del proyecto

Hechos comprobados que ahorran trabajo la próxima vez. Máximo 80 renglones: al agregar, fusiona o borra lo viejo. Sin contraseñas, claves ni datos personales. El repositorio es público.

Hierro 83 es una PWA personal de entreno, nutrición y coaching: Next.js 14 (App Router), TypeScript, Tailwind, Supabase y Dexie. «Tracked» es la app original cuya funcionalidad replica, sin copiar marca, textos, datos ni código. Comprobado el 2026-12-23.

## Mapa: dónde está cada cosa

- Pantallas: `app/(tabs)/{entreno,nutricion,progreso,ajustes}`, `app/coach`. `/` redirige a `/entreno`. Acceso por enlace de correo en `/entrar`. No hay menú de navegación ni enlace a `/coach`.
- API: `app/api/**/route.ts` valida con `lib/validation/*` (zod) y llama a un store de `lib/*/store.ts`. Los stores reciben el cliente Supabase como parámetro; las pruebas pasan uno falso.
- Sesión: `lib/db/supabase-server.ts` (rutas, un cliente por petición), `lib/db/supabase.ts` (solo navegador), `lib/auth/`, `app/auth/callback/route.ts` (llama a `ensure_profile`).
- Sin conexión: `lib/db/dexie.ts` (tablas locales), `lib/sync/queue.ts` (cola, push, pull, conflictos), `components/SyncBadgeLive.tsx`, `public/sw.js`.
- Entreno: `lib/sessions/store.ts`, `lib/templates/`, `lib/exercises/`; PRs y 1RM en `lib/prs/`; calculadoras en `lib/calculators/`; videos en `lib/video/`.
- Nutrición: `lib/nutrition/`, `lib/foods/`. Peso: `lib/weight/`. Agua y sueño: `lib/wellbeing/`.
- Coach: `lib/coach/{store,review,checkins,messages}.ts`.
- `lib/import/strong.ts`: importa el CSV de Strong, y también exporta, borra la cuenta (`deleteMe`) y maneja el perfil.
- Base de datos: `supabase/migrations/0001_init.sql` (23 tablas y RLS), `0002_seed.sql` y `0003_auth_storage.sql` (perfil al entrar, permisos, PRs y buckets).
- Diseño: los tokens del encabezado de `DESIGN.md` son la fuente; `scripts/contrast.mjs` los lee.
- Documentos: `PRODUCT.md` (alcance), `DECISIONS.md` (porqués), `replica/bugs.md` (errores), `replica/features.csv` (paridad), `docs/deploy-checklist.md` (despliegue).

## Comandos que funcionan

- Instalar: `npm ci`.
- Pruebas: `npm test` (349 en 17 archivos, 3 s). Una sola: `npx vitest run tests/sync.test.ts`.
- Tipos: `npx tsc --noEmit`. No hay script de lint ni de typecheck, ni CI.
- Compilar: `npm run build` (funciona sin variables de entorno). Contraste: `npm run contrast`.
- E2E: `npx playwright test --trace off` (6 pruebas, 17 s). Levanta `next dev` en el puerto 3000 y simula `/api/*`, así que no prueba el backend.
- E2E reales: `npx supabase start` (Docker), `.env.local` con sus datos y `npx playwright test -c playwright.live.config.ts`. Úsalas al tocar API, base o sesión: hallaron fallas que las simuladas ocultaban. Correos de prueba en http://127.0.0.1:54324.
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

- La API responde 401 con sesión válida: la ruta usa el cliente del navegador. En `app/**/route.ts` va siempre `getServerSupabaseClient()`; `tests/server-session.test.ts` lo vigila.
- Las filas semilla son de la primera cuenta que entra; las demás empiezan sin plantillas, y la app no tiene pantalla para crearlas.
- En la nube, Docker viene apagado: arráncalo con `dockerd` antes de `supabase start`.
- E2E falla con «Executable doesn't exist» en la nube: Playwright 1.66 busca otra versión del navegador. Usa una configuración temporal con `launchOptions.executablePath: '/opt/pw-browsers/chromium'`; así pasan 6 de 6.
- Los e2e se caen al tocar `next.config.mjs`: una CSP sin `unsafe-eval` rompe `next dev`. Las cabeceras de seguridad van solo en producción.
- Cambiar el esquema o la semilla: `replica/*.sql` y `supabase/migrations/*.sql` son copias con distinto encabezado; edita ambas. No corras 0001 ni 0002 dos veces en la misma base.
- `tests/parity.test.ts` falla al cambiar `replica/features.csv`: fija la paridad en 58.4%. Actualiza ambos.
- Documentos viejos: `docs/deploy-checklist.md`, `DECISIONS.md` y `replica/bugs.md` (B2, B5) dicen que no hay git, despliegue ni `npm audit`; ya hay los tres.

## Pendientes

- Producción sin base de datos: el proyecto Supabase al que apunta Vercel ya no existe (2026-12-23). Falta elegir proyecto, aplicar 0001 a 0003 y cambiar las variables.
- Crear plantillas desde la app.
- Conectar lo que falta sin conexión: solo las series se guardan así. `saveFoodLogOffline`, `saveWeightLogOffline` y `applyPulledChanges` no se usan en pantalla.
- `npm audit --omit=dev`: 1 crítica (`next` 14.2.18) y 2 altas (`postcss`, `zod`).
- No hay límite de peticiones en la API, aunque `replica/architecture.md` lo especifica.
- v1.5: cardio, historial y calendario, F04, página Hoy, pantalla de check-ins.
- Sin comprobar contra Supabase real: flujo de coach, importar Strong, subir videos y sincronizar sin conexión.
