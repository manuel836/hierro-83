# Análisis de técnica por video — notas de investigación

Fecha: 24 dic 2026. Aún no es un diseño: es lo comprobado en PubMed antes de proponerlo.

## Lo que pidió la persona

Subir un video de los movimientos principales y recibir el mismo video con
estadísticas: trazo del movimiento, repeticiones, si se completó el recorrido y
sugerencias de técnica adaptadas al largo de las extremidades, con investigación
previa.

## Qué se puede medir bien con un teléfono

- **La barra: sí.** Nagao 2022 (doi 10.1371/journal.pone.0263224): seguir el extremo de
  la barra en video de lado coincide casi por completo con captura de movimiento
  profesional (ICC 0.971 a 0.999). Renner 2024 (doi 10.1371/journal.pone.0313919), en
  powerlifters con sentadilla, banca y peso muerto: una app de teléfono midió la
  velocidad tan bien como un aparato de cable; otras dos perdieron 52 y 175 de 589
  repeticiones. Depende de cómo se haga.
- **Los ángulos del cuerpo: aproximados.** Lima 2024 (doi 10.1080/02640414.2024.2415233),
  con dos iPhone: error medio de 7° en sentadilla (2.9° a 13.6°). Ota 2020 (doi
  10.1016/j.gaitpost.2020.05.027), con una cámara: bien en tronco, rodilla y tobillo;
  regular en cadera, que es justo la que decide la profundidad.
- **Estimar el 1RM con la velocidad: con cautela.** Greig 2023 (doi
  10.1007/s40279-023-01854-9, metaanálisis). Falta leer su error antes de usarlo.

## Qué dice la evidencia de las proporciones

Es más débil de lo que suele decirse. Nada de esto alcanza para ordenar una técnica.

- **Sentadilla.** Fuglsang 2017 (doi 10.1519/JSC.0000000000001872; 11 hombres): más
  movilidad de tobillo, tronco más erguido. La relación con el largo de muslo, pierna y
  torso no fue significativa.
- **Peso muerto.** Cholewa 2019 (PMC6683626; 47 personas sin experiencia): sin diferencia
  media entre sumo y convencional; con torso largo, ligera ventaja del sumo (r = 0.30).
  Keith 2023 (doi 10.70252/CVQH8240; 11 hombres): brazo, torso y pierna no predijeron la
  mecánica.
- **Banca.** Noteboom 2024 (doi 10.3389/fphys.2024.1393235; 10 atletas): agarre menor de
  1.5 veces el ancho de hombros y escápulas juntas bajan la carga del hombro. Aquí la
  medida del cuerpo sí cambia el consejo, porque el agarre se expresa en anchos de hombro.
- **Powerlifters.** Ferland 2020 (doi 10.70252/WKTF5547; 59 hombres): más alcance de
  brazos, mejor peso muerto; describe, no indica técnica.

## Consecuencias para el diseño

1. El centro es la barra: repeticiones, recorrido en centímetros, velocidad, punto donde
   se frena y desvío. Se calibra con el diámetro del disco (45 cm).
2. La profundidad se marca como «clara», «justa» o «no se ve», nunca como fallo de juez.
3. Las proporciones explican («con tu torso es normal inclinarte más»), no mandan. Se
   sugiere comparar contra uno mismo entre semanas y series.
4. La movilidad de tobillo se pregunta o se mide: tiene mejor respaldo que el fémur.
5. Todo dentro del teléfono: el video no sale sin permiso.

## Por comprobar

- Si la detección de pose y el seguimiento de la barra corren con soltura en un iPhone
  real. Lo publicado es favorable: Safari trae los códecs de video que hacen falta para
  leer cuadro por cuadro y exportar (completos desde iOS 26; la parte de video, desde
  16.4, según caniuse.com/webcodecs).
- MediaPipe Pose funciona en Safari, pero su modo con tarjeta gráfica ha fallado en
  iPhone (WebKit 321693, mediapipe 6142): conviene probar primero el modo CPU. Como el
  video ya está grabado, no hace falta tiempo real.
- No hay un seguidor de barra abierto hecho para el navegador; los que existen son de
  Python. Habrá que escribirlo (coincidencia de plantilla más flujo óptico).
- Error real con videos propios antes de mostrar cualquier cifra.
- Más estudios: recorrido y profundidad, ancho de postura, codos y agarre, y velocidad
  de la última repetición como medida de esfuerzo.
