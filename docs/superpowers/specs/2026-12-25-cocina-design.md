# Cocina del domingo: diseño

25 de diciembre de 2026. Mejora 5 de [las diez](../../mejoras.md). Pedida así: cuánto cocinar para la semana, en qué
orden y cuántos recipientes llenar.

## De qué sale

Del menú que ya vive en el teléfono (`weekMenus`) y de cuánto rinde cada producto (`lib/market/goods.ts`). No hay tabla
nueva ni nada que guardar en el servidor.

| Lo que se sabe | Lo que se hace |
| --- | --- |
| Lo cocido aguanta 3 a 4 días en el refri; congelado, 3 a 4 meses (USDA) | Hasta 3 días después va al refri; lo demás, al congelador, y se pasa al refri la noche anterior |
| Con el arroz las guías no coinciden: 24 horas (Escocia) o 3 a 4 días (EE. UU.) | La más estricta: lo de ese día al refri, y el resto congelado |
| La papa cocida queda aguada al congelarla (Univ. de Georgia) | La de los últimos días se cuece a media semana |
| NOM-251: al centro, 63 °C res y pescado, 68 °C cerdo y carne molida, 74 °C aves y todo lo que se recalienta | Cada paso dice su temperatura, y cómo saberlo sin termómetro |
| El frijol crudo trae una toxina que se quita con 5 horas de remojo y 30 minutos de hervor (FDA) | El remojo es un paso del día anterior, y el hervor se dice |
| Planear las comidas se asocia con comer mejor (Ducrot 2017, 40,554 adultos), sin probar que sea la causa | Se dice así, sin prometer nada |

## Qué hace

**Elegir el día.** El próximo domingo, o el que diga. Cubre de la comida de ese día a la cena de seis días después: los
mismos días que la lista del súper, que se abre desde ahí.

**Ver lo que viene.** Cuánto tarda (y cuánto de eso es con las manos ocupadas), cuántas cosas se cuecen y cuántos
recipientes de qué tamaño. Dos interruptores que cambian los tiempos: olla exprés y horno. Qué dejar remojando la noche
anterior.

**Cocinar menos cosas.** Lo que sale en una sola comida se puede cambiar por algo que ya se va a cocer, si cabe en ese
platillo y el día sigue cuadrando. Cambia el menú y la lista del súper, y se puede deshacer.

**Cocinar.** Los pasos en orden: primero lo que tarda solo en la lumbre, y mientras, lo demás. Cada uno dice cuánto en
crudo, cómo, cuánto rinde y cuánto tarda, con una casilla grande. Al marcarlo dice a qué hora sale.

**Repartir.** Un recipiente por comida que lleva carne o, en la comida y la cena, dos cosas cocidas: qué va adentro y si va
al refri o al congelador. Lo que solo acompaña (los frijoles del desayuno, la salsa) va junto en recipientes para
compartir, de un kilo como máximo. El pescado, crudo y en porciones.

**A media semana.** Solo si hay papa para los últimos días: cuándo cocerla. Se queda en el refri y se agrega al servir.

**Entre semana.** Qué pasar al refri esa noche y qué ponerle a cada plato al servir.

Al empezar se guarda una copia en el teléfono: si el menú cambia el miércoles, lo cocinado no cambia.

## Qué se cocina ese mismo día

Huevo, quesadillas, champiñones, pescado y camarón: tardan menos de 15 minutos y recalentados pierden. El pescado crudo de
pasado mañana en adelante se congela en porciones.

## Qué no hace

- No da recetas: dice cómo se cuece cada cosa, no cómo se sazona cada platillo.
- No multiplica para la familia.
- No pone alarmas: el iPhone no deja que suenen desde la web con la pantalla apagada. Por eso dice la hora.
- No habla de calorías, así que sirve igual para quien lleva su plan por porciones.
- No se guarda por adelantado para abrir sin internet, como las del entreno: se cocina en casa. Lo empezado sí queda en el
  teléfono.

## Dónde vive

- `lib/kitchen/`: `cook.ts` (cómo se cuece cada alimento), `plan.ts` (cantidades, recipientes y dónde se guarda),
  `order.ts` (en qué orden y cuánto tarda), `fewer.ts` (menos cosas), `week.ts` (lo que queda), `text.ts`, `evidence.ts`
  y `phone.ts` (lo guardado). Puro: el almacenamiento se recibe de fuera.
- `/nutricion/cocina`, con enlaces desde Nutrición, el menú y la lista del súper.

## Lo que más puede fallar

- Que falte o sobre comida: lo que se cuece tiene que ser exactamente lo que piden los recipientes.
- Que algo se quede en el refri más días de los que aguanta, o que se congele la papa.
- Que el orden no se pueda hacer: dos cosas con las manos a la vez, o más ollas que hornillas.
- Que un alimento nuevo del plan no tenga forma de cocerse y desaparezca en silencio.
- Que lo descongelado se quede en el refri más de lo que aguanta: el arroz se congela por día.
