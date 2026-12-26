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
  glúteo», las dos; «torso sin hombro», sin hombro. Los rangos («de viernes a miércoles») se leen sin modelo, y
  no cuentan si son de otra cosa («trabajo de lunes a viernes»). Un día que descansa nunca se vuelve de
  entreno. Si los números no cuadran, manda lo que nombró día por día. Lo que no se pudo leer se dice.
- **Pregunta solo lo indispensable que no sepa** (`missingSteps`): objetivo, experiencia, días, tiempo, lugar,
  molestias y edad; en powerlifting, sus máximos. Lo de salud se pregunta siempre. Quien ya tuvo una rutina
  contesta una pregunta.
- **Enseña lo que supuso** bajo la semana, a un toque de cambiarse, y ahí regresa. Ahí sale también lo que se
  juntó con su rutina anterior (molestias, aparatos, ejercicios). Si regresa a la mitad, todo queda como estaba.
- **Conserva la competencia** de la rutina anterior si faltan 14 días o más: por esta ruta ya no se pregunta.
- **Deja cambiar qué toca un día** en la propuesta. Si la semana la repartió la app, los demás quedan igual.

## Cómo reparte el generador

`PlannerAnswers.dayFocus` manda sobre `split`. Sin él, las rutinas salen idénticas a las de antes
(comprobado con 4,500 perfiles contra la versión anterior). Solo cambia un aviso: si un ejercicio carga una zona
con molestia porque no hay otro, ahora se dice siempre; antes se callaba en 155 de esos 4,500.

- Un día pedido es un entreno de eso: con 60 minutos, unas 8 series directas para un músculo grande solo, y la
  mitad o más de la sesión. Eso se coloca primero y es lo último que se recorta.
- Los días que no dijo se eligen probando combinaciones con el mismo generador: primero lo que no nombró;
  después lo que le falten series, sin tocar lo mismo en días seguidos. Cuenta más lo que es su prioridad.
- Lo chico y lo afín que se quedó sin día va con su pareja (hombro con pecho, femoral con cuádriceps). Pecho,
  espalda o pierna completa no se meten en un día ajeno: se avisa que casi no se trabajan.
- Tope de 20 series directas por músculo a la semana, por el glúteo, que suma en casi todo. Solo cede en días que
  ella pidió, para que ninguno quede en menos de 4 series: con tres o más de pierna puede llegar a 25.
- Ningún día queda vacío. Lo chico (abdomen, pantorrilla) crece si lo pidió en varios días, y si con su equipo no
  hay con qué, ese día lo llena la app y lo avisa.
- En powerlifting las sesiones se arman por levantamiento: el de cada músculo cae lo más cerca posible del
  día pedido, y se dice.

## Qué toca hoy

El programa empieza en el primer día que le toque desde que lo crea, y `config.weekdays` guarda el día de cada
sesión. `lib/programs/next.ts` da la de hoy: si faltó, no se desfasa; si adelantó una, le ofrece la que dejó; una
pausa larga no quema semanas; al final quedan las saltadas. Sin días repartidos sigue por orden.

El teléfono guarda las sesiones de los próximos siete días (`coming`), no solo la siguiente: sin señal, Hoy y
Entreno eligen la de la fecha.

## Lo que queda fuera

- El cuestionario de nutrición conserva su camino: casi todo lo que pregunta es indispensable.
- Los programas ya creados siguen por orden; para tenerlos por día hay que crear la rutina de nuevo.

## Mediciones con el modelo real

Seis repartos contados de formas distintas, uno dictado sin puntuación: 6 de 6. Las 7 historias de entreno de
siempre: 33 de 34 respuestas. Cada lectura suma una consulta corta, y solo si el texto dice un día y un músculo.

Después cambiaron las reglas de los «sin» y de los rangos. Se comprobaron contra las respuestas que el modelo ya
había dado, sin consultarlo otra vez, porque se acabó el cupo del día. Falta medir con el modelo el séptimo
reparto de `evals/case.eval.ts`, que trae dos «sin».
