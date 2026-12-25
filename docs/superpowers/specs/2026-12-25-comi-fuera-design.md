# «Hoy comí fuera»: diseño

25 de diciembre de 2026. Mejora 7 de [las diez](../../mejoras.md).

## Qué falta hoy

El menú compensa entre sus propias comidas, pero no se entera si una fue otra cosa. Si comes tacos, la cena sigue igual y el
día se pasa sin que nadie lo diga; si te saltas el desayuno, tampoco.

## Lo que dice la evidencia

Comprobada en PubMed y por DOI; ninguna está retractada. Va completa en [evidencia-nutricion](../../evidencia-nutricion.md).

- **El cuerpo no compensa solo.** Comer 50 % de más un día no quitó hambre ni bajó lo que comieron al siguiente
  (Deighton 2019, ensayo, 12 hombres).
- **Cuenta el promedio, no que un día varíe** (Rosenbaum 2016, 283 personas que bajaban de peso).
- **Controlarse con flexibilidad se asocia con mantener el peso; con rigidez, no** (Westenhoefer 2013, 106 mujeres). Tratar de
  limitarse anticipó perder el control al comer en adolescentes (D'Adamo 2023, 37; doi 10.1016/j.eatbeh.2023.101791).
- **Fuera de casa se come más de lo que parece.** 94 % de los platos de restaurante tenían 600 kcal o más (Roberts 2018), y
  los adultos calcularon 175 kcal menos de las que comieron, más cuanto más grande era la comida (Block 2013).

De ahí: un ajuste chico hoy, nada mañana. Que ninguna comida baje de dos tercios es criterio nuestro.

## Qué hace

**Decirlo.** En cada comida del menú sin registrar, «Comí fuera u otra cosa». Tres maneras:

- **Escribir**: con sus palabras, con la IA que ya existe.
- **Más o menos**: elegir a qué se parece (tacos, comida corrida, hamburguesa…) y cuánto. No usa IA. También está «No comí
  nada».
- **Buscar**: el buscador de siempre.

Todo queda en el diario, porque de ahí sale el gasto de la revisión semanal. Si ya lo había anotado en el diario, basta un toque.

**Acomodar.** Solo cambian las comidas que siguen, y son **las mismas, servidas en otra cantidad**: nada que comprar ni que
volver a cocinar.

- Todas cambian en la misma proporción: entre dos tercios y una vez y media de lo que llevaban.
- La proteína solo baja si la del día ya estaba cubierta, y nunca deja el día debajo de 86 % de su meta; si faltó, sube.
- Si el día ya queda cerca de la meta (7 % de las calorías y 90 % de la proteína, como siempre), no se toca nada.
- Lo que no quepa no se pasa a mañana, y se dice.
- Lo que ya pasó no se toca: ni las comidas de antes, ni las que a esa hora ya debió comer (la comida, desde las 7 de la noche).
- Con el plan «con calma» por salud no se recorta ni se aumenta nada.

**Explicarlo.** Un aviso entre lo comido y lo que falta: qué cambió, cuánto llevaba antes y que mañana sigue normal.

**Arrepentirse.** «Volver a lo del menú» regresa todo. Lo anotado sigue en el diario, que es donde se corrige.

## Cómo

- La base no cambia. En el teléfono, junto a los cambios del menú, se guarda qué comida fue otra cosa. **El diario manda**:
  al abrir se vuelve a leer de ahí, así que corregirlo o borrarlo allá se nota aquí. Sin señal se usa la copia.
- Desayuno, comida y cena son una sola en el diario. Las colaciones comparten nombre: de esas se recuerda qué registros son.
- Si se pierde la respuesta, se busca en el diario antes de volver a mandar: en un restaurante la señal falla, y anotar dos
  veces es peor que no anotar.
- `buildDayMenu` arma el menú de siempre y, si hay algo distinto, da una segunda vuelta solo a lo que falta.
- Las opciones de «Más o menos» son alimentos de la biblioteca con sus porciones: sus calorías salen de ahí, no se escriben.
- El súper y la cocina de la semana no cambian.

## Qué no hace

- No planea una comida que todavía no pasa, ni reparte lo de más en la semana.
- No cuenta lo que se come aparte de una comida del menú; eso va al diario, como siempre.
- No funciona sin señal: el diario tampoco.

## Lo que más puede fallar

- Que castigue: recortar de más, decir «te pasaste» o proponer saltarse la cena.
- Que se vea una caloría con el plan por porciones.
- Contar dos veces lo mismo al reintentar, o que una colación tome los registros de otra.
- Que cambie una comida ya registrada, ya comida, o el platillo de la que sigue.
