# Cerebro del proyecto

Hechos comprobados que ahorran trabajo la próxima vez. Máximo 80 renglones: al agregar, fusiona o borra lo viejo. Sin contraseñas, claves ni datos personales. El repositorio es público.

Hierro 83 es una PWA personal de entreno, nutrición y coaching: Next.js 16 (App Router), React 19, TypeScript, Tailwind, Neon y Dexie. «Tracked» es la app original cuya funcionalidad replica, sin copiar marca, textos, datos ni código. Comprobado el 2026-12-24.

## Mapa: dónde está cada cosa

- Pantallas: `app/(tabs)/{hoy,entreno,nutricion,progreso,ajustes,ejercicios,historial,programas}`, `app/coach`. `/` redirige a `/hoy`. Acceso con código por correo en `/entrar`. Menú inferior en `components/TabBar.tsx`; no hay enlace a `/coach`.
- API: `app/api/**/route.ts` valida con `lib/validation/*` (zod) y llama a un store de `lib/*/store.ts`. Los stores reciben el cliente de datos (`lib/db/client.ts`) como parámetro; las pruebas pasan uno falso.
- Neon: sesión en `lib/auth/session.ts`, cliente por petición en `lib/db/server.ts`, archivos en `lib/storage/s3.ts`, servicios en `neon.ts`.
- Sin conexión: `lib/offline/box.ts` (base de lo que se guarda en el teléfono y se sube después), `copy.ts` con `components/useWithCopy.ts` (última respuesta, para Hoy y Entreno), `signal.ts` (la red que no contesta) y `public/sw.js` (guarda por adelantado las pantallas del entreno). `components/SyncBadgeLive.tsx` cuenta y reintenta. `lib/db/dexie.ts` y `lib/sync/queue.ts` ya solo vacían lo que dejaron versiones anteriores.
- Entreno en curso: `lib/sessions/workbook.ts` (la libreta), `contract.ts` (lo que viaja), `sync.ts` (el servidor lo iguala), `ready.ts` y `ready-copy.ts` (lo que se puede empezar sin señal), `start.ts`; pantalla en `components/session/SessionScreen.tsx`, que se abre en `/entreno/sesion#<id>`. Descanso: `lib/rest/` (`send` programa y manda, `push` y `tone` en el teléfono).
- Entreno: `lib/sessions/` (`suggest` peso, `warmup` calentamiento, `load` series sin lastre), `lib/templates/`, `lib/exercises/`, `lib/history/`, `lib/stats/`; programas de fuerza en `lib/programs/` (`catalog.ts` los define); rutina a la medida y revisión semanal en `lib/planner/` (`plan.ts` genera, `review.ts` propone, `apply.ts` aplica, `pool.ts` es la lista curada de ejercicios), con su evidencia en `docs/evidencia-rutinas.md`; PRs y 1RM en `lib/prs/`; calculadoras en `lib/calculators/`; videos de una serie en `lib/video/`. Análisis por video, sin API, en `lib/technique/` y `/entreno/tecnica`: `track` sigue el disco, `reps` mide la barra, `pose` reconoce el cuerpo (RTMPose con LiteRT, en `public/pose/`), `person` lo encuadra, `body` mide ángulos, `proportions` da la postura que le toca, `advice` sugiere (`docs/evidencia-tecnica.md`), `draw` y `figure` pintan, `video` lee y exporta en `worker.ts`, `client.ts` lo maneja. Lo guardado: `log` (qué), `shelf` (en el teléfono y lo pendiente), `store` (en la base), `compare` (contra otros días), `today` (cómo viene hoy; el peso que le toca, en `lib/sessions/today-load.ts`), `link` y `lift` (desde la serie); se ve en `/entreno/tecnica/analisis`.
- Nutrición: `lib/nutrition/`, `lib/foods/` (`openfoodfacts.ts`, códigos de barras). Peso: `lib/weight/`. Agua y sueño: `lib/wellbeing/`. Lista del súper en `lib/market/`: `goods.ts` (qué se compra por cada alimento), `needs.ts` (cuánto), `profeco.ts` y `live.ts` (precios, con respaldo en `data/precios.json`), `basket.ts` (tiendas y ahorro), `week.ts` (semana y lo guardado en el teléfono).
- Plan de alimentación a la medida en `lib/nutriplan/`: `plan.ts` calcula las metas, `menu.ts` arma el día con `pool.ts` (alimentos), `dishes.ts` (platillos) y una canasta corta por semana, `review.ts` propone cada semana, `safety.ts` dice quién no debe usarlo. Evidencia en `docs/evidencia-nutricion.md`.
- Ayuda con IA en `lib/ai/` (Cloudflare Workers AI, gratis): `cloudflare.ts` cliente y modelos, `route.ts` lo común de sus rutas (permiso, tope del día, errores), `food.ts`, `ticket.ts`, `case.ts`, `ask.ts` con el filtro `topics.ts`, `photo.ts` parte la foto en el teléfono. Pantallas en `components/ai/` y `/dudas`. El modelo solo entiende: gramos, precios y plan salen de la app. Diseño y mediciones: `docs/superpowers/specs/2026-12-24-ia-design.md`.
- Coach: `lib/coach/{store,review,checkins,messages}.ts`. `lib/import/strong.ts` importa el CSV de Strong, y también exporta, borra la cuenta (`deleteMe`) y maneja el perfil: toda tabla nueva con datos de la persona se suma ahí.
- Base de datos: `db/migrations/` (0001 tablas y RLS, 0002 semilla, 0003 permisos y perfil, 0004 primer acceso, 0005 biblioteca y sesiones, 0006 nutrición y programas, 0007 rutinas personalizadas y revisiones, 0008 plan de alimentación, 0009 precios y tiendas, 0010 permiso y uso de IA, 0011 análisis por video); las aplica `scripts/migrate.mjs`.
- Diseño: los tokens del encabezado de `DESIGN.md` son la fuente; `scripts/contrast.mjs` los lee. Números y plurales a la vista: `lib/format.ts`. Paneles modales: `components/useDialog.ts` (con dos abiertos, solo atiende el de arriba).
- Skills propias: `.claude/skills/`; cuál toca en cada caso, en `.claude/rules/skills.md`.
- Documentos: `PRODUCT.md` (alcance), `DECISIONS.md` (porqués), `replica/bugs.md` (errores), `replica/features.csv` (paridad), `docs/deploy-checklist.md` (despliegue).

## Comandos que funcionan

- Instalar: `npm ci`.
- Pruebas: `npm test` (unas 1,730 en 80 archivos, 40 s). Una sola: `npx vitest run tests/sync.test.ts`. Reglas con casos inventados: `tests/propiedades.test.ts`; en fast-check 5, `fc.assert` es una promesa: sin `await`, su falla no cuenta.
- Tipos: `npx tsc --noEmit`. No hay script de lint ni de typecheck, ni CI. Compilar: `npm run build` (funciona sin variables de entorno). Contraste: `npm run contrast`. Peso por pantalla: `npx next analyze --output`.
- E2E: `npx playwright test --trace off` (30 pruebas, 40 s). Levanta `next dev` en el puerto 3000 y simula `/api/*`, así que no prueba el backend. Con `setOffline`, Playwright sigue contestando lo simulado: corta también ahí, como `e2e/servidor-entreno.ts`.
- E2E reales: `npm run dev:backend` (Docker, `dev/backend/`) y, con sus valores en el entorno, `npx playwright test -c playwright.live.config.ts` (42 pruebas, 3 min: `account`, `ia`, `tecnica`, `sin-senal` y `peso-del-dia` recorridos, `rls` permisos, `pantallas` datos difíciles, `saltos` brincos al cargar, que como `sin-senal` pide la versión compilada; se corren en paralelo por nombre; apaga antes cualquier servidor en el puerto 3000 o probarás código viejo). Úsalas al tocar API, base o sesión: hallan fallas que las simuladas ocultan. Correos en http://127.0.0.1:54324.
- Migrar: `npm run db:migrate` con `DATABASE_URL`. Variables: `.env.local.example`.
- Bibliotecas: `npm run db:foods` (USDA; `data/foods-usda.json` lo genera `scripts/build-foods.mjs`, no lo edites a mano; después, o al tocar `lib/nutriplan/pool.ts`, corre `node --experimental-strip-types scripts/build-menu-values.mjs`) y `npm run db:exercises -- <carpeta>` (clon de `sergei-argutin/exercise-dataset`; pide también las variables `AWS_*`). Respaldo de precios: `node --experimental-strip-types scripts/build-prices.mjs` (unos 10 min, porque PROFECO admite 60 consultas por minuto; si se corta, sigue donde iba). Al tocar `docs/evidencia-*.md`, `npm run build:studies`: de ahí contesta la IA. Repetibles.

## Decisiones y su porqué

- Guardar primero en local; `client_id` evita duplicados al reintentar. El peso usa (usuario, día) porque su tabla no tiene `client_id`. Las series se validan solo en `lib/validation/set.ts`. Un cambio vacío o más viejo nunca pisa al servidor: se marca como conflicto, para no perder series en silencio.
- Una sesión en curso por usuario; una pausada también bloquea otra nueva (409).
- Entre series, «Guardar serie» se ve sin deslizar y no cambia de lugar: lo guardado crece debajo y el descanso ocupa el sitio del avance. Por eso se bloquea 1 s al guardar: sin eso, un doble toque guardaba dos series.
- `recomputePrs` deja `sets.is_pr` y `personal_records` como digan las series de hoy (sube y baja). No cuentan calentamiento, 0 kg ni entrenos descartados.
- La sesión lleva su copia de los ejercicios (`session_exercises`); al cambiar uno se vacía `planned_sets`, que eran pesos de otro ejercicio.
- `programs.config.trainingMax` es el 90 % del 1RM solo en 5/3/1; en los demás, el 1RM estimado. La banca se muestra siempre como estimada, nunca de competencia.
- RepDB permite usar sus datos e imágenes en la app con crédito visible, pero no republicarlos: jamás en este repositorio. Open Food Facts exige su crédito junto al producto.
- Toda clave de `localStorage` empieza con `h83-` o `hierro83`: `lib/device.ts` las borra al salir. Nadie puede ser su propio coach (`coach_is_not_client`). Al borrar un coach, sus revisiones se conservan sin autor.
- Las molestias van en `session_feedback` y `program_reviews`, nunca en `workout_sessions`: el coach lee las sesiones.
- El plan de alimentación nunca guarda la condición de salud ni las señales de la revisión, solo su efecto (`gentle`, `lowSodium`). Con `tracking: 'portions'` la app no muestra ni una caloría: revísalo en toda pantalla nueva de comida.
- Neon y no Supabase: la cuenta de Supabase del usuario está reservada para otro proyecto. `@supabase/postgrest-js` es solo el cliente del protocolo. Porqués en `DECISIONS.md`.
- El vínculo de coaching lo crea el cliente (RLS), nunca el coach.
- Fechas en UTC; la fecha local usa America/Mexico_City. Un día sin registro es vacío, no cero: queda fuera de las medias.
- No agregar funciones que el usuario no pidió.

## Trampas: síntoma, causa y solución

- La credencial de archivos abre los de todos: todo permiso pasa por `userStorage` (`lib/storage/s3.ts`), que solo firma rutas `<userId>/...`.
- El Data API de Neon no ve tablas nuevas hasta pulsar «Refresh schema cache» en la consola. Toda tabla nueva nace con todos los permisos para `authenticated`: `revoke all` antes de los `grant`.
- En una función `SECURITY DEFINER`, no uses `auth.uid()` ni `auth.jwt()`: en una conexión nueva a Neon cargan su extensión y borran los claims (falla solo la primera llamada; en local no se ve). Lee antes `request.jwt.claims`, como 0004. Con el rol `authenticated` tampoco se puede llamar por su nombre («permission denied for schema auth»); dentro de una regla RLS sí funciona.
- Desde la nube, el puerto 5432 está cerrado: para llegar a Neon usa su conector o `@neondatabase/serverless` por WebSocket.
- Neon guarda cifrados los códigos de acceso: para probar la app contra Neon real hace falta que entre el usuario. `NEXT_PUBLIC_APP_URL` se fija al compilar.
- En Next 16, `cookies()` y `params` son promesas: usa `await` (en páginas de cliente, `use(props.params)`). Su documentación viene en `node_modules/next/dist/docs/`. En zod 4, `z.record` pide clave y valor.
- Neon Auth rechaza con `INVALID_ORIGIN` si `NEXT_PUBLIC_APP_URL` no es dominio de confianza.
- En una función SQL, rechaza con `errcode = 'PT409'`, nunca `40001`: PostgREST lo reintenta sin fin. `unstable_cache` y `next.revalidate` contestan una vez con lo caducado: si la fecha importa, mete el periodo en la clave (`app/api/market/prices/route.ts`).
- En un insert múltiple por PostgREST todas las filas deben llevar las mismas claves: la que falte llega como null. `food_logs` y `sets` tienen `deleted_at`: toda lectura nueva debe filtrarlo.
- Un worker que sale de la caché pierde lo que va tras el «#», de donde lee sus partes: `public/sw.js` lo rearma. Al actualizar `barcode-detector`, vuelve a copiar su WASM a `public/zxing_reader.wasm`. Al actualizar `@litertjs/core`, cambia `LITERT_PATH` y sube `CACHE` en `public/sw.js`, o el teléfono guarda los dos; sus programas los copia `scripts/copy-pose.mjs` al instalar y al compilar. Si tocas cómo se mide el cuerpo, `e2e/fixtures/persona.webm` es alguien dibujado con ángulos conocidos.
- `coach_id` nulo o de otro lo rechaza RLS en un update; la base lo anula al borrar el perfil.
- En la nube, Docker viene apagado: arráncalo con `dockerd`; si el contenedor se reinició, la base local queda vacía y hay que cargar otra vez las bibliotecas. Un hook desvía a tmux los comandos que contienen `npm run dev`: usa `node dev/backend/start.mjs` y `npx next dev`.
- El generador tiene topes que se estorban (tiempo, 11 series por sesión y 20 por semana y músculo, 3 accesorios): al tocar uno, corre `tests/planner.test.ts`, que recorre miles de mezclas. El menú igual: `tests/nutriplan-menu.test.ts` exige que cuadre en 97 % de los casos, pero no juzga si sabe a comida ni si se puede comprar: lee una semana completa y su lista del súper antes de darlo por bueno.
- Al tocar la IA, mídela con `npm run eval:ai -- <food|ticket|case|ask>`: consulta los modelos de verdad y gasta del cupo (10,000 neuronas al día, se renueva a medianoche UTC). Gemma se atora con JSON: se le piden renglones con `|`, y que copie en vez de interpretar.
- Lo que cabe en escritorio se rompe en el teléfono, que es donde se usa: revisa cada pantalla a 320 y 390 px, en claro y oscuro. Una barra fija va sobre el menú: `bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11]`. Cada página trae su `<main>` y su margen; `app/layout.tsx` no añade otro. La fecha de hoy se lee con `components/useToday.ts`: escrita al compilar, rompe la hidratación al otro día.
- E2E falla con «Executable doesn't exist» en la nube: Playwright 1.66 busca otra versión del navegador. Usa una configuración temporal con `launchOptions.executablePath: '/opt/pw-browsers/chromium'`; así pasan todas. Para probar con el motor de Safari: `apt-get install webkit2gtk-driver gstreamer1.0-libav gstreamer1.0-plugins-{good,bad,ugly} xvfb` y manejar `MiniBrowser` con `WebKitWebDriver`, sin su sandbox; trae WebCodecs. Ahí un video `blob:` a veces no se reproduce aunque el archivo esté bien.
- Los e2e se caen al tocar `next.config.mjs`: una CSP sin `unsafe-eval` rompe `next dev`. Las cabeceras de seguridad van solo en producción.
- Cambiar el esquema o la semilla: `replica/*.sql` y `db/migrations/0001` y `0002` son copias con distinto encabezado; edita ambas. Los cambios nuevos van en otra migración.
- `tests/parity.test.ts` falla al cambiar `replica/features.csv`: fija la paridad en 58.4%. Actualiza ambos.
- `docs/superpowers/` y `replica/*.md` son historia: describen Supabase y un entorno sin git ni despliegue.

## Pendientes

- Neon: proyecto `hierro-83` en `aws-us-east-1`, plan gratuito. Migraciones 0001 a 0011 y bibliotecas cargadas (2026-12-25). Fusionar publica al momento: aplica cada migración ANTES de marcar listo el pull request, con permiso de la persona; si falta una tabla, exportar y borrar la cuenta fallan. Para ensayar en la base real sin dejar rastro, termina la transacción con `raise exception` y lee el resultado en el mensaje. El registro con contraseña está desactivado a propósito: la app solo usa código. La vista previa de Vercel usa la misma base que producción.
- Borrar en Vercel las variables `NEXT_PUBLIC_SUPABASE_*`, que ya nada lee. La API no limita peticiones, aunque `replica/architecture.md` lo pide.
- Si la sesión caduca y entra otra cuenta en el mismo teléfono, las series sin subir de la primera se subirían a la segunda. Eso ya solo pasa con la cola de Dexie, que se puede quitar entera cuando nadie traiga una versión anterior. Sin conexión se guardan el entreno y los análisis por video; comida y peso no.
- Mejoras elegidas y su orden: `docs/mejoras.md`. Una a la vez, y solo con la autorización de la persona. Fuera de esa lista faltan cardio y la pantalla de check-ins.
- Sin probar contra Neon real: coach, importar Strong, subir vídeos. Sin probar en un iPhone: el escáner, el tono y el aviso del descanso; el análisis por video ya guardó uno, sin medir el cuerpo.
