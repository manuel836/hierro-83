---
name: critica-ux
description: "Crítica de una pantalla real antes de cambiarla: qué se ve primero, claridad, carga mental, textos y uso con una mano en el gimnasio. Puntúa 10 principios y ordena qué arreglar. Úsala PRIMERO al rediseñar o «mejorar cómo se ve» algo, o si una pantalla se siente confusa o saturada."
argument-hint: "[pantalla]"
license: Apache-2.0
metadata:
  origen: https://github.com/pbakaus/impeccable/tree/a6ee310/.claude/skills/impeccable/reference
  autor: Paul Bakaus (Impeccable)
  cambios: "Obra derivada, en español: resume y adapta critique, critique-rubric, operate, distill, clarify, layout, typeset y polish a esta app. No incluye su programa, sus ganchos ni sus agentes."
---

# Crítica de una pantalla

Es el primer paso de todo cambio de aspecto. Afina lo que hay: colores, letras, radios y tamaños salen de `DESIGN.md` y no se cambian para darle la razón a esta guía. Si la idea de la pantalla está mal, dilo y propón otra; no la cambies a escondidas.

## 1. Mírala de verdad

No critiques desde el código. Con el backend local, captúrala a 320 y 390 px, en claro y oscuro, con datos de varias semanas y con una cuenta nueva (`e2e-live/pantallas.spec.ts` ya lo hace). Antes de abrir el código, escribe en una línea:

- qué pregunta responde la pantalla,
- cuál es su acción principal,
- qué se ve primero con los ojos entrecerrados.

Si lo primero que se ve no es la respuesta ni la acción principal, ese es el primer hallazgo.

## 2. Recórrela como tres personas

Haz la tarea completa, paso a paso, como cada una. Anota dónde se detiene, no opiniones.

- **Entre series.** Una mano ocupada, 5 segundos de atención, sudor en la pantalla y la cobertura se corta. ¿La acción queda en la mitad de abajo? ¿Cuántos toques cuesta guardar una serie igual a la anterior? Si bloquea el teléfono o pierde la señal, ¿sigue donde iba? ¿Tiene que leer para acertar?
- **Primer día.** No sabe qué es RIR, 1RM, DOTS ni superserie. ¿Sabe qué tocar en 5 segundos? ¿Cada sigla se explica donde aparece? ¿Lo vacío dice qué habrá ahí y cómo empezar?
- **Con VoiceOver o letra grande.** ¿Cada botón tiene nombre? ¿Se anuncian los guardados y los errores? ¿Cabe todo con la letra al 130 %? ¿Algo depende solo del color?

Si `PRODUCT.md` describe a alguien más para esa pantalla (el coach, por ejemplo), recórrela también como esa persona. No inventes públicos.

## 3. Cuenta la carga mental

Marca lo que falle:

- [ ] Una tarea principal, sin nada que le compita.
- [ ] Grupos de 4 cosas o menos.
- [ ] Lo relacionado está junto y lo distinto, separado.
- [ ] Se nota qué importa más.
- [ ] Una decisión a la vez.
- [ ] 4 opciones o menos por decisión; si hay más, una va recomendada.
- [ ] Nada que recordar de otra pantalla.
- [ ] Lo ocasional espera guardado hasta que haga falta.

Con 0 o 1 fallas, bien. Con 2 o 3, atiéndela. Con 4 o más, simplifica antes de pulir.

## 4. Puntúa los 10 principios

De 0 a 4, con [references/principios.md](references/principios.md). Un 4 es raro: casi toda app real suma entre 20 y 32 de 40. El número sirve para comparar antes y después, no para presumir.

## 5. Simplifica antes de adornar

- Quita, junta o guarda: lo que ya se dijo arriba, el segundo botón principal, la tarjeta que solo agrupa (basta el espacio), el borde que se suma a un fondo.
- No quites: lo que hace falta para decidir, la etiqueta de un campo ni el atajo que se usa en cada serie.
- Lo conocido gana. El mismo control se ve y se comporta igual en todas las pantallas; si «Guardar» cambia de forma en dos, una está mal.
- Un panel no es la primera idea: primero intenta resolverlo en la misma pantalla.
- El espacio explica: poco dentro de un grupo, más entre grupos, y más arriba de un título que abajo. Un solo espacio repetido en todo aplana la pantalla.
- Pocos tamaños de letra y bien distintos. Si dos textos casi iguales hacen trabajos distintos, sepáralos por peso o por color, no con un tamaño nuevo.
- El movimiento avisa un cambio de estado y dura 150–200 ms. Nada de entradas coreografiadas: se llega a hacer algo.
- Toda pantalla tiene carga con la forma del contenido, vacío, error, éxito y sin conexión.

## 6. Lee los textos en orden

- Botón: verbo y cosa («Guardar serie», no «Aceptar»). La misma palabra para la misma cosa en toda la app.
- Error: qué falló y qué hacer. Sin códigos, sin culpar y sin prometer causas que no sabes.
- Vacío: distingue primera vez, sin resultados, sin conexión y falla. Da el siguiente paso.
- Éxito: breve. Solo cuenta lo que cambia lo que sigue.
- Borrar: di qué se borra y qué se pierde. Deshacer es mejor que preguntar.
- Cada idea, una vez. Si el título ya lo dice, el texto de abajo agrega algo o se va.

Voz: la de `PRODUCT.md`. Para reescribir un flujo completo, `design:ux-copy`.

## 7. Entrega

1. Lo que ya funciona (2 o 3 cosas que no hay que tocar).
2. Hasta 5 prioridades, de mayor a menor: `P1 · pantalla · qué pasa · a quién le pasa · arreglo (archivo:línea)`. El resto, en una lista corta.
3. Decisiones de la persona, cada una con tu recomendación.

| | Significa |
| --- | --- |
| P0 | Impide terminar la tarea |
| P1 | Confunde o cuesta mucho: antes de publicar |
| P2 | Molesta, pero hay salida |
| P3 | Detalle |

Si alguien escribiría para preguntar, es al menos P1.

## 8. Arregla y cierra

En este orden: lo roto; los estados que faltan; jerarquía y recorrido; diferencias entre pantallas; detalles. No dejes una esquina perfecta y el resto a medias. Vuelve a capturar, recorre otra vez la tarea y puntúa de nuevo. Después siguen `mobile-native`, `break-ui` y `web-design-guidelines`.
