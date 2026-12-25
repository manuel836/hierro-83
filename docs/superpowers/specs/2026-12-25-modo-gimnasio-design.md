# Modo gimnasio — diseño

Mejora 1 de `docs/mejoras.md`. La persona aprobó lo que se ve en «Qué hace»; el resto son
decisiones de construcción.

## Para qué

Entrena en un gimnasio, con iPhone. Hoy, si no mira la pantalla, no se entera de que acabó el
descanso: el iPhone no deja vibrar a una app web. Y sin señal solo puede guardar series nuevas en
un entreno que ya tenía abierto. De lo que registra ahí vive casi todo lo demás: la sugerencia de
peso, la revisión semanal y la comparación de videos.

## Qué hace

1. **Con la app abierta** suena un tono al acabar el descanso, sin cortar la música.
2. **Con el teléfono bloqueado o en otra app** llega un aviso: «Descanso terminado. Sigue:
   Sentadilla, 140 kg × 5». Necesita señal, la app en la pantalla de inicio y un permiso, una vez.
3. **Sin señal** se puede empezar, registrar, corregir, borrar y terminar un entreno. Todo se sube
   solo al volver la red, una vez y en orden.
4. **Con mala señal** guardar una serie es inmediato: ya no espera al servidor.

### Lo que no hace

- Sin señal no se buscan ni cambian ejercicios, ni se empieza un entreno libre: hace falta la
  biblioteca. Se dice así.
- Sin señal no llega el aviso con el teléfono bloqueado: lo manda el servidor.
- No cambia cómo se ve la captura de series ni mueve de lugar «Guardar serie».

## Caminos que se consideraron

**Entreno.** (a) Mandar cada cambio por red y tener un camino aparte sin conexión, como hoy: dos
caminos por acción, y con señal mala cada serie espera. (b) *El teléfono primero, y subir después*:
un solo camino, siempre inmediato. Se eligió (b).

**Aviso con el teléfono bloqueado.** (a) Audio en silencio de fondo que suena al final: detiene la
música. (b) Notificación programada en el teléfono: iOS no la ofrece a las apps web. (c) *El servidor
manda el aviso a la hora exacta*: (c). Lo programa la cola de Vercel (gratis hasta un millón de
operaciones al mes; aquí serían unas miles, en beta).

## Cómo

### El teléfono primero

- `lib/sessions/workbook.ts`: la libreta. Guarda en el teléfono (`localStorage`, claves `h83-`) el
  entreno en curso completo y qué falta subir: si falta crearlo, qué series cambiaron o se borraron,
  el estado y el cuestionario final. No usa IndexedDB, que en iOS se desconecta al bloquear.
- Se sube **lo que falta, no una lista de pasos**: `POST /api/sessions/[id]/sync` recibe el estado
  deseado y el servidor lo iguala. Repetir la misma petición no duplica nada. Contesta el entreno
  completo; lo que cambió mientras tanto sigue pendiente.
- El número del entreno lo pone el teléfono (`id = client_id`): existe antes de llegar al servidor.
- Una serie borrada se recuerda hasta cerrar el entreno: una petición lenta no la revive.
- Lo más nuevo gana por `updated_at`; una serie más vieja que la del servidor no lo pisa.
- Si en la cuenta hay otro entreno abierto (409), este se queda en el teléfono y sube al terminarlo.
- Nunca se tira algo en silencio: si el servidor lo rechaza, se conserva y se dice.

### Empezar sin señal

- `GET /api/sessions/ready` deja en el teléfono lo que podría empezar: el siguiente día de su
  programa y sus rutinas, con lo que hizo la última vez en cada ejercicio. Se pide al abrir la app
  con señal (como mucho cada 10 minutos) y al terminar un entreno.
- Al tocar «Empezar» se intenta con el servidor hasta 5 s, o medio segundo si la red acaba de no
  contestar; si no contesta, se empieza con lo guardado.
- `/hoy` y `/entreno` muestran lo último que contestó el servidor y dicen que es una copia. En cuanto
  llega algo más nuevo, se ve solo.
- Un día del programa terminado en el teléfono no se vuelve a ofrecer, aunque la copia sea de antes. Al
  subirlo se piden de nuevo las pantallas y lo que se puede empezar.

### Abrir sin señal

- El entreno en curso vive en `/entreno/sesion#<id>`: una pantalla fija, igual para todos, que el
  teléfono guarda por adelantado con sus partes. `/entreno/[id]` sigue abriendo lo mismo.
- `public/sw.js` guarda `/hoy`, `/entreno` y `/entreno/sesion` cada vez que se abre la app con señal.
  Probado en la versión compilada: abre y cambia de pantalla sin red en 0.1 s.
- Una versión nueva solo reemplaza a la guardada cuando llegó con todas sus partes.
- Lo peor en un gimnasio no es quedarse sin red, sino con una que no contesta. Medido en el motor de
  Safari con un servidor mudo: abrir la app, 3.6 s; cambiar de pantalla o empezar, menos de 2 s; guardar
  una serie, inmediato. Antes, tocar «Entreno» se quedaba esperando.

### El aviso

- `POST /api/rest-alert` programa y `DELETE` cancela. El aviso viaja con la suscripción del teléfono:
  **no se guarda nada en la base**, así que no hay migración. Lo cancelado se anota unos minutos en la
  caché de Vercel.
- La clave que firma los avisos se deriva de un secreto que ya existe (HKDF): no hay variable nueva.
- Solo se manda a los servicios de avisos conocidos (Apple, Google, Mozilla, Microsoft).
- Se cancela al saltar, pausar, ajustar o guardar otra serie, y 3 s antes del final si la app está a
  la vista: ahí suena el tono. Si no se puede entregar en 60 s, se descarta.
- Si la petición falla, insiste mientras el aviso sirva; la cola no manda dos con el mismo número.
- Al abrir el entreno se comprueba que la suscripción siga viva. Si el teléfono la retiró y no se puede
  renovar, el ajuste se apaga y dice por qué.
- Se activa en el panel del descanso o en Ajustes, y al activarlo llega uno de prueba a los 5 s.
- El descanso en marcha se guarda en el teléfono: si iOS cierra la app, al volver sigue donde iba.

## Cómo se comprueba

- Unitarias: la libreta (subir, corregir a medio subir, borrar, reintentar, cuenta cambiada), el
  servidor (idempotencia, orden, permisos, otro entreno abierto), el aviso (a quién se manda,
  cancelar, tarde).
- En pantalla, sin red: empezar, registrar, corregir, borrar, cerrar la app, volver, terminar; al
  regresar la señal se sube una sola vez.
- Contra una base real en local: lo mismo, y que quede exactamente lo registrado.
- En el iPhone, la persona: el tono con música, el modo silencio y el aviso con el teléfono
  bloqueado. Desde aquí no se puede.
