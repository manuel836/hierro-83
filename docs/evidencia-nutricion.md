# Evidencia del plan de alimentación

De dónde sale cada regla de `lib/nutriplan/`. Revisado el 24 dic 2026. «Práctico»
marca lo que ningún estudio fija y es criterio nuestro: la app también lo dice.

**Criterio de inclusión.** Cada referencia se comprobó en PubMed (tipo de
publicación, retractaciones y correcciones) y su DOI en Crossref: ninguna está
retractada. Nivel A: metaanálisis, revisión sistemática o guía o postura oficial.
Nivel B: ensayo aleatorizado. Nivel C: el resto; solo se usa donde no hay nada
mejor y la app lo marca como «evidencia limitada». Tres excepciones: Refalo 2026
no está en PubMed (comprobado en Crossref y citado por la postura de la ISSN de
2026), las ecuaciones de energía son un informe oficial, no un artículo, y Wing
1996 no tiene DOI: se enlaza a PubMed.

La app no es consejo médico: no diagnostica ni prescribe.

## Cuánto gastas

- **Ecuación.** National Academies, *Dietary Reference Intakes for Energy* 2023
  (doi 10.17226/26818): ocho ecuaciones de adultos por sexo y nivel de actividad,
  hechas con agua doblemente marcada. Los coeficientes se tomaron de la tabla que
  publica Health Canada. Cortes de actividad: 1.53, 1.68 y 1.85. Entre el centro de un
  nivel y el del siguiente se interpola: por escalones, media hora más de pesas podía
  sumar 200 kcal de golpe.
- **¿Se pasa de calorías?** La ecuación sola, no: para alguien que trabaja sentado y hace
  pesas cuatro días da casi el promedio medido en gente de su tamaño, según otra ecuación
  hecha con 6,497 mediciones de agua doblemente marcada (Bajunaid et al. 2025,
  doi 10.1038/s43016-024-01089-5, C; su corrección no toca la ecuación). Pero el promedio
  no es cada persona: esa misma ecuación explica 70 % de las diferencias, y sus autores
  avisan que se queda corta en deportistas.
- **Por qué la meta para bajar lleva un margen.** 27 % de lo que la gente reporta comer no
  cuadra con su gasto (Bajunaid 2025) y casi todos registramos de menos (Burrows 2019).
  Simulando 40,000 personas con esas fallas (gasto real ±12 %, 10 % sin anotar, 3 % menos
  gasto a dieta), sin margen 34 de cada 100 no bajaba nada; con 6.5 % del gasto, 16, y las
  que bajaban de más pasaban de 2 a 7. El margen va en la meta, nunca en el gasto: con el
  gasto se descansa, se mantiene y se para. Recorte y margen juntos no pasan de 25 %, 750 kcal
  ni del tope por peso, y con poca grasa, desde los 60 o con una enfermedad, es la mitad. Con
  datos propios deja de usarse.
- **Por qué no las de siempre.** O'Neill et al. 2023 (doi 10.1007/s40279-023-01896-z,
  A; 29 estudios de deportistas): Mifflin, Owen y FAO se desvían de lo medido; la
  más precisa acertó dentro del 10 % en 80 de cada 100 personas. Por eso la app la
  trata como punto de partida y la corrige con datos propios.
- **Cómo se corrige.** Gasto = calorías registradas de promedio − cambio de peso ×
  7,700 kcal por kilo. Los 7,700: Hall 2008 (doi 10.1038/sj.ijo.0803720, C), válido
  sobre todo con grasa de sobra. Hall y Chow 2011 (doi 10.3945/ajcn.111.014399, C):
  hacen falta más de 28 días de pesaje para estimar con un margen menor de 300 kcal;
  con 14 el dato es ruidoso, así que pesa menos en la mezcla.
- **El cardio anotado no suma calorías al día.** Careau et al. 2021
  (doi 10.1016/j.cub.2021.08.016, C): el cuerpo compensa cerca de 28 % de lo gastado con
  actividad, y las máquinas se equivocan. El plan cuenta el cardio del cuestionario; si
  4 semanas de registros ya no se le parecen, la revisión propone actualizar la respuesta.
- **Casi todos registramos de menos.** Burrows et al. 2019
  (doi 10.3389/fendo.2019.00850, A; 59 estudios). Si la persona registra siempre
  igual, el error se cancela: la meta sale en las mismas calorías «registradas».
- **Práctico:** cuánto suman trabajo, pasos y entreno al nivel de actividad; que del menor
  entre trabajo y pasos cuente 35 %, porque los pasos del trabajo ya van en el trabajo; los
  centros de cada nivel; el 6.5 %, que sale de la simulación y no de un ensayo; el
  error de partida de cada estimación; no contar los días con menos del 60 % de la
  meta (parecen incompletos).

- **Grasa corporal medida.** La ecuación no ve el músculo. Se compara la masa magra de la
  persona con la usual para su sexo, estatura y peso (Janmahasatian et al. 2005,
  doi 10.2165/00003088-200544100-00004, C) y cada kilo de diferencia mueve 22 kcal × actividad
  (Cunningham 1980, doi 10.1093/ajcn/33.11.2372, C). Con la grasa usual nada cambia; el tope
  es 20 % del gasto. En 27 deportistas muy musculosos casi todas las ecuaciones se
  quedaron cortas; la de Cunningham fue de las dos que podrían servir (Tinsley et al. 2019,
  doi 10.1139/apnm-2018-0412, C).
- **Medir falla.** Con cinta el error fue de ±3.7 puntos de grasa en hombres y ±4.8 en mujeres
  (Potter et al. 2022, doi 10.3389/fphys.2022.868627, C). Por eso con cinta, báscula o
  plicómetro solo cuenta 70 % de la diferencia, y toda con DEXA; alrededor de cada corte los
  números cambian poco a poco, y una medida que no cabe en su estatura y su peso no cuenta.
  Las fórmulas de la cinta son las de Foulis et al. 2023 (doi 10.3389/fphys.2023.1183836, C).
- **El índice de masa corporal es solo un freno.** En deportistas marca sobrepeso a muchos que
  tienen poca grasa (Ode et al. 2007, doi 10.1249/01.mss.0000247008.19127.3e, C). Debajo de
  18.5 no hay plan para bajar ni recomponer; debajo de 20 no se ofrece bajar y recomponer va
  sin recorte; debajo de 23 no hay ritmo rápido ni se aconseja bajar, aunque tenga grasa.
- **Práctico (grasa corporal):** el 70 %; poca grasa bajo 15 % en hombres y 23 % en mujeres,
  bastante desde 25 y 33 %; con menos de 8 y 16 % no se ofrece bajar (sin decir el sexo, el
  punto medio); que de cada cambio de peso 25 % sea masa magra, la meta que se recomienda,
  y que lo que comía hace meses valga la mitad y la ecuación la otra.

## Bajar de peso

- **Tamaño del déficit.** Murphy y Koehler 2022 (doi 10.1111/sms.14075, A): con
  unas 500 kcal de déficit el músculo deja de crecer aunque se entrene; la fuerza
  aguanta mejor. Tope normal de la app: 500 kcal; rápido: 750 y con aviso.
- **Ritmo.** Garthe et al. 2011 (doi 10.1123/ijsnem.21.2.97, B; 24 deportistas):
  a 0.7 % por semana ganaron masa magra; más rápido, no.
- **Postura de la ISSN 2026** (doi 10.1080/15502783.2026.2740266, A): el reparto de
  carbohidrato y grasa se elige por gusto; ayunar no gana a comer menos cada día;
  proteína y pesas protegen el músculo; un estancamiento se juzga con 4 a 8 semanas.
- **Mínimos.** Guía AHA/ACC/TOS 2013 (doi 10.1161/01.cir.0000437739.71477.ee, A):
  1,200–1,500 kcal en mujeres y 1,500–1,800 en hombres. La app no baja de 1,200 y
  1,500 (1,350 si no se dice el sexo).
- **El gasto baja un poco.** C. Nunes et al. 2022 (doi 10.1017/S0007114521001094, A;
  33 estudios): la adaptación existe, pero es pequeña en los mejores estudios.
- **Descansos de la dieta.** Poon et al. 2025 (doi 10.1093/nutrit/nuad168, A; 12
  ensayos) y Peos et al. 2021 (doi 10.1249/MSS.0000000000002636, B; 61 personas que
  entrenan): no bajan más grasa ni guardan más músculo; reducen el hambre.
- **Comer muy poco.** Consenso del Comité Olímpico Internacional sobre déficit de
  energía, 2023 (doi 10.1136/bjsports-2023-106994, A): afecta hormonas, hueso y
  rendimiento en mujeres y hombres. De ahí los avisos y las señales para consultar.
- **Dormir.** Wang et al. 2018 (doi 10.1093/sleep/zsy027, B): con una hora menos
  entre semana se bajó lo mismo, pero una parte menor fue grasa.
- **Práctico:** 10 %, 17 % y 25 % del gasto como ritmos, y los recortes con poca
  grasa, desde los 60 años o con una enfermedad crónica.

## Subir y recomponer

- **Excedente.** Helms et al. 2023 (doi 10.1186/s40798-023-00651-y, B; solo 17
  terminaron): comer 15 % de más dio sobre todo más grasa que 5 %. Iraki et al. 2019
  (doi 10.3390/sports7070154, C): 10–20 % y 0.25–0.5 % del peso por semana, menos en
  avanzados.
- **Las dos cosas a la vez.** Naddafha et al. 2026 (doi 10.1080/15502783.2026.2743880,
  C): posible, sobre todo al empezar o con grasa de sobra; lento en entrenados.

## Proteína

- **Cuánta, sin bajar de peso.** Morton et al. 2018 (doi 10.1136/bjsports-2017-097608,
  A; 49 estudios): el beneficio se aplana cerca de 1.6 g/kg (intervalo 1.03–2.20).
  E. Nunes et al. 2022 (doi 10.1002/jcsm.12922, A; 74 ensayos): 1.6 g/kg o más antes
  de los 65 años.
- **Cuánta, al bajar.** Refalo et al. 2026 (doi 10.1519/SSC.0000000000000888, A; 29
  estudios): a más proteína, más masa magra conservada; los autores lo llaman
  exploratorio. ISSN 2026: 1.9–3.2 g/kg en personas delgadas que entrenan y 1.2–1.6
  en la población general.
- **Hambre.** Kohanmoo et al. 2020 (doi 10.1016/j.physbeh.2020.113123, A): la
  proteína la reduce a corto plazo.
- **Reparto y hora.** ISSN 2026: al menos tres tomas con proteína al comer menos.
  Schwingshackl et al. 2020 (doi 10.1093/advances/nmaa056, A): la frecuencia de
  comidas importa poco. Casuso y Goossens 2025 (doi 10.3390/nu17132070, A) y Wirth
  et al. 2020 (doi 10.1093/jn/nxaa049, A): antes o después de entrenar da casi igual.
  Trommelen et al. 2023 (doi 10.1016/j.xcrm.2023.101324, C): 100 g de una vez también
  se aprovechan.
- **Mayores de 65.** PROT-AGE 2013 (doi 10.1016/j.jamda.2013.05.021, A): 1.0–1.2 g/kg
  como mínimo.
- **Vegetal.** Hevia-Larraín et al. 2021 (doi 10.1007/s40279-021-01434-9, C): a
  1.6 g/kg, veganos y omnívoros ganaron lo mismo. Mendes et al. 2026
  (doi 10.1016/j.jand.2026.156365, A): diferencias pequeñas e inciertas. Postura de la
  Academia de Nutrición 2025 (doi 10.1016/j.jand.2025.02.002, A): bien planeada es
  adecuada en adultos.
- **Riñón.** Devries et al. 2018 (doi 10.1093/jn/nxy197, A; 28 ensayos): en sanos no
  empeoró la función. Con enfermedad renal, la guía KDIGO 2024
  (doi 10.1016/j.kint.2023.10.018, A) ronda 0.8 g/kg: la app no arma el plan.
- **Práctico:** el peso de referencia con un índice de masa corporal mayor de 30.

## Carbohidrato, grasa y calidad

- **Músculo y fuerza.** Henselmans et al. 2026 (doi 10.1007/s40279-025-02341-z, A; 11
  ensayos, certeza baja) y 2022 (doi 10.3390/nu14040856, A; 49 estudios): más
  carbohidrato no dio más músculo ni, con hasta 10 series por músculo, más fuerza.
- **Antes de entrenar.** King et al. 2022 (doi 10.1007/s40279-022-01716-w, A): ayuda
  a hacer más trabajo en sesiones de más de 45 minutos o tras 8 horas de ayuno.
- **Fibra.** Reynolds et al. 2019 (doi 10.1016/S0140-6736(18)31809-9, A): 25–29 g al
  día. Aune et al. 2017 (doi 10.1093/ije/dyw319, A): fruta y verdura, beneficio hasta
  unos 800 g al día.
- **Ultraprocesados.** Hall et al. 2019 (doi 10.1016/j.cmet.2019.05.008, B; 20
  personas): unas 500 kcal más al día sin notarlo.
- **Saciedad.** Klos et al. 2023 (doi 10.1007/s00394-022-03054-z, A): comida con menos
  calorías por gramo, menos calorías totales. Li et al. 2014 (doi 10.1002/oby.20782,
  A): las leguminosas llenan 31 % más.
- **Bebidas azucaradas.** Nguyen et al. 2023 (doi 10.1016/j.ajcnut.2022.11.008, A):
  añadirlas sube el peso; quitarlas lo baja.
- **Alcohol.** Parr et al. 2014 (doi 10.1371/journal.pone.0088384, B; 8 personas):
  frena la formación de músculo tras entrenar.

## Formas de comer que se pueden elegir

Todas respetan las mismas calorías, proteína y límites. Ge et al. 2020
(doi 10.1136/bmj.m696, A; 121 ensayos): entre dietas con nombre, las diferencias de
peso son pequeñas y al año casi desaparecen. Se elige la que se pueda sostener.

- **Flexible** (recomendada): Conlin et al. 2021 (doi 10.1186/s12970-021-00452-2, B):
  bajó lo mismo que un menú rígido en personas que entrenan pesas.
- **Menú fijo**: Wing et al. 1996 (PMID 8788323, B; 163 mujeres): 12 kg contra 8 kg en
  seis meses al añadir menús y listas de compra.
- **Mexicana de siempre**: Santiago-Torres et al. 2016 (doi 10.3945/ajcn.115.119016,
  B; 53 mujeres): insulina 14 % menor que con la dieta de Estados Unidos.
- **Mediterránea**: Sebastian et al. 2024 (doi 10.1016/j.cpcardiol.2024.102509, A; 4
  ensayos): menos infartos y derrames; sin cambio claro en mortalidad total.
- **DASH**: Filippou et al. 2020 (doi 10.1093/advances/nmaa041, A): −3.2 / −2.5 mm Hg.
  Sal: Huang et al. 2020 (doi 10.1136/bmj.m315, A).
- **Alta y baja en carbohidrato**: ver Henselmans, King, Ge e ISSN 2026.
- **Horario de 8 a 10 horas**: Ali et al. 2026 (doi 10.1016/j.nutres.2026.01.001, A):
  cerca de 1 kg menos de grasa que comer como siempre. Verdi et al. 2026
  (doi 10.1590/0001-3765202620240672, A): no supera a un horario normal.
- **Cetogénica**: Koerich et al. 2023 (doi 10.1080/10408398.2022.2090894, A): baja
  peso, tiende a costar masa magra y no mejora la fuerza. Se ofrece al final y con
  aviso.

## Registrar y pesarse

- L. Burke et al. 2011 (doi 10.1016/j.jada.2010.10.008, A): quien registra más, baja
  más. Madigan et al. 2015 (doi 10.1186/s12966-015-0267-4, A): pesarse ayuda dentro de
  un programa, no por sí solo. Benn et al. 2016 (doi 10.1080/17437199.2016.1138871, A):
  en general no afecta el ánimo.
- Roth et al. 2024 (doi 10.1016/j.appet.2024.107610, A) y Moody et al. 2025
  (doi 10.1002/erv.70006, A): registrar se asocia con problemas con la comida en
  estudios transversales, pero los experimentos no muestran que los cause. Por eso la
  app pregunta antes y ofrece un modo sin números.
- **Con una foto.** Shonkoff et al. 2023 (doi 10.1080/07853890.2023.2273497, A; 52
  estudios): los programas que calculan una comida por su foto fallan de 0.1 a 38 % en
  calorías, parecido a una persona. O'Hara et al. 2025 (doi 10.3390/nu17040607, C; 114
  fotos): un modelo de lenguaje reconoció bien 93 % de los alimentos, pero calculó de
  menos los platos medianos y grandes. Yan et al. 2025 (doi 10.1038/s43856-025-01159-0,
  C): sacar los nutrientes de una base de alimentos, y no del modelo, bajó el error 63 %.
  Por eso la foto solo reconoce y pesa; la app hace la cuenta, dice el margen y deja
  corregir. En 40 platos pesados, la mitad falló menos de 19 % en calorías.
- **Lo que se olvida al anotar.** Whitton et al. 2022 (doi 10.1093/advances/nmac085, A;
  29 estudios): al contar lo que se comió se omiten sobre todo verduras (de 2 a 85 % de
  las veces) y aderezos (de 1 a 80 %).
- **Porciones con la mano.** Gibson et al. 2016 (doi 10.1017/jns.2016.22, C):
  aproximado. Las equivalencias (palma, puño, pulgar) son prácticas.

## Comer fuera y acomodar el día

- **El cuerpo no lo compensa solo.** Deighton et al. 2019 (doi 10.1017/S0007114519000205, B; 12
  hombres jóvenes): tras un día con 50 % más de energía, al siguiente tuvieron el mismo apetito
  y comieron lo mismo.
- **Cuenta el promedio.** Rosenbaum et al. 2016 (doi 10.1111/cob.12142, C; 283 personas en un
  programa de 12 meses): variar menos de un día a otro se asoció con bajar más, pero no lo
  predijo una vez considerado cuánto comían en promedio.
- **Con flexibilidad.** Westenhoefer et al. 2013 (doi 10.1016/j.eatbeh.2012.10.015, C; 106
  mujeres): el control flexible se asoció con bajar más y mantenerlo mejor; el rígido, con bajar
  menos.
- **Fuera se come más de lo que parece.** Roberts et al. 2018 (doi 10.1136/bmj.k4864, C; 223
  platos de 111 restaurantes en cinco países): 94 % de los de servicio completo y 72 % de los de
  comida rápida tenían 600 kcal o más. Block et al. 2013 (doi 10.1136/bmj.f2907, C): los adultos
  calcularon 175 kcal menos de las 836 que llevaba su comida, y más cuanto más grande era.
- **Práctico:** si una comida fue otra cosa, las que faltan ese día se sirven entre dos tercios y
  una vez y media de lo que llevaban, sin que la proteína del día quede debajo de 86 % de su meta
  si ya la alcanzaba. Lo que no quepa no se pasa a mañana. Con el plan con calma por salud no
  cambia nada. La app solo pregunta qué se comió; nunca propone saltarse una comida.

## Suplementos

- **Creatina**: Desai et al. 2024 (doi 10.1519/JSC.0000000000004862, A): 1.1 kg más de
  masa magra (parte es agua). R. Burke et al. 2023 (doi 10.3390/nu15092116, A): efecto
  pequeño medido con imagen. Dosis: ISSN 2017 (doi 10.1186/s12970-017-0173-z, A).
  Riñón: Tsiaras et al. 2026 (doi 10.1053/j.jrn.2026.04.010, A): sube la creatinina en
  sangre sin cambiar la función; faltan ensayos de más de un año.
- **Cafeína**: Grgic et al. 2020 (doi 10.1136/bjsports-2018-100278, A) y Grgic 2022
  (doi 10.1016/j.nut.2022.111604, A): sirve desde 1–2 mg/kg. Tope de 400 mg al día:
  Wikoff et al. 2017 (doi 10.1016/j.fct.2017.04.002, A). Gardiner et al. 2023
  (doi 10.1016/j.smrv.2023.101764, A): un café, unas 9 horas antes de dormir.
- **B12 en veganos**: Niklewicz et al. 2024 (doi 10.1111/nbu.12712, A).
- **Lo demás**: consenso del COI 2018 (doi 10.1136/bjsports-2018-099027, A): muy pocos
  sirven y algunos vienen contaminados con sustancias prohibidas.

## Categoría de peso en powerlifting

Renner et al. 2025 (doi 10.1080/15502783.2025.2591783, C): llegar a menos del 3 % de la
categoría con un déficit largo; los cortes son para personas con experiencia, con
supervisión y nunca en menores. Matras et al. 2025 (doi 10.1080/15502783.2025.2550309,
B; 26 hombres): un corte del 5 % con dos horas de recuperación no bajó la fuerza. La
app solo calcula si el ritmo alcanza y **no da cortes de agua**.

## Seguridad

- La app no arma el plan con menos de 18 años (Academia Americana de Pediatría 2016,
  doi 10.1542/peds.2016-1649, A: hábitos, no peso), embarazo o lactancia (tienen
  ecuaciones propias), enfermedad renal, trastorno de la alimentación, cirugía para
  bajar de peso o tres meses sin regla.
- Pide visto bueno médico, va más despacio y no ofrece ayunos ni cetogénica con
  diabetes, medicinas para bajar de peso (Mozaffarian et al. 2025,
  doi 10.1016/j.ajcnut.2025.04.023, A) u otra enfermedad crónica.
- **Relación con la comida.** De 105 personas con un trastorno de la alimentación, cerca de 75 %
  usaba una app para contar calorías y 73 % de ellas sentía que contribuía a su problema
  (Levinson et al. 2017, doi 10.1016/j.eatbeh.2017.08.003, C). Con mucha angustia al contar, no
  hay plan. Con culpa a veces, cinco preguntas (SCOFF) en la versión usada con jóvenes mexicanos
  (Sánchez-Armass et al. 2012, doi 10.1590/s0036-36342012000400007, C): con 2 o más «sí» tampoco.
  Contra una entrevista clínica, ese corte detectó a 78 % de los casos y descartó bien a 84 % de
  los demás, en universitarios (Sánchez-Armass et al. 2017, doi 10.1007/s40519-016-0259-7, C):
  no diagnostica, y salir bien no descarta el problema.
- **Más de 10 horas de cardio a la semana.** No hay plan para bajar y recomponer va sin recorte,
  por el riesgo de comer menos de lo que el cuerpo necesita (Comité Olímpico Internacional 2023,
  doi 10.1136/bjsports-2023-106994, A). Las 10 horas, y las 5 para no ir rápido, son criterio
  prudente, no de un ensayo.
- **Alergia grave.** El plan va sin menú, lista del súper ni cocina: la app no puede saber si un
  producto trae trazas. Criterio prudente.
- Las respuestas de salud no se guardan: solo su efecto (ritmo tranquilo, poca sal, sin menú).
  Las señales de la revisión tampoco: se usan para calcular y se descartan.
- El mínimo de calorías vale para todos los días y todos los objetivos, aunque el gasto
  medido o el que diga la persona sea menor: casi siempre es un registro incompleto.
- En la revisión, mareos, atracones, angustia, falta de regla o bajo peso piden consultar
  y proponen comer lo que se gasta. Sin regla o en bajo peso, que al inicio impiden el
  plan, el cambio se aplica en cuanto se contesta. Para volver a bajar hay que rehacer el plan y pasar
  otra vez por las preguntas de salud.

## Dormir y tomar agua

- **Dormir poco a dieta.** Nedeltcheva et al. 2010
  (doi 10.7326/0003-4819-153-7-201010050-00006, B; 10 personas): con 5.5 h en cama en vez de
  8.5 perdieron 55 % menos grasa y 60 % más masa magra. Por eso, si durmió mal y se nota,
  comer menos espera una semana. Con 4 noches anotadas o más de las últimas 7 ya no se le
  pregunta: menos de 6 h de promedio es mal, de 6 a 7 regular y 7 o más bien.
- **Más hambre.** Zhu et al. 2019 (doi 10.1016/j.smrv.2019.02.002, A; 41 ensayos): con poco
  sueño se comen unas 250 kcal más al día. Se avisa; no se suman ni se quitan calorías.
- **Agua y peso.** Chen et al. 2024 (doi 10.3390/nu16070963, A; 8 ensayos): tomar más
  agua no cambió el peso (−0.33 kg, IC −1.75 a 1.08). Por eso el agua nunca mueve calorías.
- **Agua antes de comer.** Dennis et al. 2010 (doi 10.1038/oby.2009.235, B; 48 personas
  mayores de 55, a dieta): medio litro antes de cada comida ayudó a bajar. La app solo lo
  propone, como opcional, a quien baja de peso, trae mucha hambre y toma menos del 70 % de su
  meta; nunca a quien no debe recortar ni con señales de riesgo.
- **Entrenar deshidratado.** Savoie et al. 2015 (doi 10.1007/s40279-015-0349-0, A): baja la
  fuerza 5.5 % y la resistencia 8.3 %. Los vasos anotados no dicen si alguien lo está: el
  agua no mueve pesos; si ese día entrena y lleva menos de la mitad, se le recuerda tomar.
- **Cuánta agua.** Yamada et al. 2022 (doi 10.1126/science.abm8668, A; 5,604 personas, con
  isótopos): el agua que usa el cuerpo depende del peso, sexo, edad, actividad, temperatura,
  humedad y altitud; explica 47 % de las diferencias. La meta es lo que se bebe: cerca de 85 %
  entra por comida y bebida, y de eso se quita 20, 30 o 40 % según cuánta fruta, verdura y
  caldo come. Es un punto de partida: mandan la sed y el color de la orina. Si no ha dado
  ningún dato, 35 ml por kilo (práctico).
- **Lo que suda al entrenar.** Barnes et al. 2019 (doi 10.1080/02640414.2019.1633159, A; 1,303
  atletas): en deportes de equipo se suda de 0.8 a 0.95 L por hora. En pesas se usan 0.3, 0.5
  o 0.9 L por hora según lo que diga (práctico), con tope de 1.5 L, solo el día que entrena.
- **Pesarse antes y después.** ACSM 2007 (doi 10.1249/mss.0b013e31802ca597, A): es la forma de
  saber cuánto suda cada quien; con esos datos manda su sudor real. No conviene tomar más de lo
  que se suda: puede bajar el sodio de la sangre.
- **El café cuenta.** Killer et al. 2014 (doi 10.1371/journal.pone.0084154, B): con consumo
  moderado no deshidrata, así que cuenta todo lo que bebe.
- **Líquidos limitados.** Si su médico cuida sus líquidos, o tiene enfermedad de riñón, corazón
  o hígado, embarazo, lactancia, o toma diuréticos o litio, la app no calcula: usa la cantidad
  que le dieron o se queda sin meta (práctico).

## Alimentos

USDA FoodData Central (dominio público), por script. Los platillos preparados (tacos,
chilaquiles, pozole…) vienen de su encuesta FNDDS: son recetas típicas, no la de cada
cocina. Lo que se sirve cuando la persona no dice cuánto es el «Quantity not specified» de
esa encuesta. En los menús, las medidas caseras son de USDA salvo donde no las trae. «Soya texturizada» usa los valores de la harina
de soya desgrasada, de la que está hecha.

## Práctico (sin estudio que lo fije)

Reparto por comidas según el hambre y la hora de entreno, cambio de hasta 200 kcal por
revisión, cuándo proponer un descanso (12 semanas) y los consejos para fines de semana,
comer fuera y gastar menos. En el menú: rotar platillos, hasta 1.1 mg de sodio por kcal
(2,100 mg al día con poca sal, sin contar la que se agrega al cocinar), fibra cerca de
18 g por cada 1,000 kcal, y hasta 3 cucharaditas de aceite por comida.
