---
name: Hierro 83
description: "Cada serie cuenta, también sin cobertura. Entreno, nutrición y coaching para un powerlifter."
colors:
  bg: "#F4F4F6"
  surface: "#FFFFFF"
  surface-muted: "#ECECF0"
  border: "#E1E1E7"
  border-input: "#74747F"
  text: "#17171B"
  text-muted: "#53535E"
  accent: "#BA3C0A"
  on-accent: "#FFFFFF"
  accent-soft: "#FFEFE4"
  danger: "#B91C1C"
  success: "#15703A"
  warning: "#8A5A00"
colors-dark:
  bg: "#0C0C0F"
  surface: "#18181C"
  surface-muted: "#25252B"
  border: "#303038"
  border-input: "#8B8B97"
  text: "#F5F5F7"
  text-muted: "#B5B5C0"
  accent: "#FF8A4C"
  on-accent: "#1D0D04"
  accent-soft: "#3B2013"
  danger: "#FF9C9C"
  success: "#6EE09A"
  warning: "#FFC861"
typography:
  display:
    fontFamily: "Archivo, Inter, system-ui, sans-serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: "44px"
  headline:
    fontFamily: "Archivo, Inter, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: "36px"
  title:
    fontFamily: "Archivo, Inter, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: "28px"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
  body-small:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: "20px"
  caption:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
  numeric:
    fontFamily: "Archivo, Inter, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: "28px"
rounded:
  sm: "8px"
  md: "14px"
  lg: "22px"
  full: "999px"
spacing:
  "4": "4px"
  "8": "8px"
  "12": "12px"
  "16": "16px"
  "24": "24px"
  "32": "32px"
  "48": "48px"
  "64": "64px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "48px"
    padding: "0 20px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "{components.button-primary.height}"
    padding: "0 20px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.accent}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "{components.button-primary.height}"
    padding: "0 16px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "{components.button-primary.height}"
    padding: "0 20px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "48px"
    padding: "0 12px"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    height: "36px"
    padding: "0 14px"
  chip-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    height: "36px"
    padding: "0 14px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "16px"
  badge:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.text-muted}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "4px 8px"
  toast:
    backgroundColor: "{colors.text}"
    textColor: "{colors.surface}"
    typography: "{typography.body-small}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
    width: "360px"
  modal:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "24px"
    width: "480px"
---

# Design System: Hierro 83

Fuente: `replica/recon.md` (componentes y pantallas S09–S21),
`PRODUCT.md`, `replica/architecture.md`. El frontmatter es
normativo; la prosa explica dónde y por qué se usa cada token.
Contraste: objetivo AA (4.5:1 cuerpo, 3:1 grande/bordes/foco).
**No verificado aún con herramienta** — la verificación con
`npm run contrast` (o equivalente) es tarea del build (T0), antes
de declarar el diseño terminado. Los valores se eligieron para
pasar AA por construcción (acento oscuro, texto casi negro sobre
fondo claro), pero nadie afirma 23/23 hasta medirlo.

## Overview

**Creative North Star: "El disco no miente"** — PROPUESTA, no
confirmada por Manuel. Una barra cargada no admite adornos: el
número es el número. El sistema es una herramienta de gimnasio
antes que un escaparate: fondo frío de pizarra, un solo acento
ámbar oscuro como el hierro caliente, números grandes y legibles
con las manos ocupadas, y nada que sobre. La expresión vive en los
detalles (una serie autocompletada, un PR que se marca, una barra
de macros que llega a verde), nunca en decoración.

La densidad es alta donde toca (SetRow: peso, reps, RIR en una
fila) y despejada donde decide (Hoy: una sola idea por tarjeta).
No hay degradados, ni vidrio, ni animación de desplazamiento, ni
tarjetas dentro de tarjetas. La tipografía es una sola familia,
Inter, con una escala numérica propia para pesos y reps. El color
es frío y contenido: fondo pizarra claro, superficies blancas,
bordes gris azulado y un único acento.

**Key Characteristics:**
- Pizarra fría y plana, con un solo acento ámbar oscuro.
- Una sola familia tipográfica + escala numérica para pesos/reps.
- Herramienta de gimnasio antes que escaparate (modo Operate):
  objetivos táctiles grandes, 4 toques por flujo.
- Estados completos y anunciados: carga, vacío, error, éxito,
  offline y deshabilitado. Sin conexión no es un error.
- Tokens o nada: cero valores hex en el código de la app.

## Colors

### Primary
- **Hierro caliente** (#92400E): acciones primarias, serie
  seleccionada, enlaces y foco. Ámbar oscuro, distinto del verde
  de Tracked (que aquí es solo semántica de "en verde", nunca
  marca) y distinto del terracota #9A3412 de Mesa Libre. Elegido
  oscuro a propósito para pasar AA sobre blanco como texto y
  como fondo con texto blanco.
  Texto sobre el acento: blanco (#FFFFFF).

### Neutral
- **Pizarra** (#F8FAFC): fondo de página. Frío, no blanco puro.
- **Superficie** (#FFFFFF): tarjetas, formularios, modales y
  cabecera.
- **Superficie atenuada** (#F1F5F9): paneles, estados vacíos,
  hover de botones secundarios y fondo de badges.
- **Borde** (#E2E8F0): bordes de tarjetas y divisores.
- **Borde de input** (#64748B): bordes de campos. Un campo debe
  leerse como campo; el valor se eligió oscuro para el piso 3:1
  de bordes, a verificar con herramienta.
- **Tinta** (#0F172A): encabezados y cuerpo de texto.
- **Tinta atenuada** (#475569): texto secundario y leyendas.

### Semantic
- **Peligro** (#B91C1C): cancelar, borrar y errores. El error
  nunca es solo color: lleva icono y texto.
- **Éxito** (#166534): confirmación y "en verde" (en objetivo).
  Semántica, no marca: el verde nunca es el color de marca.
- **Aviso** (#92400E, mismo que el acento): advertencias y
  "por encima / por debajo" cuando el desvío importa. El aviso
  siempre lleva texto, no solo color.

### Named Rules
**The One Accent Rule.** El acento aparece solo donde hay una
acción o una selección: botón primario, chip seleccionado, enlace,
foco. Nunca como fondo de sección, nunca como decoración, nunca
en dos lugares que compitan en la misma pantalla.

## Typography

**Display Font:** Inter (con system-ui, sans-serif)
**Body Font:** Inter (con system-ui, sans-serif)
**Label/Mono Font:** Inter; no hay una familia mono distinta.

**Character:** una sola familia, sin serif de display ni segunda
voz. La jerarquía se construye con tamaño y peso, no con fuentes.
Los números de entreno (peso, reps) usan la escala `numeric`
(700, 20px/28px) para leerse a distancia, con las manos ocupadas.
Inter se carga con `next/font/google` (subconjunto latin,
`display: swap`, autoalojada en el build; sin petición externa en
ejecución).

### Hierarchy
- **Display** (700, 36px/44px): hero de Hoy (S09), "Hoy: 90.0 kg,
  2,506 de 2,600 kcal" — el día de un vistazo, no un eslogan.
- **Headline** (700, 28px/36px): títulos de página y nombre de
  la sesión.
- **Title** (600, 20px/28px): títulos de tarjeta y de sección.
- **Numeric** (700, 20px/28px): peso, reps y RIR en SetRow;
  totales de macros.
- **Body** (400, 16px/24px): cuerpo y campos de formulario.
- **Body small** (400, 14px/20px): texto secundario y toasts.
- **Label** (600, 14px/20px): botones, etiquetas de campo y chips.
- **Caption** (500, 12px/16px): leyendas y "última vez: 100 kg × 6".

### Named Rules
**The One Family Rule.** Inter es la única familia del sistema.
Nada de serif editorial, nada de mono decorativa, nada de una
segunda fuente para "dar carácter". El carácter lo dan el tamaño,
el peso y el espacio.

## Layout

PWA móvil primero. Columna centrada de 480px como máximo en
móvil (la pantalla de registro es de una mano), 720px en tableta
y 1200px en escritorio para el panel de coach (S18). Padding
lateral 16px en móvil, 24px en escritorio. Navegación inferior
fija en móvil (Hoy / Entreno / Nutrición / Progreso / Ajustes),
5 pestañas, 56px de alto, iconos Lucide + texto. La cabecera
mide 56px, es fija (sticky) y lleva la marca en texto, el estado
de sync (online / offline / "3 por sincronizar") y el avatar.
El panel de coach es de 2 columnas en escritorio — lista de
clientes a la izquierda, revisión de sesión a la derecha — y de
1 columna en móvil.

El ritmo vertical sigue una base de 4px, con pasos de 4, 8, 12,
16, 24, 32, 48 y 64px. Los bloques de sección se separan
24–32px; los elementos dentro de una tarjeta, 8–16px. Los
formularios son de una columna; el formulario de registro de
comida tiene un máximo de 480px.

**En el gimnasio:** SetRow mide 48px de alto mínimo; los campos
numéricos usan `inputmode="decimal"` y teclado numérico; el
temporizador es visible sin desplazar; nada exige un gesto
(deslizar, mantener) como única vía.

## Elevation & Depth

Plano por defecto; la sombra solo responde a un estado.

### Shadow Vocabulary
- **Sombra pequeña** (`0 1px 2px rgba(0,0,0,0.06)`): descanso
  de las tarjetas y del buscador compacto.
- **Sombra media** (`0 4px 12px rgba(0,0,0,0.08)`): hover de
  tarjeta, hero de Hoy y toasts en escritorio.
- **Sombra grande** (`0 12px 32px rgba(0,0,0,0.12)`): modales
  y bottom sheets.

### Named Rules
**The Flat-By-Default Rule.** Las superficies son planas en
reposo. La sombra aparece solo como respuesta a un estado (hover,
modal abierto, toast visible). Nada flota sin motivo.

## Shapes

Esquinas suaves y constantes: 6px detalles pequeños, 10px botones
e inputs, 16px tarjetas, modales y buscador, 999px (píldora)
para chips y badges. Bordes de 1px en color borde; los inputs
usan el borde de input, más oscuro. No hay recortes, ni formas
orgánicas, ni geometría decorativa: la forma del sistema es el
rectángulo redondeado y la píldora.

## Components

### Buttons
- **Shape:** radio md (10px); alturas 40px (sm), 48px (md, por
  defecto, táctil de gimnasio) y 56px (lg, "Empezar entreno").
- **Primary:** fondo acento, texto blanco; hover oscurece al 90%,
  activo al acento pleno, deshabilitado al 50%.
- **Secondary:** fondo superficie, texto tinta, borde de input;
  hover a superficie atenuada.
- **Ghost:** fondo transparente, texto acento; hover a superficie
  atenuada.
- **Danger:** fondo peligro, texto blanco.
- **Hover / Focus:** transición de color de 150 ms; foco visible
  con anillo de 2px en acento. Mientras carga, la etiqueta se
  mantiene para lectores de pantalla; un botón deshabilitado no
  es enfocable cuando la acción no puede ejecutarse.

### SetRow (S10, el componente central)
- **Shape:** fila de 48px mínimo, superficie, borde, radio md.
  Tres campos numéricos en línea: peso (kg), reps, RIR.
  Variante bilateral (una fila) y unilateral (dos filas:
  izquierda / derecha, independientes).
- **States:** default (vacío, placeholder con la última vez en
  caption), filled, autofilled (fondo superficie atenuada +
  texto "última vez" hasta confirmar), PR (borde éxito + badge
  "¡Nuevo PR!" con texto, nunca solo color), warmup (badge
  "Calentamiento", excluido de PRs y de volumen).
- **Behavior:** tocar el número de serie autocompleta peso/reps/
  RIR desde la última sesión; confirmar guarda y arranca el
  temporizador; peso 0 o reps 0 no se guardan y muestran error
  vinculado al campo. Campos reales con `inputmode="decimal"`.

### RestTimer (S10)
- **Style:** círculo de cuenta atrás (120px) + chips rápidos
  (30 s, 1 min, 2 min, 3 min, 5 min) + botones ±15 s.
- **States:** running (círculo + segundos restantes en numeric),
  paused, finished (toast + vibración si el dispositivo lo
  permite, nunca solo sonido), background (sigue en la tarjeta
  LiveTrainingCard de Hoy).
- **Behavior:** arranca solo al registrar una serie; se puede
  ajustar sobre la marcha sin perder el lugar; no bloquea el
  registro de la siguiente serie.

### MacroBar (S09, S14)
- **Style:** barra apilada por macro (proteína / carbohidratos /
  grasa) + total de kcal en numeric; cada macro con su barra y su
  texto "172 g / 200 g".
- **States:** under (texto "por debajo"), on-target ("en
  objetivo", éxito + texto), over ("por encima", aviso + texto).
  El estado es texto, no solo color. Día sin registros: estado
  empty ("Sin registros hoy", no "0 kcal").

### FoodSearch (S15)
- **Style:** buscador en superficie, borde, radio lg; resultados
  en lista con nombre, porción y macros por porción.
- **States:** default, scanning (escáner de código — en PWA v1
  es entrada manual de código + búsqueda, no cámara nativa si
  no hay permiso; ver plan T6), no-results ("No encontrado —
  crear alimento propio"), custom (formulario de alimento propio),
  recientes/favoritos.
- **Behavior:** ajustar la porción recalcula macros antes de
  guardar; guardar no pierde los nutrientes al corregir la
  porción.

### ExerciseList y ExerciseSheet (S11)
- **Style:** lista con buscador + filtros por músculo y equipo
  (chips), ejercicio personalizado como primera acción de
  "no encontrado".
- **States:** default, filtered, empty ("Sin ejercicios con ese
  filtro — limpiar filtros o crear uno propio").
- **Behavior:** filtrar por el equipo del gimnasio activo
  (Infinity Gym, semilla en `gyms`); un ejercicio personalizado
  es solo del usuario que lo crea.

### TemplateCard (S12)
- **Style:** superficie, borde, radio lg; nombre, nº de
  ejercicios, última vez hecha.
- **Variants:** plantilla, carpeta (agrupa plantillas).
- **Behavior:** duplicar, compartir (en v1 personal: duplicar
  para el coach), borrar con confirmación; una plantilla sin
  ejercicios muestra estado empty, no un error.

### ProgressChart (S16)
- **Style:** gráfica de líneas (peso) con línea de tendencia y
  meta 83 kg; gráfica de barras (volumen por músculo) y PRs por
  rango de reps como lista.
- **States:** filled, empty ("Sin pesajes aún — registra tu
  primer peso"), long-term (1/3/6/12 meses, v1.5 si retrasa).
- **Behavior:** las medias excluyen días sin registro; el eje
  de peso nunca empieza en cero para exagerar la bajada; el 1RM
  estimado lleva la etiqueta "estimado (Brzycki)".

### LiveTrainingCard (S09)
- **Style:** tarjeta destacada con badge "EN VIVO" (texto, no
  solo color), cronómetro, progreso (series hechas / totales) y
  botón "Continuar".
- **States:** live (sesión en curso), idle ("Sin entreno en
  curso — empezar"), paused.
- **Behavior:** tocar "Continuar" vuelve a S10 donde se quedó,
  también tras cerrar la app; una sesión pausada más de 24 h
  se marca como "sin terminar" y se ofrece terminarla o
  descartarla, nunca se borra sola.

### SessionSummary (S09, S10)
- **Style:** tarjeta con totales (volumen, series, duración) y
  comparación con la última vez por ejercicio ("↑ +2.5 kg" con
  texto, no solo flecha/color).
- **States:** filled; sin historial previo: "Primera vez con
  esta plantilla — sin comparación".

### CalculatorSheet (S10)
- **Style:** bottom sheet con 4 calculadoras: discos, %1RM,
  calentamiento, volumen. Entrada numérica real, resultado en
  numeric.
- **Behavior:** no sale de la sesión; cerrar vuelve a la serie
  donde estaba; el cálculo de discos usa los discos del gimnasio
  activo (semilla: 25/20/15/10/5/2.5/1.25 kg).

### CheckInCard (S09, S18)
- **Style:** tarjeta con preguntas estructuradas (peso, sueño,
  energía, agujetas, estrés), foto opcional y métricas
  personalizadas.
- **States:** pending ("Pendiente"), completed, missed
  ("Perdido — no se cuenta como cero").

### Input and Select
- **Style:** fondo superficie, borde de input, radio md; alturas
  48px (md) y 56px (lg); texto 16px (evita el zoom de iOS).
- **Focus:** anillo de 2px en acento. **Error:** borde en peligro
  con icono y texto vinculado al campo; nunca solo color.
- **Disabled:** atenuado, no enfocable.

### Modal / BottomSheet
- **Style:** superficie, radio lg, sombra grande, máximo 480px
  y a pantalla completa en móvil.
- **Behavior:** foco atrapado, Escape cierra, botón de cerrar
  con etiqueta, fondo inerte; el botón de guardar no queda fuera
  de la vista en pantallas pequeñas.

### Toast
- **Style:** fondo tinta, texto superficie, radio md, sombra
  media; ancho completo en móvil, 360px en escritorio.
- **Behavior:** `role="status"`, anunciado a lectores de
  pantalla; nunca es la única confirmación de una acción (la
  serie guardada se ve en la lista).

### Badge
- **Style:** fondo superficie atenuada, texto atenuado, píldora,
  texto 12px/500. Variantes: PR, calentamiento, en vivo, estado.
  El estado es texto, no solo color.

### Motion
Mínimo y funcional: 150 ms hover/foco, 200 ms modal/toast.
El temporizador es la única animación continua, y se detiene
con `prefers-reduced-motion` (muestra solo el número, sin
animación de círculo). No hay animación de desplazamiento ni
degradados animados.

## States per screen (v1)

| Pantalla | empty | loading | filled | error | offline |
| --- | --- | --- | --- | --- | --- |
| S09 Hoy | Sin entreno ni comidas hoy | Esqueleto | Día completo | Reintentar | Banner "Sin conexión — guardado local" + nº por sincronizar |
| S10 Sesión | Sin series aún | Esqueleto | Series registradas | Campo inválido vinculado | Todo registrable; sync en cola |
| S11 Ejercicios | Sin ejercicios con filtro | Esqueleto | Lista + filtros | Búsqueda sin resultados → crear | Lista local completa |
| S12 Plantillas | Sin plantillas | Esqueleto | Lista + carpetas | — | Lista local completa |
| S14 Diario | Sin comidas hoy (no 0 kcal) | Esqueleto | Totales + desglose | — | Registro local; totales locales |
| S15 Buscar alimento | Sin búsqueda | Esqueleto | Resultados | No encontrado → crear propio | Búsqueda local; escáner manual |
| S16 Progreso | Sin pesajes / sin PRs | Esqueleto | Gráficas + PRs | — | Gráficas con datos locales |
| S18 Panel coach | Sin clientes / sin revisiones | Esqueleto | Clientes + revisión | — | Lectura local; envío en cola |
| S21 Ajustes | — | Esqueleto | Unidades, idioma, exportar | Error de sync con reintento | Exportar local disponible |

## Do's and Don'ts

### Do:
- **Do** usar solo tokens: `bg-surface`, `text-muted`, nunca hex
  en el código.
- **Do** mantener el piso AA y verificarlo con herramienta en T0.
- **Do** usar controles reales con etiqueta y foco visible de 2px.
- **Do** escribir el copy en español de México y explicar cada
  error con qué hacer.
- **Do** mantener el acento escaso (The One Accent Rule).
- **Do** dibujar los iconos (Lucide) y dar texto a cada estado.
- **Do** diseñar para una mano en el gimnasio: 48px mínimo,
  teclado numérico, sin gestos obligatorios.

### Don't:
- **Don't** usar el verde de Tracked como color de marca, ni su
  nombre, ni su copy "Mantente en verde" como eslogan.
- **Don't** poner un kicker o eyebrow sobre un encabezado.
- **Don't** anidar tarjetas dentro de tarjetas.
- **Don't** usar texto con degradado ni vidrio/blur como decoración.
- **Don't** usar emoji ni glifos Unicode como iconos.
- **Don't** mostrar un día sin registros como "0 kcal" o "0 kg".
- **Don't** añadir movimiento sin motivo; respeta
  `prefers-reduced-motion`.
- **Don't** inventar un segundo color de acento ni un degradado
  para "dar vida" a una pantalla.
