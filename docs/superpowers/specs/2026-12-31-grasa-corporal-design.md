# Grasa corporal, visto bueno médico y peso de los últimos 3 meses

Pedido el 31 dic 2026: «no es lo mismo alguien con 1.70 y 80 kg con 10 % de grasa que alguien sin músculo midiendo lo mismo». Aprobado junto con el visto bueno médico y la pregunta del peso en 3 meses.

## Qué cambia para la persona

1. **¿Cuánta grasa corporal tienes?** Tres caminos: sabe su porcentaje (escáner DEXA, o báscula o plicómetro), se mide con cinta, o «a ojo» como hasta hoy.
2. **Su gasto** se corrige según tenga más o menos músculo que alguien de su sexo, estatura y peso.
3. **Meta recomendada.** Si la que eligió no va con su grasa y su experiencia, la app propone otra y explica por qué. Decide la persona, salvo que ya esté muy delgada para bajar.
4. **¿Qué hizo tu peso en los últimos 3 meses?** Si bajó sin buscarlo, no hay plan: primero el médico. Si cambió y sabe cuánto comía, de ahí sale su gasto.
5. **Visto bueno médico** también con presión alta si va a bajar, y una salida para «todavía no lo tengo».

## Enfoques para el gasto

- **Cunningham (500 + 22 × masa magra) × actividad.** Directo, pero a quien da una grasa normal le cambia el gasto hasta 225 kcal frente a la ecuación oficial, solo por contestar.
- **Corregir la ecuación oficial (elegido).** Se compara su masa magra con la usual para su talla (Janmahasatian 2005) y cada kilo de diferencia mueve 22 kcal × actividad (Cunningham 1980). Con la grasa usual para su talla nada cambia; en los extremos da casi lo mismo que Cunningham.

Como medir falla, solo cuenta 70 % de la diferencia con cinta, báscula o plicómetro, y toda con DEXA. Sale de comparar el error de la cinta (±3.7 puntos en hombres y ±4.8 en mujeres, Potter 2022) con lo que varía la masa magra entre personas iguales (4.4 kg, Janmahasatian 2005). Tope: ±20 % del gasto.

## Números

| | Hombre | Mujer | Sin decir |
| --- | --- | --- | --- |
| Poca grasa, menos de | 15 | 23 | 19 |
| Bastante grasa, desde | 25 | 33 | 29 |
| Muy poca para bajar, menos de | 8 | 16 | 12 |
| Se acepta escribir | 4 a 60 | 10 a 65 | 4 a 65 |

Son criterio práctico, no de un ensayo. Con la grasa medida, el ritmo, el recorte y la proteína cambian poco a poco en 3 puntos alrededor de cada corte: la medida falla más que eso.

**Medidas que no se creen:** masa magra entre estatura² fuera de 14 a 30 (mujer 11 a 25, sin decir 12 a 27.5); con escáner, hasta 36, 30 y 33. Se pide revisarla y el servidor la descarta.

- Masa magra usual, kg: hombre `9270·kg/(6680+216·IMC)`; mujer `9270·kg/(8780+244·IMC)`; sin decir, el promedio.
- Cinta, en % (Foulis 2023, medidas en cm): hombre `86.010·log10((cintura−cuello)/2.54) − 70.041·log10(estatura/2.54) + 36.76`, cintura en el ombligo; mujer `163.205·log10((cintura+cadera−cuello)/2.54) − 97.684·log10(estatura/2.54) − 78.387`, cintura en lo más angosto; sin decir, el promedio.
- Al cambiar de peso, se supone que 25 % del cambio es masa magra.
- Peso de referencia para la proteína con grasa conocida: el menor entre su peso y masa magra / 0.75 (mujer 0.68, sin decir 0.715). Sin ella, como hoy.

## El IMC

Queda solo como freno: debajo de 18.5 no hay plan para bajar ni recomponer (como hoy); debajo de 20 no se ofrece bajar, y recomponer va sin recorte. Debajo de 23 no hay ritmo rápido ni se aconseja bajar, aunque tenga grasa: le quedaría muy poco para el freno.

## Después de empezar

- El nivel de grasa se pone al día con cada peso (`atWeight`).
- A quien queda muy delgado se le propone mantenerse. Si no quiere, las reglas que suben comida van antes y ninguna se la baja.
- Lo que comía en 3 meses vale la mitad y la ecuación la otra: es un recuerdo, y casi todos anotamos de menos. Si no cuadra, se dice.

## Privacidad

Se guarda el porcentaje, con qué se midió y el peso de ese día, en las respuestas del plan (entra al respaldo y a la exportación; se borra con la cuenta). No se guardan las medidas de la cinta, qué hizo su peso ni si lo buscaba. Nada de esto va a la IA. Sin migración.

## Fuera de esto

Cardio de más de 10 horas, alergia grave y SCOFF siguen pendientes.
