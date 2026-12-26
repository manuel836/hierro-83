# La rutina como la contó

Pedido del 26 de diciembre de 2026: contó en «Cuéntame» qué músculo entrena cada día y la app le
devolvió otra rutina y el cuestionario completo.

## Qué fallaba

1. **No había dónde guardar qué toca cada día.** La app entendió los días, pero «lunes pecho, martes
   espalda» se perdió sin avisar.
2. **Lo contado solo saltaba preguntas.** Las demás se hacían una por una.
3. **Hoy ofrecía la siguiente sesión en orden**, no la del día: empezando en domingo, tocaba la del lunes.
4. Un día pedido podía salir con dos ejercicios, porque el resto de la semana ya cubría sus series.

## Qué hace ahora

- **Entiende.** El modelo copia por día las palabras de la persona (`lib/ai/days.ts`) y la app las vuelve
  músculos con una lista de cómo se les dice aquí. «Pierna enfocada en cuádriceps» es cuádriceps; «pierna y
  glúteo», las dos. Los rangos («de domingo a viernes») se leen sin modelo. Un día que descansa nunca se
  vuelve de entreno. Lo que no se pudo leer se dice.
- **Pregunta solo lo indispensable que no sepa** (`missingSteps`): objetivo, experiencia, días, tiempo, lugar,
  molestias y edad; en powerlifting, sus máximos. Lo de salud se pregunta siempre. Quien ya tuvo una rutina
  contesta una pregunta.
- **Enseña lo que supuso** bajo la semana, a un toque de cambiarse, y ahí regresa.
- **Deja cambiar qué toca un día** en la propuesta. Si la semana la repartió la app, los demás quedan igual.

## Cómo reparte el generador

`PlannerAnswers.dayFocus` manda sobre `split`. Sin él, las rutinas salen idénticas a las de antes
(comprobado con 4,500 perfiles contra la versión anterior).

- Un día pedido es un entreno de eso: con 60 minutos, unas 8 series directas para un músculo grande solo, y la
  mitad o más de la sesión. Eso se coloca primero y es lo último que se recorta.
- Los días que no dijo se eligen probando combinaciones con el mismo generador: primero lo que no nombró;
  después lo que le falten series, sin tocar lo mismo en días seguidos. Cuenta más lo que es su prioridad.
- Lo chico y lo afín que se quedó sin día va con su pareja (hombro con pecho, femoral con cuádriceps). Pecho,
  espalda o pierna completa no se meten en un día ajeno: se avisa que casi no se trabajan.
- Tope de 20 series directas por músculo a la semana, por el glúteo, que suma en casi todo.
- En powerlifting las sesiones se arman por levantamiento: el de cada músculo cae lo más cerca posible del
  día pedido, y se dice.

## Qué toca hoy

El programa empieza en el primer día que le toque desde que lo crea, y `config.weekdays` guarda el día de cada
sesión. `lib/programs/next.ts` da la de hoy: si faltó, no se desfasa; si adelantó una, le ofrece la que dejó; una
pausa larga no quema semanas; al final quedan las saltadas. Sin días repartidos sigue por orden.

## Lo que queda fuera

- El cuestionario de nutrición conserva su camino: casi todo lo que pregunta es indispensable.
- Los programas ya creados siguen por orden; para tenerlos por día hay que crear la rutina de nuevo.

## Mediciones con el modelo real

Seis repartos contados de formas distintas, uno dictado sin puntuación: 6 de 6. Las 7 historias de entreno de
siempre: 33 de 34 respuestas. Cada lectura suma una consulta corta, y solo si el texto dice un día y un músculo.
