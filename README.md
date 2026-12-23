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

- **Next.js 14** (App Router) + **TypeScript** + **Tailwind CSS**
- **Supabase / Postgres** (Auth con magic link, RLS en todas las tablas)
- **Dexie (IndexedDB)** — offline-first: el store local es primero y
  Supabase es la copia que se sincroniza en cola al reconectar
- **PWA** instalable, con service worker y manifest
- Tests: **Vitest** (unitarios) + **Playwright** (E2E)

## Arranque local

```bash
npm install
cp .env.local.example .env.local   # pon tus valores reales
npm run dev                        # http://localhost:3000
```

Variables que lee el código (ver `.env.local.example`):

- `NEXT_PUBLIC_SUPABASE_URL` — URL del proyecto Supabase
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — anon key del proyecto Supabase
- `NEXT_PUBLIC_APP_URL` — URL base de la app (local: `http://localhost:3000`)

Nunca subas `.env.local` a git (está en `.gitignore`) ni pegues valores
reales en chat. En v1 no hay `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`,
`RESEND_API_KEY`, `CRON_SECRET` ni `STRIPE_*`: ningún código v1 las lee.

### Probar con Supabase local (gratis, sin cuenta)

Necesita Docker en marcha. Levanta una copia completa de Supabase en tu
equipo, con las tablas y los datos semilla ya cargados:

```bash
npx supabase start             # imprime la URL y la anon key locales
# copia esos dos valores a .env.local
npm run dev                    # entra en http://localhost:3000/entrar
```

El correo de acceso no sale a internet: ábrelo en http://127.0.0.1:54324.
La primera cuenta que entra recibe las plantillas, los objetivos y el
peso semilla. `npx supabase db reset` borra todo y vuelve a empezar;
`npx supabase stop` lo apaga.

Otros comandos:

```bash
npm run build      # build de producción (next build)
npm test           # tests unitarios (Vitest)
npx playwright test  # tests E2E (API simulada)
npx playwright test -c playwright.live.config.ts  # E2E contra Supabase local
npm run contrast   # contraste AA de la paleta
```

## Qué registra

- **Entreno:** sesiones con series peso/reps/RIR, plantillas y carpetas,
  biblioteca de ejercicios, temporizador de descanso, PRs y 1RM estimado
  (Brzycki, solo reps 1–10; la banca se presenta como estimado, sin pausa
  controlada — no es 1RM de competencia).
- **Nutrición:** diario con totales en tiempo real frente a los objetivos
  2,600 kcal / 200 g proteína / 270 g carbohidratos / 80 g grasas
  (día de descanso: 2,335 / 200 / 215 / 75).
- **Progreso:** tendencia de peso 90 → 83 kg con medias que excluyen los
  días sin registro (un día sin registros no es un cero), fotos y medidas.
- **Coach:** panel para programar, revisar sesiones, check-ins y
  mensajería.
- **Datos:** importar historial desde Strong (CSV) y exportar/eliminar
  los datos propios.

## Reglas que no se negocian

- Una serie guardada offline no se pierde al reconectar.
- Un PR es un hecho de la base de datos, no de la pantalla.
- Un día sin registros no se cuenta como cero en las medias.
- La app no es consejo médico: el plan de nutrición es educativo.

## Estado

v1 cerrada el 14 dic 2026 (paridad ponderada 58.4% frente a Tracked,
must 81.6%; Vitest 337/337, Playwright 6/6, contraste 9/9 AA).
Pendientes de v1.5: cardio + historial, programas periodizados (F04),
página Hoy, crear plantillas desde la app, UI de check-ins, empezar sesión offline y
hábitos con sync.
