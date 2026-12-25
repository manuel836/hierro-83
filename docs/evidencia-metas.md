# Evidencia de las metas con fecha

De dónde sale cada número de `lib/goals/`. Revisado el 25 dic 2026. «Práctico» marca lo que ningún estudio fija.

**Niveles.** A: metaanálisis o revisión sistemática. B: ensayo aleatorizado. C: datos observados.

## Ponerse una meta

- Poner metas cambió lo que la gente hace en 141 artículos de ensayos: efecto chico, d = 0.34, mayor si eran difíciles
  (Epton et al. 2017, doi 10.1037/ccp0000260, A).
- Revisar el avance ayudó a cumplirlas: 138 ensayos, 19,951 personas, d = 0.40, más cuando quedaba escrito (Harkin et al.
  2016, doi 10.1037/bul0000025, A).
- En deporte, 27 estudios: las metas de lo que uno hace dieron d = 1.36; las de una marca propia, 0.44; las de ganar, 0.09
  (Williamson et al. 2022, doi 10.1080/1750984X.2022.2116723, A). Solo se leyó el resumen. Ser específicas no ganó a no
  serlo.

## Qué tan rápido se sube

- El primer año compitiendo se gana entre 7.5 y 12.5 %, y cerca de 20 % en diez años (Latella et al. 2024, doi
  10.1007/s40279-023-01962-6, C). Los hombres más fuertes suben a la mitad del ritmo que los menos fuertes (Latella et al.
  2020, doi 10.1519/JSC.0000000000003657, C).
- **Cálculo propio** con OpenPowerlifting (dominio público, revisión del 18 dic 2026, IPF, sin equipo, desde 2014): 108,948
  personas que volvieron a competir entre 6 semanas y 2 años después. Punto de partida, lo mejor de su último año; nivel,
  los puntos DOTS de ese solo levantamiento, en cinco partes iguales. Está en `data/ritmo.json` y se rehace con
  `scripts/build-progress.mjs`. Nivel C.
- Ejemplo, subir 5 % o más en sentadilla: en 17 semanas lo lograron 56 de 100 del nivel más bajo, 29 del de en medio y 10
  del más alto; en un año, 71, 51 y 27.
- **Qué le falta:** solo cuenta a quien volvió a competir, que quizá venía mejor; no separa edades; y quien compite más
  seguido pesa más. Dice qué pasó con otros, no qué va a pasar.

## Cómo va

- **Una serie lejos del fallo dice lo menos que da la persona, no lo más.** Con ella se puede saber que va bien, nunca que
  va mal. Al simular 45 programas de la app cumplidos al pie de la letra, lo mejor de cada 6 semanas estimaba entre 78 y
  101 % del máximo real, con medianas de 90 a 96 %: quien obedecía parecía retroceder.
- **«Abajo del camino» pide una serie casi al límite**: al fallo, o con 0 o 1 en reserva anotada; de 6 repeticiones o menos
  contando esa reserva, porque con 5 se estima mejor que con 10 o 20 (Reynolds et al. 2006, doi 10.1519/R-15304.1, C); y
  entre las 3 primeras de ese ejercicio. Se le da una repetición más de las que anotó: la gente deja 0.95 más de las que
  cree (Halperin et al. 2022, doi 10.1007/s40279-021-01559-x, A). Se compara con lo que tocaba el último día que se midió.
- **Y quedar más de 6 % abajo**: los 2 de margen del camino y los 4 que cambia un máximo de un día a otro (4.2 %, mediana de
  32 estudios; Grgic et al. 2020, doi 10.1186/s40798-020-00260-z, A).
- **Una marca se cae cuando lo más nuevo la desmiente**: dos mediciones posteriores que dicen menos, o una sola si la marca ya
  tiene más de 3 semanas. Si no, un pico viejo taparía una caída; y con una sola, un mal día borraría un buen mes. Vale
  también para lo de antes de poner la meta: de ahí sale el punto de partida. Práctico.
- **Solo mide el ejercicio de donde sale el camino**, y después de poner la meta: el sumo de quien jala convencional, o la
  banca con pausa, dan menos sin que haya perdido nada; y nadie va tarde el día que la pone. Práctico.
- **«Por confirmar»** es lo de en medio: no ha mostrado lo que tocaba, pero tampoco que no pueda.
- **«Ya puedes intentarla»** pide una serie de las últimas 6 semanas, de 6 repeticiones o menos contando la reserva, y que
  esa reserva la haya anotado y sea de 3 o menos. La que pedía su programa se supone, y quizá dejó menos. Y lo último que
  hizo casi al límite después de esa serie no puede quedar más de 4 % abajo de la meta (12 % si fueron de 7 a 10
  repeticiones, donde se estima peor). Práctico, apoyado en que la gente acierta mejor cuanto más cerca del fallo (Halperin
  et al. 2022).
- Cuenta lo mejor de los últimos 4 meses: un ciclo con su pico (práctico). Tras un mes sin entrenarlo, lo de antes ya no: la
  fuerza baja al parar, y más mientras más se para (Bosquet et al. 2013, doi 10.1111/sms.12047, A). El mes es práctico.
- El máximo se estima con Brzycki, de 1 a 10 repeticiones, sumando las que quedaron en reserva: las anotadas; cero, si fue al
  fallo; o las que pedía el programa, si las cumplió con ese peso o menos. Nunca más de 4: más lejos es adivinar (práctico).
- El camino recto y el 2 % de margen para «a tiempo» son prácticos.
- La meta que se propone es la mayor que logró 1 de cada 3 de su nivel en ese tiempo: práctico, apoyado en que las difíciles
  funcionan mejor.

## Qué tan seguido se equivoca

Medido con 10,500 personas simuladas de fuerza conocida (189 mil consultas): suben, se estancan, se enferman o acaban de
competir, con días buenos y malos, reservas mal calculadas y series sin anotar. Es una simulación con supuestos nuestros, no
un estudio con personas. `tests/goals-simulation.test.ts` repite una parte en cada corrida.

| De 100 veces que lo dice, se equivoca | Primera versión | Ahora |
| --- | --- | --- |
| «Ya puedes intentarla», con fuerza para menos de 95 % de la meta | 18 | 1.4 |
| «Ya puedes intentarla», con fuerza para menos de 90 % | 2.5 | 0.2 |
| «Abajo del camino», cuando ya daba lo que tocaba | 10 | 4 |
| «A tiempo», cuando iba más de 5 % abajo | 16 | 8 |

El precio: 36 de cada 100 veces contesta «por confirmar».

## Qué no hace

- No promete. No cambia el programa. No usa edad ni lesiones.
