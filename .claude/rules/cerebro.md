# Cerebro del proyecto

Hechos comprobados que ahorran trabajo la próxima vez. Máximo 80 renglones y 8,000 caracteres: se carga en cada sesión, así que el detalle va en los otros dos documentos. Sin contraseñas, claves ni datos personales: el repositorio es público.

Hierro 83 es una PWA personal de entreno, nutrición y coaching: Next.js 16 (App Router), React 19, TypeScript, Tailwind, Neon y Dexie. «Tracked» es la app original cuya funcionalidad replica, sin copiar marca, textos, datos ni código.

- **Antes de tocar un tema, busca su apartado en `docs/mapa.md`** (dónde está cada cosa y sus reglas).
- **Si algo falla o vas a migrar, probar o publicar, busca en `docs/trampas.md`** (fallas ya resueltas, comandos y porqués).

## Mapa: dónde está cada cosa

- Pantallas en `app/(tabs)/` y `app/coach`; API en `app/api/**/route.ts`, que valida con `lib/validation/*` (zod) y llama a un store de `lib/*/store.ts`. Los stores reciben el cliente de datos como parámetro.
- Base y sesión: `lib/db/`, `lib/auth/`, `lib/storage/s3.ts`, `db/migrations/`. Sin conexión: `lib/offline/`, `public/sw.js`.
- Entreno: `lib/sessions/`, `lib/cardio/`, `lib/programs/`, `lib/planner/`, `lib/prs/`, `lib/stats/`, `lib/goals/`, `lib/meet/`, `lib/technique/` (video).
- Comida: `lib/nutrition/`, `lib/foods/`, `lib/nutriplan/`, `lib/kitchen/`, `lib/market/` (súper).
- Ambos: `lib/weekly/` (revisión), `lib/wellbeing/` (sueño y agua), `lib/ai/`, `lib/backup/` (respaldo), `lib/limits/` (topes por cuenta; el de acceso, en `lib/auth/attempts.ts`), `lib/import/strong.ts` (exportar y borrar la cuenta).
- Documentos: `PRODUCT.md` (alcance), `DESIGN.md` (aspecto), `DECISIONS.md` (porqués), `docs/evidencia-*.md`, `docs/mejoras.md`, `docs/superpowers/specs/` (diseños).

## Comandos que funcionan

- Instalar: `npm ci`. Pruebas: `npm test` (1 min; una sola: `npx vitest run tests/sync.test.ts`). Tipos: `npx tsc --noEmit`. Compilar: `npm run build`. Contraste: `npm run contrast`. No hay lint ni CI.
- Simuladas: `npx playwright test --trace off`. Con base real: `node dev/backend/start.mjs` (Docker) y `npx playwright test -c playwright.live.config.ts`. Úsalas al tocar API, base o sesión: hallan fallas que las simuladas ocultan.
- En la nube, Playwright necesita `launchOptions.executablePath: '/opt/pw-browsers/chromium'` en una configuración temporal, y Docker se arranca con `dockerd`.

## Decisiones que no se cambian sin preguntar

- Una mejora a la vez y solo con autorización de la persona. No agregar funciones que no pidió.
- Neon y no Supabase: la cuenta de Supabase del usuario es de otro proyecto. Sin planes de pago.
- Guardar primero en local; `client_id` evita duplicados. Un cambio vacío o más viejo nunca pisa al servidor.
- El modelo de IA solo entiende: gramos, precios y plan salen de la app. Con `tracking: 'portions'` no se muestra ni una caloría.
- La condición de salud y las señales nunca se guardan, solo su efecto; las molestias, nunca en `workout_sessions` (las lee el coach). El coach lee solo lo de `SHARED` (`lib/coach/week.ts`): si cambia, cambian las políticas.
- RepDB, Open Food Facts y PROFECO van con su crédito; las imágenes de RepDB, jamás en este repositorio.
- Recuperar un respaldo solo agrega lo que falta: nunca cambia ni borra.

## Lo que más se olvida

- Toda tabla nueva con datos de la persona se suma a exportar y borrar (`lib/import/strong.ts`) y a `lib/backup/tables.ts`; nace con todos los permisos para `authenticated`: `revoke all` antes de los `grant`. Luego, «Refresh schema cache» en Neon.
- Toda lectura de `food_logs`, `sets` y `workout_sessions` filtra `deleted_at`. En un insert múltiple, las mismas claves en todas las filas.
- En un programa, un ejercicio que no es de la biblioteca va como `propio:<id>` (`lib/coach/routine.ts`): todo lo que busque por slug debe aguantarlo.
- `NutriAnswers.fat` falta en los planes viejos: la grasa de hoy se lee con `fatPctNow` y al cambiar el peso se usa `atWeight` (`lib/nutriplan/body.ts`).
- Toda clave de `localStorage` empieza con `h83-`: `lib/device.ts` las borra al salir.
- Si cambia a quién o qué se manda a la IA, cambian `AI_NOTICE` y `NOTICE_SINCE` (`lib/ai/store.ts`).
- Revisa cada pantalla a 320 y 390 px, en claro y oscuro. La fecha de hoy se lee con `components/useToday.ts`; números y plurales, con `lib/format.ts`.
- Correr los e2e reescribe `next-env.d.ts`: restáuralo antes de guardar.
- Un gancho confunde con «abrir el servidor» todo comando que contenga ese texto de npm: su aviso puede ser falso; comprueba qué pasó.

## Pendientes

- Neon: proyecto `hierro-83`, plan gratuito, migraciones 0001 a 0018 aplicadas (falta la 0019, la rutina del coach). Fusionar publica al momento y la vista previa usa la base de producción: aplica cada migración ANTES de marcar listo el pull request, con permiso de la persona.
- Mejoras y su orden: `docs/mejoras.md`. Del coach faltan avisos al teléfono y fotos.
- La cola vieja de Dexie se puede quitar cuando nadie traiga una versión anterior. Sin conexión no se guardan comida, peso, sueño ni agua.
- Sin probar contra Neon real: importar Strong, subir vídeos. Sin probar en un iPhone: escáner, tono y aviso del descanso, y foto de la comida.
