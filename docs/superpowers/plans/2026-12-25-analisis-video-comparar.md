# Análisis por video, etapa 3: comparar — plan

> **Para agentes:** cada tarea es un encargo cerrado. Lee esta cabecera y tu tarea; no toques archivos de otra.

**Goal:** guardar las medidas de cada análisis, compararlas con las de semanas pasadas con un peso
parecido y ligarlas a la serie del entreno.

**Architecture:** una tabla propia (`technique_sets`) con su API; en el teléfono, una copia y una lista de
pendientes en `localStorage`; lógica pura que elige series parecidas y dice qué cambió; y la serie del
entreno abre el análisis con sus datos en la dirección.

**Tech Stack:** lo que ya usa la app. Sin paquetes nuevos.

**Spec:** `docs/superpowers/specs/2026-12-24-analisis-video-design.md`, «Etapa 3, a detalle».

## Global Constraints

- Textos en español de México, cortos y sin tecnicismos. Números con `num()` de `lib/format.ts`.
- Teléfono primero: 320 y 390 px, claro y oscuro, blancos de 44 px, solo clases de `DESIGN.md`.
- Las claves de `localStorage` empiezan con `h83-`: así se borran al salir de la cuenta.
- La tabla nace con `revoke all` antes de los `grant`; solo su dueño la lee y la cambia. La base real no se
  toca: la migración se aplica en Neon solo con permiso de la persona.
- Nunca se guarda el video, la estatura ni las molestias.
- Archivos: tipos en `lib/technique/log.ts`; quien los use los importa de ahí.

## Contratos

```ts
// lib/technique/log.ts — puro
export interface LoggedRep {
  /** cm de recorrido, m/s al subir, s de bajada y pausa, cm de desvío, grados de fondo y espalda. */
  cm: number; up: number; down: number | null; pause: number | null; drift: number;
  depth: number | null; lean: number | null;
  mark: 'short' | 'failed' | 'doubt' | null;
}
export interface LoggedSet {
  /** Lo genera la pantalla, uno por video: repetir el análisis reemplaza. */
  clientId: string;
  /** `client_id` de la serie del entreno; null si se analizó suelta. */
  setClientId: string | null;
  lift: Lift; kg: number | null; day: string; reps: LoggedRep[]; thigh: number | null;
}
export function toLogged(run: RunResult, about: Pick<LoggedSet, 'clientId' | 'setClientId' | 'kg' | 'day'>): LoggedSet;

// lib/technique/compare.ts — puro
export function summary(set: LoggedSet): { count: number; up: number | null; depth: number | null; lean: number | null; down: number | null; pause: number | null };
export function similarSets(now: LoggedSet, log: LoggedSet[]): LoggedSet[]; // hasta 3, de la más vieja a la más nueva
export function progress(now: LoggedSet, past: LoggedSet[]): Tip[];         // hasta 2

// lib/technique/shelf.ts — en el teléfono
export type ShelfState = 'saved' | 'waiting' | 'signed-out';
export class Shelf { constructor(storage: Pick<Storage, 'getItem' | 'setItem'>, fetcher: typeof fetch);
  list(): LoggedSet[]; waiting(): number; save(set: LoggedSet): Promise<ShelfState>;
  remove(clientId: string): Promise<ShelfState>; refresh(): Promise<ShelfState>; }

// API
// GET /api/technique → { sets: LoggedSet[] } (200 más nuevas) · POST /api/technique (LoggedSet) → { ok: true }
// DELETE /api/technique/[clientId] → { ok: true } | 404 not_found
```

## Review Focus

1. Sin señal en el gimnasio: el análisis se guarda en el teléfono y sube al volver, una sola vez (tarea 3).
2. Volver a analizar o corregir fecha y kilos: queda un registro, no dos (tareas 1 y 3).
3. Videos viejos analizados hoy: se comparan por la fecha del video, no por la de hoy (tareas 2 y 4).
4. Serie sin sincronizar todavía: se liga igual, por `client_id` (tarea 5).
5. Otra cuenta en el mismo teléfono: no ve ni sube lo de la anterior (tareas 1 y 3).

### Tarea 1: tabla, permisos y API

**Files:** crear `db/migrations/0011_technique.sql`, `lib/validation/technique.ts`, `lib/technique/store.ts`,
`app/api/technique/route.ts`, `app/api/technique/[clientId]/route.ts`, `tests/technique-store.test.ts`;
cambiar `lib/import/strong.ts`, `tests/import-export.test.ts`, `e2e-live/rls.spec.ts`.

- [ ] Migración `technique_sets`: `id`, `user_id` (a `profiles`, en cascada), `client_id uuid`, `set_client_id uuid`
  sin llave foránea, `lift` (squat, bench, deadlift), `kg numeric` nulo o > 0 y ≤ 1000, `done_on date`,
  `reps jsonb` arreglo de 1 a 60, `thigh numeric` nulo o entre 0.3 y 1.5, `created_at`, `updated_at`,
  `unique (user_id, client_id)`, índice `(user_id, done_on desc)`. RLS «own all».
- [ ] Validación estricta: rechaza llaves de más, números no finitos y días que no existen o futuros.
- [ ] Store y rutas con el patrón de `lib/nutrition/meals.ts` y `app/api/meals`. Guardar es un upsert.
- [ ] Exportar (`techniqueSets`), borrar (va primero, por ser la tabla más nueva) y contar.
- [ ] Pruebas: guardar dos veces el mismo `clientId` deja una; otra cuenta no la ve, no la cambia ni la borra;
  401 sin sesión, 400 con cuerpo malo; permisos contra Postgres real, también del coach.

### Tarea 2: comparar

**Files:** crear `lib/technique/log.ts`, `lib/technique/compare.ts`, `lib/technique/lift.ts`,
`tests/technique-compare.test.ts`; cambiar `lib/technique/{proportions,body,types,evidence}.ts`,
`docs/evidencia-tecnica.md` y sus pruebas.

- [ ] `similarSets`: mismo levantamiento, los dos con kilos a ±5 %, día anterior, una por día (la de kilos más
  parecidos; si empatan, la más rápida), las 3 más nuevas.
- [ ] `progress`: contra la más nueva que pase el umbral. Velocidad de la mejor repetición que cuenta, 0.07 m/s;
  fondo (mediana), 8°. Cita la fecha y la diferencia de kilos.
- [ ] `techniqueLift(name)`: sentadilla trasera y con pausa, banca y con pausa, peso muerto convencional, con pausa
  y sumo (con su estilo); lo demás, null.
- [ ] `buildFrom(video, athlete, past)`: mediana del video y los últimos 7; sin verlo en el video, la de antes.

### Tarea 3: guardar en el teléfono y subir

**Files:** crear `lib/technique/shelf.ts`, `components/technique/useShelf.ts`, `tests/technique-shelf.test.ts`; cambiar
`components/SyncBadgeLive.tsx`, `app/(tabs)/ajustes/page.tsx`.

- [ ] Primero se escribe el pendiente y luego se sube. 400 se descarta; 401, sin red y 5xx esperan. Dos subidas a la
  vez son una. Al volver la señal o abrir la app se sube lo que espera.

### Tarea 4: resultado y «Tus análisis»

**Files:** crear `components/technique/{SavedSet,Compare}.tsx`, `app/(tabs)/entreno/tecnica/analisis/page.tsx`; cambiar
`RepTable`, `ResultStep`, `PickStep`, `tecnica/page.tsx`, `lib/technique/video.ts` (fecha del archivo).

- [ ] `RepTable` recibe `LoggedRep[]`: la misma tabla sirve para el resultado y para lo guardado.
- [ ] Resultado: estado del guardado, fecha y kilos corregibles, «Contra ti mismo» y «Quitar».
- [ ] «Tus análisis»: por levantamiento, de nueva a vieja; cada una abre su tabla, su comparación y «Quitar».

### Tarea 5: desde la serie

**Files:** cambiar `components/SetList.tsx`, `app/(tabs)/entreno/[id]/page.tsx`, `app/(tabs)/historial/[id]/page.tsx`,
`lib/history/store.ts`, `tecnica/page.tsx`; pruebas e2e.

- [ ] Botón en cada serie guardada que no sea calentamiento, con `techniqueLift`. Dirección:
  `/entreno/tecnica?serie=<client_id>&de=<sesión>&que=<lift>&kg=<kg>&estilo=<estilo>`. Al terminar, «Volver a tu entreno».

### Tarea 6: cierre

- [ ] Suite, tipos, contraste, compilación, e2e simuladas y reales, 320 y 390 px, WebKit, `revisor`, documentos y PR.
