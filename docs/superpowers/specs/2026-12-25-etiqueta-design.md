# Foto a la etiqueta, y corregir y borrar alimentos propios: diseño

25 de diciembre de 2026. Mejora 6 de [las diez](../../mejoras.md).

## Qué falta hoy

Un alimento propio se escribe a mano: seis campos con la etiqueta en la otra mano. Si queda mal, no hay cómo corregirlo ni
quitarlo, porque eso solo existe en la API.

## Lo que se sabe de la etiqueta

NOM-051-SCFI/SSA1-2010, modificada en 2020 (Diario Oficial):

- Los valores van **siempre por 100 g o 100 ml**; por porción es opcional (4.5.2.4.2 y 4.5.2.4.3).
- La energía va en **kcal y kJ**, y se calcula con 4 kcal por gramo de proteína y de hidratos disponibles, 9 de grasa, 7 de
  alcohol y 2.4 de polioles.
- «Hidratos de carbono disponibles» ya no incluye la fibra (3.25).

Así una lectura se puede comprobar de tres maneras: kcal contra kJ, la columna de 100 g contra la de la porción, y las
calorías contra los gramos. Los productos importados a veces solo traen la porción.

## Qué hace

**Leer la etiqueta.** Un botón junto a «Escanear código de barras» y dentro del formulario. La foto se achica en el teléfono,
sin su ubicación. El modelo **copia** la tabla a renglones; la app decide qué columna es de 100 g, qué renglón es cada cosa y
si cuadra. Llena el formulario con la foto junto a los números, para comparar, y marca lo que no cuadra. Nada se guarda sin
revisarlo.

**Corregir.** Desde la porción de un alimento propio. **El tamaño base no cambia nunca**: el diario y las comidas guardadas
cuentan en porciones de ese tamaño. Si escribe los valores por 30 g y el alimento está por 100, se convierten.

**Borrar.** Deja de salir al buscar, y se puede deshacer. No se elimina la fila: el diario la usa para el nombre. Si vuelve a
escanear su código, empieza de nuevo.

**Los que creaste.** Una lista plegada al abrir el buscador, para encontrarlos.

## Qué cambia en la base

Migración 0013: una columna, `foods.hidden_at`. Se aplica antes de publicar: sin ella, el buscador falla.

El uso de la IA se cuenta con las comidas escritas (30 al día), así que no hace falta otra tabla ni otro tope.

## Qué no hace

- No lee ingredientes, sellos ni vitaminas.
- No adivina el nombre: casi nunca sale en la foto de la tabla.
- No manda nada a Open Food Facts.

## Lo que más puede fallar

- Un decimal perdido (6.0 → 60) o la columna equivocada: los números se ven bien y están mal. Por eso se comprueba y se marca.
- Que corregir cambie los gramos de lo ya registrado.
- Que un alimento borrado siga saliendo en recientes, favoritos o en la comida escrita.
- Con el plan por porciones no debe verse ni una caloría de más.

## Lo que ninguna cuenta puede notar

Que el modelo escriba «por 100 g» y copie entera la otra columna, o que cambie de lugar dos encabezados sin decir cuánto pesa
la porción: los números cuadran entre sí. Por eso la foto queda junto a ellos. En lo demás la regla es **acertar o avisar**:
se prueba con miles de tablas a las que les falta o les sobra un encabezado, una celda o una columna.

## Lo que halló la revisión

Catorce puntos, corregidos todos menos uno. Los que más importaban:

- Con un encabezado de más («Nutrimento | Por 100 g | Por porción») tomaba los valores de la porción como si fueran de 100 g,
  sin avisar. Ahora cada renglón se empareja con sus columnas, y si no se sabe cuál es cuál, se marca.
- Contaba como tamaño de la porción la leche que se le agrega, el envase completo, lo ya preparado o una sola galleta.
- «Sal 1.250 g» eran 1,250 gramos: no se podía guardar, y no decía por qué.
- Escanear un código a medias tiraba lo escrito, y al guardar se cerraba lo que hubiera abierto. Ahora el formulario ocupa el
  panel, se bloquea mientras guarda y tiene su propio lugar para el código.

Queda: un alimento que se creó por 1 o 2 g pierde decimales al corregirlo, porque la base guarda centésimas.

## Lo que se midió (25 de diciembre, con cupo)

Con 45 fotos reales, que son más difíciles que las de la app: a veces la tabla es una esquina de la foto.

| | Bien | Algo en blanco | Con aviso | Mal sin avisar |
| --- | --- | --- | --- | --- |
| Primera versión, una imagen | 21 | 15 | 8 | 1 |
| Sin ejemplo, una imagen | 31 | 5 | 7 | 2 |
| Con dos mitades | 36 | 4 | 4 | 1 |
| Con cuatro esquinas | 41 | 3 | 1 | 0 |
| La versión final, por el camino de la app | 39 | 3 | 2 | 1 |

Contesta distinto cada vez: el mismo grupo de 20 dio 15 y 17. «En blanco» no engaña, porque sin llenarlo no se guarda. La que
salió mal es una bolsa de pan arrugada y borrosa, y además deja en blanco las calorías y la porción.

Lo que más costaba era de la app: el modelo suele poner los encabezados en el renglón de la porción, o ninguno. Ahora se toman
de ahí; con un solo tamaño, la proporción entre las columnas dice cuál es la de 100; y si no está claro, se llena con la porción
impresa y se pide revisarla.

## Cómo se mide

Con fotos reales de productos vendidos en México, de Open Food Facts (CC BY-SA), comparadas a ojo con lo leído. No se suben
al repositorio: solo el resultado.
