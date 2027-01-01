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
Contraste AA verificado con `npm run contrast` en los dos temas.

## Overview

Actualizado el 24 dic 2026. Moderna, amigable y rápida con una mano en el
gimnasio: cada pantalla responde una pregunta, tiene una sola acción
principal y guarda lo ocasional en menús o paneles.

**Rasgos:**
- Gris neutro y un solo acento naranja brasa, en tema claro y oscuro.
- Cifras grandes en Archivo; texto en Inter.
- Tarjetas de 22 px de radio, sin tarjetas dentro de tarjetas.
- Estados completos: carga, vacío, error, éxito, sin conexión.
- Tokens o nada: cero valores hex en el código de la app.

## Colors

Los valores están en el encabezado: `colors` (claro) y `colors-dark`
(oscuro). `app/globals.css` los copia y `tests/foundation.test.ts` comprueba
que coincidan. `npm run contrast` verifica AA en los dos temas.

- **accent**: la acción principal, lo seleccionado, enlaces y foco.
- **accent-soft**: fondo de UNA sección destacada por pantalla o de una
  opción elegida.
- **danger / success / warning**: siempre con texto o icono, nunca solo color.

El tema sigue al teléfono; en Ajustes se puede fijar (`lib/theme.ts`).

## Typography

Archivo para títulos y cifras (`font-display`, `numeric`), Inter para lo
demás. Título de página 30 px extra negrita; de tarjeta, 18 px negrita; texto
16 px; apoyo 14 px. Los campos nunca bajan de 16 px, para que iOS no acerque la
pantalla.

## Layout

Una columna de 448 px como máximo. Cabecera de 56 px y menú inferior flotante
(Hoy, Entreno, Nutrición, Progreso, Ajustes); el contenido deja 128 px libres
abajo. Una barra fija propia va por encima del menú:
`bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11]`. Todo cabe a 320 px.
Zona táctil mínima: 44 px; 48 en el entreno; 56 la acción principal.

## Elevation & Depth

Plano: se separa con espacio, borde fino o `surface-muted`. Solo el menú
flotante y los paneles llevan sombra. Al tocar, los botones se encogen un poco;
con «reducir movimiento» no hay animación.

## Shapes

8 px detalles, 14 px botones y campos, 22 px tarjetas y paneles, píldora para
filtros y etiquetas.

## Components

### Buttons
- **Shape:** radio md (14 px); alto de 48 px, 56 px la acción principal y
  44 px como mínimo en lo secundario.
- **Primary:** fondo acento, texto `on-accent`; una por pantalla.
- **Secondary:** fondo superficie atenuada, texto tinta.
- **Ghost:** sin fondo, texto acento.
- **Danger:** texto o borde peligro; el borrado siempre se confirma.
- **States:** al tocar se encoge a 0.97; no hay estados `hover`. Foco visible
  con anillo de 2 px en acento. Deshabilitado al 50 %. Mientras guarda, la
  etiqueta dice qué pasa («Guardando…») sin cambiar de tamaño.

### SetRow (S10, el componente central)
- **Shape:** renglón de estado («Serie 2 de 4 · 3–6 reps · RIR 2» y, a la
  derecha, la última guardada), tres campos de 56 px con botones de 48 px para
  subir y bajar, y «Guardar serie» de 56 px. Unilateral: dos filas
  independientes, izquierda y derecha.
- **States:** sugerido (borde punteado y fondo `accent-soft`), escrito, error
  vinculado al campo, guardando, PR con texto. Al guardar, el botón dice
  «Serie guardada» en verde durante un segundo: confirma bajo el dedo y evita
  que un doble toque guarde dos. El calentamiento no lleva número ni cuenta
  para récords o volumen.
- **Behavior:** «Guardar serie» se ve sin deslizar en un iPhone de 390 × 844 y
  no cambia de lugar entre series: lo guardado crece debajo. Peso 0 o reps 0
  no se guardan, salvo ejercicios sin carga.

### RestTimer (S10)
- **Style:** una sola barra bajo el título con dos caras del mismo alto: el
  entreno (tiempo, series hechas y botón «Descanso») o el descanso (cuenta
  atrás, ±15 s y «Saltar»), con su avance debajo.
- **States:** en marcha, en pausa, terminado (texto, un tono corto y vibración
  si el teléfono la permite, nunca solo sonido). Al descansar queda fija bajo
  la cabecera.
- **Behavior:** arranca solo al registrar una serie y no empuja la pantalla;
  al tocar el tiempo salen las duraciones rápidas (30 s a 5 min), la pausa y
  cómo avisa: tono, y aviso con el teléfono bloqueado. Lo mismo en Ajustes.

### BackButton
- **Style:** círculo de 48 px en `surface-muted` con flecha; es el único
  botón de regresar. Va en el renglón del título (`TitleBar`) o, si el
  título llega después, solo arriba. Lo lleva toda pantalla que no sea
  una pestaña, y su nombre dice a dónde regresa.

### ShortList
- **Style:** los 3 primeros y un botón secundario «Ver más (17)» que
  enseña los demás en el mismo lugar. En la página del ejercicio y en
  los entrenos del atleta. Por uno solo de más no hay botón.

### Tarjeta de varias partes (Hoy)
- **Style:** una sola superficie con divisores de borde; cada parte es
  su propio enlace o control. Nunca una tarjeta dentro de otra. La de
  avisos lleva borde de acento y desaparece si no hay nada pendiente.

### MacroBar (S09, S14)
- **Style:** barra apilada por macro (proteína / carbohidratos /
  grasa) + total de kcal en numeric; cada macro con su barra y su
  texto "172 g / 200 g".
- **States:** under (texto "por debajo"), on-target ("en
  objetivo", éxito + texto), over ("por encima", aviso + texto).
  El estado es texto, no solo color. Ese es el de las calorías; cada
  barra va por su propia meta: verde si llegó (±10 %; de proteína no
  sobra) y «102 g de más» si se pasó. Igual en Hoy. Día sin registros: estado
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
  esta rutina — sin comparación".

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
- **Style:** sale de abajo, radio lg arriba, máximo 448 px de ancho y 94 %
  del alto.
- **Behavior:** el de `components/useDialog.ts`: lleva el foco adentro, no lo
  deja salir, lo devuelve al cerrar, cierra con Escape y detiene el fondo.
  Con dos abiertos, solo atiende el de arriba. El botón de guardar no queda
  fuera de la vista en pantallas pequeñas.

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
Mínimo y funcional: 120–150 ms al tocar, 200 ms en paneles.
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
| S12 Rutinas | Sin rutinas aún | Esqueleto | Lista + carpetas | — | Lista local completa |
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
