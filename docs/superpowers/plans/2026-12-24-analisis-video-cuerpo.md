# Análisis por video, etapa 2: el cuerpo — plan

> **Para agentes:** cada tarea es un encargo cerrado. Lee esta cabecera y tu tarea; no toques archivos de otra.

**Goal:** que el análisis diga si la sentadilla rompe el paralelo, si la espalda se inclina lo que le
toca a ese cuerpo, y hasta tres sugerencias con su evidencia, con el cuerpo dibujado en el video.

**Architecture:** el trabajador, además de seguir el disco, pasa unos 10 cuadros por segundo por un
modelo que reconoce el cuerpo (RTMPose-s con LiteRT, dentro del teléfono). `lib/technique/` suma lógica
pura: `person` (encuadre), `body` (ángulos), `proportions` (postura que le toca) y `advice` (reglas).

**Tech Stack:** lo de la etapa 1 más `@litertjs/core@2.6.0` (Apache-2.0) y RTMPose-s Halpe26 de
OpenMMLab (Apache-2.0), convertido a TFLite.

**Spec:** `docs/superpowers/specs/2026-12-24-analisis-video-design.md`, etapa 2.

## Lo que se midió antes de escribir esto (24 dic 2026)

- **MediaPipe se cambia por RTMPose-s.** De perfil, contra un modelo de referencia 8 veces más grande:
  RTMPose-s ±2° en la espalda y ±3° en el muslo; MediaPipe, el doble. LiteRT corre dentro del
  trabajador en Chromium y en WebKit con resultados idénticos (52 y 99 ms por cuadro aquí). ONNX
  Runtime se descartó: WebKit tiene abierta una fuga de memoria con él en iOS 26 (bug 304810).
- **El encuadre no puede salir de lo que se ve:** al tapar el disco las piernas, se encoge y las pierde.
  Anclado al piso y al hombro, la cadera, la rodilla y el tobillo quedan a 2 a 4 cm.
- **El disco tapa el hombro.** Ahí el modelo falla ±11° en la espalda; de la cadera a la barra, con la
  barra sobre el medio pie al estar de pie, ±3.6° (20 personas).
- **Paralelo de competencia:** en 24 fotos juzgadas a mano, la ingle iguala a la rodilla con el muslo
  a −3° según el modelo (la cadera un poco más abajo que la rodilla).
- **Muslo entre torso, con el disco encima:** 0.72 de promedio y ±0.05 de error; la población, 0.766 ± 0.072.

## Global Constraints

- El video no sale del teléfono. En esta etapa nada va a la base; lo que la persona escribe de su cuerpo
  se guarda en `localStorage` con clave `h83-` (se borra al salir).
- Sin red la primera vez, sin el modelo o en banca, todo lo de la etapa 1 sigue igual.
- Nada de estimar el máximo por velocidad, juzgar la espalda redonda, predecir lesiones ni decir «nulo».
- La inclinación solo se comenta si la diferencia pasa de 10°; dentro de eso, «para tu cuerpo es normal».
- Textos en español de México, de tú, sin tecnicismos. Números con `lib/format.ts`. Colores por token.
- Toque mínimo de 44 px, acción principal de 56 px, todo cabe a 320 px y con letra al 130 %.

## Review Focus

1. Cámara de frente o en diagonal (disco muy ovalado) → no se mide el cuerpo y se dice cómo grabar.
2. Otra persona junto a quien levanta → se sigue a la del disco.
3. Sin internet la primera vez → medidas de la barra completas y un aviso, no un error.
4. La persona mira a la izquierda o a la derecha → mismas medidas.
5. Serie de peso muerto que empieza con la barra en el piso y termina soltándola → sin ángulos inventados.

## Tipos nuevos — `lib/technique/types.ts`

`PullStyle`, `Athlete`, `Build`, `BodyRep`, `Body`, `BodyProblem`; `RunOptions.athlete`,
`RunResult.body` y `.bodyProblem`; `Progress.stage` suma `'model'`. Los escribe la tarea 1.

---

### Tarea 1: el modelo en el teléfono — conversación principal

**Files:** crear `lib/technique/{person,pose}.ts`, `scripts/copy-pose.mjs`, `public/pose/` (modelo,
LICENSE, NOTICE), `tests/technique-person.test.ts`; modificar `types.ts`, `video.ts`, `worker.ts`,
`public/sw.js`, `next.config.mjs`, `package.json`, `.gitignore`.

**Interfaces — produce:**
- `person.ts`: `class Person { constructor(lift, box, cmPerPx); crop(spot): Crop; learn(points, spot): void }`,
  con `Crop { x, y, width, height }` en pixeles de trabajo, 3:4. Primer encuadre desde el disco (45 cm dan
  la escala); después, abajo el piso y arriba 34 cm sobre el hombro, mínimo 120 cm.
- `pose.ts`: `class PoseModel { static load(onProgress): Promise<PoseModel>; read(rgba): Promise<Float32Array> }`
  (26 × x, y, confianza, sobre el recorte de 192 × 256).

- [ ] Los programas de LiteRT se copian de `node_modules` a `public/pose/litert/` en `postinstall` y
  `prebuild`, sin subirlos al repositorio; el modelo sí se sube. `/pose/*` con caché de un año y, en
  `sw.js`, primero la copia, guardada en segundo plano para que el avance se vea.
- [ ] El modelo se carga solo en sentadilla y peso muerto, y si el disco se ve al menos 0.8 de ancho.
- [ ] Ritmo: 10 por segundo mientras la barra se mueve; 3 cuando está quieta.
- [ ] Pruebas de `Person`: con el disco tapando las piernas el encuadre no pierde el piso; si deja de
  verse a la persona, vuelve a empezar desde el disco.

### Tarea 2: ángulos — `body.ts`, conversación principal

**Files:** crear `lib/technique/body.ts`, `tests/technique-body.test.ts`.

**Interfaces — produce:** `measureBody(input: { poses, path, analysis, box, discCm, athlete }): { body: Body | null; problem: BodyProblem | null }`
y `skeletonAt(body, t)` para dibujar.

- [ ] Pierna: la que mejor se ve en toda la serie; se promedia con la otra solo si también se ve bien.
- [ ] Profundidad: ángulo del muslo en el fondo contra −3°. Clara desde 5° abajo; justa a menos de 5°; le
  falta desde 5° arriba. Sin cadera o rodilla a la vista, `null`.
- [ ] Espalda en sentadilla: cadera a barra, con la barra llevada al plano del cuerpo (escala por
  estatura, 170 cm si no se sabe) y puesta sobre el medio pie al estar de pie; más 4.5°, porque va
  detrás del hombro. En peso muerto: cadera a hombro. Lo horizontal se corrige con lo ovalado del disco.
- [ ] `tip`: cuánto más se inclina en la primera mitad de la subida.
- [ ] Pruebas con un cuerpo articulado de medidas conocidas: ángulos a ±1.5° sin ruido y ±5° con ruido de
  3 cm; igual mirando a la izquierda; cámara a 25° corregida; puntos tapados → `null`, nunca un invento.
- [ ] Contra las 20 personas de la simulación: espalda ±4° y muslo ±4° (guion en la carpeta de trabajo).

### Tarea 3: la postura que le toca — `proportions.ts`, `programador`

**Files:** crear `lib/technique/proportions.ts`, `tests/technique-proportions.test.ts`.

**Interfaces — consume:** `Athlete`, `Build`. **Produce:**
- `buildFrom(video: { thigh; shank; torso } | null, athlete: Athlete): Build | null`: con cinta si están las
  tres medidas (muslo = cadera − rodilla; torso = hombro − cadera; pierna = rodilla − 8 cm de tobillo); si
  no, del video: razón × 1.067 y acercada a 0.766 con peso 0.67.
- `squatLean(build, { shin, kg, heightCm }): number` y `pullLean(build, heightCm): number`, en grados desde
  la vertical; `longThigh(build): number`, de cada 10 personas, a cuántas les gana el largo del muslo.

- [ ] Portar `inclinacion-poblacion.py` y `peso-muerto-poblacion.py` (misma mecánica, medidas en metros a
  partir de la estatura). Valores que deben salir, con espinilla a 30°, 100 kg y 1.75 m: razón 0.766 → 38 ± 2°;
  0.86 → 43 a 46°; 0.67 → 31 a 34°; espinilla a 20° → 10 a 13° más. Peso muerto, razón 0.766 → 61 ± 3°
  desde la vertical; 0.86 → más inclinado; 0.67 → menos.
- [ ] Propiedades con fast-check: siempre entre 0 y 85°, sube con el muslo y baja con el torso y la espinilla.

### Tarea 4: sugerencias — `advice.ts`, `evidence.ts`, `programador`

**Files:** crear `lib/technique/{advice,evidence}.ts`, `docs/evidencia-tecnica.md`, `tests/technique-advice.test.ts`.

**Interfaces — consume:** `Analysis`, `Body`, `overview`, y de la tarea 3 `squatLean`, `pullLean`,
`longThigh`. **Produce:** `advice(a: Analysis, body: Body | null, athlete: Athlete, kg: number | null): Tip[]`
(máximo 3, en el orden de la tabla) y `leanNote(...)`: «para tu cuerpo es normal» con su porqué;
`Tip { title; text; evidence: TechniqueEvidenceId[] }`, listo para `ReasonList`; `TECHNIQUE_EVIDENCE`.

| # | Cuándo | Título |
| --- | --- | --- |
| 1 | sentadilla: le falta en la mitad o más | Baja un poco más |
| 2 | sentadilla: más de 10° sobre lo que le toca, y la espinilla avanza menos de 25° | Deja que las rodillas avancen |
| 3 | igual, pero la espinilla sí avanza | Mantén el pecho arriba |
| 4 | peso muerto convencional: 10° más acostada, o 10° más parada, que lo que le toca | Arranca con la cadera más abajo / más arriba |
| 5 | la espalda se inclina 10° más al empezar a subir, en la mitad o más | La cadera sube antes que la barra |
| 6 | la barra se va más de 5 cm hacia adelante | Pega la barra al cuerpo |
| 7 | banca, compite y la pausa no llega a 0.3 s | Practica la pausa en el pecho |
| 8 | banca: baja en menos de 1 s | Baja con más control |
| 9 | banca: agarre de más de 1.5 veces los hombros y molestia | Cierra un poco el agarre |
| 10 | peso muerto: se frena en el primer cuarto | Trabaja el despegue |
| 11 | alguna corta | Termina antes de acortar |
| 12 | la última cae 20 % o más | Qué tan cerca estuviste del límite |

- [ ] Cada texto: lo que se midió con su número y qué intentar, en dos frases. Si marcó molestia de
  rodilla, la 2 no se da: se dice cuánto avanzan y que pruebe con menos peso o consulte (Pereira 2022).
- [ ] Evidencia: los estudios del diseño, con su nivel; sin estudio, lista vacía («Criterio práctico»).
- [ ] Las repeticiones fallidas o dudosas no cuentan. Con una sola repetición, «la mitad o más» es ella.

### Tarea 5: dibujarlo — `draw.ts`, conversación principal

- [ ] Esqueleto de la pierna y la espalda, sobre el video, con lo tapado sin dibujar; en el fondo de cada
  sentadilla, «Profunda», «Justa» o «Le falta» junto a la repetición; en el resumen, las dos primeras
  sugerencias.

### Tarea 6: las pantallas — `programador`

**Files:** crear `components/technique/{AthleteForm,BodyResult}.tsx`, `components/technique/useAthlete.ts`;
modificar `PickStep`, `WorkStep`, `ResultStep`, `RepTable`, `MeasureHelp`, `page.tsx`, `view.ts`.

- [ ] Paso 1: «Para afinar los consejos (opcional)», plegado: estatura; en peso muerto, estilo
  (Convencional, Sumo); en banca, distancia entre las manos, ancho de hombros y «Me molesta el hombro»; en
  sentadilla, «Me molesta la rodilla»; «Entreno para competir»; y «Con cinta»: del piso a la rodilla, a la
  cadera y al hombro. Se guarda en `h83-tecnica-cuerpo`.
- [ ] Paso 4: «Bajando lo que reconoce el cuerpo… solo la primera vez».
- [ ] Paso 5: tras las notas, «Qué mejorar» (`ReasonList` con `TECHNIQUE_EVIDENCE`); en la tabla, «Fondo»
  en sentadilla y «Espalda»; «Tu cuerpo» con lo que le toca y lo medido. Si no se pudo medir, por qué y qué
  hacer. Crédito de RTMPose y LiteRT junto al de Mediabunny.

### Tarea 7: juntar, probar y publicar — conversación principal

- [ ] `e2e/tecnica.spec.ts`: el análisis sigue saliendo sin el modelo; con él, en Chromium y WebKit.
- [ ] Videos de prueba: 20 personas simuladas, levantamientos olímpicos de perfil (CC BY 4.0) y tomas de la
  etapa 1. Ninguno se sube al repositorio.
- [ ] `critica-ux`, `mobile-native`, `break-ui`; luego `revisor`. `DECISIONS.md`, cerebro, README y diseño.
