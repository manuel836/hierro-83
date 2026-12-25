# Peso del día según la velocidad de la barra (mejora 2)

Lo prometido: «usar tus videos para saber cómo vienes hoy y qué peso te toca». Autorizada el 25 dic 2026.

## Qué dice la evidencia, y qué se decidió con eso

| Hallazgo | Decisión |
| --- | --- |
| Ajustar por velocidad da ganancias de fuerza parecidas a seguir porcentajes (Orange 2022, metaanálisis de 4 ensayos: diferencia trivial, 0.06; Liao 2021, 6 ensayos: sin diferencia; Zhang 2022, 7: pequeña a favor, 0.26) | No se vende como mejor: es una ayuda opcional. Quien no graba no pierde nada |
| En contra: con gente fuerte, seguir porcentajes pudo ser algo mejor para el máximo (Banyard 2021), y no ajustar a diario ganó más en otro ensayo (Jiménez-Reyes 2021) | Lo normal es seguir el plan. Solo se propone un cambio en un día claramente fuera de lo suyo, y decide la persona |
| Calcular el máximo con la velocidad falla cerca de 10 % y lo infla (Greig 2023, metaanálisis; LeMense 2024) | No se calcula «tu máximo de hoy». Se compara contra sus propios videos |
| El máximo real casi no cambia de un día a otro: de −5.6 a +4.8 % (Banyard 2017) | Nunca se propone más de 5 % |
| Los ensayos movían el peso 5 % cuando la velocidad salía 0.06 m/s de la esperada (Orange 2020) | 5 % menos. Hacia arriba, la mitad: equivocarse subiendo cuesta más (práctico) |
| Un aparato sirve si detecta 0.07 m/s, cerca de 5 % del máximo (Martínez-Cava 2020) | El umbral es 0.07 m/s. De ahí sale también cuánto corrige un peso distinto: 0.014 m/s por cada 1 % |

## Cómo funciona

1. La persona graba y analiza su primera o segunda serie de trabajo de sentadilla, banca o peso muerto,
   desde la cámara de la serie. Ya existía.
2. Se compara la velocidad de su mejor repetición con lo normal en ella a ese peso: la mediana de sus
   últimos 5 días grabados en 8 semanas, con un peso a 10 % o menos, llevados al peso de hoy.
3. Con 0.07 m/s o más de diferencia propone: 5 % menos o 2.5 % más en lo que falta. Con menos: «Vienes como
   siempre».
4. Se acepta o se deja en la tarjeta del ejercicio, y se puede deshacer. Solo cambia lo que la app
   sugiere para las series que faltan hoy: ni el programa ni las series guardadas.

## Cuándo calla, y lo dice

- Menos de dos días grabados con un peso parecido.
- La serie analizada fue la tercera o después: el cansancio de hoy no es cómo venía.
- Pesaba menos de 60 % de su máximo estimado: ahí manda la intención, no la fuerza.
- 0.14 m/s o más rápido (10 %): en un solo día es más fácil que falle la medida.
- Semana de descarga: el plan ya es hacer menos.

## Dónde vive

- `lib/technique/today.ts`: `howToday(now, log)`, puro. Reusa `summary` y la revisión de variante de `compare.ts`.
- `lib/sessions/today-load.ts`: qué análisis cuenta en ese entreno, el peso redondeado y lo que la persona
  eligió (en el teléfono, solo del entreno en curso). `planned.ts` lo aplica al sugerir.
- `components/session/TodayLoad.tsx` en la tarjeta del ejercicio, y el mismo texto en el resultado del video.
- `public/sw.js`: la pantalla del análisis también se guarda por adelantado; en el gimnasio no hay señal.
- **Sin migración ni rutas nuevas**: los videos ya se guardan y se leen del teléfono.

## Pasos

1. `today.ts` y sus pruebas: umbrales, corrección por peso, cuándo calla, y reglas al azar (más lento
   nunca propone más peso; el orden de los videos no importa).
2. `today-load.ts`, `planned.ts` y pruebas: redondeo, series ya hechas, deshacer, descarga, otro entreno.
3. Tarjeta, resultado del video y pantalla guardada; pruebas de pantalla a 320 y 390 px.
4. Recorrido real: tres días grabados, propuesta, aceptar, siguiente serie con el peso nuevo.
5. `docs/evidencia-tecnica.md`, citas en la app, revisión y pull request.

## Lo que más puede fallar

- Proponer con ruido: una medida mala de otro día. Por eso la mediana y los dos días.
- Bajar dos veces: aceptar y que la siguiente serie se reduzca otra vez.
- Que el botón de guardar se mueva bajo el dedo al contestar.
- Que se lea como orden: es sugerencia, y el plan de la próxima vez no cambia.
