# Análisis de técnica por video — diseño (propuesta)

> Actualizado por [video firme](2026-12-31-video-firme-design.md): cómo se halla el disco, la cámara y el cuerpo.

Fecha: 24 dic 2026. Aprobado. Etapas 1 (la barra) y 2 (el cuerpo) construidas en
`lib/technique/` y `/entreno/tecnica`; falta la prueba en su iPhone. El prototipo desechable
quedó en `2026-12-24-analisis-video-prototipo/`.

## Para qué

Subir un video de sentadilla, banca o peso muerto y recibir el mismo video con el trazo de la
barra, las repeticiones, si cada una llegó completa y qué mejorar, con consejos que tomen en
cuenta el largo de sus huesos. Ver la propia ejecución sirve: en 20 estudios, dar
retroalimentación subió la velocidad de la barra 8.4 % y, a la larga, la fuerza y la técnica
(Weakley 2023, metaanálisis).

## Lo que se comprobó

| Prueba | Resultado |
| --- | --- |
| Seguir el disco en un video fabricado, con movimiento conocido, borroso y comprimido | error de 0.1 a 0.2 cm; recorrido con 0.4 cm de diferencia como mucho |
| 9 tomas reales con licencia libre: rack enfrente, ayudantes, cámara en mano, discos negros | seguidas de principio a fin mientras el disco se ve; repeticiones bien contadas en las 9 |
| Disco tapado a la mitad | se sigue por partes; tapado por completo casi medio segundo, se detiene y lo dice |
| Tiempo, video de 14 s a 720p, en un navegador de escritorio | 6 s de análisis y 2 a 4 de exportación |

**El cuerpo**, contra un modelo ocho veces más grande (RTMPose-x) como referencia:

| Prueba | Resultado |
| --- | --- |
| Sentadilla, 20 personas y 78 repeticiones, con un disco encima del hombro | fondo +1 ± 3°, espalda +1 ± 4°, espinilla 0 ± 3°. En 17 repeticiones no se dio el fondo: ropa holgada u oscura |
| Peso muerto al arrancar, 3 personas y 8 levantamientos | espalda −2 ± 2°, que se corrige |
| Persona dibujada con ángulos conocidos (`e2e/fixtures/persona.webm`) | fondo a 0°, espalda a 3°, espinilla a 2° |
| Paralelo de competencia, 24 fotos juzgadas a mano | la ingle iguala a la rodilla con el muslo en −7° según el modelo |
| Tiempo por cuadro aquí | 52 ms en Chromium, 99 en el motor de Safari |

- **Se descartó MediaPipe**: de perfil se desvía el doble. **ONNX Runtime** también: WebKit
  tiene abierta una fuga de memoria con él en iOS 26 (bug 304810).
- **El disco tapa el hombro** y ahí el modelo falla ±11°. En sentadilla la espalda se mide de la
  cadera a la barra, con la barra sobre el medio pie al estar de pie; en peso muerto el hombro
  sí se ve.
- **El encuadre se ancla al piso y al hombro.** El que sigue lo que se ve se encoge y pierde las
  piernas cuando el disco las tapa.
- **Sin confianza no hay dato**: cada punto trae qué tan seguro está, y si con más de 0.4 no se
  vio a menos de 0.17 s del punto más bajo, a los dos lados, la medida sale vacía.
- **Entre posturas se ajusta una parábola**, no una recta ni un promedio: esos se comen el fondo,
  7° en una repetición de 1 s.
- **Primero baja todo y luego arranca LiteRT**: carga su programa con `importScripts`, que con mala
  red deja trabado al trabajador. Si aun así se traba, se repite solo con la barra.

Falta probarlo en su iPhone.

## Qué recibe

1. **El video** con el trazo de la barra, el cuerpo dibujado, el contador, la velocidad y, al
   final, el resumen de la serie. Se guarda en el teléfono.
2. **Por repetición**: recorrido en centímetros y contra su mejor repetición, profundidad,
   segundos de bajada, pausa y subida, velocidad media, punto donde se frena y cuánto se
   desvía la barra.
3. **Hasta tres sugerencias**, cada una con lo que se midió, qué intentar y qué tan firme es la
   evidencia.
4. **Contra sí mismo**: la misma serie de semanas pasadas con un peso parecido.

## Sus proporciones

La petición es que el consejo dependa del tamaño de sus extremidades. Los estudios que buscan
una relación directa la encuentran débil (Fuglsang 2017, Cholewa 2019, Keith 2023), así que no
se afirma «con fémur largo haz sumo». Lo que sí es firme es la mecánica: para no caerse, la
barra y el cuerpo quedan sobre el medio pie. Con eso se calcula **la inclinación que le toca a
ese cuerpo** y se compara con la del video.

Calculado con las medidas de 6,068 personas (ANSUR II, dominio público):

- **Sentadilla al paralelo**, mismo tobillo y misma barra: entre 31° y 46° de inclinación según
  las proporciones (percentiles 5 y 95 en hombres). El tobillo pesa todavía más: de 20° a 40°
  de flexión, la inclinación mediana pasa de 49° a 28°.
- **Peso muerto convencional al arrancar**: la espalda queda entre 19° y 37° sobre el piso.
- **La medida que manda es muslo entre torso** (r = 0.91 y −0.97), y sale del propio video,
  cuando está de pie, sin importar la distancia. Las medidas que se toman sentado no sirven
  (r = 0.3). Con cinta, si quiere afinar: del piso a la rodilla, a la cadera y al hombro.
- El cálculo falla unos 4° y la postura del video otros 4°: solo se dice algo si la diferencia
  pasa de 10°. Dentro de eso, el mensaje es «está dentro de lo normal para ti»; más derecho está
  bien. Sin kilos se da el rango según el peso: con la barra sola toca inclinarse hasta 12° más.
- **La proporción que ve el modelo no es la de la cinta**: sale 0.72 donde la población tiene
  0.77. Se corrige y se acerca al promedio según cuánto puede fallar (± 0.05).

## Sugerencias

| Levantamiento | Se mide | Se avisa si | Qué se dice | Respaldo |
| --- | --- | --- | --- | --- |
| Los tres | recorrido contra su mejor repetición | baja de 95 % | cuál quedó corta y cuánto; bajar el peso o terminar antes | A: el recorrido completo da más fuerza y más pierna (Pallarés 2021) |
| Los tres | velocidad de la última contra la mejor | cae 20, 30 o 40 % | qué tan cerca estuvo de su límite | A y C: la velocidad cae con el cansancio (Bakhshinejad 2025); en el máximo, cerca de 0.23, 0.10 y 0.14 m/s (Helms 2017) |
| Sentadilla | cadera contra rodilla | «justa» o «le falta» | profundidad clara, justa, le falta o no se ve; nunca fallo de juez | regla de competencia; error de 7° (Lima 2024) |
| Sentadilla | inclinación contra la que le toca | más de 10° | dejar que las rodillas avancen; medir el tobillo contra la pared; probar tacón | Fry 2003 (C); tobillo y profundidad r = 0.69 (Gomes 2022, C); tacón: a favor y en contra (Pangan 2021, Lee 2019) |
| Sentadilla y peso muerto | la cadera sube antes que la barra | el tronco se inclina 10° más al empezar | empujar el piso; si solo pasa al final, es cansancio | mecánica; Bakhshinejad 2025 |
| Sentadilla y peso muerto | desvío de la barra | más de 5 cm hacia adelante | llevarla sobre el medio pie, pegada a las piernas | mecánica; hasta los expertos varían (Kristiansen 2019) |
| Banca | pausa en el pecho | menos de 0.3 s y entrena powerlifting | practicar la pausa que pide la competencia | reglamento |
| Banca | bajada | baja en menos de 1 s | bajar con control, como los expertos. El trazo hacia los hombros se descartó: acostado no se sabe dónde está la cabeza | C: Madsen 1984, Mausehund 2023 |
| Banca | agarre, que se pregunta | más de 1.5 veces el ancho de hombros, con molestia | cerrarlo; se le da en centímetros | C: Noteboom 2024 |
| Peso muerto | punto más lento | en el primer cuarto | está en el despegue; variantes que lo entrenan | criterio práctico |

**Lo que no hace, y por qué**: no estima el máximo por la velocidad (lo infla en sentadilla
libre: LeMense 2024); no juzga la espalda redonda (el video no la distingue, y que cause dolor
tiene evidencia baja en contra: Saraceni 2020); no predice lesiones; no manda juntar las
rodillas atrás (Fry 2003). Si marcó dolor de rodilla, sí se menciona cuánto avanza (Pereira
2022).

## Cómo se usa

1. Entreno → «Analiza tu técnica», o desde la serie recién hecha. Elige levantamiento y kilos.
2. La primera vez, cómo grabar: de lado, teléfono fijo a la altura de la cadera, el disco
   completo a la vista.
3. Elige el video, recorta la serie y ajusta un círculo al disco. Dice de qué disco se trata:
   45 cm el de 20 kg o el de goma; 40 el de 15. De ahí salen los centímetros.
4. Avance, y el resultado.

## Partes

- `lib/technique/`, sin pantalla ni navegador y con pruebas: `track` (seguidor), `reps`
  (suavizado y medidas), `body` (ángulos y qué tan visibles), `proportions` (geometría y
  población), `advice` (las reglas de la tabla) y `evidence`.
- Un worker lee el video cuadro por cuadro con WebCodecs, sin guardarlos: con `mediabunny`
  (MPL-2.0) para abrir y escribir el archivo y RTMPose-s (Apache-2.0) con LiteRT (Apache-2.0)
  para el cuerpo: 10 posturas por segundo con la barra en movimiento y 3 con la barra quieta.
- Unos 14 MB que se bajan de la propia app la primera vez y se quedan en el teléfono. Si no
  bajan, la barra se mide igual y se dice por qué faltó el cuerpo.
- Pide iOS 16.4 o más nuevo; con menos, lo dice.

## Datos y privacidad

El video no sale del teléfono. Se guardan solo números: `technique_sets` (levantamiento, kilos,
fecha y medidas por repetición, ligada a su serie si viene de ahí) y sus proporciones. Son suyos;
el coach no los ve. Entran en exportar y borrar la cuenta.

## Enfoques considerados

- **En el teléfono** (elegido): gratis, privado y ya comprobado en el navegador.
- **En un servidor**: pide pagar cómputo, subir videos pesados y que salgan del teléfono.
- **Que una IA vea el video**: no mide centímetros ni cuenta bien.
- **Programa aparte para iPhone**: habría que publicarlo en la tienda.

## Etapas

1. **La barra**: elegir, marcar el disco, trazo, repeticiones, recorrido, velocidad y video
   exportado. Se prueba en su iPhone antes de seguir.
2. **El cuerpo**: profundidad, inclinación contra sus proporciones y sugerencias.
3. **Comparar** contra semanas pasadas y ligarlo a la serie del entreno.

## Etapa 3, a detalle (25 dic 2026)

- **Qué se guarda**: levantamiento, kilos, fecha, la serie del entreno si viene de ahí, los números
  de cada repetición y el muslo entre torso de ese video. Se guarda solo, al terminar el análisis, y
  se puede quitar. Volver a analizar el mismo video reemplaza lo anterior. Ni el video, ni la
  estatura, ni las molestias.
- **Sin señal o sin haber entrado** queda en el teléfono y sube después.
- **Con qué se compara**: mismo levantamiento, otro día anterior y un peso a ±5 %; hasta tres, la
  más parecida de cada día. En una tabla, de la más vieja a hoy: kilos, repeticiones, velocidad de
  la mejor, fondo y espalda (en banca, bajada y pausa).
- **Qué se dice**, solo si el cambio es mayor que el error de medir:
  - Velocidad: 0.07 m/s o más. Más rápido con el mismo peso o más, «Vas más fuerte»: aunque la
    fuerza sube, la velocidad de cada % del máximo no cambia (González-Badillo 2010, C). Más
    lento con el mismo peso o menos, y sin venir mejorando, puede ser cansancio. 0.07 m/s equivale a
    cerca de 5 % del máximo (Martínez-Cava 2020, C). Con peso y velocidad en sentidos opuestos se
    dice que es lo normal.
  - Fondo: 8° o más. Práctico: es el error de dos videos juntos.
- **Fecha y kilos se corrigen ahí mismo**: así se pueden analizar videos viejos y comparar desde el
  primer día. La fecha sale del archivo.
- **Sus proporciones** se toman de la mediana de sus últimos videos, para que lo que le toca no
  brinque de uno a otro. Con cinta, manda la cinta.
- **Una serie tiene un solo análisis**, con su misma identidad; si se le corrige el peso, su
  análisis también.
- **Desde el entreno**: cada serie guardada de sentadilla, banca o peso muerto trae un botón que abre
  el análisis con levantamiento, estilo y kilos puestos; ya analizada, lleva a sus medidas. También
  en el historial.
- El coach no los ve.

## Estudios

Weakley 2023 (10.1007/s40279-023-01877-2) · Bakhshinejad 2025 (10.1186/s40798-025-00921-x) ·
Pallarés 2021 (10.1111/sms.14006) · Helms 2017 (10.1519/JSC.0000000000001517) · LeMense 2024
(10.1519/JSC.0000000000004709) · Saraceni 2020 (10.2519/jospt.2020.9218) · Fry 2003
(10.1519/1533-4287(2003)017<0629:eokpoh>2.0.co;2) · Gomes 2022 (10.1080/14763141.2019.1690569) ·
Pangan 2021 (10.1115/1.4050820) · Lee 2019 (10.1519/JSC.0000000000001938) · Kristiansen 2019
(10.1016/j.humov.2019.102510) · Madsen 1984 (PMID 6493018) · Mausehund 2023
(10.1519/JSC.0000000000004191) · Noteboom 2024 (10.3389/fphys.2024.1393235) · Pereira 2022
(10.3390/ijerph19159241) · Fuglsang 2017 (10.1519/JSC.0000000000001872) · Cholewa 2019
(PMC6683626) · Keith 2023 (10.70252/CVQH8240) · Lima 2024 (10.1080/02640414.2024.2415233) ·
Nagao 2022 (10.1371/journal.pone.0263224) · Renner 2024 (10.1371/journal.pone.0313919) ·
Meisterl 2026 (10.1519/JSC.0000000000005770): en los mundiales, sumo y convencional levantan lo
mismo en kilos · González-Badillo 2010 (10.1055/s-0030-1248333) · Martínez-Cava 2020
(10.1371/journal.pone.0232465).

Medidas de población: ANSUR II, Ejército de EE. UU. 2012, por Penn State OPEN Design Lab.
