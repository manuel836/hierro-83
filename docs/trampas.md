# Trampas y comandos con detalle

Sin contraseñas, claves ni datos personales: el repositorio es público. Hechos comprobados; al cambiar algo, corrígelo aquí.

## Trampas: síntoma, causa y solución

- La credencial de archivos abre los de todos: todo permiso pasa por `userStorage` (`lib/storage/s3.ts`), que solo firma rutas `<userId>/...`.
- El Data API de Neon no ve tablas nuevas hasta pulsar «Refresh schema cache» en la consola, o con `update_data_api` del conector, sin cambiar nada. Toda tabla nueva nace con todos los permisos para `authenticated`: `revoke all` antes de los `grant`.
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
- Al tocar la IA, mídela con `npm run eval:ai -- <food|plate|ticket|label|case|ask>`: gasta saldo de Google (1 dólar la vuelta completa) o cupo de Cloudflare (10,000 neuronas al día; no se renueva a medianoche UTC), según qué clave esté en el entorno; con `GEMINI_API_KEY` sola mide Google. En la nube, `NODE_USE_ENV_PROXY=1` y de clave `proxy-injected`: el proxy pone la buena, solo como `Bearer`. Con el depósito en cero, Google contesta 402 aunque haya crédito. Si Google rechaza la clave, en Vercel queda «Gemini rechazó la consulta»; si está saturado, nada, y contesta Cloudflare. Esos registros duran 1 hora y solo traen lo que la app escribe; las variables se fijan al publicar. Gemma se atora con JSON: se le piden renglones con `|`, y que copie en vez de interpretar. Copia también las cifras de los ejemplos: no los lleves. Ve cada imagen con el mismo detalle: manda acercamientos, no más pixeles.
- Lo que cabe en escritorio se rompe en el teléfono, que es donde se usa: revisa cada pantalla a 320 y 390 px, en claro y oscuro. Una barra fija va sobre el menú: `bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11]`. Cada página trae su `<main>` y su margen; `app/layout.tsx` no añade otro. La fecha de hoy se lee con `components/useToday.ts`: escrita al compilar, rompe la hidratación al otro día.
- E2E falla con «Executable doesn't exist» en la nube: Playwright 1.66 busca otra versión del navegador. Usa una configuración temporal con `launchOptions.executablePath: '/opt/pw-browsers/chromium'`; así pasan todas. Para probar con el motor de Safari: `apt-get install webkit2gtk-driver gstreamer1.0-libav gstreamer1.0-plugins-{good,bad,ugly} xvfb` y manejar `MiniBrowser` con `WebKitWebDriver`, sin su sandbox; trae WebCodecs. Ahí un video `blob:` a veces no se reproduce aunque el archivo esté bien.
- Los e2e se caen al tocar `next.config.mjs`: una CSP sin `unsafe-eval` rompe `next dev`. Las cabeceras de seguridad van solo en producción.
- Cambiar el esquema o la semilla: `replica/*.sql` y `db/migrations/0001` y `0002` son copias con distinto encabezado; edita ambas. Los cambios nuevos van en otra migración.
- `tests/parity.test.ts` falla al cambiar `replica/features.csv`: fija la paridad en 58.4%. Actualiza ambos.
- `docs/superpowers/` y `replica/*.md` son historia: describen Supabase y un entorno sin git ni despliegue.
- Un gancho avisa «Dev server started in tmux» cuando un comando contiene el texto que abre el servidor, aunque sea dentro de un archivo que se escribe. El aviso puede ser falso: el comando sí corre y no se ve su salida.
- En una ruta, la caché de Next se vence al instante con `revalidateTag(tag, { expire: 0 })`; `updateTag` lanza error ahí.
- `created_at = updated_at` no prueba que nadie tocó una fila: guardar las metas de comida no mueve la fecha.
- Las pruebas de lógica fallan (22) si la terminal tiene cargadas las variables del backend local.
- `e2e-live/comi-fuera` falla a ratos contra `next dev` y pasa compilada: en desarrollo React carga dos veces la pantalla y la segunda cierra la tarjeta recién abierta. Las reales se corren sobre la versión compilada.
- El filtro por nombre de Playwright compara la ruta completa: una copia en una carpeta `topes-…` corre todo al filtrar `topes`.
- Una prueba que sube un archivo del repositorio hereda su fecha, y la app la usa: falló justo a los 7 días. Súbelo desde memoria (`buffer`), que queda con fecha de ahora.
- El conector de Vercel no puede cambiar el firewall (403) ni borrar variables: eso se hace en el panel.

## Comandos

- Instalar: `npm ci`.
- Pruebas: `npm test` (unas 2,290 en 102 archivos, 1 min; `goals-simulation` falla por tiempo si compite por el procesador: repítela sola). Una sola: `npx vitest run tests/sync.test.ts`. Reglas con casos inventados: `tests/propiedades.test.ts`; en fast-check 5, `fc.assert` es una promesa: sin `await`, su falla no cuenta.
- Tipos: `npx tsc --noEmit`. No hay script de lint ni de typecheck, ni CI. Compilar: `npm run build` (funciona sin variables de entorno). Contraste: `npm run contrast`. Peso por pantalla: `npx next analyze --output`.
- E2E: `npx playwright test --trace off` (121 pruebas, 1 min). Levanta `next dev` en el puerto 3000 y simula `/api/*`, así que no prueba el backend. Con `setOffline`, Playwright sigue contestando lo simulado: corta también ahí, como `e2e/servidor-entreno.ts`. Lo que depende de la hora se fija con `page.clock`: con la de verdad, falla solo a ciertas horas. Lo simulado trae los campos que la pantalla lee: un `{}` la tumba (contesta 500 a lo que no uses).
- E2E reales: `npm run dev:backend` (Docker, `dev/backend/`) y, con sus valores en el entorno, `npx playwright test -c playwright.live.config.ts` (56 pruebas, 4 min: `account`, `rutina`, `revision`, `ia`, `alimentos`, `comi-fuera`, `tecnica`, `sin-senal`, `peso-del-dia`, `competencia`, `metas` y `cocina` recorridos, `rls` permisos, `pantallas` datos difíciles, `saltos` brincos al cargar, que como `sin-senal` pide la versión compilada; se corren en paralelo por nombre, pero `ia` también corre `competencia`: usa `ia.spec`; apaga antes cualquier servidor en el puerto 3000 o probarás código viejo). Úsalas al tocar API, base o sesión: hallan fallas que las simuladas ocultan. Correos en http://127.0.0.1:54324.
- Migrar: `npm run db:migrate` con `DATABASE_URL`. Variables: `.env.local.example`.
- Bibliotecas: `npm run db:foods` (USDA; `data/foods-usda.json` lo genera `scripts/build-foods.mjs`, no lo edites a mano; después, o al tocar `pool.ts` o `away.ts` de `lib/nutriplan/`, corre `node --experimental-strip-types scripts/build-menu-values.mjs`) y `npm run db:exercises -- <carpeta>` (clon de `sergei-argutin/exercise-dataset`; pide también las variables `AWS_*`). Respaldo de precios: `node --experimental-strip-types scripts/build-prices.mjs` (unos 10 min, porque PROFECO admite 60 consultas por minuto; si se corta, sigue donde iba). Al tocar `docs/evidencia-*.md`, `npm run build:studies`: de ahí contesta la IA. Repetibles.

## Decisiones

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
- **Afinar la foto de la comida:** otros modelos, pensar más, dos fotos, decir qué es o la medida real no mejoran de forma segura (75 platos pesados, 31 dic 2026; tabla en `docs/superpowers/specs/2026-12-31-foto-precision-design.md`). Una mejora con 35 platos desapareció con 40 nuevos: comprueba siempre con platos aparte, y avisa antes de gastar (esa ronda costó unos 5 dólares).
- **Si nadie recibe el código de acceso:** en Neon Auth, «Sign-up and Sign-in with Email» tiene que estar encendido. Con él apagado las rutas `/email-otp/*` y `/sign-in/email-otp` contestan 404, aunque en diciembre de 2026 funcionaron unos días así. Pasó el 31 dic 2026: en pantalla solo se veía «Demasiados intentos», porque la gente insistía y saltaba el freno. Se comprueba sin mandar correos con un `POST` vacío a `/email-otp/send-verification-otp`: 400 es que existe, 404 que no. Va con la verificación de correo obligatoria: sin ella, alguien podría registrar una contraseña con el correo de otra persona.
