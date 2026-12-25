# Metas con fecha por levantamiento (mejora 4)

Lo prometido: «eliges cuánto quieres levantar y para cuándo, y la app te dice si vas a tiempo». Hoy solo hay una meta de
peso corporal, fija. Autorizada el 25 dic 2026.

## Qué se encontró, y qué se decidió con eso

| Hallazgo | Decisión |
| --- | --- |
| Revisar el avance hacia una meta ayuda a cumplirla, más si queda escrito (Harkin 2016: 138 ensayos, d = 0.40) | Se ve en Progreso y en Hoy, sin que la persona anote nada extra |
| Poner metas cambia lo que se hace (Epton 2017: 141 ensayos, d = 0.34), sobre todo si son difíciles | La que se propone la logró 1 de cada 3 competidores de su nivel: ni regalada ni imposible |
| En deporte ayudaron más las metas de lo que uno hace que las del resultado (Williamson 2022: d = 1.36 contra 0.44 de una marca propia y 0.09 de ganar) | Junto a la meta se dice cuántos días entrenó ese levantamiento en el último mes |
| Mientras más fuerte, más lento se sube (Latella 2020 y 2024). En 109 mil competidores de la IPF, subir 5 % en 4 meses lo lograron 56 de 100 del nivel más bajo y 10 de 100 del más alto | «De 100 con tu nivel, N subieron eso en ese tiempo», según su levantamiento, nivel, cuánto falta y semanas |
| Un máximo cambia cerca de 4 % de un día a otro (Grgic 2020), y una serie lejos del fallo dice lo menos que da la persona, no lo más | «Abajo del camino» solo si una serie casi al límite queda más de 4 % abajo de lo que tocaba ese día. Si no hay con qué saberlo, se dice «por confirmar» |

Lo que no se sabe: nadie ha medido si avisar «vas atrasado» hace más fuerte. El camino recto entre hoy y la meta es
criterio práctico: la fuerza sube a saltos.

## Cómo funciona

**Poner la meta** (Progreso, Fuerza). Levantamiento, kilos y fecha: 3 meses, 6 meses, 1 año, su competencia si el
programa la tiene, u otra. Empieza con un peso que logró 1 de cada 3 de su nivel. Al moverlo dice cuánto es de más y
cuántos lo lograron. Una por levantamiento; cambiarla empieza de nuevo desde hoy.

**Ver cómo va.** Por meta: una barra de donde empezó a donde quiere llegar, con una marca en lo que tocaba hoy, y una de
estas siete:

| Estado | Cuándo |
| --- | --- |
| Cumplida | Levantó ese peso, al menos una vez, después de ponerla |
| Ya puedes intentarla | Una serie reciente, de pocas repeticiones y con la reserva anotada, ya da para la meta |
| A tiempo | En los últimos 4 meses ya mostró lo que tocaba, o hasta 2 % abajo |
| Por confirmar | No lo ha mostrado, pero sus series no llegan al límite: quizá ya da más. Dice cómo saberlo |
| Abajo del camino | Una serie casi al límite quedó más de 4 % abajo. Si viene subiendo, dice cuándo llegaría a ese ritmo |
| Se acabó el plazo | Pasó la fecha sin levantarla |
| Sin datos | Un mes sin entrenarlo, o ninguna serie de 1 a 10 repeticiones |

Al abrirla: la gráfica con el camino, los días que la entrenó, cuántos lograron lo que falta, cambiarla o quitarla.
En Hoy, un renglón por meta con su estado; sin metas no ocupa espacio.

**El máximo estimado cuenta las repeticiones en reserva** (las que anotó, o las que pedía su programa). Sin eso, un mes de
series lejos del fallo parece un retroceso. Cambia también las gráficas de Progreso, para que sea un solo número en toda
la app. Y el peso muerto sumo cuenta como peso muerto: hoy Progreso lo ignora.

## Qué no hace

- No cambia pesos ni series del programa: eso lo hace la revisión semanal.
- No incluye peso corporal: eso lo lleva el plan de alimentación, con sus cuidados de salud.
- El coach no las ve.

## Dónde vive

- `data/ritmo.json`, hecho por `scripts/build-progress.mjs`: solo porcentajes.
- `lib/goals/`: `types.ts`, `progress.ts` (el estado), `chance.ts` (cuántos lo lograron y qué proponer), `store.ts`,
  `evidence.ts`. Puro, menos `store.ts`.
- `app/api/goals` (leer, poner, quitar). Hoy las recibe en `/api/today`; si fallan, Hoy sigue.
- `components/goals/`, en Progreso y Hoy.
- **Migración 0012**: `lift_goals` (persona, levantamiento, kilos, fecha y cuándo la puso). Solo la ve su dueño; se
  exporta y se borra con la cuenta.

## Lo que más puede fallar

- Decir que va abajo a quien va bien: descarga, volumen después de competir, series lejos del fallo, un mal día.
- Mandar a un máximo por un pico viejo o por una reserva adivinada.
- Decir «cumplida» por un estimado, un calentamiento o un entreno descartado.
- Un porcentaje inventado fuera de la tabla, o de otro nivel por no tener peso corporal.
- Que falte la tabla nueva y se caigan Hoy, exportar o borrar la cuenta.
