# Mandarle una rutina a tu atleta

Aprobado por la persona el 31 dic 2026, pidiendo superar los tres límites de la primera propuesta: ejercicios
propios, progresión por semana y molestias.

## El coach la arma

En la página de su atleta, «Mandarle una rutina». Elige semanas (1 a 16) y los días de la semana; cada día sale de
una de sus rutinas o se arma a mano. Cada ejercicio enseña lo último que hizo esa persona y su máximo estimado.

- **Peso:** lo sugiere la app por lo último que hizo, o lo pone el coach.
- **Progresión:** se escribe la primera semana y cuánto sube cada una; la última puede ser de descarga (mitad de
  series, 10 % menos). Eso solo llena la tabla: cualquier semana se corrige a mano.
- **Aviso** si un peso pide más de lo que da su máximo estimado. Avisa, no impide.
- El borrador se queda en el teléfono hasta mandarlo.

## Quien entrena decide

Hoy avisa y Mi coach la enseña completa: «Empezarla» o «Ahora no». Nada cambia sin su sí. Si llevaba un programa,
se archiva, no se borra. Empieza en el primer día de su semana que le toque (`orderFrom`). Es un programa como
cualquier otro (slug `coach`): sale en Hoy, funciona sin señal y se puede cambiar un ejercicio.

## Ejercicios propios del coach

Viajan con la rutina (`customs`) y al aceptar se crea la copia de quien entrena; en una rutina siguiente se usa la
misma copia, para que su historial siga. En la prescripción van como `propio:<id>`.

## Cambiarla

El coach corrige las semanas que faltan y la manda de nuevo; quien entrena acepta igual. Lo empezado o hecho no se
toca, y los días que faltan se corrigen en su sitio. Si quien entrena cambió un ejercicio por uno suyo, se conserva. Los días de la semana no cambian: para eso se manda una nueva.

## Lo pedido junto a lo hecho

En cada entreno el coach ve lo previsto y lo que hizo, también lo que no hizo o cambió por otro.

## Molestias

Nunca llegan solas. Al terminar un entreno con una molestia, quien entrena puede tocar «Contárselo a mi coach», ve el
mensaje exacto y lo manda. Viaja como un mensaje más: no se guarda en otro lado.

## Permisos (0019)

`coach_routines`: el coach inserta y retira; quien entrena lee y rechaza; aceptar solo con `accept_routine`, en una
transacción. `routine_ok` revisa la forma en la base, porque un coach puede escribir sin pasar por la app y algo mal
formado le trabaría las pantallas a quien la recibe. El coach lee solo los programas que él mandó, y solo mientras estén conectados.
