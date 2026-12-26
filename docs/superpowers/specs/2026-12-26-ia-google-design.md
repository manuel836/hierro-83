# La IA pasa a Google, con Cloudflare de respaldo

Fecha: 26 dic 2026. Cambia quién contesta; lo que hace cada ayuda sigue como en el
[diseño del 24 de diciembre](2026-12-24-ia-design.md).

## Por qué

- El cupo gratuito de Cloudflare se acaba si se mide mucho, y no avisa cuándo vuelve.
- La suscripción Google AI Pro incluye 10 dólares al mes de crédito para la API de Gemini. Cada uno dura un año.
- Con las mismas pruebas, Google acierta igual o más y contesta más rápido.

## Lo que se midió

`npm run eval:ai` con el código de la app. Lo de Cloudflare es del 25 de diciembre.

| Tarea | Cloudflare | Google | Modelo de Google |
| --- | --- | --- | --- |
| Escribir la comida (63 alimentos) | 60 y 62; 2–11 s | 61 y 62; 0.7 s | 3.5 Flash-Lite |
| Leer tickets (51 productos) | 51; 6–26 s | 51, cinco veces seguidas; 1.7 s | 3.5 Flash-Lite, sin pensar |
| Leer etiquetas (45 fotos reales) | 39 bien, 3 incompletas, 2 con aviso, 1 mal sin aviso; 2–12 s | 43 bien, 2 incompletas, ninguna mal, dos veces; 3 s | 3.8 Flash |
| Contar su caso (74 respuestas) | 73; 0.5 s | 74, 74, 74 y 73; 3–5 s | 3.8 Flash |
| Qué entrena cada día (7 textos) | 6 de 6, sin medir el séptimo | 7, tres veces; 0.8 s | 3.5 Flash-Lite |
| Filtro de dudas (33 mensajes) | 33; 0.5 s | 33; 0.9 s | 3.5 Flash-Lite |
| Filtro con 45 mensajes más difíciles, 5 con órdenes para engañarlo | sin medir | 44; ninguno delicado se coló | 3.5 Flash-Lite |
| Contestar dudas | 4–7 s | 3–7 s, con más estudios citados | 3.8 Flash |

- **Pensar poco basta.** Con el modelo ligero, pensar más tarda el cuádruple y no acierta más en la comida. Para
  copiar un ticket es peor: a veces redondea un precio.
- **El modelo caro solo donde se nota**: etiquetas, cuestionario y dudas. En la comida acierta lo mismo.
- **Lo que piensa cuenta como texto escrito**: con el tope justo, se queda sin contestar. Lleva 1,500 fichas aparte.
- **No da probabilidades.** Contesta una opción, o dos si duda; entonces cada una vale la mitad y ninguna llega a
  contar como segura. En el filtro, dos temas suman para el lado delicado; con más de dos no se le cree.
- **A veces su propio filtro corta la respuesta a media frase.** Eso no se enseña como respuesta: si no alcanzó a
  escribir, contesta Cloudflare; si ya había empezado, se pide intentar otra vez.
- **Elegía carne o pescado crudos** aunque se le pida cocidos. Ahora los crudos no están en la lista, salvo que la
  persona lo diga. También ayuda a Cloudflare.

## Cómo funciona

- `lib/ai/models.ts` decide quién contesta. Google tiene 60 % del tiempo; si falla, se queda sin saldo o no
  contesta, sigue Cloudflare con lo que quede. Si la persona cancela, no se manda a nadie más.
- Una duda que Google ya empezó a escribir no vuelve a empezar con otro: cambiaría lo que se está leyendo.
- Con una sola clave contesta ese. Sin ninguna, la ayuda está apagada, como antes.
- `google.ts` usa la dirección compatible, que acepta el mismo formato que Cloudflare; lo común está en `wire.ts`.
- `HOW` dice cómo se pide cada cosa, y lo usan igual las rutas y las mediciones.

## Lo que cuesta

Con los precios de enero de 2027, en dólares por uso: comida 0.002, ticket 0.002 a 0.004, etiqueta 0.010, caso 0.009 y
duda 0.013. Con los topes por persona, lo máximo es cerca de 0.70 al día. Una ronda completa de mediciones cuesta otro
tanto.

Se paga por adelantado y el crédito se gasta primero, pero **solo mientras el depósito sea mayor que cero**. Sin
recarga automática no puede cobrar más. Conviene poner un tope mensual en AI Studio, en «Spend».

## Privacidad

- **La clave debe ser de un proyecto con facturación.** Sin ella, Google usa lo que se manda para mejorar sus
  productos y lo puede leer una persona. La app no puede notar la diferencia.
- Con facturación no entrena con ello, y lo guarda 55 días para detectar abusos. Cloudflare no lo guarda.
- El aviso cambió, así que **se pide permiso otra vez**: vale el dado desde `NOTICE_SINCE` y solo si dice qué aviso
  vio, `AI_NOTICE` (`lib/ai/store.ts`). Una pestaña vieja no cuenta. Quien aceptara el aviso anterior entre esa fecha
  y la publicación no volvería a verlo: por eso la fecha se pone al final.
- Google no permite usarla en apps para menores de 18. Al aceptar se confirma la edad, también desde
  Ajustes, y quien dijo en su rutina que tiene menos no la puede usar.

## Lo que se consideró

- **Google gratis**: usa los datos.
- **Solo Google**: si se acaba el saldo, la ayuda se apaga. El respaldo ya estaba hecho.
- **`gemini-decision-2`**, que elige entre opciones y da probabilidades, con el mismo formato que ya se usa: sería más
  rápido y barato para el cuestionario. No se pudo medir, porque su dirección pide la clave en otro encabezado.
