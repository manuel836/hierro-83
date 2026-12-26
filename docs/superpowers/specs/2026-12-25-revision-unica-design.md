# Una sola revisión semanal: diseño

25 de diciembre de 2026. Mejora 8 de [las diez](../../mejoras.md).

## Qué falta hoy

Hay dos cuestionarios: el del entreno (7 preguntas) y el de la comida (7). Caen en días distintos, repiten cosas (energía y
recuperación, fuerza) y ninguno mira al otro. En la misma semana uno puede sumar series mientras el otro baja calorías. El
del entreno no mira la comida, el peso ni los videos. Y la pregunta del estrés no la usa ninguna regla.

## Lo que dice la evidencia

Comprobada en PubMed y por DOI. Lo que usa la app va en [evidencia-rutinas](../../evidencia-rutinas.md).

- **Preguntar sirve.** Lo que la persona dice que siente refleja la carga de entreno mejor que muchas mediciones (Saw 2016,
  revisión sistemática).
- **Comer muy poco frena lo que se gana entrenando** (DeJong Lempke 2025, revisión sistemática; Murphy 2022, metaanálisis: con
  déficit se gana menos músculo, pero la fuerza se mantiene).
- **Dormir mal baja el rendimiento** (Craven 2022, metaanálisis).
- **Cambiar varias cosas a la vez funciona igual que de una en una** (James 2016, doi 10.1016/j.ypmed.2016.06.012, revisión de
  ensayos). No hace falta limitarse a un cambio: hace falta que no se estorben.

Qué se estorba con qué es criterio nuestro.

## Qué hace

**Un aviso y una pantalla**, `/revision`. Las direcciones viejas llevan ahí.

**Un solo día.** La semana de entreno marca el paso, porque sus ajustes son para la semana que sigue. La de comida toca a los 7
días de la última que se decidió; espera hasta 6 más a que se cierre la de entreno y, si esta se adelanta, la acompaña desde el
quinto. Se cuenta desde la última y no por semanas de calendario: así nunca salen dos casi seguidas, cada una con su ajuste. Si no
hay rutina a la medida, ya no le quedan semanas por revisar o en 7 días no entrenó, no espera.

**Lo que ya sé.** Arriba, lo que dicen sus datos: días entrenados y fuerza, comida anotada, peso y videos.

**Solo lo que hace falta.** Energía y recuperación son una pregunta. La fuerza sale de sus series. «¿Qué te estorbó?» solo si
algo costó; la báscula, solo si se pesa. El estrés se quita. Las molestias se contestan «sí o no»: saltarse la pregunta no es
decir que nada duele.

**Decidir juntas las dos cosas.** Cada motor propone como hasta hoy y un árbitro quita lo que se estorba y dice por qué:

- Con algo que consultar, no se sube nada en el entreno.
- La semana de descarga no se bajan las calorías.
- La semana que bajan las calorías, o si falta proteína, no se suman series. Y si ya aceptó sumar series, no bajan las calorías.
- A dos semanas de competir no se bajan las calorías, salvo que el plan de comida ya cuente con la competencia.
- Si en sus videos la barra sube más lento con el mismo peso, cuenta como señal de fatiga y no se sube ese levantamiento.
- Si duerme mal y además trae hambre o cansancio, primero el sueño: ni se come menos ni se suman series.

Si una parte sale sola, cuenta lo que dejó la última revisión de la otra: una señal de salud de la mañana frena el entreno de la
tarde, y una descarga aceptada frena el recorte.

Hasta 6 propuestas entre las dos, la salud siempre. Nada se aplica sin que lo acepte, salvo lo que ya era por salud.

## Cómo

- **La base no cambia.** Cada parte se guarda en su tabla (`program_reviews`, `nutrition_reviews`) y se aplica con su función,
  que ya es todo o nada. Si una falla, la otra queda hecha y la pantalla enseña lo que falta.
- **Solo se deciden juntas las que se contestaron juntas.** Las dos guardan la misma clave (`pair`, dentro de las respuestas). Si no
  coincide (falló una, contestaron dos teléfonos o son de la versión anterior), se pregunta otra vez.
- **Lo obligatorio por salud se aplica antes de escribir las propuestas.** Si no se pudo, no queda como algo que se elige.
- `lib/weekly/`: `due` (cuándo), `ask` (qué se pregunta y a dónde va cada respuesta), `facts` (lo que ya se sabe), `join` (el
  árbitro) y `store` (junta todo). Los dos motores siguen en su lugar.
- Las señales de salud no se guardan, como hasta hoy; queda su efecto (consultar, pausar la dieta, dejar de contar), no el
  motivo. En el entreno solo queda que hay algo que consultar.
- Quien tiene solo rutina o solo plan de comida ve su mitad.

## Qué no hace

- No agrega metas, sueño ni agua: el sueño y el agua se anotan en la mejora 10.
- No cambia las reglas de cada motor, salvo la señal de los videos y que la fuerza se compara semana contra semana: con dos
  entrenos por semana, la app comparaba esos dos días entre sí.

## Lo que más puede fallar

- Que el árbitro quite algo de salud, o deje pasar dos cosas que se estorban.
- Que se decida una mitad y se pierda la otra.
- Que la de comida nunca toque por esperar, o salgan dos casi seguidas.
- Que una parte salga sola y no sepa lo que dejó la otra.
- Que se vea una caloría con el plan por porciones.
- Que quede escrito cuál fue la señal de salud.
