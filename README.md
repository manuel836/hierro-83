# Hierro 83

> Cada serie cuenta, también sin cobertura.

**Hierro 83** es una PWA personal de entreno, nutrición y coaching:
registra cada serie (peso × reps × RIR) y cada comida del día, y muestra
al instante si vas en verde frente a tus objetivos y si superaste tu
última sesión. El coach programa, revisa sesiones, deja feedback que se
traslada a la siguiente sesión, pide check-ins y mensajea.

Es una réplica *clean-room* de la funcionalidad y el flujo de
[Tracked](https://www.tracked.gg/es): solo funcionalidad y flujo, nada
de su marca, logo, textos, fotos, base de alimentos, código ni datos.
Nombre, paleta, textos y datos semilla son propios.

## En vivo

- App: https://hierro-83.vercel.app
- Uso personal (v1): un atleta + su rol de coach. Sin pagos, sin
  Marketplace, sin IA en v1.

## Stack

- **Next.js 16** (App Router), **React 19** + **TypeScript** + **Tailwind CSS**
- **Neon**: Postgres con RLS en todas las tablas, acceso con código por
  correo, Data API (PostgREST) y archivos privados compatibles con S3
- **Primero el teléfono**: el entreno se guarda ahí al instante y se sube
  después. Sin señal se puede abrir la app, empezar, registrar, corregir y
  terminar (`lib/sessions/workbook.ts`)
- **PWA** instalable, con service worker y manifest
- **Avisos** con el teléfono bloqueado al acabar el descanso: Web Push,
  programados con Vercel Queues (gratis en todos los planes, en beta)
- Tests: **Vitest** (unitarios) + **Playwright** (E2E)

## Probar en tu equipo (gratis, sin cuenta)

Necesita Node 22 y Docker en marcha. El primer comando levanta piezas
abiertas equivalentes a las de Neon, con las tablas y los datos semilla,
e imprime los valores que van en `.env.local`. Déjalo abierto.

```bash
npm install
npm run dev:backend            # copia sus valores a .env.local
npm run dev                    # en otra terminal: http://localhost:3000/entrar
```

El código de acceso no sale a internet: léelo en http://127.0.0.1:54324.
Los datos viven en memoria: al apagar el backend se borran.

## Conectar con Neon

El plan gratuito alcanza para uso personal y no se
desactiva por semanas sin uso. Los pasos están en
[docs/deploy-checklist.md](docs/deploy-checklist.md); las variables, en
`.env.local.example`. Nunca subas `.env` ni `.env.local` a git, ni pegues
sus valores en un chat: dan acceso completo a tus datos.

Otros comandos:

```bash
npm run build      # build de producción (next build)
npm test           # tests unitarios (Vitest)
npx playwright test  # tests E2E (API simulada)
npx playwright test -c playwright.live.config.ts  # E2E contra el backend local
npm run db:migrate # aplica las migraciones que falten
npm run db:foods   # carga los alimentos comunes de USDA
npm run eval:ai -- food  # mide la IA con los modelos reales (food, plate, ticket, label, case, ask)
npm run db:exercises -- <carpeta>  # carga la biblioteca de RepDB (clónala aparte)
npm run contrast   # contraste AA de la paleta
```

## Qué registra

- **Entreno:** sesiones con series peso/reps/RIR, dropsets y superseries,
  rutinas propias, entreno libre, peso sugerido y calentamiento,
  biblioteca ilustrada, temporizador de descanso, historial con
  calendario, series por músculo, PRs y 1RM estimado
  (Brzycki, solo reps 1–10; la banca se presenta como estimado, sin pausa
  controlada — no es 1RM de competencia).
- **Rutina a tu medida:** un cuestionario (objetivo, días, equipo, estilo,
  molestias) arma un programa de hipertrofia o powerlifting. Cada regla
  enlaza a su estudio; ver
  [docs/evidencia-rutinas.md](docs/evidencia-rutinas.md). Cada semana
  pregunta cómo te fue y propone ajustes que tú decides. Si falta una
  máquina en tu gimnasio, propone alternativas y lo recuerda.
- **Programas de fuerza:** 5/3/1, lineal 5×5, GZCLP, powerlifting de 12
  semanas y ondulado, con los pesos calculados desde tus máximos.
- **Análisis por video:** de un video de sentadilla, banca o peso muerto regresa
  el mismo video con el trazo de la barra y el cuerpo dibujado, las repeticiones
  contadas, el recorrido, la velocidad, si rompió el paralelo, si la espalda se
  inclina lo que le toca a sus proporciones y hasta tres sugerencias con estudios
  ([docs/evidencia-tecnica.md](docs/evidencia-tecnica.md)). Guarda las medidas y
  las compara con las de semanas pasadas con un peso parecido; desde cada serie
  del entreno se abre con sus datos. Todo ocurre en el teléfono; el video no se
  sube. Diseño en
  [docs/superpowers/specs/2026-12-24-analisis-video-design.md](docs/superpowers/specs/2026-12-24-analisis-video-design.md).
- **Nutrición:** código de barras, favoritos, comidas guardadas y copiar
  un día; diario con totales en tiempo real frente a los objetivos
  2,600 kcal / 200 g proteína / 270 g carbohidratos / 80 g grasas
  (día de descanso: 2,335 / 200 / 215 / 75).
- **Ayuda con IA** (opcional, con Gemini y Cloudflare Workers AI de respaldo): reconocer tu
  comida en una foto o escrita, leer precios de un ticket, un anaquel o la app de tu tienda, contar tu caso en vez
  de contestar los cuestionarios y resolver dudas con los estudios de la app. Pide
  permiso antes, y nada se guarda sin que lo confirmes. Cómo y por qué, en
  [docs/superpowers/specs/2026-12-24-ia-design.md](docs/superpowers/specs/2026-12-24-ia-design.md),
  [el cambio a Google](docs/superpowers/specs/2026-12-26-ia-google-design.md) y
  [las fotos](docs/superpowers/specs/2026-12-26-ia-fotos-design.md).
- **Progreso:** tendencia de peso 90 → 83 kg con medias que excluyen los
  días sin registro (un día sin registros no es un cero), fotos y medidas.
- **Coach:** panel para programar, revisar sesiones, check-ins y
  mensajería.
- **Datos:** importar historial desde Strong (CSV) y exportar/eliminar
  los datos propios. Una copia diaria se guarda sola fuera de la base
  (Vercel Blob), y de ella o del archivo exportado se recupera lo que falte.

## Reglas que no se negocian

- Un entreno hecho sin señal no se pierde ni se duplica al reconectar.
- Un PR es un hecho de la base de datos, no de la pantalla.
- Un día sin registros no se cuenta como cero en las medias.
- La app no es consejo médico: el plan de nutrición es educativo.

## Datos de terceros

- Ejercicios e ilustraciones: Exercise data by
  [RepDB (repdb.co)](https://repdb.co). Su licencia permite usarlos en la
  app con crédito, no republicarlos: por eso no están en este repositorio.
- Alimentos comunes (`data/foods-usda.json`): U.S. Department of
  Agriculture, FoodData Central (dominio público, CC0).
- Productos por código de barras: [Open Food Facts](https://openfoodfacts.org),
  bajo la Open Database License. Se consulta un producto por escaneo.
- Mapa muscular: `body-highlighter` (MIT). Lector: `barcode-detector` (MIT).

## Estado

v1 cerrada el 14 dic 2026 (paridad ponderada 58.4% frente a Tracked,
must 81.6%; Vitest 337/337, Playwright 6/6, contraste 9/9 AA).
Después (24 dic 2026): biblioteca ilustrada, rutinas propias, historial,
estadísticas, programas de fuerza y nutrición ampliada.
Pendientes: cardio, UI de check-ins y hábitos con sync. Las mejoras elegidas
y su orden, en `docs/mejoras.md`.
