# Entrenar a alguien: conexión, check-in de la semana y mensajes

La persona quiere entrenar a alguien (31 dic 2026). Existía un panel sin enlace, sin forma de conectar y sin
pantalla para quien entrena.

## Conectar

El coach tiene un código de 8 caracteres en `/coach`; puede cambiarlo y el viejo deja de servir. Lo genera la base: elegirlo permitiría ocupar uno retirado. Quien entrena
lo escribe en Ajustes → Mi coach, ve el nombre y la lista de lo que comparte, y acepta. Un coach a la vez.
Cualquiera de los dos termina cuando quiera; para volver hace falta el código vigente. Lo escrito se conserva.

## Check-in

El coach elige un día de la semana. Desde ese día y hasta que llegue el siguiente, quien entrena ve una tarjeta en Hoy
con tres preguntas (energía, dolor muscular y estrés, de tres opciones) y una nota opcional. Se puede corregir
mientras siga abierto. Si ya contestó su revisión de la semana, la energía sale marcada. El peso, el sueño, el
cardio y los entrenos no se preguntan: el coach ya los ve. Sin contestar no es un cero, solo se dice.

## Mensajes

El coach contesta en un hilo; quien entrena lo ve en Mi coach, y Hoy avisa si hay algo sin leer.

## Privacidad

Se comparte solo lo de la lista (`SHARED` en `lib/coach/week.ts`), y la base lo hace cumplir (0018): medidas,
fotos y agua dejan de poderse leer, y la comida va en cuentas (`athlete_food`), sin calorías si come por porciones.
Molestias, salud y videos nunca se pudieron. Al terminar, el coach deja de leer también los check-ins; los mensajes
se quedan para los dos.

## Lo que se quita

- **Asignar programa:** creaba uno sin días que tapaba la rutina de la otra persona.
- **Asignar calorías:** saltaba los cuidados de salud del plan de comida.

Quedan pendientes: mandar una rutina de verdad, avisos al teléfono y fotos.
