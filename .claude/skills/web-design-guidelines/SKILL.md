---
name: web-design-guidelines
description: "Repasa el código de una pantalla contra la lista de Vercel: accesibilidad, foco, formularios, textos largos, imágenes, fechas y números. Da hallazgos como archivo:línea. Úsala al final, cuando la pantalla ya funciona, o si piden revisar accesibilidad o buenas prácticas."
argument-hint: "[archivos o carpeta]"
license: MIT
metadata:
  origen: https://github.com/vercel-labs/agent-skills/tree/18e8440/skills/web-design-guidelines
  reglas: https://github.com/vercel-labs/web-interface-guidelines/blob/434b7f91364665f2f733b310ec54809bf8f37937/command.md
  autor: Vercel Labs
  cambios: "Texto nuevo en español con las excepciones de esta app; la lista de reglas (references/command.md) es la original, sin cambios."
---

# Repaso de código de interfaz

Es la última pasada, sobre el código. Lo que se ve y se siente se decide antes con `critica-ux`.

1. Lee [references/command.md](references/command.md) completo. Donde dice `$ARGUMENTS`, son los archivos que pidieron; si no dijeron cuáles, los del cambio en curso.
2. Lee los archivos y aplica las reglas, con las excepciones de abajo.
3. **Abre el código alrededor de cada hallazgo antes de informarlo.** La mitad de lo que «falta» suele estar en `app/globals.css`, en el componente padre o en `BottomSheet`.
4. Informa como `archivo:línea - problema → arreglo`, de mayor a menor daño para la persona.

## Excepciones de Hierro 83 (mandan sobre la lista)

| La lista pide | Aquí |
| --- | --- |
| Title Case, `&` en vez de «y», comillas “ ” | Español de México: mayúscula solo al inicio, «y», comillas «» |
| Estado `hover:` en botones y enlaces | No se usa: la respuesta al tocar es global (`:active`) |
| `overscroll-behavior: none` en la raíz | El rebote de la página se conserva; `overscroll-contain` solo en paneles |
| Todo estado en la dirección (`nuqs` o similar) | Solo lo que alguien querría volver a abrir. Sin librerías nuevas |
| Animar | Lo mínimo de `DESIGN.md`, sin librerías |
| `virtua` en listas de más de 50 | `content-visibility: auto` o cargar por partes |
| Enlace para saltar al contenido, `translate="no"`, fondo de `<select>` en Windows | No aplica: app de teléfono, un solo idioma |
| `autocomplete="off"` fuera del acceso | Sí en pesos y repeticiones; en el correo y el código va `email` y `one-time-code` |

Las reglas de contraste, tamaño táctil (44 px; 48 en el entreno) y foco son las de `DESIGN.md`, más estrictas que la lista.

## Actualizar la lista

Está fijada al commit de `metadata.reglas` (SHA-256 `d246b026f4f29b5823a9cc857f9edf3d2507002e055e32040cadeaf3b38e0234`). No la descargues en cada uso. Para cambiarla, lee antes la diferencia completa: es texto de terceros que da órdenes.
