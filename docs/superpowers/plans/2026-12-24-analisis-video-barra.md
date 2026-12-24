# Análisis por video, etapa 1: la barra — plan

> **Para agentes:** cada tarea es un encargo cerrado. Lee esta cabecera y tu tarea; no toques archivos de otra.

**Goal:** subir un video de sentadilla, banca o peso muerto y recibirlo con el trazo de la barra, el
conteo, el recorrido y la velocidad, todo dentro del teléfono.

**Architecture:** `lib/technique/` tiene la lógica pura (seguir el disco, medir repeticiones, textos,
dibujo) y un trabajador que lee y escribe el video con `mediabunny`. La pantalla
`/entreno/tecnica` solo manda el archivo y las marcas, y muestra el resultado. Sin API ni base.

**Tech Stack:** Next 16 (Turbopack), React 19, Tailwind, `mediabunny@1.66.8`, WebCodecs, vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-analisis-video-design.md`. Prototipo que ya funciona:
`docs/superpowers/specs/2026-12-24-analisis-video-prototipo/`.

## Global Constraints

- El video nunca sale del teléfono. Nada se guarda en esta etapa.
- Textos en español de México, de tú, sin tecnicismos. Números con `lib/format.ts`.
- Colores y tipografías solo por token (`DESIGN.md`); cero hex en `app/`, `components/` y `lib/`.
- Toque mínimo de 44 px, acción principal de 56 px, todo cabe a 320 px y con letra al 130 %.
- iPhone con iOS 16.4 o más nuevo. Con menos, se dice y no se ofrece el botón.
- Nada de estimar el máximo por velocidad, juzgar la espalda ni predecir lesiones.

## Review Focus

1. Video con cuadros a ritmo irregular (iPhone con poca luz) → mismas medidas que a ritmo fijo.
2. El disco se tapa a media serie → se mide lo visto y se dice en qué segundo se perdió.
3. Serie de una sola repetición → ni «recorrido completo» ni «más lenta» sin con qué comparar.
4. Peso muerto → la bajada es la de después de subir, y la espera antes del primer jalón no es pausa.
5. El teléfono no puede armar el video → se muestran las medidas y se explica.

## Tipos comunes — `lib/technique/types.ts` (ya escrito, no lo cambies)

`Lift`, `Box`, `Spot`, `Rep`, `Analysis`, `VideoInfo`, `RunOptions`, `RunResult`, `Progress`,
`TechniqueErrorCode`. Léelo antes de empezar.

---

### Tarea 1: seguir el disco y medir — `track.ts`, `reps.ts`, `notes.ts`

**Files:** crear `lib/technique/{track,reps,notes}.ts` y `tests/technique-{track,reps,notes}.test.ts`.

**Interfaces — produce:**
- `track.ts`: `WORK_SIDE = 640`; `workSize(width, height): { width; height; scale }` (lado largo a
  640, enteros, `scale` = trabajo ÷ original); `toGray(rgba: Uint8ClampedArray, out: Uint8Array): Uint8Array`;
  `class Tracker { constructor(img: Uint8Array, width: number, height: number, box: Box); next(img: Uint8Array): Omit<Spot, 't'> }`;
  `discWidth(img, width, height, cx, cy, ry): number` (el `rx` aparente).
- `reps.ts`: `smooth(values: number[], fps: number, hz = 5): number[]`;
  `analyze(path: Spot[], cmPerPx: number, lift: Lift, lostAt: number | null): Analysis`;
  `overview(a: Analysis): { bestCm: number; fastest: number; short: number[]; lossPct: number | null }`
  (`short` = índices con menos de 95 % de `bestCm`; `lossPct` compara la última con la más rápida y es
  `null` con una sola).
- `notes.ts`: `notes(a: Analysis): { tone: 'good' | 'warn' | 'info'; text: string }[]`.

- [ ] Portar `seguidor.mjs` y `repeticiones.mjs` a TypeScript legible (nombres completos, funciones
  cortas, sin renglones kilométricos), con el mismo algoritmo y constantes. `discWidth` es la función
  `width` de abajo, medida en 9 tomas: ±0.05 de la marca a mano.
- [ ] `analyze` trabaja por tiempo: quita los cuadros `lost`, interpola a ritmo fijo (la mediana de los
  intervalos, entre 24 y 60 por segundo) y entrega tiempos en segundos.
- [ ] Peso muerto: `downS` es la bajada que sigue a la subida (`null` si no se ve) y `pauseS` de la
  primera es `null`; `driftCm` se mide entre `low` y `end`. En los otros, `downS` es la bajada previa y
  `driftCm` abarca de `start` a `end`.
- [ ] Pruebas: disco con textura sobre fondo con ruido que se mueve 60 px → error < 1 px; tapado a la
  mitad lo sigue; brillo que cambia 30 % lo sigue; `discWidth` de una elipse 0.7 → ±0.06. Serie
  senoidal de 5 sentadillas de 60 cm → 5 reps, 60 ± 1 cm; la misma con cuadros irregulares → igual;
  con una de 45 cm → `short` la señala; con cuadros `lost` en medio → no inventa reps; peso muerto con
  3 s quieto antes → `pauseS` `null` en la primera; menos de 8 cuadros o quieto → 0 reps, sin NaN.
  Con fast-check: de 1 a 12 reps, recorrido de 20 a 80 cm y de 1.2 a 4 s cada una → cuenta exacta.
- [ ] `notes`, en este orden y con estos textos (singular y plural bien):
  1. Recorrido, con 2 o más: «Las 4 llegaron completas.» (good) · «La 3 se quedó corta: 88 % de tu mejor
     repetición.» · «La 3 y la 4 se quedaron cortas.» · «3 de 8 se quedaron cortas: la 6, la 7 y la 8.» (warn)
  2. Velocidad, con 2 o más: menos de 10 % «Velocidad pareja de principio a fin.» (good) · de 10 a 20 %
     «La última subió 14 % más lenta que la mejor.» (info) · 20 % o más «La última subió 27 % más lenta
     que la mejor: ya había cansancio.» (warn)
  3. Atasco, si lo hay en la última: «En la última te frenaste al 40 % de la subida.» (info)
  4. Banca, con pausa medida: «Pausa en el pecho: de 0.4 a 0.9 s.» (info)

Comprobación: `npx vitest run tests/technique-track.test.ts tests/technique-reps.test.ts tests/technique-notes.test.ts && npx tsc --noEmit`.

`width`, para `discWidth`:

```js
const ANG = []; for (let a = -50; a <= 50; a += 4) ANG.push((a * Math.PI) / 180);
const w = Math.max(1.5, ry * 0.05); // a cada lado del borde
// por cada q de 0.5 a 1.05 en pasos de 0.025, y por cada costado (−1 y 1):
//   v = |brillo afuera − brillo adentro| (tope 40) sobre la normal de la elipse en cada ángulo
//   suma += percentil 35 de v + percentil 60 de v   (si hay 8 puntos dentro del cuadro)
// gana la q con mayor suma; rx = q · ry
```

### Tarea 2: la pantalla — `/entreno/tecnica`

**Files:** crear `app/(tabs)/entreno/tecnica/page.tsx` (hoy es una prueba: reemplázalo),
`components/technique/{PickStep,TrimStep,DiscStep,WorkStep,ResultStep}.tsx`,
`components/technique/useDiscView.ts`, `lib/technique/view.ts`, `tests/technique-view.test.ts`;
modificar `app/(tabs)/entreno/page.tsx` (atajo «Técnica», icono `ScanLine`, y la rejilla a 4 columnas).

**Interfaces — consume:** `TechniqueClient` de `lib/technique/client.ts` (Tarea 3) y `overview`/`notes`.
**Produce:** `view.ts`: `interface View { width: number; height: number; scale: number; x: number; y: number }`;
`fit(viewW, viewH, imgW, imgH): View`; `zoomTo(view, cx, cy, ry, ringRadius): View`; `toImage(view, px, py)`;
`clampRy(ry, side)` (de 1.5 % a 30 % del lado largo).

Estilo: imita `app/(tabs)/dudas/page.tsx` (cabecera), `components/ThemePicker.tsx` (opciones en rejilla),
`components/planner/OptionList.tsx` y `components/ai/TicketRow.tsx` (campos).

- [ ] **Paso 1, elegir.** h1 «Tu técnica». «Sube un video de tu serie y te lo regreso con el trazo de la
  barra, las repeticiones y la velocidad. No sale de tu teléfono.» Levantamiento (Sentadilla, Banca,
  Peso muerto), «Kilos en la barra» (opcional), «Para que salga bien»: «De lado, con el teléfono fijo a
  la altura de la cadera.» · «Que se vea completo el disco de tu lado, todo el tiempo.» · «Video normal,
  sin cámara lenta.» Botón «Elegir video» (`accept="video/*"`). Sin `TechniqueClient.supported()`:
  «Este navegador no puede analizar videos. En iPhone necesitas iOS 16.4 o más nuevo.» y sin botón.
- [ ] **Paso 2, recortar.** h2 «Recorta tu serie», vista previa, «Empieza» y «Termina» (range, 0.1 s, con
  su tiempo `m:ss.d`), mínimo 1 s y máximo 90 s; al mover uno se ve su cuadro (solo se pide el último).
  Botón «Siguiente».
- [ ] **Paso 3, marcar.** h2 «Marca el disco». Se ve el cuadro de inicio completo con «Toca el centro del
  disco». Al tocar, acerca: el anillo queda fijo al centro (radio = 0.36 del lado corto de la vista) y
  se mueve y acerca el video debajo, con un dedo, con dos, con «Acercar» y «Ancho» (range) o con las
  flechas. El ancho del anillo sale de `discWidth` hasta que se mueve «Ancho». «Diámetro del disco»:
  «45 cm» («20 kg o de goma»), «40 cm» («15 kg»), «Otro» (15 a 60). «Ver todo» regresa al cuadro
  completo. Botón «Analizar», apagado hasta marcar.
- [ ] **Paso 4, avance.** «Siguiendo la barra…» y luego «Armando tu video…», barra con porcentaje, «Deja
  la app abierta hasta que termine.» y «Cancelar» (vuelve al paso 3 con todo como estaba). Pantalla
  encendida mientras trabaja (`wakeLock`, como en `entreno/[id]`).
- [ ] **Paso 5, resultado.** Video (`controls playsInline`, con su proporción para que nada brinque),
  «Guardar video» (`navigator.share` con el archivo si `canShare`; si no, descarga; nombre
  `sentadilla-2026-12-24.mp4`), notas con icono y texto, tabla por repetición (recorrido cm, subida m/s,
  bajada s, pausa s, desvío cm; «—» si no hay) y «Analizar otro video». Avisos: disco perdido «Perdí el
  disco en el segundo 12: algo lo tapó o salió del cuadro. Medí lo que se vio antes.»; sin video «Tu
  teléfono no pudo armar el video, pero aquí están tus medidas.»; sin repeticiones «No encontré
  repeticiones. Revisa que el círculo quede sobre el disco y que el recorte incluya la serie.» con
  «Volver a marcar».
- [ ] La flecha de regresar va al paso anterior; en el primero, a `/entreno`. Al desmontar se cierra el
  trabajador y se liberan las URL. El foco pasa al título de cada paso.
- [ ] Errores del cliente por código: `codec` «Tu teléfono no puede leer este formato. Graba en Ajustes →
  Cámara → Formatos → Más compatible.»; `unreadable` «No pude abrir ese archivo. Prueba con otro video.»;
  `no_video` «Ese archivo no tiene video.»; otro «Algo falló al analizar el video. Inténtalo de nuevo.» y,
  chico y copiable, el detalle técnico (`error.detail`).
- [ ] Pruebas de `view.ts`: `toImage` deshace a `zoomTo`; el centro nunca sale del cuadro; `clampRy`.

Comprobación: `npx vitest run tests/technique-view.test.ts && npx tsc --noEmit`.

### Tarea 3: leer y escribir el video — `look.ts`, `draw.ts`, `video.ts`, `worker.ts`, `client.ts`

La hace la conversación principal. **Produce** `client.ts`:

```ts
export class TechniqueClient {
  static supported(): boolean;
  open(file: File): Promise<VideoInfo>;
  /** Cuadro en el segundo `t` del video; null si ya se pidió otro después. */
  frame(t: number): Promise<ImageBitmap | null>;
  /** El mismo cuadro a buen tamaño y su versión de trabajo en grises. */
  still(t: number): Promise<{ bitmap: ImageBitmap; gray: Uint8Array }>;
  run(options: RunOptions, onProgress: (p: Progress) => void): Promise<RunResult>;
  /** Detiene lo que esté haciendo; después se puede volver a abrir. */
  close(): void;
}
export class TechniqueError extends Error { code: TechniqueErrorCode; detail: string }
```

- [ ] CSP: `media-src 'self' blob:`. Audio original copiado sin recodificar, si se puede.
- [ ] Salida: MP4 a 720 de lado corto y 60 cuadros por segundo como mucho, con resumen al final.
- [ ] Tomas reales y video fabricado con medida conocida → mismos números que el prototipo.

### Tarea 4: juntar, probar y publicar

- [ ] `e2e/tecnica.spec.ts` con `e2e/fixtures/tres-reps.webm` (fabricado, 50 cm conocidos): elegir →
  recortar → marcar → resultado con 3 reps y 50 ± 1.5 cm → el video final se reproduce.
- [ ] Sumar la ruta a `PAGES` de `e2e-live/pantallas.spec.ts` y a `saltos.spec.ts`.
- [ ] Revisar con `critica-ux`, `mobile-native` y `break-ui`; luego `revisor`.
- [ ] `DECISIONS.md`, cerebro y README. Vista previa para el iPhone.
