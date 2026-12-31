# Foto de la comida: más precisión (31 dic 2026)

Pedido: que la foto acierte más en qué hay y cuánto, si se puede con un modelo mejor que no gaste tanto. Autorizó
tres mejoras después de ver las mediciones.

## Lo que se midió

75 platos pesados de Nutrition5k, con la instrucción de la app: 35 para afinar y 40 para comprobar. El error es el de
calorías; «8 de cada 10» es lo que fallan como mucho ocho de diez platos.

| Qué se probó | Error de en medio | 8 de cada 10 | Platos |
| --- | --- | --- | --- |
| Como está: 3.8 Flash, pensando poco | 22 % | 42 % | 75 |
| Helium / Hydrogen / Neon (los 35; ahí 3.8 da 24 y 45) | 27 / 28 / 30 % | 46 / 46 / 40 % | 35 |
| 3.8 Flash, pensando más: 9 s en vez de 3 | 27 % | 51 % | 75 |
| Decirle la medida real de la mesa | 20 % | 48 % | 75 |
| Segunda foto, de lado | 20 % | 40 % | 75 |
| La persona dice qué es | 20 % | 44 % | 75 |
| Las dos cosas | 20 % | 42 % | 75 |
| Corregir los platos grandes con una fórmula | 24 % | 43 % | 75 |

- **Ninguna diferencia es segura**: todas caben en el azar (remuestreo de los 75). En los primeros 35, foto de lado y
  frase bajaban de 24 a 15 %; con los 40 nuevos no se repitió. Hay que comprobar siempre con platos aparte.
- **Todos los modelos fallan en los mismos platos.** De la cantidad viene la mitad del error y de qué alimento es, la
  otra. Arriba de 300 g reales dice 27 % menos; abajo acierta.
- Pensando al máximo no contesta a tiempo para la app.
- Promediar dos lecturas, del mismo modelo o de dos, tampoco ayuda.
- Costo medido con los precios del 1 de enero de 2027: un centavo de dólar por foto con 3.8, 1.3 con Helium o Hydrogen
  y 2.9 con Neon. Estas pruebas costaron unos 5 dólares: no repetirlas sin avisar a la persona.

## Lo que se hace

La foto no va a dar más por sí sola; lo que sí sabe la app es qué come esa persona.

1. **Tu porción de siempre.** Con 3 registros o más de un alimento en 30 días, la mediana. En la revisión, si se aleja
   más de 10 % de lo calculado, se ofrece con un toque. No se aplica sola ni se manda a la IA, y no se ofrece si la
   persona dijo o corrigió la cantidad. Límite: si antes guardó
   lo que dijo la foto sin corregirlo, la mediana arrastra ese error.
2. **Cambiar un alimento** sin quitarlo: se elige otro ahí mismo y conserva los gramos: la medida de la
   casa solo se usa si cae exacta. Primero salen los que ya come de
   la misma categoría.
3. **Alimentos que la foto veía y la lista no tenía**: moras azules, frambuesas, zarzamoras, cerezas, queso de cabra y
   clara de huevo cocida. Datos de USDA. La fresa ganó su medida por pieza: «5 fresas»
   se anotaba como cinco tazas. El pudín de chía y el gravy siguen sin estar.

Sin migración. Los alimentos se cargan en Neon con permiso de la persona; sin ellos lo demás funciona: la clara cruda
solo deja de ofrecerse a la IA cuando ya está la cocida.
