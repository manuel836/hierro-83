# DECISIONS.md — Hierro 83

Decisiones y aprendizajes del proyecto. Las decisiones de Manuel
mandan sobre cualquier criterio técnico; las técnicas se registran
aquí para no reabrirlas sin motivo.

## Decisiones de Manuel (14 dic 2026)

- **Slice Completo: entreno + nutrición + coaching.** Coaching
  multi-cliente (F07) pasa de v2 a v1. Marketplace, Roscoe IA y
  Apple Watch/HealthKit quedan fuera de v1.
- **PWA web instalable, uso personal.** Sin pagos en v1.
- **Marca propia Hierro 83**, lema "El disco no miente". Nada de
  marca, textos, fotos, código ni base de alimentos de Tracked
  (clean-room: solo funcionalidad y flujo).
- **Programas periodizados F04 en v1.5, no en v1.** Decisión
  explícita del 14 dic 2026. T13 fue puerta, no build.
- **Sin función de próximo mantenimiento / alertas** — no aplica
  aquí; principio heredado de la PWA FERTINAL: no inventar funciones
  que el usuario no pidió.

## Decisiones técnicas (T0–T14)

- **Offline-first con Dexie + cola de sync por `client_id`.**
  IndexedDB local primero; el servidor nunca duplica un mismo
  `client_id`; un conflicto con valor vacío nunca sobrescribe.
- **Identidad de sesión por plantilla** (T3): la sesión solo
  registra ejercicios de su plantilla (hueco conocido: añadir
  fuera de ella queda para v1.5).
- **Banca siempre "estimado, sin pausa controlada"** (T4): el 1RM
  de banca de Manuel es sin pausa controlada, así que nunca se
  presenta como 1RM de competencia.
- **Día sin registro = vacío, no cero** (T6): un día sin comidas no
  es un día de 0 kcal.
- **Media móvil de 7 días excluye días sin pesaje** (T7); la
  creatina (5 g/día) es hábito local con aviso de +0.5–2 kg de agua.
- **Auto-coaching implícito (tensión b, T10): NO se relaja el
  schema.** `coach_is_not_client` impide que Manuel sea su propio
  coach en BD; el auto-coaching es su propio perfil y el panel
  lista solo a otros clientes. No existe flujo que cree
  auto-vínculos, así que relajar el check no aporta nada en v1.
- **`sets.is_pr` es la verdad de la fila (T14, fix c).** El badge
  de SetRow lee `is_pr`; `recomputePrs` lo sincroniza en cada
  recompute (ganador por rango → true, resto y calentamiento →
  false). No se deja el badge en manos de la UI.
- **Revisiones anonimizadas se conservan sin autor (T14, fix a).**
  `session_reviews.coach_id` nullable + `on delete set null`;
  `deleteMe` pone `coach_id: null`. Borrar el perfil del coach ya
  no borra por cascada el historial del cliente.
- **Una sola fuente de validación de series (T14, fix d).**
  `lib/validation/session.ts` (T0, permitía peso 0) borrado; la
  autoridad es `lib/validation/set.ts` (T3).
- **Cabeceras de seguridad solo en producción (T14, fix S7).**
  Una CSP sin `'unsafe-eval'` rompe el runtime dev de Next/React
  (eval para source maps/HMR) y tumbó los 4 specs E2E; en prod la
  CSP aplica íntegra. `'unsafe-inline'` en script/style es deuda
  documentada (Next inyecta inline; el registro del SW en
  `app/layout.tsx` es un literal estático sin interpolación).
- **Paridad honesta sobre paridad fingida (T14, S1).** El test
  literal del plan falló en RED como debía; se sustituyó por un
  test de estado documentado que fija la paridad real (58.4%) y
  la lista exacta de musts en `no`/`partial`. Un test en verde
  que miente es peor que uno en rojo que dice la verdad.

## Cambio a Neon (23 dic 2026)

- **Neon en lugar de Supabase** (decisión de Manuel: su cuenta de
  Supabase queda reservada para otro proyecto). Neon tiene plan gratuito
  sin pausa por inactividad y las tres piezas: acceso, datos y archivos.
- **Las consultas y RLS no cambian.** El Data API habla el protocolo de
  PostgREST y ofrece `auth.uid()`, así que los stores siguen igual. Por
  eso queda `@supabase/postgrest-js`: es solo el cliente de ese protocolo
  y no se conecta a Supabase.
- **Código por correo en lugar de enlace.** El enlace abre el navegador,
  que en el teléfono no comparte la sesión con la app instalada.
- **Acceso sin el SDK de Neon** (`lib/auth/session.ts`): está en beta y
  exige Next 16. La app llama a la misma API HTTP.
- **El vínculo de coaching lo crea el cliente**, no el coach: antes
  cualquier cuenta podía nombrarse coach de otra y leer sus datos.
- **Cada cuenta recibe una copia de las plantillas y objetivos semilla**;
  el peso semilla no se copia, porque es un dato personal.

## Biblioteca, programas y nutrición (24 dic 2026)

- **RepDB para los ejercicios**: es ilustrada, en español y permite usarla
  dentro de una app con crédito visible, pero no republicarla. Los datos se
  cargan con un script y no se suben a este repositorio público.
- **USDA para los alimentos comunes** (dominio público): los valores se
  copian por script desde su archivo; ninguno se escribe a mano.
- **Open Food Facts es una propuesta**, no un dato: la persona revisa los
  valores con la etiqueta antes de guardar.
- **La sesión guarda su propia lista de ejercicios** (`session_exercises`),
  copiada al empezar: cambiar la rutina no altera lo ya entrenado.
- **El récord refleja las series de hoy**: al corregir, borrar o descartar
  puede bajar. Antes solo subía y quedaban récords sin serie.
- **Al cambiar un ejercicio del programa se borran sus pesos previstos**:
  eran del anterior y podían ser peligrosos en el nuevo.
- **0 kg solo vale en ejercicios sin carga** (dominadas, planchas); con
  barra, mancuernas o máquina se trata como un descuido.
- **Los máximos de un programa solo cambian cuando la persona confirma.**

## Rutinas personalizadas y rediseño (24 dic 2026)

- **La app propone y la persona decide**: ninguna carga, serie o ejercicio
  cambia sin aceptarlo, y nunca en días ya entrenados.
- **Reglas fijas con su fuente, sin IA**: el mismo cuestionario da la misma
  rutina y cada razón se puede comprobar. Lo que ningún estudio fija se
  marca como criterio práctico.
- **La descarga no se programa siempre**: se propone cuando hay señales de
  fatiga. Dos ensayos no encontraron ventaja en hacerla por sistema.
- **Solo sube la carga quien cumplió** peso, repeticiones y series en dos
  sesiones posteriores al último ajuste.
- **Las molestias viven en tablas propias** (`session_feedback`,
  `program_reviews`) que solo lee su dueño: el coach sí puede leer las
  sesiones. Las respuestas de seguridad del cuestionario no se guardan.
- **Crear, revisar y cambiar un programa son funciones SQL**: se aplica todo
  o nada, y un cambio hecho sobre datos viejos se rechaza.
- **Hoy es la pantalla de inicio**: responde «qué me toca» sin navegar. Desde el 1 ene 2027 va en este orden: el entreno,
  lo que espera respuesta, la comida, el sueño y el agua, la semana con el cardio, y las metas con el peso. Lo de varias
  veces al día va arriba; quitar agua, su meta y sus notas están en `/hoy/agua`. Si la app espera una respuesta de salud o el
  médico dio la cantidad, eso sí se dice en la tarjeta; y «toma medio litro» nunca va sin «si tu médico te limitó los líquidos».

## Plan de alimentación a la medida (24 dic 2026)

- **El mismo trato que las rutinas**: reglas fijas con su fuente, la app
  propone y la persona decide. Evidencia en `docs/evidencia-nutricion.md`.
- **Quien no debe usarlo no recibe plan**: trastorno de la alimentación,
  embarazo o lactancia, enfermedad del riñón, cirugía para bajar de peso,
  tres meses sin regla, menos de 18 años o bajo peso al querer bajar. La
  condición marcada nunca se guarda; solo queda si hay que ir con cuidado
  o con poca sal.
- **Una señal de alarma termina el recorte**: la revisión propone comer lo
  que se gasta y, sin regla o en bajo peso, lo aplica al contestar. Volver a
  bajar exige rehacer el plan y sus preguntas de salud.
- **El mínimo de calorías no se salta** ni con un gasto medido muy bajo.
- **Decidir una revisión exige haber visto esas cifras** (`lib/reviews.ts`):
  con dos pantallas abiertas se aceptaba en una lo que otra ya cambió.
- **Al salir o entrar con otra cuenta, el teléfono olvida** borradores y
  cambios del menú (`lib/device.ts`); solo se queda el tema.
- **Tres formas de llevarlo**: todo, solo proteína o sin números. En la
  última, ninguna pantalla muestra calorías ni pide báscula.
- **El gasto se corrige con datos propios**: la ecuación es el punto de
  partida; desde la segunda semana pesan el peso y lo registrado, con
  cambios de hasta 200 kcal que salen del carbohidrato (en cetogénica, de
  la grasa) y sin bajar del mínimo.
- **El menú se calcula en el teléfono y es determinista**: el mismo día da
  el mismo menú, y quitar un alimento no baraja el resto.
- **Las cantidades caseras se revisaron contra USDA**: una fracción de taza
  se había leído como taza entera («1/3 taza» de proteína en polvo valía
  97 g en vez de 32 g). Una prueba vigila que no vuelva a pasar.

## Lista del súper y canasta semanal (24 dic 2026)

- **Precios de PROFECO y los que anota la persona.** Son datos abiertos, con
  crédito visible. No se recorren los sitios de las tiendas: piden a los robots
  no usar su buscador. Sam's no publica; entra con precios anotados.
- **Fuera de sus 38 ciudades se estima** con Ciudad de México y Morelia, y la
  pantalla lo dice. La misma cadena cobra casi igual entre ciudades (mediana 1.00
  en 68 productos frescos; ocho de cada diez entre 0.89 y 1.13).
- **«Mercado» es mercado público, no Central de Abasto**: por lo mismo, la central
  cobra 21 % menos, y mezclarlas pintaba el mercado mejor de lo que es. Contra el
  súper, el mercado público sale 21 a 27 % más barato en verdura, 10 a 16 % en
  fruta y 23 a 42 % más caro en carne (precios del 22 dic 2026).
- **El ahorro anunciado se puede comprobar**: solo cuenta lo que tiene precio en las
  dos opciones. Otra parada entra si además ahorra lo pedido por lo que sí se va a
  usar: una bolsa de chía que dura cinco semanas no es gasto de esta.
- **Los precios guardados salen al instante** y los de hoy se piden por detrás: PROFECO
  admite 60 consultas por minuto y a veces no contesta. Si solo cambian montos entran
  solos; si un producto cambiaría de tienda, la app avisa y la persona decide cuándo,
  para que nada se mueva bajo el dedo. Lo incompleto se junta tienda por tienda y un
  estimado no reemplaza un precio de su ciudad.
- **La memoria compartida lleva el periodo en su clave**: al caducar, `unstable_cache`
  contesta una vez más con lo viejo, y quien compra cada viernes vería siempre los
  precios del viernes anterior.
- **Lo marcado dura una compra (seis días)**, no un día: la despensa se revisa el
  viernes y se compra el sábado.
- **La tienda base cubre casi toda la lista.** El mercado es barato, pero ahí no
  está ni la leche ni la avena: entra como segunda parada.
- **Calidad-precio**: se descartan imitaciones, atún con soya, aceite en aerosol y
  cortes que no son; entre sucursales cuenta el precio de en medio.
- **El menú se piensa para una compra por semana.** Con un sorteo distinto cada día
  pedía 56 productos y siete carnes para una persona, y el presupuesto ajustado no
  ahorraba. Ahora dos, tres o cinco días tipo (según el presupuesto) se alternan,
  cada semana se estrena uno y los productos salen de una canasta corta: unos 33,
  o 28 con presupuesto ajustado. Si un día no cuadra así, se arma con todo.
- **El costo de cada alimento sale de precios reales**: 30 g de proteína cuestan 10
  pesos en huevo o sardina, 14 a 17 en tilapia, atún o cerdo, 22 en pollo y 33 a 35
  en res.
- **Atún una vez al día y solo en uno de los días tipo**, por el mercurio, salvo que las
  alergias no dejen otro platillo.
- **Ninguna página escribe la fecha al compilar** (`components/useToday.ts`): se compila
  un día y se abre otro, y React rehacía la pantalla.

## Ayuda con IA (24 dic 2026)

- **La IA entiende; la app decide.** El modelo dice «3, huevo, pieza»; los gramos, las
  calorías, los precios y el plan salen de los catálogos y motores de siempre. Así un error
  suyo se ve en la pantalla de revisión en vez de esconderse en una cifra.
- **Contesta Google y, si falla, Cloudflare** (26 dic 2026). Con las mismas pruebas Google acierta
  igual o más y es más rápido, y lo paga el crédito de la suscripción de la persona. Se usa con
  facturación: el plan gratuito de Google usa los datos. Cloudflare gratis no guarda nada y al
  agotarse da error en vez de cobrar.
- **Si cambia a quién se manda, o qué, se pide permiso otra vez.** Quien aceptó Cloudflare no aceptó Google,
  y quien aceptó mandar tickets no aceptó mandar fotos de su mesa.
- **Del video de técnica, la IA solo ve imágenes sueltas y si se le pide** (31 dic 2026). Las medidas siguen
  saliendo del teléfono. Solo se afirma lo que se comprobó que nota (terminar extendido, en sentadilla y peso
  muerto); en banca no se ofrece porque no lo notaba.
- **La IA no se ofrece a menores de 18**: lo prohíben las condiciones de Google.
- **De una foto se cree qué es y cuánto pesa, no las calorías** (26 dic 2026): salen de la biblioteca. La
  pantalla dice entre cuánto y cuánto suele andar lo real, porque se midió con platos pesados. No se
  corrige con una fórmula: mejoraba los platos con que se ajustó y empeoraba los nuevos.
- **La IA explica el plan, no lo juzga** (31 dic 2026). Recibe una lista corta de datos del plan, sin nada
  del cuerpo ni de salud, y se quita toda frase con una cantidad que no venga de ahí. Si algo no cuadra lo dice la
  revisión de la semana, que hace las cuentas con su peso y su diario.
- **Si la foto es tu comida del plan lo decide la app, no la IA** (31 dic 2026). Decirle el plan al modelo empeoró los
  gramos de 10 a 22 % en 16 platos; comparando lo que ya vio no se toca la foto y el plan no sale del teléfono. Solo
  pregunta, nunca anota sola.
- **Los precios de internet se enseñan, pero no se guardan** (31 dic 2026). Google deja mostrar lo que encuentra su
  buscador a quien preguntó, tal cual y con sus enlaces; prohíbe que un programa lo saque, lo guarde o haga una
  lista, y las tiendas, que uno lea sus páginas. Solo cuentan los de PROFECO y los que guarda la persona: escritos,
  o leídos por la IA en su foto (ticket, anaquel, folleto o captura de la página de la tienda, no de Google).
- **Una receta cuesta la parte que usa, no el paquete** (31 dic 2026). La tienda y el paquete son los
  que recomienda la lista del súper para la semana; si no, la sal o el aceite harían cara cualquier cena. Lo que nadie publica se
  dice y no se cuenta como gratis.
- **Las fotos del súper las hizo una IA** y la pantalla lo dice. Las reales piden crédito una por una y no
  cubren verdura, carne ni granel.
- **Un modelo para cada cosa, según lo medido** (`npm run eval:ai`): el ligero copia, y el que acierta
  más lee etiquetas, el cuestionario y las dudas. Las opciones del cuestionario son cerradas: el
  modelo no puede contestar otra cosa.
- **Al modelo se le pide copiar, no interpretar.** El ticket se copia renglón por renglón y
  la app saca contenido, kilos y fecha; pedírselo ya interpretado falló casi todo.
- **Las dudas pasan antes por un filtro.** Urgencia, crisis, problema con la comida, dolor,
  salud, fármacos y corte de peso reciben un texto fijo; el modelo que escribe ni las ve.
  Las probabilidades de esos temas se suman, porque un mensaje puede tocar varios, y se
  filtra junto con la pregunta anterior: «¿y cuánta tomo?» sola no dice de qué.
- **Lo que no come o no quiere hacer necesita sus palabras.** El modelo cita con cuáles lo
  dijo y la app las busca en el texto: sin eso, «me molesta la rodilla» quitaba casi todos
  los ejercicios de pierna y «soy vegetariana», también el huevo y la leche.
- **Los litros son litros.** Un litro de aceite pesa 920 g; se anota y se muestra en litros y
  se compara por lo que pesa, igual que los precios publicados.
- **Una cita que no existe se borra**: el modelo pone claves de una lista cerrada de
  estudios, y la app las cambia por enlaces.
- **El tope diario vive en la base**, no en la app: el cupo gratuito es de todos, y una
  cuenta no debe poder gastarlo. El uso se cuenta al empezar, para que muchas peticiones a
  la vez no lo pasen; si la IA falla, ese uso se pierde. Quien borre su perfil o abra otra
  cuenta empieza de cero: el límite que nadie se salta es el saldo prepagado de Google, sin
  recarga automática, y el cupo de Cloudflare, que no cobra.
- **La respuesta se ve conforme se escribe**: con Google empieza en unos 3 segundos y acaba uno
  después; con un pico del servicio, en 10. Con el plan por porciones se espera al final, porque antes no se
  sabe si trae calorías.
- **Permiso y uso van en tablas propias**: el coach lee el perfil, y esto no es asunto suyo.

## Análisis de la barra por video (24 dic 2026)

- **Todo pasa en el teléfono**, en un trabajador con WebCodecs y `mediabunny` (MPL-2.0).
  Ni el video ni las medidas se suben: es gratis, privado y, tras el primer uso, funciona
  sin señal. `ffmpeg` compilado para el
  navegador pesa decenas de MB y no usa el chip de video del teléfono.
- **El disco se marca con un anillo fijo y el video se mueve debajo**, como al recortar una
  foto de perfil: el dedo no tapa lo que se ajusta, y acercado se afina mejor.
- **El anillo se ajusta solo únicamente si el borde se ve claro.** En 81 toques sobre 9 tomas
  reales propuso 46 veces y falló en 3; en las escenas revueltas se calla y queda el tamaño
  normal. Proponer siempre fallaba en la mitad.
- **Un parecido a medias no basta para volver a engancharse.** Al taparse el disco, el
  seguidor se colgaba de un poste del rack o de la orilla e inventaba una repetición corta.
  Ahora el disco debe verse casi completo y confirmarse tres cuadros seguidos; mientras tanto
  esa repetición queda como dudosa: no se juzga ni sirve de referencia.
- **Con más de un segundo sin ver el disco, se detiene y lo dice**; se mide lo que se vio.
- **La repetición termina donde se queda quieto arriba, no en el punto más alto.** Al guardar
  la barra se sube unos centímetros, y eso volvía «cortas» a todas las buenas. Si hay duda,
  decide la altura a la que terminan las demás.
- **Una fallida se dice y no cuenta**: ni para el recorrido ni para la velocidad. Lo que el
  recorte deja a medias queda como dudoso.
- **El movimiento de la cámara se mide en el fondo y se descuenta.** Se siguen hasta 16
  pedazos repartidos por el cuadro, y el fondo es el grupo más grande que se mueve junto sin
  ir con la barra. Elegirlos solo por contraste fallaba con pared lisa: todos caían en la
  persona o en el disco del otro lado, y sentadillas de 60 cm salían de 9. Contra una cámara
  en mano fabricada de 15 cm, el error quedó en 0.3 cm. Sin fondo claro no se descuenta nada.
- **La plantilla del disco se renueva en cuanto cambia parejo**, porque los discos giran; si
  solo cambia un lado, algo lo tapa y no se toca. Un disco igual guardado a un lado no
  engaña: la barra sube y baja en su columna.
- **Si se sale de la app a la mitad, se reintenta una vez, ya de vuelta**, y las medidas que
  se alcanzaron a hacer nunca se pierden.
- **El video de regreso va a 720p**, con 60 cuadros por segundo como mucho (30 si la serie
  pasa de 20 s) para que el teléfono no tarde de más. El sonido se copia sin tocarlo.
- **Si el teléfono no logra armar el video, se enseñan las medidas.** Un codificador trabado
  no avisa: tras 20 s sin avance con la app a la vista, se abandona.
- **Colores y fuentes se leen de la página** y se mandan al trabajador, que no la ve. Así el
  video sigue a `DESIGN.md` sin repetir valores.
- **No calcula el máximo por la velocidad ni juzga la espalda**: porqués en
  `docs/superpowers/specs/2026-12-24-analisis-video-design.md`.

## El cuerpo en el análisis por video (25 dic 2026)

- **RTMPose-s con LiteRT, y no MediaPipe ni ONNX Runtime.** MediaPipe se desvía el doble de
  perfil; ONNX Runtime tiene abierta una fuga de memoria en iOS 26. Mediciones en el diseño.
- **El modelo se sube al repositorio y los programas de LiteRT no**: pesan 22 MB y salen del
  paquete al instalar (`scripts/copy-pose.mjs`). La versión va en la ruta porque el teléfono
  guarda esos archivos para siempre.
- **La postura se compara con la que le toca a ese cuerpo**, calculada del equilibrio sobre el
  medio pie, y no con una ideal. Con menos de 10° de diferencia se dice que es lo normal.
- **Que falte el cuerpo no detiene nada**: sin internet la primera vez, con la cámara de frente o
  tapado, salen las medidas de la barra y una frase con el porqué. Lo que no se ve queda en «—».
- **«Fondo» dice Bien, Justo o Falta**, nunca «nula»: con menos de 5° del paralelo no se afirma
  nada, porque es lo que puede fallar la medida.
- **Lo que cuenta de su cuerpo** (estatura, molestias, medidas con cinta) es opcional y se queda
  en el teléfono (`h83-tecnica-cuerpo`); no se guarda en la base. Lo que deja ver una molestia
  tampoco se escribe en el video, porque se comparte.
- **Un dato que falta calla el consejo, no lo supone**: sin decir cómo jala no se opina del
  arranque, y sin kilos solo se avisa si se pasa con cualquier peso. Con molestia, ningún consejo
  que la cargue más.

## Los análisis guardados y su comparación (25 dic 2026)

- **Se guardan solos y solo números** (`technique_sets`, migración 0011): ni el video, ni la
  estatura, ni las molestias. El coach no los ve.
- **Primero en el teléfono, aparte de la cola de sincronización**: la cola resuelve conflictos entre
  aparatos y aquí no los hay, porque cada video tiene un solo `client_id` y volver a guardarlo
  reemplaza. Bastan una copia de la lista y otra de lo pendiente (`lib/technique/shelf.ts`).
- **El análisis de una serie usa el `client_id` de ella, sin llave foránea**: puede analizarse antes
  de que se sincronice, no hay dos para la misma, y si la serie se borra, las medidas se quedan.
- **Lo que el servidor rechaza se dice**, no se da por guardado. `toLogged` recorta o vacía lo que
  no puede ser, con los mismos límites que valida la API (`LIMITS`): una medida disparatada no tira
  el análisis completo.
- **En peso muerto, «corta» se mide contra la más larga que otra repetición confirme**: el piso y el
  bloqueo fijan el recorrido, así que una sola disparada es error de la medida, y hacía ver cortas a
  todas las demás. En sentadilla y banca sí se puede acortar en todas, y ahí se compara con la mejor.
- **Se compara con otros días, no con otras series del mismo día**: ahí la diferencia es cansancio.
  En banca y peso muerto también debe parecerse el recorrido, para no mezclar sumo con convencional.
- **Un cambio se dice solo si pasa del error de medir** (0.07 m/s, 8° de fondo), siempre contra una
  fecha concreta, y nunca si el peso cambió en el sentido que lo explica.
- **El día sale del archivo y se corrige a mano**: el iPhone a veces pone la fecha en que copió el
  video y no la de la grabación.

## Modo gimnasio (25 dic 2026)

- **El teléfono primero, y un solo camino**: guardar una serie nunca espera a la red. Antes había dos
  caminos por acción, con y sin conexión, y con señal mala cada serie tardaba lo que tardara el
  servidor.
- **Se sube lo que falta, no una lista de pasos.** El servidor iguala el entreno con lo que recibe:
  repetir la petición no duplica, aunque la respuesta se haya perdido.
- **El número del entreno lo pone el teléfono** (`id = client_id`), para que exista antes de llegar.
- **`localStorage` y no IndexedDB** para el entreno en curso: iOS desconecta IndexedDB al bloquear el
  teléfono, justo entre series.
- **Si hay otro entreno abierto en la cuenta, el del teléfono espera y sube al terminarlo.** Nunca se
  pisa ni se tira uno de los dos.
- **Añadir o cambiar ejercicios pide señal**: hace falta la biblioteca.
- **Quedarse sin respuesta es peor que quedarse sin red**: con rayitas de señal y un servidor que no
  contesta, el navegador espera sin fin. Quien se cansa de esperar lo anota (`lib/offline/signal.ts`, y
  `public/sw.js` por su lado) y por 30 s nadie más espera lo mismo.
- **Una versión nueva entra completa o no entra**: el HTML nuevo sin su JavaScript dejaba la app sin abrir
  justo donde no hay señal.
- **Lo terminado aquí se recuerda en el teléfono** aunque ya esté arriba: la copia de Hoy puede ser de
  antes, y volvía a ofrecer el mismo día.
- **El aviso con el teléfono bloqueado sale del servidor.** iOS no deja programar notificaciones a una
  app web, y un audio de fondo detendría la música. La suscripción viaja con cada aviso: no se guarda en
  la base.
- **Con la app a la vista solo suena el tono**: el aviso se cancela 3 s antes, para no avisar dos veces.
- **La clave de los avisos se deriva de un secreto que ya existe** (HKDF de `AWS_SECRET_ACCESS_KEY`). Si
  ese secreto cambia, hay que volver a activar el aviso.

## Metas con fecha (25 dic 2026)

- **Una por levantamiento, y cambiarla empieza de nuevo**: lo que se mide es el compromiso de hoy, no el de antes. Sin
  historial de metas: nadie lo pidió.
- **Se guarda solo la meta; cómo va se calcula cada vez** con las series. Corregir o borrar una serie corrige la meta.
- **«Abajo del camino» solo con una serie casi al límite que lo demuestre.** La primera versión comparaba el estimado de
  las últimas semanas, y llamaba atrasado a quien cumplía su programa al pie de la letra: una serie con reserva dice lo
  menos que da, no lo más. Lo de en medio se llama «por confirmar» y dice cómo saberlo. Tampoco se dice «atrasada»: quien
  acaba de competir y hace volumen está abajo de su pico, y es normal.
- **Marcas y mediciones.** Toda serie es una marca (lo menos que da); una casi al límite además es una medición (lo más).
  Una marca cuenta 4 meses mientras siga entrenando, y se cae si dos mediciones más nuevas dicen menos, o una sola pasadas
  3 semanas. Con reglas más simples, un pico viejo tapaba una caída o un mal día borraba un buen mes. Para decirle que la
  intente, además, la última medición no puede decir que no.
- **«Cumplida» solo si levantó ese peso.** Si solo el estimado llega, se dice que ya puede intentarla.
- **El máximo estimado ahora suma las repeticiones en reserva**, anotadas o pedidas por el programa si las cumplió con ese
  peso o menos. Sin eso, un bloque lejos del fallo parecía perder 10 %. Cambia también Progreso: un solo número en la app.
  Desde el 1 ene 2027 también en la página del ejercicio, los récords, el resumen al terminar y lo que ve el coach: el mismo
  120 × 8 con 2 en reserva daba 149 ahí y 160 en Progreso, y al coach le avisaba «demasiado» por repetirlo. No cambian, a
  propósito, los máximos que se proponen al crear un programa (`getMaxes`): subirían los pesos sin que nadie lo pidiera.
- **El peso muerto sumo cuenta como peso muerto**: antes Progreso lo ignoraba, y con él el total y los puntos DOTS.
- **«De 100 con tu nivel…» sale de quienes volvieron a competir** (OpenPowerlifting), por nivel, semanas y cuánto subieron.
  Fuera de la tabla no se dice nada. Se propone lo que logró 1 de cada 3: las metas difíciles funcionan mejor.
- **Sin peso corporal**: esa meta la lleva el plan de alimentación, con sus cuidados de salud.

## Día de competencia (25 dic 2026)

- **Los números salen de lo que pasó, no de la costumbre**: 494 mil participaciones de OpenPowerlifting. En el
  repositorio solo van porcentajes (`data/intentos.json`), sin nombres. Quien se fue tras tres nulos sí cuenta: al
  dejarlo fuera, fallar el primero parecía menos grave de lo que es.
- **El tercer intento se propone al sentir el segundo**: salió igual de seguido con 98 que con 107 % de la marca
  anterior; quien sube más es porque ese día viene mejor.
- **Tras un nulo siempre se propone repetir**, y se dice cuántos lo sacaron: el reglamento no deja bajar.
- **Todo en el teléfono y sin migración**: en el lugar no suele haber señal. Al terminar se guarda como un entreno
  más, así las marcas se actualizan solas; los nulos van en sus notas porque una serie no puede tener 0 repeticiones.
- **Se guarda con un botón, no solo**: la pantalla también sirve para ensayar en casa.
- **Un paso por pantalla y medio segundo sin aceptar otro toque**: hay un minuto para pedir, con las manos
  temblando. Todo se puede corregir.
- **Las horas no se mueven sin preguntar**: el tercero se anota cuando se puede, y tomarlo como retraso haría llegar
  tarde a la banca. Se pregunta si van así, y corregir el intento regresa las horas.
- **El límite para cambiar la apertura va entre las series, a su hora**: es 3 minutos antes de que empiece el grupo, no
  del propio intento. Ofrecerlo al terminar de calentar era ofrecerlo tarde.
- **Sus intentos no son «la vez anterior»**: son máximos, y la app habría propuesto series de cinco con 94 %.
- **«Ya está en tu historial» solo si ya subió.** Antes de eso dice que quedó en el teléfono; si ni cupo ni subió, el
  resultado sigue en la pantalla para reintentar.

## Respaldo automático (31 dic 2026)

- **Fuera de Neon, en Vercel Blob privado**: en el mismo proyecto, perderlo sería perder los datos y su copia.
- **La copia la hace la app al abrirse**, con la sesión de la persona. Un proceso nocturno pediría una credencial que lee
  los datos de todos, y sin abrir la app no hay nada nuevo que copiar.
- **Recuperar solo agrega lo que falta**, y antes dice cuánto. Volver todo a un día borraría lo hecho después.
- **Sin migración**: cada paso se puede repetir sin duplicar, en vez de una transacción en la base.
- **Borrar la cuenta no depende del almacén**: si falla, los datos se borran igual y se dice que faltan las copias.

## Peso del día (25 dic 2026)

- **Lo normal es seguir el plan.** La evidencia no dice que ajustar a diario dé más fuerza, y en gente fuerte
  hay indicios en contra. Solo se propone un cambio cuando el día sale claramente de lo suyo, y decide la persona.
- **Contra sus propios videos, no contra una tabla**: el máximo calculado por velocidad falla cerca de 10 %.
- **Baja 5 % y sube 2.5 %**: equivocarse subiendo cuesta más. Un solo cambio al día; después, si la siguiente
  sale al revés, solo se ofrece volver.
- **Rápido no es fuerte si se quedó corto, falló o usó toda su reserva**: ahí no se propone subir.
- **Solo cambia lo que se sugiere en lo que falta hoy**, pero el programa cuenta el peso que haga: con menos, en
  5/3/1 el máximo no sube ese ciclo. Se avisa en el resultado del video: subirlo sin haberlo hecho sería peor.
- **La próxima vez ni baja ni sube**: parte del peso más alto que hizo, y pide hacer todas las series con él
  antes de subir. Solo si aceptó dejarlo; adivinarlo por los pesos detenía a quien hace series de respaldo.
- **Se contesta en el resultado del video**, y en el entreno ocupa el renglón de «Sugerido», con el mismo alto
  antes y después: «Guardar serie» no se mueve bajo el dedo.
- **Sin migración**: los videos ya se guardaban, y lo elegido vive en el teléfono lo que dura el entreno.

## Cocina de la semana (25 dic 2026)

- **Sin tabla**: sale del menú que el teléfono ya calcula. Al empezar se guarda una copia: si el menú cambia el
  miércoles, lo que ya está cocido no.
- **La regla más estricta cuando las guías no coinciden**: tres días en el refri; el arroz, solo el mismo día; y lo demás
  congelado. Ya descongelado cuenta igual, desde la noche anterior.
- **El menú de los días ya cocinados no cambia porque ese día entrene**: seguiría pidiendo platillos que no se cocieron.
  La semana suma lo mismo, porque el objetivo normal es el promedio.
- **La papa se cuece a media semana y se agrega al servir**: nunca va en un recipiente congelado.
- **Un recipiente por comida solo si lleva carne o, en comida y cena, dos cosas cocidas**. Uno para cada desayuno de
  frijoles llenaba el refri: eso va junto, sin pasar de un kilo, para que se enfríe rápido.
- **Sin alarmas**: desde la web, el iPhone no las suena con la pantalla apagada. Al marcar cada cosa se dice a qué hora
  sale.
- **«Cocina menos cosas» solo propone**: cambia lo que sale una vez por algo que ya se va a cocer, si el día cuadra.
- **Los tiempos suponen una persona, cuatro hornillas y dos charolas**: se dicen como aproximados.

## Foto a la etiqueta y alimentos propios (25 dic 2026)

- **El modelo copia la tabla; la app la entiende y la comprueba**: kcal contra kJ, la columna de 100 g contra la de la
  porción, y las calorías contra los gramos. Lo que no cuadra se marca, junto a la foto. Nada se guarda sin revisarlo.
- **Acertar o avisar**: si no se sabe de qué columna es un número, o de cuántos gramos, se marca o se pregunta; nunca se
  adivina.
- **El tamaño base de un alimento nunca cambia al corregirlo**: el diario y las comidas guardadas cuentan en porciones de
  ese tamaño. Los valores escritos por otra porción se convierten.
- **Borrar es ocultar** (`foods.hidden_at`): el diario toma de ahí el nombre. Se puede deshacer, y el código queda libre:
  al volver a escanearlo se empieza de cero.
- **Se mandan cinco imágenes**: la foto y sus cuatro esquinas. Con una acertaba en la mitad de las etiquetas reales; con
  cinco, en 39 de 45. Cuesta unas 20 neuronas.
- **La etiqueta cuenta en el tope de las comidas escritas** (30 al día): es otra forma de anotar lo mismo, y así no hizo
  falta otra tabla.
- **Un mililitro cuenta como un gramo**: la app solo mide en gramos, y anotando los mililitros del vaso la cuenta sale
  exacta. Se dice en el formulario.
- **El formulario ocupa el panel**: con el buscador a la vista, un toque tiraba a medias lo escrito o la foto ya leída.
- **Con el plan por porciones, el buscador ya no enseña calorías ni el formulario las pide**: salen de los gramos.

## «Hoy comí fuera» (25 dic 2026)

- **Un ajuste chico hoy y nada mañana**: las comidas que faltan se sirven entre dos tercios y una vez y media de lo que
  llevaban. Lo que no quepa se dice, repartido en la semana, y ahí queda.
- **Las mismas comidas en otra cantidad**: cambiar de platillo tiraría lo comprado o lo ya cocinado. Cada alimento se mueve
  solo hacia donde va lo que aporta; la verdura no se toca.
- **La persona lo dice; la app no lo supone**: anotar un café en el desayuno no significa que ese fue el desayuno. Si ya
  está en el diario, basta un toque.
- **El diario manda**: qué comida fue otra cosa se guarda en el teléfono, pero lo que llevó se vuelve a leer del diario.
  No hizo falta tocar la base.
- **«Más o menos» son alimentos de la biblioteca**, no calorías inventadas: así cuentan en el promedio de la revisión
  semanal y se pueden corregir.
- **Con el plan con calma por salud no se mueve nada**: ahí las cantidades pueden depender de una medicina.
- **Lo que a esa hora ya pasó se cuenta como venía**: si de noche dices que el desayuno fue otra cosa, la comida que no
  registraste no se acomoda. Las horas llevan holgura (la comida, desde las 7 de la noche) y se avisa.
- **Si se pierde la respuesta al guardar, se busca en el diario** antes de volver a mandar o de anotar otra cosa encima.
- **Ningún aviso nombra alimentos**: ese texto no sabe a qué es alérgica la persona.
- **No planea comidas que todavía no pasan ni cuenta lo que se come aparte**: no se pidió.

## Una sola revisión semanal (25 dic 2026)

- **La base no cambió**: cada mitad sigue en su tabla y se aplica con su función. Si una falla, la otra queda hecha y la
  pantalla enseña lo que falta; reintentar no aplica nada dos veces.
- **El entreno marca el día** y la comida lo espera a lo más seis: sus ajustes son para la semana que sigue. La de comida se
  cuenta desde la última que se decidió: por semanas de calendario salían dos en dos días y las calorías cambiaban dos veces.
- **Solo se deciden juntas las que se contestaron juntas**; si no, se pregunta otra vez. Y la que sale sola respeta lo que dejó la
  última revisión de la otra.
- **Lo obligatorio por salud se aplica antes de escribir las propuestas**: al revés, si fallaba quedaba como algo que se elige.
- **Los dos motores no se conocen; un árbitro los junta** (`lib/weekly/join.ts`): quita lo que se estorba y dice por qué.
  Mezclar sus reglas haría que cada cambio en uno rompiera el otro.
- **La salud pasa siempre**, no cuenta para el tope de seis, y en el entreno solo queda escrito que hay algo que consultar.
- **Lo que la app ya sabe no se pregunta**: la fuerza sale de sus series. El estrés se quitó: ninguna regla lo usaba.
- **Las molestias se contestan «sí o no»**: antes, saltarse la pregunta contaba como que no dolía nada.
- **La fuerza se compara semana contra semana**: quien hace un ejercicio dos veces por semana suele llevar un día ligero, y
  entre esos dos días la app veía caídas que no eran y callaba las que sí.
- **Dormir va antes que comer menos o sumar series**, salvo que tenga que dar el peso para competir.

## La rutina como la contó (2026-12-26)

- **Lo que la persona reparte manda sobre lo que la app cree mejor**: a igual volumen la división importa poco, así que su
  gusto decide. Lo que la app llena se marca «lo elegí yo», y lo que se queda sin trabajo se avisa en vez de meterlo a escondidas.
- **Contar su caso lleva a la rutina, no al cuestionario.** Solo se pregunta lo indispensable que no se sepa; lo demás se supone
  y se enseña para cambiarlo. Preguntar todo «por si acaso» era lo que hacía sentir que no la habían escuchado.
- **Con la semana repartida, toca la sesión del día y no la que sigue.** Si faltó el martes, el miércoles es el del miércoles.
  Donde nadie repartió se queda por orden: ahí da igual qué día cae cada una, y así no se pierde ninguna.
- **El programa empieza en el día que se crea**, no en lunes: si no, empezar en domingo quemaba casi toda la primera semana.
- **Los días libres se eligen probándolos con el generador**, no con una tabla de repartos: así respeta su equipo, su tiempo y sus
  molestias sin otra lógica que mantener.

## Cardio (31 dic 2026)

- **No suma calorías ni dice cuántas quemó**: las máquinas se equivocan y el cuerpo compensa (Careau 2021). Si el
  cardio anotado ya no se parece al del cuestionario, se propone actualizar la respuesta.
- **Con más de 10 horas anotadas no se propone comer menos**, aunque el plan diga otra cosa. Las caminatas no
  cuentan ahí: el plan ya las lleva en los pasos.
- **Un día sin anotar no es un día sin cardio**: para decir «menos» se piden registros en las cuatro semanas.
- **La lista del teléfono es una sola** (`lib/offline/list.ts`) para video y cardio: la lógica de subir sin duplicar
  es delicada y copiada se habría separado.

## Entrenar a alguien (31 dic 2026)

- **Se conecta con un código que escribe quien entrena**: saber el id del coach ya no basta, y quien terminó no
  puede reactivarse sola.
- **Se quitó asignar programa y calorías**: creaba un programa vacío que tapaba la rutina y saltaba los cuidados de
  salud del plan de comida.
- **El check-in lo crea quien entrena al contestar**: el coach solo elige el día, y así no hace falta un proceso
  que cree filas cada semana. Sin contestar se calcula; no se guarda.
- **Medidas, agua, fotos y la comida una por una dejan de poderse leer**: no están en lo que se acepta al conectar.
  La comida va en cuentas, sin calorías si come por porciones.

## Aprendizajes

- **Verificación antes de completar, siempre.** Ningún "hecho"
  sin comando corrido y salida leída: la CSP parecía correcta
  hasta que los E2E la tumbaron; `parity.py` parecía la fuente de
  la puntuación hasta que falló por las comas del CSV.
- **Un fix pequeño puede romper la suite entera.** Cambiar
  `next.config.mjs` afectó a los 4 specs E2E; la causa no era la
  app sino el entorno dev. Correr la suite completa después de
  cada cambio de configuración, no solo el test del fix.
- **Los huecos del plan se pagan en el cierre.** Los 2 musts en
  `no` (cardio, historial) nunca tuvieron tarea T0–T12; T14 no
  puede construirlos sin reabrir el alcance. El cierre documenta,
  no construye.
- **No hay backend vivo ni repo git en este entorno.** Todo lo
  verificado es local (vitest/playwright/build). El backend real,
  `npm audit` y el commit quedan como pendientes explícitos, no
  como supuestos.

## 31 dic 2026: el coach manda una rutina

- Nada cambia sin el sí de quien entrena; aceptar es una sola función de la base, para no dejar medio programa.
- Los ejercicios propios del coach viajan con la rutina y se copian una vez; en la prescripción van como `propio:<id>`.
- Al borrar su cuenta, el coach no se lleva los programas: son de quien los entrena.

## 31 dic 2026: optimizar sin cambiar de lenguaje

- No se migra a Rust: con el servidor despierto casi todo contesta en menos de 0.1 s; lo lento es despertarlo (0.5 a 0.85 s).
- Orden propuesto: pintar primero lo guardado (hecho), despertar más rápido (hecho: 102 de 105 rutas cargaban el SDK de archivos al arrancar; ahora, solo al usarlo), aligerar Entreno (hecho: Dexie ya no se baja en cada pantalla) y revisar pantalla por pantalla. Cada paso se mide antes y después.
