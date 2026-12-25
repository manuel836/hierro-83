# Peso del día según la velocidad de la barra (mejora 2)

Lo prometido: «usar tus videos para saber cómo vienes hoy y qué peso te toca». Autorizada el 25 dic 2026.

## Qué dice la evidencia, y qué se decidió con eso

| Hallazgo | Decisión |
| --- | --- |
| Ajustar por velocidad da ganancias de fuerza parecidas a seguir porcentajes (Orange 2022, metaanálisis de 4 ensayos: diferencia trivial, 0.06; Liao 2021, 6 ensayos: sin diferencia; Zhang 2022, 7: pequeña a favor, 0.26) | No se vende como mejor: es una ayuda opcional. Quien no graba no pierde nada |
| En contra: con gente fuerte, seguir porcentajes pudo ser algo mejor para el máximo (Banyard 2021), y no ajustar a diario ganó más en otro ensayo (Jiménez-Reyes 2021) | Lo normal es seguir el plan. Solo se propone un cambio en un día claramente fuera de lo suyo, y decide la persona |
| Calcular el máximo con la velocidad falla cerca de 10 % y lo infla (Greig 2023, metaanálisis; LeMense 2024) | No se calcula «tu máximo de hoy». Se compara contra sus propios videos |
| El máximo real casi no cambia de un día a otro: de −5.6 a +4.8 % (Banyard 2017) | Se propone cerca de 5 %, lo que permitan los discos, y un solo cambio al día |
| Los ensayos movían el peso 5 % cuando la velocidad salía 0.06 m/s de la esperada (Orange 2020) | 5 % menos. Hacia arriba, la mitad: equivocarse subiendo cuesta más (práctico) |
| Un aparato sirve si detecta 0.07 m/s, cerca de 5 % del máximo (Martínez-Cava 2020) | El umbral es 0.07 m/s. De ahí sale también cuánto corrige un peso distinto: 0.014 m/s por cada 1 % |

## Cómo funciona

1. La persona graba y analiza su primera o segunda serie de trabajo de sentadilla, banca o peso muerto,
   desde la cámara de la serie. Ya existía.
2. Se compara la velocidad de su mejor repetición con lo normal en ella a ese peso: la mediana de sus últimos
   5 días grabados en 8 semanas, con un peso a 10 % o menos y el mismo recorrido, llevados al peso de hoy. Con
   solo dos días tiene que salirse de los dos: así uno malo no decide.
3. Con 0.07 m/s o más de diferencia propone: 5 % menos o 2.5 % más en lo que falta. Con menos: «Vienes como
   siempre».
4. Se contesta en el resultado del video o en el entreno, y se puede deshacer. Si aceptó y la siguiente sale
   al revés, o subir le costó de más, se le ofrece volver a su peso. Si el video se corrige y ya no pide el
   cambio, se quita y se le dice.
5. Solo cambia lo que la app sugiere para lo que falta hoy. Su programa sí cuenta el peso que haga: con
   menos, en 5/3/1 el máximo no sube ese ciclo. Se le avisa en el resultado del video.
6. Si dejó su peso por uno menor, la próxima vez no se lo sube hasta que haga todas sus series con él. Se
   recuerda en el teléfono; a quien baja por su cuenta (respaldo, pirámide) no le cambia nada.

## Qué tanto le atina

Simulado con el código real, 12,000 casos por celda. Supone que, sin cambiar de fuerza, la velocidad de una
persona varía de un día a otro 0.03 a 0.035 m/s, video incluido; no está medido en ella.

| Cómo viene de verdad | Con dos días grabados | Con tres a cinco |
| --- | --- | --- |
| Igual que siempre | propone un cambio 3 a 6 % de las veces | 6 a 12 % |
| Mal día (−5 %) | propone bajar 37 a 38 % | 55 a 56 % |
| Buen día (+5 %) | propone subir 35 a 37 % | 49 a 53 % |

Al revés, menos de 1 %. Si además 1 de cada 10 videos saliera 0.15 m/s mal medido, en un día normal
propondría un cambio hasta 20 % de las veces, y al revés hasta 4 %. Desde el tercer día casi no mejora: el
límite es la variación de hoy. Por eso es una sugerencia, chica y con botón para dejarlo igual.

## Cuándo calla, y lo dice

- Menos de dos días grabados con un peso parecido, o con otro recorrido, otra profundidad u otra pausa: una
  sentadilla más alta sube más rápido sin más fuerza.
- Ninguna de sus dos primeras repeticiones quedó completa y bien medida.
- La serie analizada fue la tercera o después de ese levantamiento, aunque sea en otro ejercicio: el cansancio
  de hoy no es cómo venía.
- Pesaba menos de 60 % del máximo que se deduce de sus videos, su programa y la vez anterior: ahí manda la
  intención, no la fuerza.
- Subió rápido, pero en alguna serie de hoy falló, llegó al fallo, hizo menos repeticiones o le quedaron menos
  en reserva de las que pide su plan: no se le propone subir. Tampoco si su recorrido fue un poco corto (6 %).
- Ya cambió de peso por su cuenta, contra su plan o desde ese video: lo está decidiendo ella.
- 0.14 m/s o más rápido (10 %): en un solo día es más fácil que falle la medida.
- Semana de descarga: el plan ya es hacer menos.

## Dónde vive

- `lib/technique/today.ts`: `howToday(now, log, known)`, puro.
- `lib/sessions/today-load.ts`: `todayFor` dice qué video cuenta en ese entreno, qué se ofrece y si lo que la
  persona eligió sigue valiendo (en el teléfono, solo del entreno en curso). `planned.ts` lo aplica al sugerir.
- `lib/sessions/suggest.ts`: si la vez anterior dejó ese peso por uno menor, todavía no lo sube.
- `components/technique/TodaySection.tsx` en el resultado del video; en el entreno, el renglón de «Sugerido»
  (`offer` de `SetRow.tsx`), con `components/session/useTodayLoad.ts`.
- `public/sw.js`: la pantalla del análisis y su programa también se guardan por adelantado; en el gimnasio no
  hay señal. Sin señal no se mide el cuerpo hasta haberlo usado una vez con internet.
- **Sin migración ni rutas nuevas**: los videos ya se guardan y se leen del teléfono.

## Pasos

1. `today.ts` y sus pruebas: umbrales, corrección por peso, cuándo calla, y reglas al azar (más lento
   nunca propone más peso; el orden de los videos no importa).
2. `today-load.ts`, `planned.ts` y pruebas: redondeo, series ya hechas, deshacer, descarga, otro entreno.
3. Tarjeta, resultado del video y pantalla guardada; pruebas de pantalla a 320 y 390 px.
4. Recorrido real: tres días grabados, propuesta, aceptar, siguiente serie con el peso nuevo.
5. `docs/evidencia-tecnica.md`, citas en la app, revisión y pull request.

## Lo que más puede fallar

- Proponer con ruido: una medida mala de otro día. Por eso, con dos días, los dos tienen que decir lo mismo.
- Bajar dos veces: aceptar y que la siguiente serie se reduzca otra vez.
- Que el botón de guardar se mueva bajo el dedo al contestar.
- Que se lea como orden: es sugerencia.
- Que un mal día le suba el peso la próxima vez, porque la única serie pesada quedó completa.
