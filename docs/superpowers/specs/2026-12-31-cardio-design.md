# Cardio

Aprobado por la persona el 31 dic 2026. Registrar cardio en tres toques y que conviva con la fuerza y la comida.

## Qué se anota

Tipo, minutos, esfuerzo (suave, medio o fuerte según la prueba de la plática), distancia opcional y día.
Sale marcado lo de la última vez. Se guarda primero en el teléfono (`lib/cardio/shelf.ts`) y sube después;
el `id` lo pone el teléfono, así que reintentar no duplica, y un cambio más viejo no pisa a uno nuevo. Usa `cardio_logs`, que ya existía; la 0017 solo
agrega `effort`.

## Dónde se ve

- **Hoy:** la tarjeta con los minutos de la semana y la referencia de la OMS (150 minutos medios; lo fuerte
  vale doble y lo suave no suma para ese número). Es una referencia, no una meta que se incumpla.
- **Entreno:** un botón para anotar.
- **Historial:** junto a los entrenos y en el calendario; ahí se corrige o se borra. No cuenta como entreno
  ni para la racha.
- **Revisión:** un renglón con lo de los últimos 7 días.

## Con la fuerza

El día que toca sentadilla, peso muerto o prensa, o que ya se hizo, se sugiere separar el cardio 3 horas o más. No cambia pesos
ni series. Petré 2021: en gente entrenada la fuerza de pierna se frenó solo en la misma sesión (ES −0.66
contra −0.10). Schumann 2022: en general no frena músculo ni fuerza máxima.

## Con la comida

- No suma calorías ese día ni dice cuántas quemó: las máquinas se equivocan y el cuerpo compensa cerca de
  28 % (Careau 2021). Tampoco convierte el día en «de entreno».
- El plan ya cuenta el cardio del cuestionario. Si 4 semanas de registros ya no se le parecen, la revisión
  propone actualizar esa respuesta. Un día sin anotar no es un día sin cardio: para decir «menos» se piden
  registros en las cuatro semanas. Las caminatas no entran en esa cuenta: el plan ya las lleva en los pasos.
- Con más de 10 horas anotadas la revisión no propone comer menos, diga lo que diga el plan.
- Con el gasto medido por peso y diario, o dicho por la persona, el cardio ya va incluido: solo se avisa si pasa de 10 horas, porque
  entonces no conviene recortar.

## Fuera

Reloj y Salud del iPhone (una app web no puede), IA y pantalla del coach.
