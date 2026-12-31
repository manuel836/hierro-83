# Video de técnica: que mida bien (31 dic 2026)

Pedido: el cuerpo no es estable, el disco a veces no se encuentra y sale mal calculado, y debe servir grabando desde
cualquier ángulo. Mandó videos suyos, dos de peso muerto y tres de sentadilla;
se usaron solo para medir y no están en el repositorio.

## Qué fallaba y por qué

1. **El anillo.** Se buscaba en un solo cuadro quieto, solo discos de 9 a 27 % del alto y a menos de 60° de lado. Si no
   lo hallaba dejaba un anillo de tamaño cualquiera sin decirlo, y de ahí salían los centímetros: en su video, 70 cm
   donde había 55.
2. **El seguimiento.** Compara con una foto del disco. Si el disco giraba y la punta de la barra cambiaba de vista, la
   foto se hacía vieja; perdió 238 de 648 cuadros con el disco completo a la vista.
3. **La cámara.** Para no mirar a la persona ignoraba 2.2 radios a cada lado: en video vertical, todo el cuadro. Y solo
   entendía corrimientos, no giros. Su teléfono se movió 15 cm y la app decía cero.
4. **El cuerpo.** Con la rodilla o el tobillo tapados, el modelo los pone cada vez en otro lado; y el promedio de las dos
   piernas brincaba de una a otra según cuál se viera mejor.

## Qué se hace

- **`disc.ts`**: se alinean varios cuadros con lo tocado. Lo que va con la barra queda nítido y el fondo se borra; el
  movimiento dice dónde está y el borde, de qué tamaño. Un disco cortado se completa cuando sube.
- Se puede marcar en cualquier momento de la serie: se sigue hacia adelante y hacia atrás. Si no lo halla, lo dice y no
  deja medir hasta que la persona ajuste el anillo.
- **`track.ts`**: si el disco cambió parejo y su orilla se ve, vuelve a tomar la foto. Si solo cambió un lado, algo lo
  tapa y espera.
- **`camera.ts`**: movimiento con giro y acercamiento, el que explica a la mayoría de los pedazos del fondo.
- **`skeleton.ts`**: pies plantados y huesos del mismo largo; con eso se calcula lo tapado.
- Con los huesos firmes se dibuja. Se mide con los puntos vistos, como se calibró en diciembre: usar los firmes movía el
  fondo unos grados, y calificaba rodillas que nadie vio.
- Si hacia atrás se pierde el disco, la pantalla dice desde qué segundo midió.
- Las series guardadas antes del 1 de enero de 2027 pudieron salir infladas: solo se comparan si miden parecido.
- El cuerpo se mide hasta casi 60° de lado si se ven las dos piernas; con una, hasta 37°, como antes. La barra, a cualquier ángulo: el disco siempre se ve igual de alto.

## Medido

| | Antes | Ahora |
| --- | --- | --- |
| Toques con el anillo bien puesto, tomas libres | 21 de 45 | 37 de 40 |
| Alto del anillo a menos de 10 %, sus videos | no lo hallaba o quedaba chico | 45 de 50 |
| Cuadros perdidos, su video de frente al disco | 238 de 648 | 0 |
| Repeticiones contadas en ese video | 4 de 5, una cortada | 5 de 5 |
| Toques que hallan el disco en tres sentadillas suyas, que no se usaron para afinar: disco negro, gimnasio oscuro | 0 de 12 | 12 de 12 |
| Repeticiones contadas en esas tres | — | 10 de 10, sin perder el disco |
| Temblor del tobillo, sus dos videos (px) | 2.0 y 5.2 | 0.8 y 1.4 |
| Cambio de largo del muslo | 4 y 8 % | 1 y 1 % |
| Error de espalda con la cámara a 58°, cuerpo 3D | no medía | menos de 8°, con las dos piernas a la vista |

Las 45 incluyen una toma con un letrero encima del disco, que se dejó fuera después. Las otras tomas no cambiaron más de
0.8 cm con el seguidor nuevo.

## Límites

- De frente (más de 60°) no hay ángulos del cuerpo.
- Con una sola cámara, la punta de la barra que se ve puede subir menos si la barra se ladea. Por eso en peso muerto
  «corta» es menos de 90 %.
- El ajuste del ángulo se comprobó con un cuerpo calculado, no con videos medidos en 3D.
- De 90 toques, 7 dejan un anillo más de 10 % chico o grande, casi siempre con discos apilados: se ve en pantalla y se
  corrige a mano.
- Con el rack y el disco enfrente no se ven la cadera ni la pierna: la barra se mide y del cuerpo dice que algo lo tapa.
- Falta probarlo en su iPhone.
