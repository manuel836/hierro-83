# Meta de agua a la medida (31 dic 2026)

Pedido: que la meta de agua no sea una fórmula fija, sino según las métricas de cada persona, con un cuestionario
para afinarla.

## De dónde sale

| Hallazgo | Decisión |
| --- | --- |
| Ecuación del agua que usa el cuerpo, medida con isótopos en 5,604 personas: peso, sexo, edad, actividad, temperatura, humedad y altitud (Yamada 2022, *Science*, A). Explica 47 % de las diferencias | Se usa tal cual y reproduce sus ejemplos (3.2, 2.7 y 7.3 L). Es un punto de partida: la pantalla dice que mandan la sed y el color de la orina |
| De esa agua, cerca de 85 % entra por comida y bebida; de la comida viene de 20 a 50 %, según encuestas poco finas | La meta es de lo que se bebe: × 0.85 y menos 20, 30 o 40 % según cuánta fruta, verdura y caldo come |
| El estudio suma 1 L a los atletas | No se usa: lo que suda al entrenar se suma aparte, solo el día que entrena, para no contarlo dos veces |
| En deportes de equipo se suda de 0.8 a 0.95 L por hora (Barnes 2019, 1,303 atletas); en pesas, jugadores de rugby tomaron casi el doble de lo que sudaron (2013) | 0.3, 0.5 o 0.9 L por hora según lo que diga (práctico), con tope de 1.5 L |
| Lo mejor es pesarse antes y después (ACSM 2007; Baker 2017) | Opcional: con esos datos manda su sudor real |
| El café, con moderación, no deshidrata (Killer 2014) | Cuenta todo lo que bebe |
| Tomar de más al hacer ejercicio puede bajar el sodio y ser grave (consenso 2015) | Tope de 5 L sin entrenar; se avisa que no más de 1 L por hora |

Los 35 ml por kilo quedan solo para quien no ha dado ningún dato.

## Cómo funciona

1. **Sin contestar nada** ya mejora: con plan de comida se usan su sexo, edad, trabajo, pasos y entreno, y su último
   peso (o el del plan, si no se ha pesado en la app). Clima templado, a nivel del mar.
2. **Cuestionario** desde la tarjeta de Hoy («Afinar mi meta»), en una pantalla, con el resultado a la vista mientras
   contesta. Pregunta solo lo que falta: lo del plan no se repite.
3. **Primero la salud:** si su médico cuida sus líquidos, o tiene enfermedad de riñón, corazón o hígado, embarazo o
   lactancia, o toma diuréticos o litio, la app no calcula. O pone la cantidad que le dieron, o se queda sin meta: solo
   anota, sin recordatorio ni consejo. Se guarda esa cantidad o «sin meta», nunca el motivo. Si su plan de comida lleva
   un cuidado de salud (`gentle` o `lowSodium`), no hay meta hasta que conteste esta pregunta. Un consejo de agua que
   ya estaba en la revisión se quita si después limita sus líquidos.
4. **El día que entrena** la meta sube. Si no hay día fijo, se dice cuánto sumar.
5. **Cambia sola** con el peso y con el plan. A los 90 días pregunta si el clima sigue igual.
6. En la revisión semanal el promedio se compara con la meta promedio de su semana.

## Datos

Tabla `water_profiles` (migración 0016), una fila por persona, solo suya: ni el coach. Entra a exportar, borrar y
respaldo. Al guardar se copia lo del plan de comida: si un día lo deja, su meta no cambia. No se pide ubicación: el clima lo elige la persona. Nada va a la IA. Mientras la tabla no exista, la app
calcula sin cuestionario y no falla; pero exportar, borrar la cuenta y el respaldo sí la necesitan: se aplica antes de
publicar.

## Lo que más puede fallar

- Dar una meta a quien tiene los líquidos limitados.
- Contar dos veces el entreno.
- Una copia vieja de `/api/rest` en el teléfono, sin los campos nuevos.
- Que la meta cambie a media tarde sin decir por qué.
