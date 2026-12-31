# La IA en el video de técnica (31 dic 2026)

Pedido: que la IA apoye el reconocimiento y dé un pequeño análisis con lo que la app ya sabe. Autorizó que la app mande a
Google unas imágenes de su video cuando lo pida, y gastar hasta 3 dólares en mediciones (con precios, foto y plan).

La app sigue midiendo en el teléfono. La IA solo entra cuando la persona toca un botón, y nunca recibe el video.

## 1. «Que la IA busque el disco»

Una imagen y el lugar del toque → el anillo. Medido con 17 escenas reales (8 tomas libres y 9 cuadros suyos):

| | Alto a menos de 10 % y bien centrado |
| --- | --- |
| 3.8 Flash, sin decirle dónde se tocó | 14 (dos veces eligió el otro disco) |
| 3.8 Flash, con el toque | 16 |
| 3.5 Flash-Lite, con el toque | 15 |

Falla con el disco cortado por la orilla: para eso está «Momento». El anillo se enseña para que la persona lo revise.

## 2. «Que la IA la revise»

Seis imágenes (abajo, a media subida y arriba, de la primera y la última repetición) y las medidas.

- **Medido con 5 series suyas, tres veces cada una**: normales, y con trampa, donde el cuadro de «arriba» es de media
  subida. 3.8 Flash notó 15 de 15 trampas y no se quejó en ninguna de las 15 normales. Flash-Lite notó 3 de 10 y se
  quejó sin razón en 4: no sirve.
- **En banca no**: decía «codos extendidos» con los codos a medio doblar (0 de 3).
- «El pecho se va al frente» se quitó: contestaba distinto con la misma serie.
- Que nota los talones, las rodillas, los brazos o echarse atrás **no está comprobado**: por eso, si dice que están bien,
  la app no lo repite. Solo afirma «Terminas extendido arriba», que sí se comprobó.
- **Las frases son de la app**; del modelo se cree qué punto y en qué repetición. El resumen sí es suyo, y se quita si trae
  un número que no está en las medidas o si habla de salud. En 40 respuestas del modelo elegido
  se quitó uno. Tampoco pasan kilos, segundos ni series que recete.
- Solo se nombra una repetición si se mandaron sus imágenes.
- Sin respaldo de Cloudflare: no se midió. Si Google falla, se dice.

## Privacidad

El aviso cambia y se vuelve a pedir permiso (`AI_NOTICE`, `NOTICE_SINCE`). Las imágenes se dibujan de nuevo en chico y no se
guardan. Lo que contesta tampoco. No a menores de 18. Cuenta en el tope de las dudas (25 al día), sin migración.

## Medido con el código de la app

La última vuelta usó las mismas funciones que la app: discos, 15 bien, 1 mal y 1 sin contestar porque Google estaba
ocupado; series, 10 de 10.

## Lo que no hace

No opina de la espalda, de dolor ni de lesiones: Google lo prohíbe y el video no lo distingue. No cambia ninguna medida.
