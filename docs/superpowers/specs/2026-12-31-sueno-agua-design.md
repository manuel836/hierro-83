# Sueño y agua con peso real (mejora 10)

Autorizada el 31 dic 2026 con una condición: que no sea «una estadística más», que pese en lo demás donde
aplique y, donde no, se diga.

## Qué dice la evidencia, y qué se decidió con eso

| Hallazgo | Decisión |
| --- | --- |
| Dormir poco baja la fuerza 2.85 % (IC 1.23 a 4.47) y las series largas cerca de 10 %, este último dato inestable (Craven 2022, A) | Tras una mala noche no se sube el peso. Tampoco se baja: 3 % es menos que un escalón de discos |
| La baja no fue constante con una sola noche recortada (Craven 2022) | Una noche solo detiene la subida de hoy. Lo demás lo decide el promedio de la semana |
| A dieta, con 5.5 h en cama en vez de 8.5, se perdió 55 % menos grasa y 60 % más masa magra (Nedeltcheva 2010, 10 personas, B). Wang 2018 va igual | Si durmió mal y se nota, comer menos espera. Ya existía; ahora sale de sus noches y no de su memoria, también en quien solo lleva plan de comida |
| Con poco sueño se comen unas 250 kcal más al día (Zhu 2019, 41 ensayos, A) | Se avisa que hoy puede haber más hambre. No se le suman ni quitan calorías |
| Lo que uno dice dormir se pasa: 1.2 h de más en quien duerme 5 (Lauderdale 2008) | Las horas se comparan con lo normal en la persona, y los cortes no se afinan más |
| Se recomiendan 7 h o más (AASM 2015) | Promedio de 7 o más, bien; de 6 a 7, regular; menos de 6, mal |
| Entrenar deshidratado baja la fuerza 5.5 % y la resistencia 8.3 % (Savoie 2015, A), pero los vasos anotados no dicen si alguien lo está | El agua nunca mueve pesos. Si ese día entrena y lleva poca, se le recuerda tomar antes |
| Tomar más agua no cambió el peso (8 ensayos, −0.33 kg, IC −1.75 a 1.08; 2024, A). Medio litro antes de comer ayudó a mayores de 55 a dieta (Dennis 2010, 48 personas, B) | El agua nunca mueve calorías. Solo es un consejo opcional para quien baja de peso, tiene mucha hambre y toma poca |

## Qué cambia en la app

1. **Hoy** pregunta «¿Cuánto dormiste?» y suma agua con un toque. Se puede corregir y borrar.
2. **Entreno.** Mala noche: menos de 6 h y 1.5 h o más por debajo de lo normal en la persona (mediana de sus
   últimas 14 noches, con 4 o más); sin ese dato, menos de 5 h. Ese día no se le sube el peso: lo repite y se le
   dice por qué. Al que siempre duerme poco no se le congela el avance: de eso se encarga la semana.
   - El peso que marca su programa no cambia: se le dice que baje un poco si pesa de más. En una serie «+» se le
     pide dejar una en reserva.
   - Si grabó un video, manda la velocidad de la barra: es una medida de hoy.
3. **Revisión semanal.** Con 4 noches o más de las últimas 7, «¿Cómo dormiste?» ya no se pregunta. El promedio
   cuenta para la descarga, para no sumar series y para que comer menos espere. Sale escrito en los datos.
4. **Agua.** Meta de 35 ml por kilo, entre 1.5 y 3.5 L; cuenta todo lo que bebe. Aviso antes de entrenar y
   consejo en la revisión, como arriba. El consejo no sale a quien no debe recortar (`noCutFor`): llenarse de
   agua para no comer es una señal de riesgo. Se mira con el peso de hoy, y tampoco sale si una revisión de las
   últimas dos pidió consultar.

## Lo que no hace, a propósito

No cambia calorías ni pesos por el agua, no baja el peso por una noche, no calcula una calificación de
«recuperación» y no manda sueño ni agua a la IA.

## Datos

Sin migración: `sleep_logs` y `water_logs` ya existen, con RLS, exportación, borrado y respaldo.

- `sleep_logs` no tiene llave única por día: guardar corrige la fila que haya y, si hay varias, vale la más
  nueva. Antes, con dos filas, `.single()` fallaba y cada guardado agregaba otra.
- El agua se guarda como total del día (`PUT`): reintentar no la suma dos veces. Por eso solo se suma sobre una
  lectura en vivo; con la copia sin señal los botones esperan. `GET /api/rest` trae cada día con su fecha y el
  teléfono pone cuál es hoy.
- En el entreno la noche se decide una vez, al abrir: si llegara tarde cambiaría el peso de una serie ya hecha.
- `GET /api/rest` trae 14 noches y el agua de hoy. Hoy y el entreno usan la misma ruta y su copia sin señal.

## Lo que más puede fallar

- Congelar el avance de quien siempre duerme poco.
- Que se aplique la noche de ayer porque hoy no anotó.
- Que un día sin anotar cuente como cero.
- Que los toques seguidos de agua se pierdan o se dupliquen.
