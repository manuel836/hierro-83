# Product: Hierro 83

> Nombre de trabajo (working name), pendiente de confirmarse en
> `replica-brand`. No es marca registrada ni identidad cerrada.
> Clon clean-room de la funcionalidad y el flujo de Tracked
> (https://www.tracked.gg/es), solo funcionalidad y flujo: nada de
> su marca, logo, textos, fotos, base de alimentos, código ni datos.
> Fuentes: `replica/recon.md`, `replica/features.csv`,
> `replica/architecture.md`, `replica/design.md`,
> `docs/orquestacion-tracked.md`. Fecha: 2026-12-14.
> Alcance decidido por Manuel el 14 dic 2026, no reabrir sin él:
> **PWA web instalable, uso personal, slice Completo — entreno +
> nutrición + coaching**. Sin Marketplace, sin Roscoe IA, sin Apple
> Watch/widgets/HealthKit, sin pagos en v1.
> Ampliado por él el 24 dic 2026: rutinas y plan de alimentación a la
> medida, lista del súper con precios, y después IA gratuita (dudas,
> tickets y cuestionarios) y análisis de técnica por video. La IA nunca
> decide cargas ni calorías, y nada se guarda sin que él lo confirme.
> El 26 dic 2026 pidió reconocer la comida con una foto, precios al día y
> una foto de cada producto del súper: la IA dice qué ve y cuánto pesa,
> y las calorías siguen saliendo de la biblioteca.

## Platform

PWA web instalable (Next.js App Router). Funciona en el iPhone de
Manuel en el gimnasio, con mala cobertura, y se instala en la
pantalla de inicio sin pasar por tienda. La PWA no da Apple Watch,
widgets ni HealthKit: eso queda fuera de v1 por decisión, no por
omisión.

## Users

Un solo usuario en v1: **Manuel, 23 años, powerlifter, 90 kg
bajando a 83 kg (IPF −93 → −83 kg), 1.70 m**. Entrena 6 días/semana
dom–vie en Infinity Gym, Lázaro Cárdenas: domingo 10:00, lunes a
viernes ~17:00. Turno FERTINAL 7:00–15:00 (a veces extra hasta
19:00 o doblete hasta 23:00). 1RM: sentadilla 160 kg, banca 120 kg
(sin pausa controlada), peso muerto 170 kg convencional. Punto
débil: despegue del peso muerto. Lesión previa L4-L5 ya sin
molestia. 4 años de fuerza, sin cinturón ni rodilleras, sin
competencia en mente aún.

El segundo rol en v1 es el **coach**, en marco personal: la misma
persona (él, como su propio coach) o su coach futuro. El coach
programa, revisa sesiones, deja feedback que se traslada a la
siguiente sesión, pide check-ins y mensajea. No hay clientes de
pago, no hay venta a terceros, no hay Marketplace.

## Brainstorming (corto, Superpowers)

**Por qué lo quiere.** Tracked hace exactamente lo que su plan
powerlifter + nutrición v3.1 necesita en un solo registro vivo —
series, comida, peso, PRs — pero es una app ajena, nativa, con
suscripción y con sus datos fuera de su control. Quiere ese registro
para él, offline-first, con sus ejercicios, sus alimentos y sus
objetivos ya sembrados, y con la función de coach para programarse
y revisarse a sí mismo.

**Qué es éxito.** Registrar sus 6 días/semana sin fricción en el
gimnasio con mala cobertura, sin perder una sola serie; ver cada día
si va en verde frente a 2,600 kcal / 200 g proteína / 270 g
carbohidratos / 80 g grasas; ver la tendencia 90 → 83 kg con medias
que no cuenten los días sin registro como cero; y que cada PR y cada
1RM estimado aparezcan sin tener que calcularlos a mano. Éxito del
coach: dejar un feedback en una sesión y verlo en la siguiente.

**No-objetivos (anti-goals).** No es un producto para vender en v1:
nada de precios, suscripción, Stripe, Marketplace ni afiliados. No
es un coach de IA: nada que escriba o cambie datos sin que Manuel
lo confirme. No es consejo médico: el plan v3.1 es educativo, con
Q4 (salud renal/PA) y Q10 (% grasa) pendientes; la app no
diagnostica ni prescribe, y lo dice en la pantalla de ajustes.
No es un clon de la marca Tracked: nombre, paleta, textos y fotos
son propios.

## Product Purpose

Hierro 83 registra cada serie (peso × reps × RIR) y cada comida del
día, y muestra al instante si vas en verde frente a tus objetivos y
si superaste tu última sesión. El coach programa y revisa, y su
feedback se traslada a la siguiente sesión.

El éxito de una sesión es una sesión terminada con todas sus series
guardadas, también sin conexión, y un resumen que dice qué mejoró
frente a la última vez. El éxito del producto es que ese camino
funcione siempre igual: una serie guardada offline no se pierde al
reconectar, un PR se detecta en la base de datos y no en la
pantalla, y un día sin registros no se cuenta como cero.

## Positioning

**Cada serie cuenta, también sin cobertura.**

El mecanismo que lo sostiene es offline-first real, no un modo
offline de adorno: el entreno vive primero en el teléfono y Neon es
la copia de respaldo que se pone al día al reconectar. Sin señal se
empieza, se registra, se corrige y se termina. Una serie perdida en
el gimnasio es el fallo que mata la app, y por eso es el riesgo
nº 1, no un detalle.

Lo que este producto no pretende ser: no es Tracked ni compite con
su red (+100,000 atletas, 1,085 valoraciones, 4.9/5, según su propia
página leída el 14 dic 2026). Es un producto propio y de
aprendizaje, con datos semilla propios de Manuel, copy propio en
español de México, sin IA y sin cobros en v1.

## Operating Context

**Flujos reales (F01–F07, `replica/recon.md`):** F01 registrar una
sesión; F02 registrar una comida y ver macros; F03 ver si vas en
verde y si progresaste; F04 crear plantilla/programa y seguirlo
(programas periodizados: v1.5, ver abajo); F05 pesarse y fijar la
meta 90 → 83 kg; F06 importar historial desde Strong (CSV) y
exportar datos; F07 coach: programar, revisar sesión, check-in,
mensajería.

**Reglas operativas fijadas por el plan v3.1 de Manuel:**

- Objetivos diarios: **2,600 kcal, 200 g proteína / 270 g
  carbohidratos / 80 g grasas** (menú tipo 2,633 kcal, déficit
  ~467 kcal/día, ~0.42 kg/semana, ~16.5 semanas 90 → 83 kg).
  5 comidas/día; la comida 2 es tupper en planta (~12:00–13:00).
- 1RM de partida para el 1RM estimado (Brzycki): sentadilla 160,
  banca 120, peso muerto 170 kg. La banca es sin pausa controlada:
  el 1RM estimado de banca no se presenta como 1RM de competencia.
- Regla de ajuste del plan (no de la app, pero la app la muestra):
  pesarse a diario en ayunas y comparar promedios semanales; si
  2 semanas seguidas <0.30 kg/semana, −200 kcal (carbohidratos,
  −50 g); si >0.70 kg/semana o cae la fuerza, +200 kcal.
- Creatina 5 g/día (sugerida, prioridad 1 del plan): la app la
  registra como hábito diario, no como prescripción. La app avisa
  que la creatina puede subir la báscula ~0.5–2 kg de agua al
  inicio y que eso no es grasa.
- Horas en UTC (`timestamptz`), mostradas en America/Mexico_City;
  la fecha de un registro es la fecha local, no la fecha UTC.
- El dinero no existe en v1: no hay precios, ni centavos, ni
  pagos. Cuando llegue Marketplace/pagos (v2), el dinero será en
  centavos enteros + moneda, como en Mesa Libre.

**Entorno actual:** el producto no existe como código. Solo hay
recon, arquitectura, diseño, schema, seed y plan, en
`~/workspace/tracked-replica/`. Nada se construye hasta que Manuel
apruebe este PRODUCT.md y DESIGN.md (hard-gate Superpowers).

## Capabilities and Constraints

**Capacidades v1 (must de `features.csv` + coaching personal):**
16 must + coaching F07 (desde el 31 dic 2026, un coach real con otra cuenta: se conecta con un código, lee entrenos,
récords, peso, sueño, cardio y la comida en cuentas, y solo escribe la revisión de sesión, el día del check-in, mensajes y rutinas que la otra persona acepta o no). Registro de sesiones con
series peso/reps/RIR, unilateral izq/der, autofill desde la última
sesión, temporizador 30 s–5 min ±15 s, plantillas y carpetas,
biblioteca de ejercicios + personalizados, cardio, diario de
nutrición con totales en tiempo real, búsqueda de alimentos en base
propia + favoritos/recientes, objetivos 2,600/200/270/80,
tendencia de peso 90 → 83 kg, PRs por ejercicio y rango de reps,
resumen de sesión vs última vez, offline-first con sync, cuenta y
ajustes (kg, español), importar Strong/Hevy/Liftoff (CSV) y
exportar/eliminar datos, copia diaria automática y recuperar lo que
falte, historial y calendario, panel de coach
(programar, revisar sesión, check-ins, mensajería).

**Should en v1 donde quepa sin retrasar el core loop:**
estadísticas de ejercicio (1RM estimado Brzycki, media, pico),
análisis muscular, fotos y medidas, agua, sueño/readiness manual,
calculadoras en sesión (discos, %1RM, calentamiento, volumen),
vídeos de series (límite de tamaño), cambio rápido, encuestas
pre/post, pasos/cardio semanal, TDEE (Mifflin-St Jeor) + presets,
recetas y comidas guardadas, objetivos distintos entreno/descanso.
Si un should amenaza el vertical slice F01–F03, se mueve a v1.5
sin discusión.

**Programas periodizados (F04, mesociclos/microciclos 1–52
semanas): v1.5.** El schema los contempla (`programs`,
`program_days`) para no migrar después, pero el build v1 no los
construye salvo que Manuel lo pida tras aprobar PRODUCT/DESIGN.

**Restricciones confirmadas:**

- Clean-room: sin marca, logo, nombre "Tracked"/"Roscoe", textos,
  fotos ni capturas de Tracked; sin su base de 50,000+ alimentos;
  sin su red de usuarios/coaches/gimnasios; sin scraping, sin
  bundles JS, sin APIs privadas.
- Solo uso personal en v1: un atleta + su rol de coach. Sin
  multiusuario comercial, sin pagos, sin Marketplace, sin IA.
- RLS en todas las tablas de salud: `auth.uid() = user_id`. El
  coach solo ve los datos de un cliente con una relación
  `coach_clients` activa, que abre quien entrena con el código del
  coach, y solo lectura salvo revisión de sesión, día del check-in y
  mensajes. Medidas, fotos, agua y molestias no los ve. La
  separación existe desde el día 1: es el riesgo nº 3 y no se
  parchea después.
- Una serie guardada offline no se pierde: cola de sync con
  `client_id` estable, `updated_at` y borrado lógico; el servidor
  nunca borra un registro local sin confirmar.
- Un PR es un hecho de la base de datos: `personal_records` tiene
  un único mejor por (usuario, ejercicio, rango de reps); la
  pantalla solo lo muestra.
- Un día sin registros no es un cero: las medias de nutrición y de
  peso excluyen los días sin registro.
- Estilos solo con tokens, nunca hex crudo en el código.
- Contraste AA como piso: 4.5:1 texto de cuerpo, 3:1 texto grande,
  bordes de input y anillos de foco; a verificar con herramienta
  en el build (ver DESIGN.md).
- La app no es consejo médico: aviso visible en ajustes y en
  progreso; Q4 y Q10 del plan v3.1 siguen pendientes.

**Terminología del producto:** serie, repetición, RIR (repeticiones
en reserva), PR (récord personal), 1RM estimado, plantilla,
programa, check-in, revisión de sesión, en verde / por debajo /
por encima, tupper (comida 2), día de entreno / día de descanso.

**Hechos explícitamente sin decidir (no inventar):**

- Fecha de lanzamiento, dominio propio y alta de Neon.
- Si habrá programas periodizados en v1 o en v1.5.
- El nombre definitivo de marca (Hierro 83 es nombre de trabajo).
- Si el coach futuro es una segunda cuenta real o el mismo Manuel.

## Brand Commitments

- **Nombre:** Hierro 83 (trabajo). 83 = la meta de peso, en kg.
  No es Tracked, no es Roscoe, no es "en verde" como marca.
- **Voz:** español de México, directo y práctico, de gimnasio:
  "Registra la serie. Descansa. Supera la última vez." Sin
  superlativos, sin testimonios inventados, sin benchmarks contra
  otras apps.
- **Acento:** un solo naranja brasa; sus valores para claro y oscuro están
  en DESIGN.md. Nunca el verde de Tracked como color de marca.
- **Tipografía:** Archivo para títulos y cifras, Inter para lo demás; las
  dos son abiertas. Sin fuente licenciada del original.
- **Iconos:** Lucide, dibujados; nunca emoji ni glifos Unicode
  como iconos.
- **Marca visual:** la marca se presenta como texto ("Hierro 83"
  en la cabecera); no hay logotipo gráfico en v1.
- **Límite clean-room:** nada de Tracked — ni nombre, ni logo, ni
  fotos, ni textos, ni base de alimentos, ni código.

## Evidence on Hand

- **Fuentes de recon** (`replica/recon.md`, 2026-12-14): home,
  precios, features de entreno/nutrición/Apple Watch, Strong,
  Docs, changelog, App Store, comparativas de coaching, términos
  de Tracked. 21 pantallas, 9 flujos, 16 entidades.
- **Plan v3.1 de Manuel** (`~/workspace/nutrition-plan-manuel/
  PLAN_NUTRICION_BORRADOR.md`): 2,600 kcal, 200/270/80, menú días
  A/B/C con valores por alimento, 1RM 160/120/170 kg, horarios
  reales 5:20 / 5:50 / 6:40 / 16:00 / 17:00, creatina 5 g/día
  sugerida, regla de ajuste por promedios semanales.
- **Datos semilla propios:** biblioteca de ejercicios de su plan
  (sentadilla, banca, peso muerto + accesorios) y alimentos de su
  menú v3.1 con los valores del propio plan (§4), en
  `replica/seed.sql`. Nada de Tracked.
- **Matriz de funciones:** `replica/features.csv`, 51 funciones
  (16 must, 16 should, 14 could, 5 skip). Nota: el CSV aún marca
  el panel de coach y el coaching como could/v2; con la decisión
  del 14 dic (Completo, coaching en v1 personal), esas filas se
  reclasifican al arrancar el build (coach → must/should v1;
  Marketplace/pagos siguen en v2). No se reescribe el recon en
  este turno: la reclasificación queda registrada aquí y en el
  plan, y la hace la primera tarea del build.
- **Ausencias que el trabajo futuro no debe fabricar:** no hay
  alimentos de Tracked, ni usuarios reales, ni reseñas, ni fotos
  reales, ni testimonios, ni precios reales de suscripción en el
  clon. La base de alimentos del clon es solo la semilla de Manuel
  + entrada manual.

## Product Principles

1. **La serie se guarda o no se guarda.** No hay "casi guardado":
   offline primero, sync después, y la pantalla lo dice.
2. **Registrar no debe costar más de 4 toques.** El camino feliz
   F01/F02 es de ~4 toques; si un campo pide más, sobra.
3. **El progreso es un hecho de la base de datos.** PRs, 1RM
   estimado y medias excluyen días sin registro por regla, no por
   componente.
4. **Solo lo verificado se presenta como verificado.** El 1RM
   estimado dice "estimado"; la banca sin pausa no es 1RM de
   competencia; la app no es consejo médico.
5. **Claro en español de México, también cuando algo sale mal.**
   Sin conexión no es un error: es un estado, y la app dice cuántas
   series esperan sync.

## Accessibility & Inclusion

- **Estándar exigido: AA.** 4.5:1 texto de cuerpo, 3:1 texto
  grande, bordes de input y anillos de foco; a verificar con
  herramienta en el build.
- **Controles reales:** botones, inputs, checkboxes y radios
  reales; etiquetas para cada campo; errores vinculados al campo;
  foco visible con anillo de 2px; estados anunciados a lectores
  de pantalla. En el gimnasio, con las manos ocupadas y la
  pantalla con sudor: objetivos táctiles grandes (SetRow 48 px
  de alto mínimo), sin gestos como única vía.
- **Sin color como única señal:** "en verde" siempre lleva texto
  ("en objetivo", "por debajo", "por encima") y el PR lleva texto
  "¡Nuevo PR!", no solo color.
- **Hueco conocido:** `prefers-reduced-motion` se contempla en
  DESIGN.md; su verificación es tarea del build, no de este archivo.
