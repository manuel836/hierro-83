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
si cuadra. Llena el formulario con la foto arriba, para comparar, y marca lo que no cuadra. Nada se guarda sin revisarlo.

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

## Cómo se mide

Con fotos reales de productos vendidos en México, de Open Food Facts (CC BY-SA), comparadas a ojo con lo leído. No se suben
al repositorio: solo el resultado.
